import './admin-guard.js';
import { supabase } from './supabase.js';

const resetList = document.getElementById('resetList');
const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin) location.href = 'adminlogin.html';

let logoUrl = 'default-logo.png';
let config = {};

try {
  const { data: configData, error } = await supabase
    .from('admin_config')
    .select('*')
    .in('key', ['admin_logo', 'admin_name']);

  if (!error && configData) {
    config = Object.fromEntries(configData.map(i => [i.key, i.value]));
    logoUrl = config.admin_logo?.trim() || 'default-logo.png';

    const logoEl = document.getElementById('adminLogo');
    if (logoEl) logoEl.src = logoUrl;

    const nameEl = document.getElementById('adminName');
    if (nameEl) nameEl.textContent = config.admin_name || 'Dellpower Electricals';
  }
} catch (err) {
  console.warn('Branding load failed:', err);
}

const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
favicon.rel = 'icon';
favicon.id = 'dynamicFavicon';
favicon.href = logoUrl;
document.head.appendChild(favicon);

document.getElementById('year').textContent = new Date().getFullYear();
document.getElementById('footerName').innerHTML = config.admin_name || 'Dellpower Electricals';

document.getElementById('toggleSidebar')?.addEventListener('click', () => {
  document.getElementById('sidebar')?.classList.toggle('collapsed');
  document.getElementById('mainContent')?.classList.toggle('full');
});

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = `⚪ ${message}`;
  toast.style.opacity = '1';
  toast.style.borderLeft = '5px solid #132257';
  toast.style.background = '#eff3fc';
  toast.style.color = '#132257';
  setTimeout(() => toast.style.opacity = '0', 3000);
}

// ✅ Modular notification sender
async function sendUserNotification({ user_id, type, token = null, message = null }) {
  if (!user_id || !type) return;
  await supabase.from('user_notifications').insert([{
    user_id,
    type,
    token,
    message,
    is_read: false
  }]);
}

async function loadRequests() {
  const { data: requests, error } = await supabase
    .from('password_reset_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error || !requests) return showToast('Failed to load requests');
  if (!resetList) return console.warn('Missing #resetList element');

  resetList.innerHTML = '';

  for (const request of requests) {
    const { data: user } = await supabase
      .from('users')
      .select('username, full_name, phone')
      .eq('id', request.user_id)
      .maybeSingle();

    const li = document.createElement('li');
    li.innerHTML = `
      <strong>${user?.full_name || 'Unknown'} (${user?.username || 'No username'})</strong><br/>
      <em>${new Date(request.created_at).toLocaleString()}</em><br/>
      Reason: ${request.reason}<br/>
      <button data-id="${request.id}" data-user="${request.user_id}" class="approve">✔ Approve</button>
      <button data-id="${request.id}" data-user="${request.user_id}" class="deny">✖ Deny</button>
    `;
    resetList.appendChild(li);
  }

  document.querySelectorAll('.approve').forEach(btn => btn.addEventListener('click', async () => {
    const reqId = btn.getAttribute('data-id');
    const userId = btn.getAttribute('data-user');
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const resetUrl = `${location.origin}/reset-password.html?token=${token}`;

    await supabase.from('password_reset_requests').update({
      status: 'approved',
      reviewed_by: admin.id,
      token_expires_at: expiresAt.toISOString()
    }).eq('id', reqId);

    await supabase.from('users').update({
      reset_token: token,
      reset_token_expires_at: expiresAt.toISOString(),
      must_change_password: true,
      failed_login_attempts: 0
    }).eq('id', userId);

    await sendUserNotification({ user_id: userId, type: 'reset', token });

    const { data: userMeta } = await supabase
      .from('users')
      .select('phone, username, full_name')
      .eq('id', userId)
      .single();

    if (!userMeta?.phone) {
      showToast('User phone number missing — cannot generate WhatsApp link.');
      return;
    }

    const digitsOnly = userMeta.phone.replace(/\D/g, '');
    const lastNine = digitsOnly.slice(-9);
    const phoneNumber = '233' + lastNine;

    if (!/^\d{12}$/.test(phoneNumber)) {
      showToast('Invalid phone format — WhatsApp link skipped.');
      return;
    }

    const messageText = `Hello ${userMeta.full_name}, your password reset was approved. Reset it here:\n${resetUrl}`;
    const encodedMsg = encodeURIComponent(messageText);
    const waLink = `https://wa.me/${phoneNumber}?text=${encodedMsg}`;

    try {
      await navigator.clipboard.writeText(waLink);
    } catch {
      console.warn('Clipboard copy failed.');
    }

    window.open(waLink, '_blank');
    showToast(`WhatsApp reset link ready for @${userMeta.username}`);
    loadRequests();
  }));

  document.querySelectorAll('.deny').forEach(btn => btn.addEventListener('click', async () => {
    const reqId = btn.getAttribute('data-id');
    const userId = btn.getAttribute('data-user');
    const reason = prompt('Enter reason for denial:', 'Password reset denied.');
    if (!reason) return;

    await supabase.from('password_reset_requests').update({
      status: 'denied',
      reviewed_by: admin.id
    }).eq('id', reqId);

    await sendUserNotification({
      user_id: userId,
      type: 'denied',
      message: reason
    });

    showToast('Reset request denied.');
    loadRequests();
  }));
}

loadRequests();
