import { supabase } from './supabase.js';

const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin || (admin.role !== 'support' && admin.role !== 'superadmin')) {
  alert('Access denied.');
  location.href = 'adminlogin.html';
}

if (admin.role === 'support') {
  document.getElementById('supportPanel')?.classList.remove('hidden');
}


const toastContainer = document.getElementById('toastContainer');
const results = document.getElementById('results');
const badge = document.getElementById('supportButton');
const userInfo = document.getElementById('userInfo');

async function fetchSupportRequests() {
  const invoiceId = document.getElementById('invoiceIdInput').value.trim();
  results.innerHTML = '';

  if (!invoiceId) {
    alert('Please enter an invoice ID.');
    return;
  }

  const { data, error } = await supabase
    .from('invoice_support_requests')
    .select('*')
    .eq('invoice_id', invoiceId)
    .eq('resolved', false)
    .order('created_at', { ascending: false });

  if (error || !data || data.length === 0) {
    results.innerHTML = `<p>No unresolved support requests for invoice ID: <code>${invoiceId}</code></p>`;
    return;
  }

  data.forEach(req => {
    const msg = encodeURIComponent(`Hi ${req.viewer_name}, we received your request about invoice ID: ${req.invoice_id}. Here's the updated link or info...`);
    const whatsappLink = `https://wa.me/233591857827?text=${msg}`;

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <h4>👤 ${req.viewer_name}</h4>
      <p><strong>Invoice ID:</strong> ${req.invoice_id}</p>
      <p><strong>Message:</strong> ${req.message}</p>
      <p><strong>Submitted:</strong> ${new Date(req.created_at).toLocaleString()}</p>
      <div class="actions">
        <a href="${whatsappLink}" target="_blank">Reply via WhatsApp</a>
        <a href="tel:+233591857827" class="call">Call Viewer</a>
        <button class="resolve" onclick="resolveRequest('${req.id}')">Mark as Resolved</button>
      </div>
    `;
    results.appendChild(card);
  });
}

async function resolveRequest(requestId) {
  const { error } = await supabase
    .from('invoice_support_requests')
    .update({ resolved: true })
    .eq('id', requestId);

  if (!error) {
    showToast(`✅ Request marked as resolved.`);
    setTimeout(() => {
      fetchSupportRequests();
      updateSupportBadge();
    }, 500);
  }
}

async function lookupUser() {
  const userId = document.getElementById('userIdInput').value.trim();
  userInfo.innerHTML = '';

  if (!userId) {
    alert('Please enter a user ID.');
    return;
  }

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    userInfo.innerHTML = `<p>User not found.</p>`;
    return;
  }

  userInfo.innerHTML = `
    <div class="card userbox">
      ${data.logo_url ? `<img src="${data.logo_url}" alt="User Logo" />` : ''}
      <h4>👤 ${data.full_name || 'Unknown User'}</h4>
      ${data.username ? `<p><strong>Username:</strong> ${data.username}</p>` : ''}
      ${data.about_me ? `<p><strong>About:</strong> ${data.about_me}</p>` : ''}
      <p><strong>ID:</strong> ${data.id}</p>
    </div>
  `;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  const text = document.createElement('p');
  text.textContent = message;
  toast.appendChild(text);
  toastContainer.appendChild(toast);
}

async function updateSupportBadge() {
  const { data } = await supabase
    .from('invoice_support_requests')
    .select('id')
    .eq('resolved', false);

  badge.setAttribute('data-count', data?.length || 0);
}

window.fetchSupportRequests = fetchSupportRequests;
window.resolveRequest = resolveRequest;
window.lookupUser = lookupUser;

supabase
  .channel('support_realtime')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'invoice_support_requests'
  }, payload => {
    showToast(`📨 New support request from ${payload.new.viewer_name}`);
    updateSupportBadge();
  })
  .subscribe();

updateSupportBadge();
function toggleDarkMode() {
  document.body.classList.toggle('dark');
  localStorage.setItem('darkMode', document.body.classList.contains('dark') ? 'true' : 'false');
  document.getElementById('themeToggle').textContent = document.body.classList.contains('dark') ? '☀️ Light Mode' : '🌙 Dark Mode';
}

if (localStorage.getItem('darkMode') === 'true') {
  document.body.classList.add('dark');
  document.getElementById('themeToggle').textContent = '☀️ Light Mode';
}

const searchInput = document.getElementById('supportSearch');
searchInput.addEventListener('input', async e => {
  const term = e.target.value.trim();
  if (!term) return;

  const [userRes, invoiceRes] = await Promise.all([
    supabase.from('users').select('id, full_name, username').or(`full_name.ilike.%${term}%,username.ilike.%${term}%`).limit(10),
    supabase.from('invoices').select('id, customer_name').ilike('customer_name', `%${term}%`).limit(10)
  ]);

  if (userRes.error) console.error('User lookup failed:', userRes.error);
  if (invoiceRes.error) console.error('Invoice lookup failed:', invoiceRes.error);
  const results = [...(userRes.data || []).map(user => ({ ...user, resultType: 'user' })), ...(invoiceRes.data || []).map(invoice => ({ ...invoice, resultType: 'invoice' }))];
  const list = document.getElementById('supportResults');
  list.innerHTML = '';

  if (!results.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No matching users or invoices found.';
    list.appendChild(empty);
    return;
  }

  results.forEach(entry => {
    const name = entry.full_name || entry.username || entry.customer_name || 'Unknown';
    const url = entry.resultType === 'invoice'
      ? `./user.html?invoice=${encodeURIComponent(entry.id)}`
      : `./user.html?uid=${encodeURIComponent(entry.id)}`;

    const li = document.createElement('li');
    li.textContent = (entry.resultType === 'invoice' ? 'Invoice · ' : 'User · ') + name;
    li.className = 'result-link';
    li.addEventListener('click', () => window.location.href = url);
    list.appendChild(li);
  });
});
