import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';
import './admin-guard.js';
import './admin-preview.js';

const table = document.getElementById('userTable');
const searchInput = document.getElementById('searchUser');
const summary = {
  total: document.getElementById('totalUsers'),
  verified: document.getElementById('verifiedUsers'),
  banned: document.getElementById('bannedUsers'),
  deleted: document.getElementById('deletedUsers'),
};

const filterButtons = {
  all: document.getElementById('filterTotal'),
  verified: document.getElementById('filterVerified'),
  banned: document.getElementById('filterBanned'),
  deleted: document.getElementById('filterDeleted'),
};

let allUsers = [];
let currentFilter = 'all';

searchInput?.addEventListener('input', filterAndRender);

Object.entries(filterButtons).forEach(([key, btn]) => {
  btn?.addEventListener('click', () => {
    currentFilter = key;
    filterAndRender();
  });
});

async function loadUsers() {
  const { data: users, error } = await supabase
    .from('users')
    .select(`
      id, username, full_name, status, name_change_count, must_change_password,
      failed_login_attempts, is_verified, is_deleted,
      logo_url, terms, is_banned
    `)
    .order('username', { ascending: true });
  
  if (error || !users) {
    console.error('❌ Failed to load users:', error.message);
    return;
  }
  
  const { data: resetData } = await supabase
    .from('password_reset_requests')
    .select('user_id, status');
  
  const { data: banData } = await supabase
    .from('ban_lift_requests')
    .select('user_id, status');
  
  allUsers = users.map(u => {
    const reset = resetData?.find(r => r.user_id === u.id && r.status === 'pending');
    const ban = banData?.find(b => b.user_id === u.id && b.status !== 'denied');
    return {
      ...u,
      reset_requested: !!reset,
      ban_requested: !!ban,
      ban_status: ban?.status || null
    };
  });
  
  filterAndRender();
}

function filterAndRender() {
  const q = searchInput.value.trim().toLowerCase();
  let filtered = [...allUsers];
  
  if (currentFilter === 'verified') {
    filtered = filtered.filter(u => u.is_verified && !u.is_deleted);
  } else if (currentFilter === 'banned') {
    filtered = filtered.filter(u => u.is_banned && !u.is_deleted);
  } else if (currentFilter === 'deleted') {
    filtered = filtered.filter(u => u.is_deleted);
  }
  
  if (q) {
    filtered = filtered.filter(u =>
      (u.username || '').toLowerCase().includes(q) ||
      (u.full_name || '').toLowerCase().includes(q)
    );
  }
  
  renderTable(filtered);
  updateCounts(filtered);
}

function updateCounts(users) {
  summary.total.textContent = users.length;
  summary.verified.textContent = users.filter(u => u.is_verified).length;
  summary.banned.textContent = users.filter(u => u.is_banned).length;
  summary.deleted.textContent = users.filter(u => u.is_deleted).length;
}

