import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';
import './admin-preview.js';

let admin = null;
try { admin = JSON.parse(localStorage.getItem('adminUser') || 'null'); } catch (_) {}
const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
const adminStatus = await aiSupport.adminStatus().catch(() => null);
if (authError || !authUser || adminStatus?.is_admin !== true) {
  alert('Access denied. Please sign in with an authorized admin account.');
  location.href = 'login.html?redirect=adminsupport.html';
  throw new Error('Admin support access denied');
}
admin = { ...(admin || {}), role: adminStatus.role || admin?.role || 'admin' };
localStorage.setItem('adminUser', JSON.stringify(admin));

if (admin.role === 'support') {
  document.getElementById('supportPanel')?.classList.remove('hidden');
}


const toastContainer = document.getElementById('toastContainer');
const results = document.getElementById('results');
const badge = document.getElementById('supportButton');
const userInfo = document.getElementById('userInfo');

async function fetchSupportRequests() {
  const invoiceId = document.getElementById('invoiceIdInput').value.trim();
  results.innerHTML = '';

  if (!invoiceId) {
    alert('Please enter an invoice ID.');
    return;
  }

  const { data, error } = await supabase
    .from('invoice_support_requests')
    .select('*')
    .eq('invoice_id', invoiceId)
    .eq('resolved', false)
    .order('created_at', { ascending: false });

  if (error || !data || data.length === 0) {
    results.innerHTML = `<p>No unresolved support requests for invoice ID: <code>${invoiceId}</code></p>`;
    return;
  }

  data.forEach(req => {
    const msg = encodeURIComponent(`Hi ${req.viewer_name}, we received your request about invoice ID: ${req.invoice_id}. Here's the updated link or info...`);
    const whatsappLink = `https://wa.me/233591857827?text=${msg}`;

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <h4>👤 ${req.viewer_name}</h4>
      <p><strong>Invoice ID:</strong> ${req.invoice_id}</p>
      <p><strong>Message:</strong> ${req.message}</p>
      <p><strong>Submitted:</strong> ${new Date(req.created_at).toLocaleString()}</p>
      <div class="actions">
        <a href="${whatsappLink}" target="_blank">Reply via WhatsApp</a>
        <a href="tel:+233591857827" class="call">Call Viewer</a>
        <button class="resolve" onclick="resolveRequest('${req.id}')">Mark as Resolved</button>
      </div>
    `;
    results.appendChild(card);
  });
}

async function resolveRequest(requestId) {
  const { error } = await supabase
    .from('invoice_support_requests')
    .update({ resolved: true })
    .eq('id', requestId);

  if (!error) {
    showToast(`✅ Request marked as resolved.`);
    setTimeout(() => {
      fetchSupportRequests();
      updateSupportBadge();
    }, 500);
  }
}

async function lookupUser() {
  const userId = document.getElementById('userIdInput').value.trim();
  userInfo.innerHTML = '';

  if (!userId) {
    alert('Please enter a user ID.');
    return;
  }

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    userInfo.innerHTML = `<p>User not found.</p>`;
    return;
  }

  userInfo.innerHTML = `
    <div class="card userbox">
      ${data.logo_url ? `<img src="${data.logo_url}" alt="User Logo" />` : ''}
      <h4>👤 ${data.full_name || 'Unknown User'}</h4>
      ${data.username ? `<p><strong>Username:</strong> ${data.username}</p>` : ''}
      ${data.about_me ? `<p><strong>About:</strong> ${data.about_me}</p>` : ''}
      <p><strong>ID:</strong> ${data.id}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="button" onclick="window.openAdminUserPreview?.('${data.id}')">View as user (read-only)</button></div>
    </div>
  `;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  const text = document.createElement('p');
  text.textContent = message;
  toast.appendChild(text);
  toastContainer.appendChild(toast);
}

async function updateSupportBadge() {
  const { data } = await supabase
    .from('invoice_support_requests')
    .select('id')
    .eq('resolved', false);

  badge.setAttribute('data-count', data?.length || 0);
}

function escapeInboxText(value) {
  return String(value ?? '');
}

async function markContactReplied(submissionId) {
  const { error } = await supabase
    .from('contact_submissions')
    .update({ status: 'replied', replied_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', submissionId);
  if (error) {
    showToast('Could not update this contact message: ' + error.message);
    return;
  }
  showToast('Contact message marked as replied.');
  await loadContactInbox();
}

let activeHumanConversationId = null;

async function loadHumanChatQueue() {
  const container = document.getElementById('humanChatQueue');
  if (!container) return;
  container.textContent = 'Loading human chat queue…';
  try {
    const status = await aiSupport.adminStatus();
    if (!status?.is_admin) {
      container.textContent = 'This account is not enabled for human chat administration.';
      return;
    }
    const conversations = await aiSupport.adminList();
    container.replaceChildren();
    if (!conversations.length) {
      container.textContent = 'No conversations are currently waiting for a human teammate.';
      return;
    }
    const ids = [...new Set(conversations.map(item => item.user_id).filter(Boolean))];
    let profiles = [];
    if (ids.length) {
      const { data } = await supabase.from('users').select('id,auth_user_id,full_name,email').in('auth_user_id', ids);
      profiles = data || [];
    }
    const profileMap = new Map(profiles.map(profile => [profile.auth_user_id, profile]));
    conversations.forEach(conversation => {
      const card = document.createElement('article');
      card.className = 'card';
      card.style.cssText = 'padding:16px;margin:14px 0;border:1px solid #dbe5ec;border-radius:10px;background:#fff';
      const profile = profileMap.get(conversation.user_id);
      const heading = document.createElement('h4');
      heading.textContent = conversation.subject || 'Support conversation';
      const meta = document.createElement('p');
      meta.textContent = (profile?.full_name || profile?.email || 'Customer') +
        ' · ' + (conversation.is_premium ? 'Premium' : 'Standard') +
        ' · ' + (conversation.status || 'waiting_admin') +
        ' · Updated ' + new Date(conversation.last_message_at || conversation.created_at).toLocaleString();
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = 'Open and Reply';
      open.addEventListener('click', () => openHumanConversation(conversation.id));
      actions.appendChild(open);
      if (profile?.id) {
        const preview = document.createElement('button');
        preview.type = 'button';
        preview.textContent = 'View as user';
        preview.title = 'Open a read-only preview of this customer';
        preview.addEventListener('click', () => window.openAdminUserPreview?.(profile.id));
        actions.appendChild(preview);
      }
      card.append(heading, meta, actions);
      container.appendChild(card);
    });
  } catch (error) {
    console.error('Human chat queue failed:', error);
    container.textContent = 'Could not load the human chat queue: ' + error.message;
  }
}

async function openHumanConversation(conversationId) {
  try {
    const result = await aiSupport.adminMessages(conversationId);
    activeHumanConversationId = conversationId;
    const conversation = result.conversation;
    document.getElementById('humanChatTitle').textContent = conversation.subject || 'Human Support Conversation';
    const list = document.getElementById('humanChatMessages');
    list.replaceChildren();
    (result.messages || []).forEach(message => {
      const item = document.createElement('div');
      item.style.cssText = 'padding:12px;margin:8px 0;border-radius:9px;background:' +
        (message.sender_type === 'admin' ? '#e8f5ed' : '#f1f5f9');
      const author = document.createElement('strong');
      author.textContent = message.sender_type === 'admin' ? 'Vsbil Support' :
        message.sender_type === 'ai' ? 'Vsbil AI Assistant' :
        message.sender_type === 'system' ? 'System' : 'Customer';
      const body = document.createElement('p');
      body.style.whiteSpace = 'pre-wrap';
      body.textContent = message.body || '';
      const date = document.createElement('small');
      date.textContent = new Date(message.created_at).toLocaleString();
      item.append(author, body, date);
      list.appendChild(item);
    });
    const modal = document.getElementById('humanChatModal');
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    list.scrollTop = list.scrollHeight;
  } catch (error) {
    showToast('Could not open conversation: ' + error.message);
  }
}

async function sendHumanChatReply() {
  if (!activeHumanConversationId) return;
  const input = document.getElementById('humanChatReplyText');
  const message = input.value.trim();
  if (!message) {
    showToast('Enter a reply before sending.');
    return;
  }
  try {
    await aiSupport.adminReply(activeHumanConversationId, message);
    input.value = '';
    showToast('Reply sent to the customer.');
    await openHumanConversation(activeHumanConversationId);
    await loadHumanChatQueue();
  } catch (error) {
    showToast('Could not send reply: ' + error.message);
  }
}

async function resolveHumanConversation() {
  if (!activeHumanConversationId) return;
  try {
    await aiSupport.adminResolve(activeHumanConversationId);
    showToast('Conversation marked as resolved.');
    document.getElementById('humanChatModal').style.display = 'none';
    document.body.style.overflow = '';
    activeHumanConversationId = null;
    await loadHumanChatQueue();
  } catch (error) {
    showToast('Could not resolve conversation: ' + error.message);
  }
}

const closeHumanConversation = () => {
  document.getElementById('humanChatModal').style.display = 'none';
  document.body.style.overflow = '';
  activeHumanConversationId = null;
};

let activeSupportTicketId = null;

async function getAdminProfileId() {
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.id) {
    const { data: profile } = await supabase.from('users').select('id').eq('auth_user_id', user.id).maybeSingle();
    if (profile?.id) return profile.id;
  }
  return admin?.id || null;
}

async function loadSupportTickets() {
  const container = document.getElementById('supportTicketsInbox');
  if (!container) return;
  container.textContent = 'Loading support tickets…';
  const { data, error } = await supabase
    .from('support_tickets')
    .select('id,ticket_number,user_id,user_name,user_email,subject,message,description,status,priority,category,created_at,updated_at')
    .order('created_at', { ascending: false })
    .limit(75);
  if (error) {
    container.textContent = 'Support tickets could not be loaded. Check admin access. ' + error.message;
    return;
  }
  container.replaceChildren();
  if (!data?.length) {
    container.textContent = 'There are no support tickets yet.';
    return;
  }
  data.forEach(ticket => {
    const card = document.createElement('article');
    card.className = 'card';
    card.style.cssText = 'padding:16px;margin:14px 0;border:1px solid #dbe5ec;border-radius:10px;background:#fff';
    const heading = document.createElement('h4');
    heading.textContent = '#' + ticket.ticket_number + ' · ' + (ticket.subject || 'Support request');
    const meta = document.createElement('p');
    meta.textContent = (ticket.user_name || 'Vsbil User') + (ticket.user_email ? ' · ' + ticket.user_email : '') +
      ' · ' + (ticket.status || 'open') + ' · ' + (ticket.priority || 'medium') + ' · ' + new Date(ticket.created_at).toLocaleString();
    const message = document.createElement('p');
    message.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
    message.textContent = ticket.description || ticket.message || '';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px';
    const reply = document.createElement('button');
    reply.type = 'button';
    reply.textContent = 'Open conversation / Reply';
    reply.addEventListener('click', () => openSupportTicket(ticket.id));
    actions.appendChild(reply);
    if (ticket.user_email) {
      const email = document.createElement('a');
      email.href = 'mailto:' + ticket.user_email + '?subject=' + encodeURIComponent('Re: ' + (ticket.subject || 'Vsbil support ticket'));
      email.textContent = 'Reply by email';
      email.className = 'btn';
      actions.appendChild(email);
    }
    if (!['resolved','closed'].includes(String(ticket.status || '').toLowerCase())) {
      const resolve = document.createElement('button');
      resolve.type = 'button';
      resolve.textContent = 'Mark Resolved';
      resolve.addEventListener('click', () => resolveSupportTicket(ticket.id));
      actions.appendChild(resolve);
    }
    card.append(heading, meta, message, actions);
    container.appendChild(card);
  });
}

async function openSupportTicket(ticketId) {
  activeSupportTicketId = ticketId;
  const { data: ticket, error: ticketError } = await supabase
    .from('support_tickets')
    .select('id,ticket_number,subject')
    .eq('id', ticketId)
    .maybeSingle();
  if (ticketError || !ticket) {
    showToast('Could not open this support ticket.');
    return;
  }
  const { data: messages, error } = await supabase
    .from('ticket_messages')
    .select('id,user_id,sender_type,message,attachments,created_at,user:users(full_name)')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true });
  if (error) {
    showToast('Could not load the ticket conversation: ' + error.message);
    return;
  }
  document.getElementById('adminTicketReplyTitle').textContent = 'Ticket #' + ticket.ticket_number + ' · ' + ticket.subject;
  const list = document.getElementById('adminTicketMessages');
  list.replaceChildren();
  (messages || []).forEach(message => {
    const item = document.createElement('div');
    item.style.cssText = 'padding:12px;margin:8px 0;border-radius:9px;background:' + (message.sender_type === 'admin' ? '#e8f5ed' : '#f1f5f9');
    const author = document.createElement('strong');
    author.textContent = message.sender_type === 'admin' ? 'Vsbil Support' : (message.user?.full_name || 'Customer');
    const body = document.createElement('p');
    body.style.whiteSpace = 'pre-wrap';
    body.textContent = message.message || '';
    const date = document.createElement('small');
    date.textContent = new Date(message.created_at).toLocaleString();
    item.append(author, body, date);
    list.appendChild(item);
  });
  const modal = document.getElementById('adminTicketReplyModal');
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

async function sendAdminTicketReply() {
  if (!activeSupportTicketId) return;
  const input = document.getElementById('adminTicketReplyText');
  const message = input.value.trim();
  if (!message) {
    showToast('Enter a reply before sending.');
    return;
  }
  const profileId = await getAdminProfileId();
  if (!profileId) {
    showToast('Could not identify the signed-in admin profile.');
    return;
  }
  const { error } = await supabase.from('ticket_messages').insert({
    ticket_id: activeSupportTicketId,
    user_id: profileId,
    sender_type: 'admin',
    message
  });
  if (error) {
    showToast('Reply failed: ' + error.message);
    return;
  }
  await supabase.from('support_tickets').update({
    status: 'admin_responding',
    updated_at: new Date().toISOString(),
    last_reply_at: new Date().toISOString()
  }).eq('id', activeSupportTicketId);
  input.value = '';
  showToast('Reply sent.');
  await openSupportTicket(activeSupportTicketId);
  await loadSupportTickets();
}

async function resolveSupportTicket(ticketId = activeSupportTicketId) {
  if (!ticketId) return;
  const { error } = await supabase.from('support_tickets').update({
    status: 'resolved',
    resolved_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }).eq('id', ticketId);
  if (error) {
    showToast('Could not resolve ticket: ' + error.message);
    return;
  }
  showToast('Support ticket marked as resolved.');
  document.getElementById('adminTicketReplyModal').style.display = 'none';
  document.body.style.overflow = '';
  activeSupportTicketId = null;
  await loadSupportTickets();
}

async function loadContactInbox() {
  const container = document.getElementById('contactInbox');
  if (!container) return;
  container.textContent = 'Loading contact messages…';
  const { data, error } = await supabase
    .from('contact_submissions')
    .select('id,name,email,phone,subject,message,attachments,status,created_at,notification_sent_at,notification_error')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    container.textContent = 'Contact inbox could not be loaded. Confirm this admin account has contact-inbox access. ' + error.message;
    return;
  }
  container.replaceChildren();
  if (!data?.length) {
    container.textContent = 'No contact messages have been submitted yet.';
    return;
  }
  data.forEach(async submission => {
    const card = document.createElement('article');
    card.className = 'card';
    card.style.cssText = 'padding:16px;margin:14px 0;border:1px solid #dbe5ec;border-radius:10px;background:#fff';
    const heading = document.createElement('h4');
    heading.textContent = submission.subject || 'Contact message';
    const meta = document.createElement('p');
    meta.textContent = (submission.name || 'Unknown sender') + ' · ' + (submission.email || 'No email') + (submission.phone ? ' · ' + submission.phone : '');
    const date = document.createElement('p');
    date.textContent = 'Received: ' + new Date(submission.created_at).toLocaleString() + ' · Status: ' + (submission.status || 'pending');
    const message = document.createElement('p');
    message.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
    message.textContent = submission.message || '';
    const notification = document.createElement('p');
    notification.textContent = submission.notification_sent_at
      ? 'Email notification sent to the support inbox.'
      : (submission.notification_error || 'Email notification not sent yet. Check Resend configuration.');
    const attachmentList = document.createElement('div');
    const attachments = Array.isArray(submission.attachments) ? submission.attachments : [];
    for (const file of attachments) {
      const filePath = file?.path;
      let fileUrl = file?.url;
      if (filePath) {
        const { data: signed } = await supabase.storage.from('support-attachments').createSignedUrl(filePath, 60 * 60 * 24);
        if (signed?.signedUrl) fileUrl = signed.signedUrl;
      }
      if (fileUrl) {
        const fileLink = document.createElement('a');
        fileLink.href = fileUrl;
        fileLink.target = '_blank';
        fileLink.rel = 'noopener noreferrer';
        fileLink.textContent = 'Attachment: ' + (file.name || 'Open file');
        fileLink.style.display = 'block';
        attachmentList.appendChild(fileLink);
      }
    }
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px';
    if (submission.email) {
      const emailLink = document.createElement('a');
      emailLink.href = 'mailto:' + submission.email + '?subject=' + encodeURIComponent('Re: ' + (submission.subject || 'Vsbil enquiry'));
      emailLink.textContent = 'Reply by email';
      emailLink.className = 'btn';
      actions.appendChild(emailLink);
    }
    if (submission.status !== 'replied') {
      const replied = document.createElement('button');
      replied.type = 'button';
      replied.textContent = 'Mark as replied';
      replied.addEventListener('click', () => markContactReplied(submission.id));
      actions.appendChild(replied);
    }
    card.append(heading, meta, date, message, attachmentList, notification, actions);
    container.appendChild(card);
  });
}

window.fetchSupportRequests = fetchSupportRequests;
window.resolveRequest = resolveRequest;
window.lookupUser = lookupUser;

supabase
  .channel('support_realtime')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'invoice_support_requests'
  }, payload => {
    showToast(`📨 New support request from ${payload.new.viewer_name}`);
    updateSupportBadge();
  })
  .subscribe();

updateSupportBadge();
document.getElementById('refreshContactInbox')?.addEventListener('click', loadContactInbox);
loadContactInbox();
document.getElementById('refreshSupportTickets')?.addEventListener('click', loadSupportTickets);
document.getElementById('refreshHumanChatQueue')?.addEventListener('click', loadHumanChatQueue);
document.getElementById('sendHumanChatReply')?.addEventListener('click', sendHumanChatReply);
document.getElementById('resolveHumanChat')?.addEventListener('click', resolveHumanConversation);
document.getElementById('closeHumanChat')?.addEventListener('click', closeHumanConversation);
document.getElementById('humanChatModal')?.addEventListener('click', event => {
  if (event.target.id === 'humanChatModal') closeHumanConversation();
});
document.getElementById('sendAdminTicketReply')?.addEventListener('click', sendAdminTicketReply);
document.getElementById('resolveAdminTicket')?.addEventListener('click', () => resolveSupportTicket());
const closeTicketModal = () => {
  document.getElementById('adminTicketReplyModal').style.display = 'none';
  document.body.style.overflow = '';
  activeSupportTicketId = null;
};
document.getElementById('closeAdminTicketReply')?.addEventListener('click', closeTicketModal);
document.getElementById('adminTicketReplyModal')?.addEventListener('click', event => {
  if (event.target.id === 'adminTicketReplyModal') closeTicketModal();
});
loadSupportTickets();
loadHumanChatQueue();
supabase
  .channel('admin-human-chat-queue')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'vsbil_support_messages' }, () => loadHumanChatQueue())
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'vsbil_support_conversations' }, () => loadHumanChatQueue())
  .subscribe();
supabase
  .channel('admin-support-tickets')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_tickets' }, () => loadSupportTickets())
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'support_tickets' }, () => loadSupportTickets())
  .subscribe();
supabase
  .channel('admin-contact-inbox')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contact_submissions' }, () => loadContactInbox())
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'contact_submissions' }, () => loadContactInbox())
  .subscribe();

function toggleDarkMode() {
  document.body.classList.toggle('dark');
  localStorage.setItem('darkMode', document.body.classList.contains('dark') ? 'true' : 'false');
  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) themeToggle.textContent = document.body.classList.contains('dark') ? '☀️ Light Mode' : '🌙 Dark Mode';
}

if (localStorage.getItem('darkMode') === 'true') {
  document.body.classList.add('dark');
  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) themeToggle.textContent = '☀️ Light Mode';
}

const searchInput = document.getElementById('supportSearch');
searchInput.addEventListener('input', async e => {
  const term = e.target.value.trim();
  if (!term) return;

  const [userRes, invoiceRes] = await Promise.all([
    supabase.from('users').select('id, full_name, username').or(`full_name.ilike.%${term}%,username.ilike.%${term}%`).limit(10),
    supabase.from('invoices').select('id, customer_name').ilike('customer_name', `%${term}%`).limit(10)
  ]);

  if (userRes.error) console.error('User lookup failed:', userRes.error);
  if (invoiceRes.error) console.error('Invoice lookup failed:', invoiceRes.error);
  const results = [...(userRes.data || []).map(user => ({ ...user, resultType: 'user' })), ...(invoiceRes.data || []).map(invoice => ({ ...invoice, resultType: 'invoice' }))];
  const list = document.getElementById('supportResults');
  list.innerHTML = '';

  if (!results.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No matching users or invoices found.';
    list.appendChild(empty);
    return;
  }

  results.forEach(entry => {
    const name = entry.full_name || entry.username || entry.customer_name || 'Unknown';
    const url = entry.resultType === 'invoice'
      ? `./user.html?invoice=${encodeURIComponent(entry.id)}`
      : `./user.html?uid=${encodeURIComponent(entry.id)}`;

    const li = document.createElement('li');
    li.textContent = (entry.resultType === 'invoice' ? 'Invoice · ' : 'User · ') + name;
    li.className = 'result-link';
    li.addEventListener('click', () => window.location.href = url);
    list.appendChild(li);
  });
});
