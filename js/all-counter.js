import { supabase } from './supabase.js';
import { pushNotification } from '../chat-notifier.js';

const adminUser = JSON.parse(localStorage.getItem('adminUser'));

const resetCounter = document.getElementById('pending-reset-requests-counter');
const chatCounter = document.getElementById('indexUnreadBadge');
const banLiftCounter = document.getElementById('pending-requests-counter');

async function updateCounters() {
  // Update reset requests counter
  const { data: resetRequests, error: resetError } = await supabase
    .from('password_reset_requests')
    .select('*')
    .eq('status', 'pending');
  
  if (!resetError && resetRequests) {
    resetCounter.textContent = resetRequests.length;
    resetCounter.style.display = resetRequests.length > 0 ? 'inline-block' : 'none';
  }
  
  // Update chat messages counter
  const { data: chatMessages, error: chatError } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('receiver_id', adminUser.id)
    .eq('is_read', false);
  
  if (!chatError && chatMessages) {
    chatCounter.textContent = chatMessages.length || '';
    chatCounter.style.display = chatMessages.length > 0 ? 'inline-block' : 'none';
  }
  
  // Update ban lift requests counter
  const { data: banLiftRequests, error: banLiftError } = await supabase
    .from('ban_lift_requests')
    .select('*')
    .eq('status', 'pending');
  
  if (!banLiftError && banLiftRequests) {
    banLiftCounter.textContent = banLiftRequests.length;
    banLiftCounter.style.display = banLiftRequests.length > 0 ? 'inline-block' : 'none';
  }
}

updateCounters();
setInterval(updateCounters, 60000);

supabase.channel('counter-sync')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'password_reset_requests' }, () => {
    updateCounters();
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'user_admin_chat' }, ({ new: msg }) => {
    if (msg.receiver_id === adminUser.id && !msg.is_read) {
      updateCounters();
      pushNotification('message', `New message from User ${msg.sender_id}`);
    }
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'ban_lift_requests' }, () => {
    updateCounters();
  })
  .subscribe();