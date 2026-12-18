import { supabase } from './supabase.js';

const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin?.id) return;

const badge = document.getElementById('adminUnreadBadge');
const openBtn = document.getElementById('openChatBtn');

async function updateAdminUnreadCount() {
  try {
    const { data = [], error } = await supabase
      .from('user_admin_chat')
      .select('id')
      .eq('receiver_id', admin.id)
      .eq('is_read', false);

    if (error) throw error;

    const count = data.length;
    badge.textContent = count || '';
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  } catch (err) {
    console.error('Admin unread counter error:', err.message);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  updateAdminUnreadCount();
  setInterval(updateAdminUnreadCount, 60000);
});

// 🔗 Open chat panel when clicked
openBtn?.addEventListener('click', () => {
  const panel = document.getElementById('chatPanel');
  if (panel) panel.classList.remove('hidden');
});


supabase.channel('admin-counter-sync')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'user_admin_chat'
  }, ({ new: msg }) => {
    if (msg.receiver_id === admin.id && !msg.is_read) {
      updateAdminUnreadCount();
    }
  })
  .subscribe();
