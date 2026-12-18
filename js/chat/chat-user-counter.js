import { supabase } from '../supabase.js';

const user = JSON.parse(localStorage.getItem('activeUser'));
//if (!user?.id) return;

const uid = user.id;
const unreadBadge = document.getElementById('unreadBadge');
const navUnreadBadge = document.getElementById('navUnreadBadge');

async function updateUnreadCount() {
  const { data = [] } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('receiver_id', uid)
    .eq('is_read', false);

  const count = data.length;
  [unreadBadge, navUnreadBadge].forEach(badge => {
    if (!badge) return;
    badge.textContent = count || '';
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  });
}

window.addEventListener('DOMContentLoaded', () => {
  updateUnreadCount();
  setInterval(updateUnreadCount, 60000); // refresh every minute
});

supabase.channel('user-unread-sync')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'user_admin_chat'
  }, ({ new: msg }) => {
    if (msg.receiver_id === uid && !msg.is_read) updateUnreadCount();
  })
  .subscribe();
