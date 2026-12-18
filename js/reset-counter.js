import { supabase } from './supabase.js';
async function updatePendingResetRequestsCounter() {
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