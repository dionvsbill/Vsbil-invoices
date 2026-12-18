import { supabase } from './supabase.js';

const form = document.getElementById('banLiftForm');
const msg = document.getElementById('banLiftMsg');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.textContent = '';

  const username = document.getElementById('username').value.trim();
  const reason = document.getElementById('reason').value.trim();

  if (!username || !reason) {
    msg.textContent = 'Please fill in all fields.';
    return;
  }

  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('id')
      .ilike('username', username)
      .single();

    if (error || !user) {
      msg.textContent = '❌ User not found.';
      return;
    }

    const { error: insertError } = await supabase
      .from('ban_lift_requests')
      .insert([
        {
          user_id: user.id,
          reason,
          created_at: new Date().toISOString(),
          status: 'pending',
        },
      ]);

    if (insertError) {
      msg.textContent = `❌ Failed to submit request: ${insertError.message}`;
      return;
    }

    msg.textContent = '✅ Request submitted! Please wait for admin review.';
    form.reset();
  } catch (err) {
    msg.textContent = 'Something went wrong.';
    console.error(err);
  }
});
/*import { supabase } from './supabase.js';

const form = document.getElementById('banLiftForm');
const msg = document.getElementById('banLiftMsg');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.textContent = '';

  const username = document.getElementById('username').value.trim();
  const reason = document.getElementById('reason').value.trim();

  if (!username || !reason) {
    msg.textContent = 'Please fill in all fields.';
    return;
  }

  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('id')
      .eq('username', username)
      .single();

    if (error || !user) {
      msg.textContent = '❌ User not found.';
      return;
    }

    const { error: insertError } = await supabase
      .from('ban_lift_requests')
      .insert([{
        user_id: user.id,
        reason,
        created_at: new Date().toISOString(),
        status: 'pending'
      }]);

    if (insertError) {
      msg.textContent = '❌ Failed to submit request.';
      return;
    }

    msg.textContent = '✅ Request submitted! Please wait for admin review.';
    form.reset();
  } catch (err) {
    msg.textContent = 'Something went wrong.';
    console.error(err);
  }
});*/
