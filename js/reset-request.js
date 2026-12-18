import { supabase } from './supabase.js';

const usernameInput = document.getElementById('username');
const phoneInput = document.getElementById('contact');
const reasonInput = document.getElementById('reason');
const messageEl = document.getElementById('message');
const form = document.getElementById('resetForm');

// ✅ Prefill username from URL
const urlParams = new URLSearchParams(location.search);
const prefillUsername = urlParams.get('username');
if (prefillUsername) {
  usernameInput.value = prefillUsername;
  fetchPhoneForUsername(prefillUsername);
}

// ✅ Fetch phone number when username is entered or changed
usernameInput.addEventListener('blur', () => {
  const enteredUsername = usernameInput.value.trim();
  if (enteredUsername) fetchPhoneForUsername(enteredUsername);
});

async function fetchPhoneForUsername(username) {
  messageEl.textContent = '';
  phoneInput.value = '';

  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('phone')
      .ilike('username', username); // case-insensitive match

    if (error || !user || user.length === 0) {
      messageEl.textContent = '❌ Username not found.';
      return;
    }

    const rawPhone = user[0].phone || '';
    const digitsOnly = rawPhone.replace(/\D/g, '');
    const lastNine = digitsOnly.slice(-9);
    const whatsappPhone = '233' + lastNine;

    if (!/^\d{12}$/.test(whatsappPhone)) {
      messageEl.textContent = '❌ Invalid phone format for WhatsApp.';
      return;
    }

    phoneInput.value = whatsappPhone;
  } catch (err) {
    console.error('Phone fetch failed:', err);
    messageEl.textContent = '❌ Error fetching phone number.';
  }
}

// ✅ Submit logic
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const rawUsername = usernameInput.value.trim();
  const rawPhone = phoneInput.value.trim();
  const reason = reasonInput.value.trim();

  messageEl.textContent = '';

  if (!rawUsername || !rawPhone || !reason) {
    messageEl.textContent = '❌ Please fill in all fields.';
    return;
  }

  const digitsOnly = rawPhone.replace(/\D/g, '');
  const lastNine = digitsOnly.slice(-9);
  const cleanedPhone = '233' + lastNine;

  if (!/^\d{12}$/.test(cleanedPhone) || !cleanedPhone.startsWith('233')) {
    messageEl.textContent = '❌ Invalid Ghana phone number format';
    return;
  }

  try {
    const { data: userMatch, error: phoneError } = await supabase
      .from('users')
      .select('id, username')
      .eq('phone', cleanedPhone)
      .ilike('username', rawUsername) // case-insensitive match
      .maybeSingle();

    if (phoneError || !userMatch) {
      messageEl.textContent = '❌ No matching account found.';
      return;
    }

    const { data: existingRequest } = await supabase
      .from('password_reset_requests')
      .select('id')
      .eq('user_id', userMatch.id)
      .eq('status', 'pending');

    if (existingRequest?.length > 0) {
      messageEl.textContent = '⏳ You already have a pending request.';
      setTimeout(() => {
        window.location.href = "./invoice-login.html";
      }, 2000);
      return;
    }

    const { error: insertError } = await supabase
      .from('password_reset_requests')
      .insert([{
        user_id: userMatch.id,
        reason,
        status: 'pending',
        created_at: new Date().toISOString()
      }]);

    if (insertError) {
      console.error('Insert error:', insertError);
      messageEl.textContent = '❌ Failed to submit your request.';
    } else {
      const whatsappLink = `https://wa.me/${cleanedPhone}`;
      messageEl.innerHTML = `✅ Request submitted.<br>WhatsApp: <a href="${whatsappLink}" target="_blank">+${cleanedPhone}</a>`;
      form.reset();
      setTimeout(() => {
        window.location.href = "./invoice-login.html";
      }, 3000);
    }
  } catch (err) {
    console.error('Unexpected error:', err);
    messageEl.textContent = '❌ Something went wrong. Please try again.';
  }
});
