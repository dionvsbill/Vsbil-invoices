import { supabase } from '../supabase.js';
import { config } from './chat-config.js';

export function setupSidebarCounter() {
  const badge = document.getElementById('adminUnreadBadge');
  const openBtn = document.getElementById('openChatBtn');

  async function updateCount() {
    const { data = [] } = await supabase
      .from('user_admin_chat')
      .select('id')
      .eq('receiver_id', config.admin.id)
      .eq('is_read', false);

    const count = data.length;
    badge.textContent = count || '';
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  }

  openBtn?.addEventListener('click', () => {
    config.dom.chatPanel.classList.remove('hidden');
  });

  window.addEventListener('DOMContentLoaded', () => {
    updateCount();
    setInterval(updateCount, 60000);
  });

  supabase.channel('admin-counter-sync')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'user_admin_chat'
    }, ({ new: msg }) => {
      if (msg.receiver_id === config.admin.id && !msg.is_read) updateCount();
    })
    .subscribe();
}
