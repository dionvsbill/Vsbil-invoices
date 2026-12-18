import { supabase } from '../supabase.js';
import { config } from './chat-config.js';

export async function loadAdminDashboard() {
  const { data: messages = [] } = await supabase
    .from('user_admin_chat')
    .select('sender_id, receiver_id, timestamp');

  const totalMessages = messages.length;
  const sentByAdmin = messages.filter(m => m.sender_id === config.admin.id).length;
  const receivedByAdmin = messages.filter(m => m.receiver_id === config.admin.id).length;

  const dashboard = document.getElementById('adminDashboard');
  dashboard.innerHTML = `
    <h3>📊 Chat Analytics</h3>
    <ul>
      <li>Total messages: ${totalMessages}</li>
      <li>Sent by admin: ${sentByAdmin}</li>
      <li>Received by admin: ${receivedByAdmin}</li>
    </ul>
  `;
}
document.getElementById('massDeleteBtn')?.addEventListener('click', async () => {
  const confirmDelete = confirm('⚠️ This will delete all messages for all users. Continue?');
  if (!confirmDelete) return;

  const { error } = await supabase.from('user_admin_chat').delete().neq('id', 0);
  if (error) return alert('Mass deletion failed: ' + error.message);

  alert('✅ All messages deleted.');
  location.reload();
});
