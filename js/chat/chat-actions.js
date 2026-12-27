import { supabase } from '../supabase.js';
import { safeHTML, renderMedia, toggleExclusive } from './chat-ui.js';
import { hasPermission } from './chat-role.js';
import { config } from './chat-config.js';

export function injectMessage(msg, reactionsMap = new Map(), adminId, chatMessages) {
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
  
  if (!msg.deleted_globally && isAdmin && hasPermission('canEditMessages', config.admin.role)) {
    const editBtn = document.createElement('button');
    editBtn.textContent = '✏️ Edit';
    editBtn.onclick = () => {
      const input = document.getElementById('chatInput');
      input.value = msg.message || '';
      window.editingMessageId = msg.id;
      input.focus();
      actions.classList.add('hidden');
    };
    actions.appendChild(editBtn);
  }
  
  if (!msg.deleted_globally && isAdmin && hasPermission('canDeleteGlobally', config.admin.role)) {
    const delAllBtn = document.createElement('button');
    delAllBtn.textContent = '🗑️ Delete for Everyone';
    delAllBtn.onclick = async () => {
      await supabase.from('user_admin_chat')
        .update({ deleted_globally: true })
        .eq('id', msg.id);
      div.innerHTML = `<div style="color:gray; font-style:italic;">This message was deleted</div>`;
      actions.remove();
    };
    actions.appendChild(delAllBtn);
  }
  
  const reactionsDiv = document.createElement('div');
  reactionsDiv.className = 'reactions hidden';
  reactionsDiv.style.marginTop = '0.25rem';
  
  ['👍', '❤️', '😂', '🤔'].forEach(e => {
    const btn = document.createElement('button');
    btn.textContent = e;
    btn.onclick = async () => {
      const existing = reactionsMap.get(msg.id);
      if (existing === e) {
        await supabase.from('chat_reactions').delete()
          .eq('user_id', adminId)
          .eq('message_id', msg.id);
        reactionsMap.delete(msg.id);
      } else if (existing) {
        await supabase.from('chat_reactions').update({ emoji: e })
          .eq('user_id', adminId)
          .eq('message_id', msg.id);
        reactionsMap.set(msg.id, e);
      } else {
        await supabase.from('chat_reactions').insert([{
          message_id: msg.id,
          user_id: adminId,
          emoji: e,
          timestamp: new Date().toISOString()
        }]);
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
  
  let lastReactionAt = 0;
  const doubleTapHeart = () => {
    const now = Date.now();
    if (now - lastReactionAt < 450) return;
    lastReactionAt = now;
    actions.classList.add('hidden');
    reactionsDiv.classList.remove('hidden');
    const heartButton = Array.from(reactionsDiv.querySelectorAll('button')).find(button => button.textContent === '❤️');
    heartButton?.click();
    reactionsDiv.classList.add('hidden');
  };
  div.addEventListener('dblclick', event => {
    if (!event.target.closest('button')) doubleTapHeart();
  });
  let lastTouchTap = 0;
  div.addEventListener('touchend', event => {
    if (event.target.closest('button')) return;
    const now = Date.now();
    if (now - lastTouchTap < 320) {
      event.preventDefault();
      doubleTapHeart();
    }
    lastTouchTap = now;
  }, { passive: false });
  
  chatMessages.appendChild(div);
}