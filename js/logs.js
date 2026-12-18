import { supabase } from './supabase.js';

const toast = document.getElementById('toast');
const admin = JSON.parse(localStorage.getItem('adminUser'));

// Show toast message
export function showToast(message, type = 'info') {
  if (!toast) return;
  
  toast.textContent = message;
  toast.className = `toast toast-${type}`;
  toast.style.opacity = '1';
  
  setTimeout(() => {
    toast.style.opacity = '0';
  }, 3000);
}

/**
 * Log admin action with full details
 * @param {string} actionType - Type of action performed
 * @param {object|null} oldUser - Previous user state (for diff)
 * @param {object|null} targetUser - Target user object
 */
export async function logAction(actionType, oldUser = null, targetUser = null) {
  const admin = JSON.parse(localStorage.getItem('adminUser'));
  if (!admin || !targetUser) return;
  
  try {
    // Ensure we have user details
    let username = targetUser.username;
    let fullName = targetUser.full_name;
    
    if (!username || !fullName) {
      const { data: fetched } = await supabase
        .from('users')
        .select('username, full_name')
        .eq('id', targetUser.id)
        .single();
      
      username = fetched?.username || targetUser.username || 'unknown';
      fullName = fetched?.full_name || targetUser.full_name || '';
    }
    
    // Generate changes summary
    const changes = [];
    if (oldUser) {
      if (oldUser.role !== targetUser.role)
        changes.push(`role: ${oldUser.role || 'none'} → ${targetUser.role || 'none'}`);
      if (oldUser.username !== targetUser.username)
        changes.push(`username: ${oldUser.username} → ${targetUser.username}`);
      if (oldUser.full_name !== targetUser.full_name)
        changes.push(`name: ${oldUser.full_name} → ${targetUser.full_name}`);
      if (oldUser.is_banned !== targetUser.is_banned)
        changes.push(`banned: ${oldUser.is_banned} → ${targetUser.is_banned}`);
      if (oldUser.is_verified !== targetUser.is_verified)
        changes.push(`verified: ${oldUser.is_verified} → ${targetUser.is_verified}`);
      if (oldUser.furniture !== targetUser.furniture)
        changes.push(`furniture: ${oldUser.furniture || false} → ${targetUser.furniture || false}`);
    }
    
    const summary = changes.length ? ` — ${changes.join(', ')}` : '';
    const label = fullName || username || 'User';
    
    // Insert log
    const { error } = await supabase.from('admin_logs').insert([{
      actor: admin.username || admin.full_name || 'admin',
      role: admin.role || 'admin',
      action: `${actionType} ${label}${summary}`.trim(),
      user_id: targetUser.id,
      username: username,
      full_name: fullName,
      ip_address: await getClientIP(),
      user_agent: navigator.userAgent,
      created_at: new Date().toISOString()
    }]);
    
    if (error) {
      console.error('Failed to insert log:', error);
    }
    
  } catch (error) {
    console.error('Error in logAction:', error);
  }
}

// Get client IP (optional)
async function getClientIP() {
  try {
    const response = await fetch('https://api.ipify.org?format=json');
    const data = await response.json();
    return data.ip;
  } catch (error) {
    return 'unknown';
  }
}

// Load recent admin logs
export async function loadRecentLogs() {
  const logList = document.getElementById('logList');
  const recentLogsSection = document.getElementById('recentLogs');
  const admin = JSON.parse(localStorage.getItem('adminUser'));
  
  if (!logList || !recentLogsSection) return;
  
  // Hide logs for non-superadmin
  if (admin?.role !== 'superadmin') {
    recentLogsSection.style.display = 'none';
    return;
  }
  
  recentLogsSection.style.display = 'block';
  
  try {
    const { data, error } = await supabase
      .from('admin_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    
    if (error) throw error;
    
    logList.innerHTML = '';
    
    if (!data || data.length === 0) {
      logList.innerHTML = '<li class="empty-logs">No recent activity</li>';
      return;
    }
    
    // Show last 10 logs
    for (const log of data.slice(0, 10)) {
      const li = document.createElement('li');
      const time = new Date(log.created_at).toLocaleString();
      const name = log.full_name || log.username || 'User';
      
      li.innerHTML = `
                <span class="log-time">[${time}]</span>
                <span class="log-actor">${escapeHtml(log.actor)} (${escapeHtml(log.role)})</span>
                <span class="log-action">— ${escapeHtml(log.action)}</span>
            `;
      
      if (log.user_id) {
        li.className = 'clickable-row';
        li.title = `View ${escapeHtml(name)}`;
        li.addEventListener('click', () => {
          window.location.href = `/user.html?uid=${log.user_id}`;
        });
      }
      
      logList.appendChild(li);
    }
    
    // Add view all link if more than 10 logs
    if (data.length > 10) {
      const viewAll = document.createElement('li');
      viewAll.className = 'view-all-logs';
      viewAll.innerHTML = '<a href="adminlogs.html">View all logs →</a>';
      logList.appendChild(viewAll);
    }
    
  } catch (error) {
    console.error('Failed to load logs:', error);
    logList.innerHTML = '<li class="error-logs">Failed to load logs</li>';
  }
}

// Load logs for specific user
export async function loadUserLogs(userId, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  
  try {
    const { data, error } = await supabase
      .from('admin_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    
    if (error) throw error;
    
    if (!data || data.length === 0) {
      container.innerHTML = '<p class="no-logs">No logs found for this user</p>';
      return;
    }
    
    container.innerHTML = data.map(log => `
            <div class="log-entry">
                <div class="log-header">
                    <span class="log-time">${new Date(log.created_at).toLocaleString()}</span>
                    <span class="log-actor">${escapeHtml(log.actor)} (${escapeHtml(log.role)})</span>
                </div>
                <div class="log-body">${escapeHtml(log.action)}</div>
            </div>
        `).join('');
    
  } catch (error) {
    console.error('Failed to load user logs:', error);
    container.innerHTML = '<p class="error-logs">Failed to load logs</p>';
  }
}

// Escape HTML
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}