function renderTable(users) {
  table.innerHTML = '';
  for (const user of users) {
    const tr = document.createElement('tr');
    tr.className = 'user-row';
    
    const logo = user.logo_url?.trim() || 'default-logo.png';
    const verifiedIcon = user.is_verified ?
      `<span class="verified"><svg viewBox="0 0 24 24"><path d="M12 0C5.372 0 0 5.373 0 12c0 6.627 5.372 12 12 12s12-5.373 12-12C24 5.373 18.628 0 12 0zm-1.2 17.4l-4.8-4.8 1.68-1.68 3.12 3.12 6.72-6.72L19.2 9l-8.4 8.4z"/></svg></span>` :
      '';
    
    const statusText = user.is_deleted ?
      `<span class="status-deleted">Deleted</span>` :
      user.is_banned ?
      `<span class="status-banned">Banned</span>` :
      `<span class="status-active">Active</span>`;
    
    const badges = [
      user.reset_requested && `<span class="badge orange">Reset Requested</span>`,
      user.ban_requested && `<span class="badge red">Ban: ${user.ban_status}</span>`,
      user.is_deleted && `<span class="badge gray">Deleted</span>`
    ].filter(Boolean).join(' ');
    
    tr.innerHTML = `
      <td>
        <div style="display:flex; align-items:center; gap:0.5rem;">
          <img src="${logo}" class="logo-thumb" />
          <span>${user.username || user.full_name} ${verifiedIcon}</span>
        </div>
      </td>
      <td>${statusText}</td>
      <td>${user.name_change_count || 0}</td>
      <td>${user.must_change_password}</td>
      <td>${user.failed_login_attempts || 0}</td>
      <td>${user.is_verified ? `<span class="verified-badge"><svg viewBox="0 0 24 24"><path d="M12 0C5.372 0 0 5.373 0 12c0 6.627 5.372 12 12 12s12-5.373 12-12C24 5.373 18.628 0 12 0zm-1.2 17.4l-4.8-4.8 1.68-1.68 3.12 3.12 6.72-6.72L19.2 9l-8.4 8.4z"/></svg></span>` : '—'}</td>
      <td>${badges}</td>
      <td>
        <button onclick="impersonateUser('${user.id}')" title="View as user (read-only)" aria-label="View as user">👤</button>
        <button onclick="viewLogs('${user.id}')">📜</button>
        <button onclick="toggleVerify('${user.id}', ${user.is_verified})">🛡</button>
        ${user.is_banned ? `<button onclick="liftBan('${user.id}')">✅</button>` : ''}
        ${user.reset_requested ? `<button onclick="approveReset('${user.id}')">🔓</button>` : ''}
        ${user.is_deleted ? `<button onclick="restoreUser('${user.id}')">♻️</button>` : ''}
      </td>
    `;
    
    table.appendChild(tr);
  }
}

window.impersonateUser = async uid => {
  const status = await aiSupport.adminStatus().catch(() => null);
  if (status?.is_admin !== true) return alert('Only a verified administrator can preview a user.');
  window.openAdminUserPreview?.(uid);
};

window.viewLogs = (uid) => {
  window.open(`/adminlog.html?filter=${uid}`, '_blank');
};

window.toggleVerify = async (uid, currentState) => {
  await supabase.from('users').update({ is_verified: !currentState }).eq('id', uid);
  await supabase.from('admin_logs').insert([{
    actor: 'superadmin',
    role: 'superadmin',
    action: currentState ? 'Unverified user' : 'Verified user',
    user_id: uid
  }]);
  alert(currentState ? 'Unverified user' : 'Verified user');
  loadUsers();
};

window.liftBan = async (uid) => {
  await supabase.from('users').update({ is_banned: false, status: 'active', name_change_count: 0 }).eq('id', uid);
  await supabase.from('admin_logs').insert([{
    actor: 'superadmin',
    role: 'superadmin',
    action: 'Lifted ban',
    user_id: uid
  }]);
  alert('✅ Ban lifted');
  loadUsers();
};

window.approveReset = async (uid) => {
  await supabase.from('users').update({ failed_login_attempts: 0, password_hash: 'temp-password' }).eq('id', uid);
  await supabase.from('password_reset_requests').update({ status: 'approved' }).eq('user_id', uid);
  await supabase.from('admin_logs').insert([{
    actor: 'superadmin',
    role: 'superadmin',
    action: 'Approved password reset',
    user_id: uid
  }]);
  alert('✅ Reset approved');
  loadUsers();
};

window.restoreUser = async (uid) => {
  if (!confirm('Restore this user and re-enable access?')) return;
  await supabase.from('users').update({ is_deleted: false, status: 'active' }).eq('id', uid);
  await supabase.from('admin_logs').insert([{
    actor: 'superadmin',
    role: 'superadmin',
    action: 'Restored deleted user',
    user_id: uid
  }]);
  alert('✅ User restored');
  loadUsers();
};

loadUsers();