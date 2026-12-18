import { supabase } from '../supabase.js';
import { pushNotification } from './chat-notifier.js';

const adminUser = JSON.parse(localStorage.getItem('adminUser'));
//if (!adminUser?.id) return;

const badge = document.getElementById('indexUnreadBadge');
const adminUnreadBadge = document.getElementById('adminUnreadBadge');
const openBtn = document.getElementById('openMessagesBtn');

async function updateUnreadCount() {
  const { data = [] } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('receiver_id', adminUser.id)
    .eq('is_read', false);
  
  const count = data.length;
  badge.textContent = count || '';
  badge.style.display = count > 0 ? 'inline-block' : 'none';
  adminUnreadBadge.textContent = count || '';
  adminUnreadBadge.style.display = count > 0 ? 'inline-block' : 'none';
}

window.addEventListener('DOMContentLoaded', () => {
  updateUnreadCount();
  setInterval(updateUnreadCount, 60000);
});

openBtn?.addEventListener('click', () => {
  location.href = 'adminmessage.html';
});
supabase.channel('index-counter-sync')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'user_admin_chat'
  }, ({ new: msg }) => {
    if (msg.receiver_id === adminUser.id && !msg.is_read) {
      updateUnreadCount();
      pushNotification('message', `New message from User ${msg.sender_id}`);
    }
  })
  .subscribe();

/*supabase.channel('index-counter-sync')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'user_admin_chat'
  }, ({ new: msg }) => {
    if (msg.receiver_id === admin.id && !msg.is_read) updateUnreadCount();
  })
  .subscribe();*/