import { supabase } from './supabase.js';
async function updatePendingRequestsCounter() {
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