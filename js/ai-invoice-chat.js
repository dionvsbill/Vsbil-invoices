const supabase = window.supabase;
const modal = document.getElementById("aiInvoiceChatModal");
if (modal && supabase) {
  const list = modal.querySelector("#aiChatList");
  const messagesEl = modal.querySelector("#aiChatMessages");
  const input = modal.querySelector("#aiChatInput");
  const send = modal.querySelector("#aiChatSend");
  const newChat = modal.querySelector("#aiChatNew");
  const close = modal.querySelector("#aiChatClose");
  const titleEl = modal.querySelector("#aiChatTitle");
  const status = modal.querySelector("#aiChatStatus");
  const useInvoice = modal.querySelector("#aiChatUseInvoice");
  const progress = modal.querySelector("#aiChatProgress");
  const progressTitle = modal.querySelector("#aiChatProgressTitle");
  const progressMessage = modal.querySelector("#aiChatProgressMessage");
  let progressTimer = null;
  const showProgress = (title = "Preparing your invoice", message = "Vsbil AI is checking the details. Please wait.") => {
    if (!progress) return;
    clearTimeout(progressTimer);
    progressTitle.textContent = title;
    progressMessage.textContent = message;
    progress.classList.add("open");
    progress.setAttribute("aria-hidden", "false");
  };
  const hideProgress = () => {
    if (!progress) return;
    clearTimeout(progressTimer);
    progress.classList.remove("open");
    progress.setAttribute("aria-hidden", "true");
  };
  let conversations = [];
  let active = null;
  let busy = false;

  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
  const setStatus = (message = "", kind = "info") => {
    status.textContent = message;
    status.dataset.kind = kind;
  };
  const show = () => {
    modal.classList.remove("hidden");
    requestAnimationFrame(() => modal.classList.add("show"));
    document.body.style.overflow = "hidden";
  };
  const hide = () => {
    modal.classList.remove("show");
    setTimeout(() => {
      modal.classList.add("hidden");
      if (!document.querySelector(".modal.show:not(.hidden)")) document.body.style.overflow = "";
    }, 220);
  };
  const save = async () => {
    if (!active) return;
    active.updated_at = new Date().toISOString();
    const { error } = await supabase.from("ai_invoice_conversations").update({
      title: active.title,
      messages: active.messages,
      invoice_payload: active.invoice_payload || null,
      updated_at: active.updated_at
    }).eq("id", active.id);
    if (error) throw error;
    renderList();
  };
  const renderList = () => {
    list.replaceChildren();
    if (!conversations.length) {
      const empty = document.createElement("p");
      empty.className = "ai-chat-empty";
      empty.textContent = "Your invoice conversations will appear here.";
      list.appendChild(empty);
      return;
    }
    conversations.forEach(conversation => {
      const row = document.createElement("div");
      row.className = "ai-chat-thread" + (active?.id === conversation.id ? " active" : "");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "ai-chat-thread-open";
      open.textContent = conversation.title || "New invoice chat";
      open.addEventListener("click", () => selectConversation(conversation.id));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ai-chat-thread-delete";
      remove.setAttribute("aria-label", "Delete conversation");
      remove.textContent = "×";
      remove.addEventListener("click", async () => {
        if (!confirm("Delete this conversation? This cannot be undone. Saved invoices will not be deleted.")) return;
        const { error } = await supabase.from("ai_invoice_conversations").delete().eq("id", conversation.id);
        if (error) return setStatus("Could not delete this conversation: " + error.message, "error");
        conversations = conversations.filter(item => item.id !== conversation.id);
        if (active?.id === conversation.id) active = null;
        renderList();
        renderMessages();
        setStatus("Conversation deleted.", "success");
      });
      row.append(open, remove);
      list.appendChild(row);
    });
  };
  const renderMessages = () => {
    messagesEl.replaceChildren();
    titleEl.textContent = active?.title || "New invoice chat";
    useInvoice.hidden = !active?.invoice_payload;
    if (!active?.messages?.length) {
      const welcome = document.createElement("div");
      welcome.className = "ai-chat-welcome";
      welcome.innerHTML = "<strong>Let’s prepare your invoice.</strong><p>Tell me who the invoice is for and describe the work, items, quantities and prices. You can add or correct details as we chat.</p>";
      messagesEl.appendChild(welcome);
      return;
    }
    active.messages.forEach((message, index) => {
      const bubble = document.createElement("article");
      bubble.className = "ai-chat-message " + (message.role === "user" ? "user" : "assistant");
      const body = document.createElement("div");
      body.className = "ai-chat-message-body";
      body.textContent = message.content || "";
      bubble.appendChild(body);
      const actions = document.createElement("div");
      actions.className = "ai-chat-message-actions";
      const react = document.createElement("button");
      react.type = "button";
      react.textContent = message.reaction || "React";
      react.title = "Double-tap a message to react with a heart, or tap React to choose another reaction";
      const picker = document.createElement("span");
      picker.className = "ai-chat-reaction-picker";
      ["👍","❤️","😂","🎉","🙏","😮",""].forEach(emoji => {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.textContent = emoji || "×";
        choice.title = emoji ? "React with " + emoji : "Remove reaction";
        choice.addEventListener("click", async () => {
          message.reaction = emoji;
          try { await save(); renderMessages(); } catch (error) { setStatus("Reaction could not be saved: " + error.message, "error"); }
        });
        picker.appendChild(choice);
      });
      picker.hidden = true;
      react.addEventListener("click", () => { picker.hidden = !picker.hidden; });
      let lastTap = 0;
      const heartReact = async () => {
        message.reaction = message.reaction === "❤️" ? "" : "❤️";
        try { await save(); renderMessages(); } catch (error) { setStatus("Reaction could not be saved: " + error.message, "error"); }
      };
      bubble.addEventListener("dblclick", event => {
        if (!event.target.closest("button")) heartReact();
      });
      bubble.addEventListener("touchend", event => {
        const now = Date.now();
        if (now - lastTap < 320) { event.preventDefault(); heartReact(); }
        lastTap = now;
      }, { passive: false });
      actions.append(react, picker);
      bubble.appendChild(actions);
      messagesEl.appendChild(bubble);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };
  const selectConversation = id => {
    active = conversations.find(item => item.id === id) || null;
    renderList();
    renderMessages();
    setStatus("");
  };
  const createConversation = async () => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return setStatus("Please sign in again to start an invoice chat.", "error");
    const record = { user_id: user.id, title: "New invoice chat", messages: [], invoice_payload: null };
    const { data, error } = await supabase.from("ai_invoice_conversations").insert(record).select("*").single();
    if (error) return setStatus("Could not start a new chat: " + error.message, "error");
    conversations.unshift(data);
    active = data;
    renderList();
    renderMessages();
    input.focus();
  };
  const load = async () => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return setStatus("Sign in to use AI invoice chat.", "error");
    const { data, error } = await supabase.from("ai_invoice_conversations").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(50);
    if (error) return setStatus("Could not load your conversations: " + error.message, "error");
    conversations = data || [];
    active = conversations[0] || null;
    renderList();
    renderMessages();
  };
  const sendMessage = async () => {
    const content = input.value.trim();
    if (!content || busy) return;
    if (!active) await createConversation();
    if (!active) return;
    busy = true;
    send.disabled = true;
    input.disabled = true;
    active.messages.push({ role: "user", content, created_at: new Date().toISOString(), reaction: "" });
    if (active.title === "New invoice chat") active.title = content.slice(0, 48) + (content.length > 48 ? "…" : "");
    active.invoice_payload = null;
    input.value = "";
    renderMessages();
    setStatus("Vsbil AI is reviewing your conversation…");
    try {
      await save();
      showProgress("Preparing your invoice", "Vsbil AI is checking the customer, items, quantities and prices. Please wait.");
      const transcript = active.messages.slice(-14).map(message => (message.role === "user" ? "USER: " : "ASSISTANT: ") + message.content).join("\n").slice(-3650);
      const instructions = "Use this invoice conversation history. Later user messages correct or add to earlier details. Ask one concise question if a required customer, description, quantity or unit price is missing. Never invent values. Conversation:\n" + transcript;
      const { data, error } = await supabase.functions.invoke("invoice-assistant", { body: { instructions } });
      if (error) {
        let detail = data?.error || error.message || "The AI service is unavailable.";
        const response = error.context instanceof Response ? error.context : null;
        if (response) { try { const payload = await response.clone().json(); detail = payload?.error || payload?.message || detail; } catch (_) {} }
        throw new Error(detail);
      }
      if (!data || data.error) throw new Error(data?.error || "The AI did not return a response.");
      if (data.ready && data.invoice?.customer_name && Array.isArray(data.invoice.items) && data.invoice.items.length) {
        active.invoice_payload = data.invoice;
        const summary = data.invoice.items.map(item => "• " + item.item + " — " + item.qty + (item.qty_unit ? " " + item.qty_unit : "") + " × GH₵" + Number(item.price).toFixed(2)).join("\n");
        active.messages.push({ role: "assistant", content: "I have enough details to prepare this invoice for " + data.invoice.customer_name + ".\n\n" + summary + "\n\nCheck the details, then choose “Use this invoice” to review the calculated totals in the invoice form.", created_at: new Date().toISOString(), reaction: "" });
        setStatus("Invoice details are ready. Opening the invoice editor…", "success");
      } else {
        active.messages.push({ role: "assistant", content: data.question || "Please provide any missing item details so I can prepare the invoice.", created_at: new Date().toISOString(), reaction: "" });
        setStatus("Reply with the missing details, or correct anything above.");
      }
      await save();
      renderMessages();
      if (active.invoice_payload) {
        showProgress("Invoice ready", "Your invoice details are ready. Opening the editable invoice form…");
        const spinner = progress?.querySelector(".ai-chat-progress-spinner");
        if (spinner) spinner.style.display = "none";
        progressTitle.textContent = "Invoice ready";
        progressMessage.textContent = "Opening the invoice editor so you can review every detail before saving.";
        progressTimer = setTimeout(() => {
          hideProgress();
          window.dispatchEvent(new CustomEvent("vsbil:ai-invoice-ready", { detail: active.invoice_payload }));
          hide();
        }, 700);
      } else {
        hideProgress();
      }
    } catch (error) {
      hideProgress();
      active.messages.push({ role: "assistant", content: "I couldn't complete that request: " + (error.message || "Please try again."), created_at: new Date().toISOString(), reaction: "" });
      try { await save(); } catch (_) {}
      renderMessages();
      setStatus(error.message || "AI request failed.", "error");
    } finally {
      if (!active?.invoice_payload) hideProgress();
      busy = false;
      send.disabled = false;
      input.disabled = false;
      input.focus();
    }
  };
  send.addEventListener("click", sendMessage);
  input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } });
  newChat.addEventListener("click", createConversation);
  close.addEventListener("click", hide);
  modal.addEventListener("click", event => { if (event.target === modal) hide(); });
  useInvoice.addEventListener("click", () => {
    if (!active?.invoice_payload) return;
    window.dispatchEvent(new CustomEvent("vsbil:ai-invoice-ready", { detail: active.invoice_payload }));
    hide();
  });
  document.getElementById("createInvoiceWithAiBtn")?.addEventListener("click", async () => {
    document.getElementById("invoiceCreationChoice")?.classList.remove("show");
    document.getElementById("invoiceCreationChoice")?.classList.add("hidden");
    show();
    await load();
  });
}
