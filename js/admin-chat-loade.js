import { supabase } from './supabase.js';

const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin?.id) {
  alert('No admin logged in.');
  location.href = 'adminlogin.html';
}

const adminId = admin.id;
let activeUserId = null;
let editingMessageId = null;
let typingTimeout = null;

const threadList = document.getElementById('threadList');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const chatForm = document.getElementById('chatForm');
const chatHeader = document.getElementById('headerText');
const chatPanel = document.getElementById('chatPanel');
const uploadBtn = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const backBtn = document.getElementById('backBtn');
const sendBtn = document.getElementById('sendBtn');
const massSendBtn = document.getElementById('massSendBtn');

const previewBox = document.createElement('div');
previewBox.id = 'previewBox';
chatForm.insertAdjacentElement('beforebegin', previewBox);

function safeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderMedia(url) {
  return url.match(/\.(mp4|webm|mov)$/) ?
    `<video controls style="max-width:100%; border-radius:8px;"><source src="${url}" /></video>` :
    `<img src="${url}" style="max-width:100%; border-radius:8px;" />`;
}

function toggleExclusive(className, activeNode) {
  document.querySelectorAll(`.${className}`).forEach((el) => {
    if (el !== activeNode) el.classList.add('hidden');
  });
}

uploadBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  previewBox.innerHTML = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    previewBox.innerHTML = file.type.startsWith('image/') ?
      `<img src="${reader.result}" style="max-width:100%; border-radius:8px;" />` :
      file.type.startsWith('video/') ?
      `<video controls style="max-width:100%; border-radius:8px;"><source src="${reader.result}" /></video>` :
      `<div style="color:gray;">Unsupported format</div>`;
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = '✖️ Cancel';
    cancelBtn.onclick = () => {
      fileInput.value = '';
      previewBox.innerHTML = '';
    };
    previewBox.appendChild(cancelBtn);
  };
  reader.readAsDataURL(file);
});

sendBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        const file = fileInput.files[0];
        if (!text && !file) return;
        if (!activeUserId) return alert('Select a user.');
        let mediaUrl = null;
        if (file) {
          const ext = file.name.split('.').pop();
          const path = `chat-${adminId}/media-${Date.now()}.${ext}`;
          const { error } = await supabase.storage.from('media').upload(path, file, { upsert: true });
          if (error) return alert('Upload failed.');
          const { data } = supabase.storage.from('media').getPublicUrl(path);
          mediaUrl = data?.publicUrl || null;
        }
        const payload = {
          sender_id: adminId,
          receiver_id: activeUserId,
          message: text || null,
          media_url: mediaUrl,
          timestamp: new Date().toISOString(),
          deleted_globally: false,
        };
        if (editingMessageId) {
          await supabase
            .from('user_admin_chat')
            .update({ ...payload, is_edited: true, edited_at: new Date().toISOString() })
            .eq('id', editingMessageId)
            .eq('sender_id', adminId);
          editingMessageId = null;
        } else {
          const { data, error } = await supabase.from('user_admin_chat').insert([payload]).select();
          if (!error && data?.[0]) {
            injectMessage(data[0]);
            setTimeout(() => {
              chatMessages.scrollTop = chatMessages.scrollHeight;
            }, 50);
          }
        }
        chatInput.value = '';
        fileInput.value = '';
        previewBox.innerHTML = '';
});

massSendBtn?.addEventListener('click', async () => {
    const text = chatInput.value.trim();
    if (!text) return alert('Message required.');
    try {
        const { data: users = [] } = await supabase.from('users').select('id');
        const payloads = users.map((u) => ({
            sender_id: adminId,
            receiver_id: u.id,
            message: text,
            timestamp: new Date().toISOString(),
            deleted_globally: false,
        }));
        const { data, error } = await supabase.from('user_admin_chat').insert(payloads);
        if (error) {
            console.error('Error sending mass message:', error);
            alert('Failed to send mass message.');
        } else {
            alert('Sent to all users.');
            chatInput.value = '';
            await loadThreads();
        }
    } catch (error) {
        console.error('Error sending mass message:', error);
        alert('Failed to send mass message.');
    }
});

