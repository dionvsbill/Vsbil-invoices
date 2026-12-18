import { supabase } from '../supabase.js';

const dashboard = document.getElementById('adminDashboard');
const chatMessages = document.getElementById('chatMessages');

async function loadStats() {
  const { data: messages = [] } = await supabase
    .from('user_admin_chat')
    .select('id, sender_id, receiver_id, timestamp');

  const total = messages.length;
  const today = messages.filter(m =>
    new Date(m.timestamp).toDateString() === new Date().toDateString()).length;
  const users = [...new Set(messages.map(m => m.receiver_id))].length;

  dashboard.innerHTML = `
    <h3>📊 Chat Analytics</h3>
    <p>Total Messages: <strong>${total}</strong></p>
    <p>Messages Today: <strong>${today}</strong></p>
    <p>Active Users: <strong>${users}</strong></p>
  `;

  const { data: logs = [] } = await supabase
    .from('admin_logs')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(10);

  dashboard.innerHTML += `<h4>🧾 Recent Logs</h4><ul>` +
    logs.map(log =>
      `<li>${log.action} → ${log.target} @ ${new Date(log.timestamp).toLocaleString()}</li>`)
      .join('') + `</ul>`;
}

document.getElementById('massDeleteBtn')?.addEventListener('click', async () => {
  if (!confirm('⚠️ Delete all messages?')) return;

  await supabase.from('user_admin_chat').delete().neq('id', 0);
  await supabase.from('admin_logs').insert([{
    admin_id: 1,
    action: 'mass_delete',
    target: 'user_admin_chat',
    timestamp: new Date().toISOString()
  }]);

  alert('✅ All messages deleted.');
  location.reload();
});

document.getElementById('overrideAI')?.addEventListener('click', async () => {
  const userId = localStorage.getItem('adminUser') || prompt("Enter user ID to override AI:");
  if (!userId) return;

  await supabase.from('user_admin_chat').insert([{
    sender_id: 1,
    receiver_id: parseInt(userId),
    message: "👋 I'm taking over from the assistant. How can I help?",
    timestamp: new Date().toISOString(),
    deleted_globally: false
  }]);

  await supabase.from('ai_settings').upsert([{
    user_id: parseInt(userId),
    enabled: false
  }]);

  await supabase.from('admin_logs').insert([{
    admin_id: 1,
    action: 'override_ai',
    target: `user ${userId}`,
    timestamp: new Date().toISOString()
  }]);

  alert(`✅ AI disabled for user ${userId}`);
});

window.addEventListener('DOMContentLoaded', loadStats);
