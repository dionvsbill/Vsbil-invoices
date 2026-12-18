import { supabase } from './supabase.js';

const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin?.id) {
  alert('No admin logged in.');
  location.href = 'adminlogin.html';
}
const adminId = admin.id;

let activeUserId = null;
let editingMessageId = null;
let touchStartTime = 0;

const threadList = document.getElementById('threadList');
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const uploadBtn = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const chatHeader = document.getElementById('headerText');
const chatPanel = document.getElementById('chatPanel');
const backBtn = document.getElementById('backBtn');
const massSendBtn = document.getElementById('massSendBtn');

uploadBtn.addEventListener('click', () => fileInput.click());

backBtn.addEventListener('click', () => {
  chatPanel.classList.add('hidden');
  activeUserId = null;
  chatHeader.textContent = 'Select a user';
});

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  const file = fileInput.files[0];
  if (!text && !file) return;
  if (!activeUserId) return alert('Select a user first.');
  
  let mediaUrl = null;
  if (file) {
    const ext = file.name.split('.').pop();
    const path = `chat-${adminId}/media-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('media').upload(path, file);
    if (error) return alert('Upload failed');
    const { data } = supabase.storage.from('media').getPublicUrl(path);
    mediaUrl = data?.publicUrl || null;
  }
  
  if (editingMessageId) {
    await supabase.from('user_admin_chat').update({ message: text, is_edited: true, edited_at: new Date().toISOString() }).eq('id', editingMessageId).eq('sender_id', adminId);
    editingMessageId = null;
  } else {
    await supabase.from('user_admin_chat').insert([{ sender_id: adminId, receiver_id: activeUserId, message: text || null, media_url: mediaUrl, timestamp: new Date().toISOString() }]);
  }
  chatInput.value = '';
  fileInput.value = '';
  await loadConversation(activeUserId);
  await loadThreads();
});

massSendBtn.addEventListener('click', async () => {
  const content = chatInput.value.trim();
  if (!content) return alert('Message required');
  const { data: users = [] } = await supabase.from('users').select('id');
  const payloads = users.map(user => ({ sender_id: adminId, receiver_id: user.id, message: content, timestamp: new Date().toISOString() }));
  await supabase.from('user_admin_chat').insert(payloads);
  alert('Sent to all users');
  chatInput.value = '';
  await loadThreads();
});

async function loadThreads() {
  threadList.innerHTML = '';
  const { data: users = [] } = await supabase.from('users').select('id, username');
  const { data: messages = [] } = await supabase.from('user_admin_chat').select('*');
  
  users.forEach((user) => {
    const preview = messages.find((msg) => msg.sender_id === user.id || msg.receiver_id === user.id);
    const unreadCount = messages.filter((msg) => msg.receiver_id === adminId && !msg.is_read && msg.sender_id === user.id).length;
    const thread = document.createElement('div');
    thread.className = 'preview';
    thread.innerHTML = `
            <div>${user.username}</div>
            <div>${preview?.message || ''}</div>
            ${unreadCount > 0 ? `<span class="badge">${unreadCount}</span>` : ''}
        `;
    thread.onclick = async () => {
      activeUserId = user.id;
      chatHeader.textContent = `Chat with ${user.username}`;
      chatPanel.classList.remove('hidden');
      await loadConversation(user.id);
    };
    threadList.appendChild(thread);
  });
}

async function loadConversation(userId) {
    chatMessages.innerHTML = '';
    const { data: messages = [] } = await supabase.from('user_admin_chat')
      .select('*')
      .or(`sender_id.eq.${adminId},receiver_id.eq.${adminId}`)
      .or(`sender_id.eq.${userId},receiver_id.eq.${receiver_id}`).order('timestamp', { ascending: true });
        
        messages.forEach((msg) => {
          const message = document.createElement('div');
          message.className = `message ${msg.sender_id === adminId ? 'admin' : 'user'}`;
          message.innerHTML = `
            <div>${msg.message}</div>
            <div style="font-size: 12px; color: #666;">${new Date(msg.timestamp).toLocaleString()}</div>
            ${msg.sender_id === userId && msg.is_read ? '<div style="font-size: 12px; color: #666;">Read</div>' : ''}
        `;
          message.addEventListener('dblclick', toggleActions);
          message.addEventListener('touchstart', (e) => {
            touchStartTime = Date.now();
          });
          message.addEventListener('touchend', (e) => {
            const touchDuration = Date.now() - touchStartTime;
            if (touchDuration > 500) {
              toggleActions(e);
            }
          });
          
          const actions = document.createElement('div');
          actions.className = 'actions hidden';
          if (msg.sender_id === adminId) {
            const editBtn = document.createElement('button');
            editBtn.textContent = 'Edit';
            editBtn.onclick = () => {
              chatInput.value = msg.message;
              editingMessageId = msg.id;
              chatInput.focus();
            };
            actions.appendChild(editBtn);
            
            const deleteBtn = document.createElement('button');
            deleteBtn.textContent = 'Delete for Everyone';
            deleteBtn.onclick = async () => {
              await supabase.from('user_admin_chat').update({ deleted_globally: true }).eq('id', msg.id);
              await loadConversation(userId);
            };
            actions.appendChild(deleteBtn);
          }
          
          const deleteMeBtn = document.createElement('button');
          deleteMeBtn.textContent = 'Delete for Me';
          deleteMeBtn.onclick = async () => {
            await supabase.from('chat_deletions').insert([{ user_id: adminId, message_id: msg.id }]);
            await loadConversation(userId);
          };
          actions.appendChild(deleteMeBtn);
          
          message.appendChild(actions);
          chatMessages.appendChild(message);
        });
        
        await markMessagesAsRead(userId);
        }
        
        async function markMessagesAsRead(userId) {
          await supabase.from('user_admin_chat').update({ is_read: true }).eq('sender_id', userId).eq('receiver_id', adminId).eq('is_read', false);
        }
        
        function toggleActions(event) {
          const container = event.currentTarget;
          const actions = container.querySelector('.actions');
          if (actions) actions.classList.toggle('hidden');
        }
        
        loadThreads();
        
        supabase.channel('chat-updates')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'user_admin_chat' }, payload => {
            const msg = payload.new || payload.old;
            if (!msg) return;
            const involved = [msg.sender_id, msg.receiver_id];
            if (involved.includes(adminId) && involved.includes(activeUserId)) {
              loadConversation(activeUserId);
              loadThreads();
            }
          })
          .subscribe();