async function loadThreads() {
    threadList.innerHTML = '';
    const { data: users = [] } = await supabase.from('users').select('id, username, logo_url');
    const { data: messages = [] } = await supabase
        .from('user_admin_chat')
        .select('*')
        .order('timestamp', { ascending: false });
    const latestMap = new Map();
    const unreadMap = new Map();
    for (const msg of messages) {
        const uid = msg.sender_id === adminId ? msg.receiver_id : msg.sender_id;
        if (!latestMap.has(uid)) latestMap.set(uid, msg);
        if (msg.receiver_id === adminId && !msg.is_read) {
            unreadMap.set(uid, (unreadMap.get(uid) || 0) + 1);
        }
    }
    const recentUsers = users.filter((u) => latestMap.has(u.id)).sort((a, b) => {
        const aTime = new Date(latestMap.get(a.id)?.timestamp || 0).getTime();
        const bTime = new Date(latestMap.get(b.id)?.timestamp || 0).getTime();
        return bTime - aTime;
    });
    const otherUsers = users.filter((u) => !latestMap.has(u.id)).sort((a, b) => (a.username || '').localeCompare(b.username || ''));
    const allUsers = [...recentUsers, ...otherUsers];
    for (const user of allUsers) {
        const uid = user.id;
        const preview = latestMap.get(uid);
        const unread = unreadMap.get(uid) || 0;
        const btn = document.createElement('div');
        btn.className = 'preview' + (unread > 0 ? ' unread' : '');
        btn.onclick = async () => {
            activeUserId = uid;
            chatHeader.textContent = `Chat with ${user.username || 'User ' + uid}`;
            chatPanel.classList.remove('hidden');
            await supabase
                .from('user_admin_chat')
                .update({ is_read: true })
                .eq('sender_id', uid)
                .eq('receiver_id', adminId)
                .eq('is_read', false);
            await loadConversation(uid);
            await loadThreads();
        };
        const avatar = document.createElement('img');
avatar.className = 'avatar';
avatar.src = user.logo_url || 'https://via.placeholder.com/40';
btn.appendChild(avatar);

const details = document.createElement('//via.placeholder.com/40');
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

async function loadConversation(userId) {
    chatMessages.innerHTML = function loadConversation(userId) {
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
    const { data: reactions = [] } = await supabase.from('chat_reactions').select('*');
    const deletedIds = new Set(deletions.map((d) => d.message_id));
const reactionsMap = new Map();
reactions.forEach((r) => {
  if (r.user_id === adminId) reactionsMap.set(r.message_id, r.emoji);
});
for (const msg of messages) {
  if (!msg || deletedIds.has(msg.id)) continue;
  injectMessage(msg, reactionsMap);
}
setTimeout(() => {
  chatMessages.scrollTop = chatMessages.scrollHeight;
}, 50);
}

function injectMessage(msg, reactionsMap = new Map()) {
  const isAdmin = msg.sender_id === adminId;
  const div = document.createElement('div');
  div.className = `message ${isAdmin ? 'admin' : 'user'}`;
  div.dataset.id = msg.id;
  const timestamp = new Date(msg.timestamp).toLocaleString();
  const receipt = msg.is_read ? '✔️' : '🕓';
  const edited = msg.is_edited ? '<small style="color:gray;"> · Edited</small>' : '';
  div.innerHTML = msg.deleted_globally ?
    `<div style="color:gray; font-style:italic;">This message was deleted</div>` :
    `
            ${msg.message ? `<div class="text-block">${safeHTML(msg.message)}${edited}</div>` : ''}
            ${msg.media_url ? renderMedia(msg.media_url) : ''}
            <div style="font-size:0.75rem; color:#888; margin-top:0.25rem;">
                ${timestamp} ${isAdmin ? receipt : ''}
            </div>
        `;
  const emojiBlock = document.createElement('div');
  emojiBlock.className = 'emoji-tags';
  emojiBlock.style.marginTop = '0.25rem';
  const emoji = reactionsMap.get(msg.id);
  if (emoji) {
    const tag = document.createElement('span');
    tag.textContent = emoji;
    tag.style.marginLeft = '6px';
    tag.style.fontSize = '1.2rem';
    emojiBlock.appendChild(tag);
  }
  div.appendChild(emojiBlock);
  const actions = document.createElement('div');
  actions.className = 'actions hidden';
  actions.style.marginTop = '0.5rem';
  const delMeBtn = document.createElement('button');
  delMeBtn.textContent = '🚫 Delete for Me';
  delMeBtn.onclick = async () => {
    await supabase.from('chat_deletions').insert([{ user_id: adminId, message_id: msg.id }]);
    div.remove();
  };
  actions.appendChild(delMeBtn);
  if (!msg.deleted_globally && isAdmin) {
    const editBtn = document.createElement('button');
    editBtn.textContent = '✏️ Edit';
    editBtn.style.display = 'none';
    editBtn.onclick = () => {
      chatInput.value = msg.message || '';
      editingMessageId = msg.id;
      chatInput.focus();
      actions.classList.add('hidden');
    };
    actions.appendChild(editBtn);
    const delAllBtn = document.createElement('button');
    delAllBtn.textContent = '🗑️ Delete for Everyone';
    delAllBtn.onclick = async () => {
      await supabase.from('user_admin_chat').update({ deleted_globally: true }).eq('id', msg.id);
      div.innerHTML = `<div style="color:gray; font-style:italic;">This message was deleted</div>`;
      actions.remove();
    };
    actions.appendChild(delAllBtn);
  }
  const reactionsDiv = document.createElement('div');
  reactionsDiv.className = 'reactions hidden';
  reactionsDiv.style.marginTop = '0.25rem';
  ['👍', '❤️', '😂', '🤔'].forEach((e) => {
        const btn = document.createElement('button');
        btn.textContent = e;
        btn.onclick = async () => {
              const existing = reactionsMap.get(msg.id);
              if (existing === e) {
                await supabase.from('chat_reactions').delete().eq('user_id', adminId).eq('message_id', msg.id);
                reactionsMap.delete(msg.id);
              } else if (existing) {
                await supabase
                  .from('chat_reactions')
                  .update({ emoji: e })
                  .eq('user_id', adminId)
                  .eq('message_id', msg.id);
                reactionsMap.set(msg.id, e);
              } else {
                await supabase
                  .from('chat_reactions')
                  .insert([{ message_id: msg.id, user_id: adminId, emoji: e, timestamp: new Date().toISOString() }]);
                reactionsMap.set(msg.id, e);
              }
              emojiBlock.innerHTML = '';
            const updated = reactionsMap.get(msg.id);
            if (updated) {
                const tag = document.createElement('span');
                tag.textContent = updated;
                tag.style.marginLeft = '6px';
                tag.style.fontSize = '1.2rem';
                emojiBlock.appendChild(tag);
            }
        };
        reactionsDiv.appendChild(btn);
    });
    div.appendChild(actions);
    div.appendChild(reactionsDiv);
    div.addEventListener('click', () => {
        toggleExclusive('reactions', reactionsDiv);
        reactionsDiv.classList.toggle('hidden');
        actions.classList.add('hidden');
    });
    div.addEventListener('dblclick', () => {
        toggleExclusive('actions', actions);
        actions.classList.toggle('hidden');
        reactionsDiv.classList.add('hidden');
    });
    chatMessages.appendChild(div);
}

// Real-time sync
supabase
    .channel('admin-chat-sync')
    .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_admin_chat' },
        async ({ new: msg }) => {
            const involved = [msg.sender_id, msg.receiver_id];
            if (involved.includes(adminId) && involved.includes(activeUserId)) {
                loadConversation(activeUserId);
                loadThreads();
            }
        }
    )
    .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_reactions' },
        ({ new: r }) => {
            if (r?.message_id && activeUserId) loadConversation(activeUserId);
        }
    )
    .subscribe();

// Typing indicator
chatInput.addEventListener('input', () => {
    if (!activeUserId) return;
    clearTimeout(typingTimeout);
    chatHeader.textContent = `Chat with ${activeUserId} · typing...`;
    typingTimeout = setTimeout(() => {
        chatHeader.textContent = `Chat with ${activeUserId}`;
    }, 1000);
});

// Global cleanup
document.addEventListener('click', (e) => {
    if (!e.target.closest('.message')) {
        document.querySelectorAll('.actions').forEach((el) => el.classList.add('hidden'));
        document.querySelectorAll('.reactions').forEach((el) => el.classList.add('hidden'));
    }
});

// Init
window.addEventListener('DOMContentLoaded', () => {
    loadThreads();
})}