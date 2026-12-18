import { supabase } from './supabase.js';

const user = JSON.parse(localStorage.getItem('activeUser'));
if (!user?.id) throw new Error('User session missing');
const uid = user.id;

let partnerId = null;
let editingMessageId = null;
let replyContext = null;

const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const fileInput = document.getElementById('fileInput');
const uploadBtn = document.getElementById('uploadBtn');
const chatForm = document.getElementById('chatForm');

const previewBox = document.createElement('div');
previewBox.id = 'previewBox';
previewBox.style.margin = '0.5rem 1rem';
chatForm.insertAdjacentElement('beforebegin', previewBox);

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

function safeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatSmartTimestamp(ts) {
  const now = new Date();
  const then = new Date(ts);
  const diff = Math.floor((now - then) / 1000);
  
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  
  const days = Math.floor(diff / 86400);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return then.toLocaleDateString();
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

sendBtn.addEventListener('click', async () => {
        const text = chatInput.value.trim();
        const file = fileInput.files[0];
        
        if ((!text && !file)) return;
        if (!partnerId) return alert('❌ No chat partner available.');
        
        let mediaUrl = null;
        if (file) {
          const ext = file.name.split('.').pop();
          const path = `chat-${uid}/media-${Date.now()}.${ext}`;
          const { error: uploadErr } = await supabase.storage
            .from('media')
            .upload(path, file, { upsert: true });
          
          if (uploadErr) return alert('Upload failed: ' + uploadErr.message);
          
          const { data: urlData } = await supabase.storage
            .from('media')
            .getPublicUrl(path);
          mediaUrl = urlData?.publicUrl || null;
          
          if (!mediaUrl) return alert('Failed to retrieve media URL.');
        }
        
        let msg;
        if (editingMessageId) {
          const { data, error } = await supabase
            .from('user_admin_chat')
            .update({
              message: text,
              is_edited: true,
              edited_at: new Date().toISOString(),
            })
            .eq('id', editingMessageId)
            .eq('sender_id', uid)
            .select();
          
          if (error || !data?.length) return alert('Edit failed: ' + (error?.message || 'Unknown'));
          
          const old = chatMessages.querySelector(`[data-id="${editingMessageId}"]`);
          if (old) chatMessages.removeChild 
          msg = data[0];
        editingMessageId = null;
    } else {
        const payload = {
            sender_id: uid,
            receiver_id: partnerId,
            message: text || null,
            media_url: mediaUrl,
            timestamp: new Date().toISOString(),
            deleted_globally: false,
            reply_to_id: replyContext?.id || null,
        };

        const { data, error } = await supabase
            .from('user_admin_chat')
            .insert([payload])
            .select();

        if (error || !data?.length) return alert('Send failed: ' + (error?.message || 'Unknown'));

        msg = data[0];
    }

    injectMessage(msg);
    chatInput.value = '';
    fileInput.value = '';
    previewBox.innerHTML = '';
});

async function injectMessage(msg) {
    if (!msg || msg.deleted_for_user) return;

    const isUser = msg.sender_id === uid;
    const isDeleted = msg.deleted_globally;

    const div = document.createElement('div');
    div.className = `message ${isUser ? 'user' : 'admin'}`;
    div.dataset.id = msg.id;

    const timestamp = formatSmartTimestamp(msg.timestamp);
    const receipt = msg.is_read ? '✔️' : '🕓';
    const edited = msg.is_edited ? '<small style="color:gray;"> · Edited</small>' : '';

    let html = '';
    if (isDeleted) {
        html = `<div style="color:gray; font-style:italic;">Message deleted</div>`;
    } else {
        if (msg.message) html += `<div class="text-block">${safeHTML(msg.message)}${edited}</div>`;
        if (msg.media_url) html += renderMedia(msg.media_url);
        if (msg.reply_to_id) html += `<div style="font-size:0.75rem; color:#999;">↪ replying to ${msg.reply_to_id}</div>`;
        html += `<div style="font-size:0.75rem; color:#888; margin-top:0.25rem;">${timestamp} ${isUser ? receipt : ''}</div>`;
    }

    div.innerHTML = html;

    const emojiRow = document.createElement('div');
    emojiRow.className = 'emoji-tags';
    emojiRow.style.marginTop = '0.25rem';

    let currentEmoji = null;
    try {
        const result = await supabase
            .from('chat_reactions')
            .select('emoji')
            .eq('user_id', uid)
            .eq('message_id', msg.id);
        const emojiList = Array.isArray(result?.data) ? result.data : [];
        if (emojiList.length > 0 && emojiList[0]?.emoji) {
            currentEmoji = emojiList[0].emoji;
        }
    } catch (err) {
        console.warn("💥 Emoji fetch error:", err.message || err);
    }

    if (currentEmoji) {
        const tag = document.createElement('span');
        tag.textContent = currentEmoji;
        tag.style.marginLeft = '6px';
        tag.style.fontSize = '1.2rem';
        emojiRow.appendChild(tag);
    }

    div.appendChild(emojiRow);

    const actions = document.createElement('div');
    actions.className = 'actions hidden';
    actions.style.marginTop = '0.5rem';

    const delMeBtn = document.createElement('button');
    delMeBtn.textContent = '🚫 Delete for Me';
    delMeBtn.onclick = async () => {
        await supabase.from('chat_deletions').insert([{ user_id: uid, message_id: msg.id }]);
        div.remove();
    };
    actions.appendChild(delMeBtn);

    if (!isDeleted && isUser) {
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
            await supabase
                .from('user_admin_chat')
                .update({ deleted_globally: true })
                .eq('id', msg.id);
            div.innerHTML = `<div style="color:gray; font-style:italic;">This message was deleted</div>`;
            actions.remove();
        };
        actions.appendChild(delAllBtn);
    }

    const reactions = document.createElement('div');
    reactions.className = 'reactions hidden';
    reactions.style.marginTop = '0.25rem';

    ['👍', '❤️', '😂', '🤔'].forEach((e) => {
        const btn = document.createElement('button');
        btn.textContent = e;
        btn.onclick = async () => {
            try {
                const result = await supabase
                    .from('chat_reactions')
                    .select('emoji')
                    .eq('user_id', uid)
                    .eq('message_id', msg.id);
                const emojiList = Array.isArray(result?.data) ? result.data : [];
                const current = emojiList[0]?.emoji || null;

                if (current === e) {
                    await supabase
                        .from('chat_reactions')
                        .delete()
                        .eq('user_id', uid)
                        .eq('message_id', msg.id);
                } else if (current) {
                    await supabase
                        .from('chat_reactions')
                        .update({ emoji: e })
                        .eq('user_id', uid)
                        .eq('message_id', msg.id);
                } else {
                    await supabase
                        .from('chat_reactions')
                        .insert([
                            {
                                message_id: msg.id,
                                user_id: uid,
                                emoji: e,
                                timestamp: new Date().toISOString(),
                            },
                        ]);
                }

                emojiRow.innerHTML = '';
                const updated = await supabase
                    .from('chat_reactions')
                    .select('emoji')
                    .eq('user_id', uid)
                    .eq('message_id', msg.id);
                const updatedEmoji = Array.isArray(updated?.data) ? updated.data[0]?.emoji : null;

                if (updatedEmoji) {
                    const tag = document.createElement('span');
                    tag.textContent = updatedEmoji;
                    tag.style.marginLeft = '6px';
                    tag.style.fontSize = '1.2rem';
                    emojiRow.appendChild(tag);
                }
            } catch (err) {
                console.warn('🔧 Emoji update failed:', err.message || err);
            }
        };
        reactions.appendChild(btn);
    });

    div.appendChild(actions);
    div.appendChild(reactions);

    div.addEventListener('click', () => {
        toggleExclusive('reactions', reactions);
        reactions.classList.toggle('hidden');
        actions.classList.add('hidden');
    });

    div.addEventListener('dblclick', () => {
        toggleExclusive('actions', actions);
        actions.classList.toggle('hidden');
        reactions.classList.add('hidden');
    });

    chatMessages.appendChild(div);
    div.scrollIntoView({ behavior: 'smooth' });
}

