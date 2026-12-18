import { supabase } from '../supabase.js';
import { safeHTML, renderMedia } from './chat-ui.js';
import { injectMessage } from './chat-actions.js';

export async function loadThreads(adminId, threadList, chatPanel, chatHeader, loadConversation) {
  threadList.innerHTML = '';
  const { data: users = [] } = await supabase.from('users').select('id, username, logo_url');
  const { data: messages = [] } = await supabase.from('user_admin_chat').select('*').order('timestamp', { ascending: false });
  
  const latestMap = new Map();
  const unreadMap = new Map();
  
  for (const msg of messages) {
    const uid = msg.sender_id === adminId ? msg.receiver_id : msg.sender_id;
    if (!latestMap.has(uid)) latestMap.set(uid, msg);
    if (msg.receiver_id === adminId && !msg.is_read) {
      unreadMap.set(uid, (unreadMap.get(uid) || 0) + 1);
    }
  }
  
  const allUsers = users.sort((a, b) => {
    const aTime = new Date(latestMap.get(a.id)?.timestamp || 0).getTime();
    const bTime = new Date(latestMap.get(b.id)?.timestamp || 0).getTime();
    return bTime - aTime;
  });
  
  for (const user of allUsers) {
    const uid = user.id;
    const preview = latestMap.get(uid);
    const unread = unreadMap.get(uid) || 0;
    
    const btn = document.createElement('div');
    btn.className = 'preview' + (unread > 0 ? ' unread' : '');
    btn.onclick = async () => {
      chatHeader.textContent = `Chat with ${user.username || 'User ' + uid}`;
      chatPanel.classList.remove('hidden');
      
      await supabase.from('user_admin_chat')
        .update({ is_read: true })
        .eq('sender_id', uid)
        .eq('receiver_id', adminId)
        .eq('is_read', false);
      
      await loadConversation(uid);
      await loadThreads(adminId, threadList, chatPanel, chatHeader, loadConversation);
    };
    
    const avatar = document.createElement('img');
    avatar.className = 'avatar';
    avatar.src = user.logo_url || 'https://via.placeholder.com/40';
    btn.appendChild(avatar);
    
    const details = document.createElement('div');
    details.className = 'details';
    details.innerHTML = `
      <div class="name">${user.username || `User ${uid}`}</div>
      <div class="snippet">${preview?.deleted_globally ? 'This message was deleted' : preview?.message?.slice(0, 50) || '[Media]'}</div>
      ${unread ? `<span class="badge">${unread}</span>` : ''}
    `;
    btn.appendChild(details);
    threadList.appendChild(btn);
  }
}

export async function loadConversation(adminId, userId, chatMessages) {
  chatMessages.innerHTML = '';
  const pair = [adminId, userId];
  
  const { data: messages = [] } = await supabase
    .from('user_admin_chat')
    .select('*')
    .in('sender_id', pair)
    .in('receiver_id', pair)
    .order('timestamp', { ascending: true });
  
  const { data: deletions = [] } = await supabase
    .from('chat_deletions')
    .select('message_id')
    .eq('user_id', adminId);
  
  const { data: reactions = [] } = await supabase
    .from('chat_reactions')
    .select('*');
  
  const deletedIds = new Set(deletions.map(d => d.message_id));
  const reactionsMap = new Map();
  reactions.forEach(r => {
    if (r.user_id === adminId) reactionsMap.set(r.message_id, r.emoji);
  });
  
  for (const msg of messages) {
    if (!msg || deletedIds.has(msg.id)) continue;
    injectMessage(msg, reactionsMap, adminId, chatMessages);
  }
  
  setTimeout(() => {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }, 50);
}