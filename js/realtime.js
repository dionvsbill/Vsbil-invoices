import { supabase } from './supabase.js';
import { loadUsers } from './users.js';
import { loadCounters } from './admin.js';

// Setup all realtime subscriptions
export function setupRealtimeSubscriptions() {
    // Users table changes
    supabase.channel('users-changes')
        .on('postgres_changes', 
            { event: '*', schema: 'public', table: 'users' }, 
            () => {
                loadUsers();
                loadCounters();
            }
        )
        .subscribe();

    // Admin logs changes
    supabase.channel('admin-logs-changes')
        .on('postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'admin_logs' },
            (payload) => {
                handleNewLog(payload.new);
            }
        )
        .subscribe();

    // Ban lift requests
    supabase.channel('ban-lift-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'ban_lift_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Password reset requests
    supabase.channel('reset-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'password_reset_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Support requests
    supabase.channel('support-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'support_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Admin messages
    supabase.channel('admin-messages-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'admin_messages' },
            () => loadCounters()
        )
        .subscribe();

    // Notifications
    supabase.channel('notifications-changes')
        .on('postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'admin_notifications' },
            (payload) => {
                showNotificationToast(payload.new);
                updateNotificationBadge();
            }
        )
        .subscribe();
}

// Handle new log entry
function handleNewLog(log) {
    const recentLogsList = document.getElementById('logList');
    if (!recentLogsList) return;

    // Only update if it's the recent logs section
    if (recentLogsList.children.length >= 5) {
        recentLogsList.removeChild(recentLogsList.lastChild);
    }

    const li = document.createElement('li');
    const time = new Date(log.created_at).toLocaleString();
    const name = log.full_name || log.username || 'User';

    li.textContent = `[${time}] ${log.actor} (${log.role}) — ${log.action}`;

    if (log.user_id) {
        li.className = 'clickable-row';
        li.title = `View ${name}`;
        li.addEventListener('click', () => {
            window.location.href = `/user.html?uid=${log.user_id}`;
        });
    }

    recentLogsList.insertBefore(li, recentLogsList.firstChild);
}

// Show notification toast for realtime notifications
function showNotificationToast(notification) {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.innerHTML = `
        <div class="notification-toast">
            <strong>${escapeHtml(notification.title)}</strong>
            <p>${escapeHtml(notification.message)}</p>
        </div>
    `;
    toast.className = 'toast toast-info';
    toast.style.opacity = '1';

    setTimeout(() => {
        toast.style.opacity = '0';
    }, 5000);
}

// Update notification badge
function updateNotificationBadge() {
    loadCounters();
}

// Escape HTML
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}