// Load messages and sync emoji
async function loadInitialMessages() {
    const { data: recent = [] } = await supabase
        .from('user_admin_chat')
        .select('sender_id, receiver_id')
        .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`)
        .order('timestamp', { ascending: false })
        .limit(1);

    const lastMsg = recent[0];
    const { data: admins = [] } = await supabase
        .from('admin_users')
        .select('id')
        .limit(1);

    if (!admins || admins.length === 0) return alert('⚠️ No admin available.');

    partnerId = lastMsg
        ? lastMsg.sender_id === uid
            ? lastMsg.receiver_id
            : lastMsg.sender_id
        : admins[0].id;

    const pair = [uid, partnerId];
    const { data: messages = [] } = await supabase
        .from('user_admin_chat')
        .select('*')
        .in('sender_id', pair)
        .in('receiver_id', pair)
        .order('timestamp', { ascending: true });

    const { data: deletions = [] } = await supabase
        .from('chat_deletions')
        .select('message_id')
        .eq('user_id', uid);

    const deletedIds = new Set(deletions.map((d) => d.message_id));

    for (const msg of messages) {
        if (!deletedIds.has(msg.id)) await injectMessage(msg);
    }

    await supabase
        .from('user_admin_chat')
        .update({ is_read: true })
        .eq('sender_id', partnerId)
        .eq('receiver_id', uid)
        .eq('is_read', false);
}

// Realtime emoji/message sync
window.addEventListener('DOMContentLoaded', async () => {
    await loadInitialMessages();

    supabase
        .channel('live-chat')
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'user_admin_chat' },
            async ({ new: msg }) => {
                const involved = [msg.sender_id]
                if (involved.includes(uid) && involved.includes(partnerId)) {
                    const exists = chatMessages.querySelector(`[data-id="${msg.id}"]`);
                    if (!exists) await injectMessage(msg);
                }
            }
        )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'chat_reactions' },
            async ({ new: reaction }) => {
                const node = chatMessages.querySelector(`[data-id="${reaction.message_id}"] .emoji-tags`);
                if (node) {
                    node.innerHTML = '';
                    const updated = await supabase
                        .from('chat_reactions')
                        .select('emoji')
                        .eq('message_id', reaction.message_id);
                    const updatedEmoji = Array.isArray(updated?.data) ? updated.data[0]?.emoji : null;
                    if (updatedEmoji) {
                        const tag = document.createElement('span');
                        tag.textContent = updatedEmoji;
                        tag.style.marginLeft = '6px';
                        tag.style.fontSize = '1.2rem';
                        node.appendChild(tag);
                    }
                }
            }
        )
        .subscribe();
});