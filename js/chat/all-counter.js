import { supabase } from '../supabase.js';
import { pushNotification } from './chat-notifier.js';

const adminUser = (() => {
  try { return JSON.parse(localStorage.getItem('adminUser') || 'null'); }
  catch { return null; }
})();

const badge = document.getElementById('indexUnreadBadge');
const adminUnreadBadge = document.getElementById('adminUnreadBadge');

async function updateUnreadCount() {
  if (!adminUser?.id) return;
  const { data = [], error } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('receiver_id', adminUser.id)
    .eq('is_read', false);
  
  if (error) {
    console.error('Could not refresh admin unread-message count:', error);
    return;
  }
  const count = data.length;
  if (badge) {
    badge.textContent = count || '';
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  }
  if (adminUnreadBadge) {
    adminUnreadBadge.textContent = count || '';
    adminUnreadBadge.style.display = count > 0 ? 'inline-block' : 'none';
  }
}

window.addEventListener('DOMContentLoaded', () => {
  updateUnreadCount();
  setInterval(updateUnreadCount, 60000);
});

supabase.channel('index-counter-sync')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'user_admin_chat'
  }, ({ new: msg }) => {
    if (adminUser?.id && msg.receiver_id === adminUser.id && !msg.is_read) {
      updateUnreadCount();
      pushNotification('message', `New message from User ${msg.sender_id}`);
    }
  })
  .subscribe();
async function updatePendingRequestsCounter() {
  if (!adminUser?.id) return;
  const { data: requests, error } = await supabase
    .from('ban_lift_requests')
    .select('*')
    .eq('status', 'pending');
  
  if (error || !requests) {
    console.error('Failed to load pending requests:', error.message);
    return;
  }
  
  const counter = document.getElementById('pending-requests-counter');
  counter.textContent = requests.length;
  counter.style.display = requests.length > 0 ? 'inline-block' : 'none';
}

updatePendingRequestsCounter();
async function updatePendingResetRequestsCounter() {
  if (!adminUser?.id) return;
  const { data: requests, error } = await supabase
    .from('password_reset_requests')
    .select('*')
    .eq('status', 'pending');
  
  if (error || !requests) {
    console.error('Failed to load pending reset requests:', error.message);
    return;
  }
  
  const counter = document.getElementById('pending-reset-requests-counter');
  counter.textContent = requests.length;
  counter.style.display = requests.length > 0 ? 'inline-block' : 'none';
}

updatePendingResetRequestsCounter();

//all counters
async function updateTotalPendingRequestsCount() {
  if (!adminUser?.id) return;
  const { data: banLiftRequests, error: banLiftError } = await supabase
    .from('ban_lift_requests')
    .select('*')
    .eq('status', 'pending');
  
  const { data: resetRequests, error: resetError } = await supabase
    .from('password_reset_requests')
    .select('*')
    .eq('status', 'pending');
  
  const { data: chatMessages, error: chatError } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('receiver_id', adminUser.id)
    .eq('is_read', false);
  
  if (!banLiftError && !resetError && !chatError) {
    const totalCount = (banLiftRequests?.length || 0) + (resetRequests?.length || 0) + (chatMessages?.length || 0);
    const totalCountElement = document.getElementById('total-pending-requests-count');
    totalCountElement.textContent = totalCount;
    totalCountElement.style.display = totalCount > 0 ? 'inline-block' : 'none';
  }
}

updateTotalPendingRequestsCount();
setInterval(updateTotalPendingRequestsCount, 60000);

supabase.channel('total-counter-sync')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'ban_lift_requests' }, () => {
    updateTotalPendingRequestsCount();
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'password_reset_requests' }, () => {
    updateTotalPendingRequestsCount();
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'user_admin_chat' }, ({ new: msg }) => {
    if (adminUser?.id && msg.receiver_id === adminUser.id && !msg.is_read) {
      updateTotalPendingRequestsCount();
      pushNotification('message', `New message from User ${msg.sender_id}`);
    }
  })
  .subscribe();