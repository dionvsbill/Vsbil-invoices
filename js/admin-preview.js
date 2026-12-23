import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';

const currentPath = location.pathname.split('/').pop() || '';
const excluded = new Set(['adminlogin.html', 'login.html', 'signup.html']);
let authorized = false;
let authorizedRole = 'admin';

try {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (!error && user && !excluded.has(currentPath)) {
    const status = await aiSupport.adminStatus();
    authorized = status?.is_admin === true;
    authorizedRole = status?.role || 'admin';
  }
} catch (error) {
  console.warn('Admin preview controls unavailable:', error);
}

// Restore the administrator's cached profile after leaving a user preview.
if (authorized) {
  try {
    const context = JSON.parse(localStorage.getItem('adminPreviewContext') || 'null');
    if (context) {
      if (context.originalActiveUser) localStorage.setItem('activeUser', context.originalActiveUser);
      else localStorage.removeItem('activeUser');
      localStorage.removeItem('adminPreviewContext');
    }
  } catch (_) {
    localStorage.removeItem('adminPreviewContext');
  }
}

window.openAdminUserPreview = async userId => {
  if (!authorized) {
    alert('A verified administrator session is required.');
    return;
  }
  const value = String(userId || '').trim();
  if (!value) return;
  let query = supabase.from('users').select('id, username, full_name, is_deleted').eq('id', value);
  let { data: target, error } = await query.maybeSingle();
  if (!target && !error) {
    const result = await supabase.from('users')
      .select('id, username, full_name, is_deleted')
      .ilike('username', value)
      .limit(2);
    if (result.error) error = result.error;
    else if (result.data?.length === 1) target = result.data[0];
    else if (result.data?.length > 1) {
      alert('More than one account matched. Enter the exact user ID instead.');
      return;
    }
  }
  if (error || !target || target.is_deleted) {
    alert('User not found, deleted, or not accessible.');
    return;
  }
  if (!confirm('Open a read-only preview of ' + (target.full_name || target.username || target.id) + '? No invoice or account changes will be saved.')) return;
  try {
    const { data: { user: adminAuth } } = await supabase.auth.getUser();
    const { data: adminProfile } = await supabase.from('users')
      .select('username, full_name')
      .eq('auth_user_id', adminAuth?.id || '')
      .maybeSingle();
    const { error: auditError } = await supabase.from('admin_logs').insert([{
      actor: adminProfile?.username || adminProfile?.full_name || adminAuth?.email || 'admin',
      role: authorizedRole,
      action: 'Opened read-only user preview',
      user_id: target.id
    }]);
    if (auditError) console.warn('User preview opened, but audit log could not be saved:', auditError);
  } catch (auditError) {
    console.warn('User preview audit log failed:', auditError);
  }
  location.href = './user.html?admin_preview=' + encodeURIComponent(target.id);
};

if (authorized && !excluded.has(currentPath) && !document.getElementById('adminPreviewLaunch')) {
  const button = document.createElement('button');
  button.id = 'adminPreviewLaunch';
  button.type = 'button';
  button.textContent = 'View as user';
  button.title = 'Open a read-only user preview';
  button.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483000;border:0;border-radius:999px;padding:11px 16px;background:#075d8d;color:#fff;font:700 13px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(7,45,70,.25);cursor:pointer';
  button.addEventListener('click', () => {
    const value = prompt('Enter the exact user ID or username to preview:');
    if (value) window.openAdminUserPreview(value);
  });
  document.body.appendChild(button);
}
