import { aiSupport, openInvoiceFromSupport } from './ai-support-client.js';
import { supabase } from './supabase.js';

(() => {
  if (document.getElementById('vsbil-home-chat')) return;
  const style = document.createElement('style');
  style.textContent = `
    #vsbil-home-chat{position:fixed;right:18px;bottom:18px;z-index:1200;font-family:Inter,Arial,sans-serif}
    #vsbil-home-chat *{box-sizing:border-box}
    #vsbil-home-chat-launch{border:0;border-radius:999px;background:#0086ca;color:#fff;padding:14px 19px;font-weight:700;box-shadow:0 8px 28px #002b4650;cursor:pointer;display:flex;align-items:center;gap:10px}
    #vsbil-home-chat-panel{display:none;position:absolute;right:0;bottom:66px;width:min(430px,calc(100vw - 28px));height:min(680px,calc(100dvh - 96px));background:#fff;color:#172033;border:1px solid #dce5ed;border-radius:18px;box-shadow:0 18px 55px #001b3333;overflow:hidden;flex-direction:column}
    #vsbil-home-chat-panel.open{display:flex}
    #vsbil-home-chat-head{background:#fff;color:#172033;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e7edf2}
    #vsbil-home-chat-head small{display:block;color:#64748b;opacity:1;font-size:11px;margin-top:3px}
    #vsbil-home-chat-head button{background:#f1f5f9;border:0;color:#475569;border-radius:8px;width:32px;height:32px;font-size:21px;cursor:pointer}
    #vsbil-home-chat-tools{padding:9px 12px;border-bottom:1px solid #e7edf2;display:flex;gap:8px;background:#fff}
    #vsbil-home-chat-tools select{min-width:0;flex:1;border:1px solid #d7e0e8;border-radius:8px;padding:8px;background:#fff;color:#172033}
    #vsbil-home-chat-tools button{border:1px solid #d6e0e8;color:#24394b;background:#fff;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:700}
    #vsbil-home-chat-modebar{padding:10px 12px;border-bottom:1px solid #e7edf2;background:#fff}
    #vsbil-home-chat-human{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:1px solid #c9dfed;background:#f1f8fc;color:#006d9f;padding:10px 12px;border-radius:10px;font-size:12px;font-weight:700;text-align:center;cursor:pointer}
    #vsbil-home-chat-human:disabled{opacity:.55;cursor:not-allowed}
    .vsbil-home-typing{align-self:flex-start;display:flex;align-items:center;gap:9px;padding:10px 12px;border:1px solid #e1e8ee;border-radius:13px;border-bottom-left-radius:4px;background:#fff;color:#536477;font-size:12px}
    .vsbil-home-typing-dots{display:inline-flex;gap:4px;align-items:center;height:14px}
    .vsbil-home-typing-dots i{display:block;width:6px;height:6px;border-radius:50%;background:#0086ca;animation:vsbilTyping 1.1s infinite ease-in-out}
    .vsbil-home-typing-dots i:nth-child(2){animation-delay:.15s}.vsbil-home-typing-dots i:nth-child(3){animation-delay:.3s}
    @keyframes vsbilTyping{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}
    @media(prefers-reduced-motion:reduce){.vsbil-home-typing-dots i{animation:none}}
    #vsbil-home-chat-messages{flex:1;overflow-y:auto;padding:18px;background:#fff;display:flex;flex-direction:column;gap:13px}
    .vsbil-home-msg{max-width:86%;padding:10px 12px;border-radius:13px;font-size:13px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
    .vsbil-home-msg.user{align-self:flex-end;background:#0086ca;color:#fff;border-bottom-right-radius:4px}
    .vsbil-home-msg.ai,.vsbil-home-msg.admin,.vsbil-home-msg.system{align-self:flex-start;background:#f3f6f8;border:1px solid #e8edf1;color:#172033;border-bottom-left-radius:5px}
    .vsbil-home-msg time{display:block;font-size:10px;opacity:.65;margin-top:5px}
    #vsbil-home-chat-note{font-size:11px;color:#64748b;padding:7px 12px 0;min-height:23px}
    #vsbil-home-chat-compose{padding:12px;display:flex;gap:8px;border-top:1px solid #e5ebf0;background:#fff}
    #vsbil-home-chat-compose textarea{flex:1;min-width:0;resize:none;max-height:110px;border:1px solid #d7e0e8;border-radius:13px;padding:12px;font:13px inherit}
    #vsbil-home-chat-compose button{border:0;border-radius:11px;background:#087caf;color:white;padding:0 15px;font-weight:700}
    #vsbil-home-chat-compose button:disabled{opacity:.5}
    @media(max-width:480px){#vsbil-home-chat{right:12px;bottom:12px}#vsbil-home-chat-panel{right:-4px;width:calc(100vw - 24px);height:min(620px,calc(100dvh - 92px))}}
  `;
  document.head.appendChild(style);
  const root=document.createElement('div');
  root.id='vsbil-home-chat';
  root.innerHTML=`
    <section id="vsbil-home-chat-panel" aria-label="Vsbil live support chat">
      <header id="vsbil-home-chat-head"><div><strong>Vsbil Live Support</strong><small>AI assistant first · Human help available</small></div><button type="button" id="vsbil-home-chat-close" aria-label="Close chat">×</button></header>
      <div id="vsbil-home-chat-tools"><select id="vsbil-home-chat-history" aria-label="Chat history"><option value="">Your chat history</option></select><button type="button" id="vsbil-home-chat-new">New chat</button></div>
      <div id="vsbil-home-chat-modebar"><button type="button" id="vsbil-home-chat-human">Request a human support teammate</button></div>
      <div id="vsbil-home-chat-messages" aria-live="polite"><p style="color:#64748b;font-size:13px">Open chat to load your saved conversations.</p></div>
      <div id="vsbil-home-chat-note">Your messages are saved to your Vsbil account.</div>
      <form id="vsbil-home-chat-compose"><textarea id="vsbil-home-chat-input" rows="1" placeholder="Type your message…" aria-label="Message"></textarea><button id="vsbil-home-chat-send" type="submit">Send</button></form>
    </section>
    <button type="button" id="vsbil-home-chat-launch"><span aria-hidden="true">●</span> Chat with us</button>
  `;
  document.body.appendChild(root);
  const panel=root.querySelector('#vsbil-home-chat-panel'),launch=root.querySelector('#vsbil-home-chat-launch');
  const messages=root.querySelector('#vsbil-home-chat-messages'),history=root.querySelector('#vsbil-home-chat-history');
  const input=root.querySelector('#vsbil-home-chat-input'),send=root.querySelector('#vsbil-home-chat-send');
  const note=root.querySelector('#vsbil-home-chat-note'),human=root.querySelector('#vsbil-home-chat-human');
  let conversation=null,subscription=null,loaded=false,busy=false;
  const escapeText=(v)=>String(v??'');
  function showNote(v){note.textContent=v;}
  function showTyping(label='Vsbil AI is replying...'){
    removeTyping();
    const item=document.createElement('div');item.className='vsbil-home-typing';item.id='vsbil-home-typing';item.setAttribute('role','status');item.setAttribute('aria-label',label);
    const dots=document.createElement('span');dots.className='vsbil-home-typing-dots';
    for(let i=0;i<3;i++){const dot=document.createElement('i');dot.setAttribute('aria-hidden','true');dots.append(dot);}
    const text=document.createElement('span');text.textContent=label;item.append(dots,text);messages.append(item);messages.scrollTop=messages.scrollHeight;
  }
  function removeTyping(){messages.querySelector('#vsbil-home-typing')?.remove();}
  function addMessage(m){
    if(!m||!m.body)return;
    if(m.id&&messages.querySelector('[data-id="'+CSS.escape(m.id)+'"]'))return;
    const bubble=document.createElement('div');
    bubble.className='vsbil-home-msg '+(m.sender_type||'system');
    if(m.id)bubble.dataset.id=m.id;
    bubble.append(document.createTextNode(escapeText(m.body)));
    const time=document.createElement('time');
    time.textContent=m.created_at?new Date(m.created_at).toLocaleString(): '';
    bubble.append(time);messages.append(bubble);messages.scrollTop=messages.scrollHeight;
  }
  function renderMessages(rows){
    messages.replaceChildren();
    if(!rows.length){const p=document.createElement('p');p.textContent='Start by sending a message. Your conversation will be saved here.';p.style.cssText='color:#64748b;font-size:13px';messages.append(p);}
    rows.forEach(addMessage);
    messages.scrollTop=messages.scrollHeight;
  }
  function setReadOnly(readOnly){
    input.disabled=readOnly;send.disabled=readOnly;human.disabled=readOnly;
    input.placeholder=readOnly?'This conversation is closed. Start a new chat to continue.':'Type your message…';
  }
  async function selectConversation(id){
    if(subscription){aiSupport.unsubscribe(subscription);subscription=null;}
    const row=history.selectedOptions[0];
    conversation={id,status:row?.dataset.status||'open'};
    const rows=await aiSupport.getMessages(id);renderMessages(rows);
    const closed=!['open','waiting_admin'].includes(conversation.status);
    setReadOnly(closed);
    human.textContent=conversation.status==='waiting_admin'?'Switch this chat back to AI':'Request a human support teammate';
    human.disabled=closed;
    showNote(closed?'Saved conversation · read only':conversation.status==='waiting_admin'?'A human teammate has been requested. You can switch this chat back to AI.':'Your messages are saved to your Vsbil account.');
    if(!closed)subscription=aiSupport.subscribeToConversation(id,addMessage);
  }
  async function refreshHistory(preferredId=null){
    const rows=await aiSupport.listConversations();
    history.replaceChildren();
    const first=document.createElement('option');first.value='';first.textContent=rows.length?'Choose a saved conversation':'No previous chats yet';history.append(first);
    rows.forEach(row=>{
      const o=document.createElement('option');o.value=row.id;o.dataset.status=row.status;
      o.textContent=(row.subject||'Support chat')+' · '+new Date(row.last_message_at||row.created_at).toLocaleDateString();
      history.append(o);
    });
    const chosen=rows.find(x=>x.id===preferredId)||rows.find(x=>['open','waiting_admin'].includes(x.status))||rows[0];
    if(chosen){history.value=chosen.id;await selectConversation(chosen.id);}
    else{conversation=null;renderMessages([]);setReadOnly(false);showNote('Your messages are saved to your Vsbil account.');}
  }
  async function openChat(){
    panel.classList.add('open');launch.style.display='none';
    if(loaded)return;
    loaded=true;showNote('Loading your saved conversations…');
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session){showNote('Please sign in to start a saved support conversation.');setReadOnly(true);return;}
      await refreshHistory();
    }catch(error){loaded=false;showNote(error.message||'Could not load support history.');}
  }
  launch.addEventListener('click',openChat);
  root.querySelector('#vsbil-home-chat-close').addEventListener('click',()=>{panel.classList.remove('open');launch.style.display='flex';});
  history.addEventListener('change',async()=>{if(history.value){try{await selectConversation(history.value);}catch(e){showNote(e.message);}}});
  root.querySelector('#vsbil-home-chat-new').addEventListener('click',async()=>{
    if(busy)return;busy=true;showNote('Starting a new conversation…');
    try{
      const row=await aiSupport.startConversation('Homepage live support');
      await refreshHistory(row.id);
    }catch(e){showNote(e.message||'Could not start a chat. Please sign in again.');}
    finally{busy=false;}
  });
  root.querySelector('#vsbil-home-chat-compose').addEventListener('submit',async e=>{
    e.preventDefault();const value=input.value.trim();if(!value||busy)return;
    busy=true;send.disabled=true;showNote('Sending your message…');
    const pendingText=value;
    try{
      if(!conversation||!['open','waiting_admin'].includes(conversation.status)){
        const row=await aiSupport.startConversation('Homepage live support');
        await refreshHistory(row.id);
      }
      const aiExpected=conversation.status!=='waiting_admin';
      showTyping(aiExpected?'Vsbil AI is replying...':'Sending your message to human support...');
      const result=await aiSupport.sendMessage(conversation.id,value);
      removeTyping();
      input.value='';
      addMessage(result.user_message);
      if(result.assistant_message)addMessage(result.assistant_message);
      if(result.action?.type==='create_invoice'){
        showNote('Opening the AI invoice creator with your request…');
        openInvoiceFromSupport(result.action.instructions);
        return;
      }
      if(result.handoff||result.human_queue)showNote('Your message is saved. A human support teammate can continue here.');
      else showNote('Message sent · Your chat history is saved.'+(Number.isFinite(result.remaining)?' '+result.remaining+' AI requests left today.':''));
      await refreshHistory(conversation.id);
    }catch(error){removeTyping();if(!input.value)input.value=pendingText;showNote(error.message||'Message could not be sent. Please try again.');}
    finally{removeTyping();busy=false;send.disabled=false;input.focus();}
  });
  human.addEventListener('click',async()=>{
    if(!conversation||busy)return;busy=true;human.disabled=true;
    try{
      if(conversation.status==='waiting_admin'){
        const result=await aiSupport.switchToAI(conversation.id);
        if(result.system_message)addMessage(result.system_message);
        showNote('This conversation is back with the Vsbil AI assistant.');
      }else{
        const result=await aiSupport.requestHuman(conversation.id);
        if(result.system_message)addMessage(result.system_message);
        showNote('A human support teammate has been requested.');
      }
      await refreshHistory(conversation.id);
    }catch(error){showNote(error.message||'Could not change the support mode.');}
    finally{busy=false;human.disabled=false;}
  });
})();
