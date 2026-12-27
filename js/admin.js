import './branding.js';
import { loadUsers, filterUsers, allUsers } from './users.js';
import './bulk.js';
import './modals.js';
import './realtime.js';
import { loadRecentLogs } from './logs.js';
import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';

// Initialize admin panel
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Verify the shared Supabase login and server-managed administrator role.
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.user) {
            window.location.href = 'login.html?redirect=admin.html';
            return;
        }
        const status = await aiSupport.adminStatus();
        if (status?.is_admin !== true) {
            localStorage.removeItem('adminUser');
            window.location.href = 'user.html';
            return;
        }
        const { data: profile, error: profileError } = await supabase
            .from('users')
            .select('id, auth_user_id, username, full_name, email, logo_url')
            .eq('auth_user_id', session.user.id)
            .maybeSingle();
        if (profileError || !profile) throw new Error('Administrator profile could not be loaded.');
        const admin = {
            ...profile,
            role: status.role || 'admin',
            username: profile.username || profile.email || session.user.email
        };
        localStorage.setItem('adminUser', JSON.stringify(admin));

        // Load admin branding
        await loadAdminBranding();

        // Initialize UI components
        initializeUI();

        // Load data
        // Load the user-management workspace first. A failure in counters/logs must
        // never prevent the main user table from rendering.
        const userLoad = loadUsers();
        const secondaryLoads = await Promise.allSettled([
            loadRecentLogs?.(),
            loadCounters()
        ]);
        await userLoad;
        secondaryLoads.forEach((result, index) => {
            if (result.status === 'rejected') {
                console.error('Admin secondary panel failed to load:', index, result.reason);
            }
        });

        // Setup realtime subscriptions
        setupRealtimeSubscriptions();

    } catch (error) {
        console.error('Admin initialization error:', error);
        showToast('Failed to initialize admin panel');
    }
});

// Load admin branding from config
async function loadAdminBranding() {
    try {
        const admin = JSON.parse(localStorage.getItem('adminUser'));
        
        const { data, error } = await supabase
            .from('admin_config')
            .select('*')
            .in('key', ['admin_logo', 'admin_name']);

        if (error) throw error;

        const config = Object.fromEntries(data.map(i => [i.key, i.value]));
        
        // Update favicon
        const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
        favicon.rel = 'icon';
        favicon.id = 'dynamicFavicon';
        favicon.href = config.admin_logo?.trim() || admin?.logo_url?.trim() || 'default-logo.png';
        document.head.appendChild(favicon);

        // Update title
        document.title = `${config.admin_name || 'Vsbil'} Admin Dashboard`;

        // Update meta theme color
        let themeColor = document.querySelector('meta[name="theme-color"]');
        if (!themeColor) {
            themeColor = document.createElement('meta');
            themeColor.name = 'theme-color';
            document.head.appendChild(themeColor);
        }
        themeColor.content = '#0086ca';

    } catch (error) {
        console.error('Failed to load admin branding:', error);
    }
}

// Initialize UI components
function initializeUI() {
    const sidebar = document.getElementById('sidebar');
    const mainContent = document.getElementById('mainContent');
    const toggleBtn = document.getElementById('toggleSidebar');
    const darkToggle = document.getElementById('toggleDarkMode');
    const searchInput = document.getElementById('searchInput');
    const year = document.getElementById('year');
    const notificationBtn = document.getElementById('openMessagesBtn');
    const notificationPanel = document.getElementById('notificationPanel');

    // Keep desktop collapse and mobile slide-in state in sync.
    const savedState = localStorage.getItem('sidebarState');
    setSidebarOpen(savedState === 'open', false);
    toggleBtn?.addEventListener('click', () => {
        const mobile = window.matchMedia('(max-width: 768px)').matches;
        const isOpen = mobile
            ? sidebar?.classList.contains('open')
            : !sidebar?.classList.contains('collapsed');
        setSidebarOpen(!isOpen);
    });

    // Dark mode
    if (localStorage.getItem('darkMode') === 'on') {
        document.body.classList.add('dark');
    }

    darkToggle?.addEventListener('click', () => {
        document.body.classList.toggle('dark');
        localStorage.setItem('darkMode', document.body.classList.contains('dark') ? 'on' : 'off');
    });

    // Search
    searchInput?.addEventListener('input', filterUsers);

    // Footer year
    if (year) year.textContent = new Date().getFullYear();

    // Notification panel
    notificationBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        notificationPanel?.classList.toggle('hidden');
        loadNotifications();
    });

    // Close notification panel when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#openMessagesBtn') && !e.target.closest('#notificationPanel')) {
            notificationPanel?.classList.add('hidden');
        }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        // Ctrl + / to focus search
        if (e.ctrlKey && e.key === '/') {
            e.preventDefault();
            searchInput?.focus();
        }
        
        // Ctrl + D for dark mode toggle
        if (e.ctrlKey && e.key === 'd') {
            e.preventDefault();
            darkToggle?.click();
        }
        
        // Escape to close modals
        if (e.key === 'Escape') {
            closeAllModals();
            notificationPanel?.classList.add('hidden');
        }
    });

    // Add active class to current nav item
    const currentPath = window.location.pathname.split('/').pop() || 'admin.html';
    document.querySelectorAll(`#sidebar a`).forEach(link => {
        const href = link.getAttribute('href');
        if (href === currentPath) {
            link.classList.add('active');
        }
    });
}

// Load counters for badges
async function loadCounters() {
    try {
        // Ban lift requests
        const { count: banCount } = await supabase
            .from('ban_lift_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending');

        const banCounter = document.getElementById('pending-requests-counter');
        if (banCounter) {
            banCounter.textContent = banCount || 0;
            banCounter.style.display = banCount > 0 ? 'inline-block' : 'none';
        }

        // Password reset requests
        const { count: resetCount } = await supabase
            .from('password_reset_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending');

        const resetCounter = document.getElementById('pending-reset-requests-counter');
        if (resetCounter) {
            resetCounter.textContent = resetCount || 0;
            resetCounter.style.display = resetCount > 0 ? 'inline-block' : 'none';
        }

        const admin = JSON.parse(localStorage.getItem('adminUser') || 'null');
        // The live support inbox is stored in support_tickets; support_requests was never a table.
        const { count: supportCount, error: supportError } = await supabase
            .from('support_tickets')
            .select('id', { count: 'exact', head: true })
            .in('status', ['open', 'pending', 'in_progress', 'waiting_admin']);
        if (supportError) throw supportError;

        const { count: unreadCount, error: unreadError } = await supabase
            .from('user_admin_chat')
            .select('id', { count: 'exact', head: true })
            .eq('receiver_id', admin?.id || '00000000-0000-0000-0000-000000000000')
            .eq('is_read', false);
        if (unreadError) throw unreadError;

        const totalPending = document.getElementById('total-pending-requests-count');
        if (totalPending) {
            totalPending.textContent = (banCount || 0) + (resetCount || 0) + (supportCount || 0) + (unreadCount || 0);
        }

        const adminUnread = document.getElementById('adminUnreadBadge');
        if (adminUnread) {
            adminUnread.textContent = unreadCount || 0;
            adminUnread.style.display = unreadCount > 0 ? 'inline-block' : 'none';
        }

        // Index unread badge
        const indexUnread = document.getElementById('indexUnreadBadge');
        if (indexUnread) {
            indexUnread.textContent = unreadCount || 0;
            indexUnread.style.display = unreadCount > 0 ? 'inline-block' : 'none';
        }

    } catch (error) {
        console.error('Failed to load counters:', error);
    }
}

// Load unread user-to-admin messages for the notification dropdown.
// The previous code queried admin_notifications, a table that does not exist.
async function loadNotifications() {
    const notificationList = document.getElementById('notificationList');
    if (!notificationList) return;
    const admin = JSON.parse(localStorage.getItem('adminUser') || 'null');
    if (!admin?.id) {
        notificationList.innerHTML = '<li style="padding:1rem;text-align:center;color:#dc3545;">Admin session not found. Please sign in again.</li>';
        return;
    }

    notificationList.innerHTML = '<li style="padding:1rem;text-align:center;color:#666;">Loading messages…</li>';
    try {
        const { data: notifications, error } = await supabase
            .from('user_admin_chat')
            .select('id, sender_id, message, created_at, timestamp, is_read')
            .eq('receiver_id', admin.id)
            .eq('is_read', false)
            .order('created_at', { ascending: false })
            .limit(10);
        if (error) throw error;

        if (!notifications?.length) {
            notificationList.innerHTML = '<li style="padding:1rem;text-align:center;color:#666;">You’re all caught up. No unread messages.</li>';
            return;
        }

        notificationList.innerHTML = notifications.map(notif => {
            const sender = String(notif.sender_id || 'user').slice(0, 8);
            const createdAt = notif.created_at || notif.timestamp;
            return `
                <li class="notification-item unread" data-id="${escapeHtml(notif.id)}">
                    <div class="notification-content" role="button" tabindex="0" onclick="markNotificationRead('${escapeHtml(notif.id)}')">
                        <strong>New message from user ${escapeHtml(sender)}</strong>
                        <p>${escapeHtml(notif.message || 'You received a new message.')}</p>
                        <small>${createdAt ? new Date(createdAt).toLocaleString() : 'Just now'}</small>
                    </div>
                </li>`;
        }).join('');
    } catch (error) {
        console.error('Failed to load admin notifications:', error);
        notificationList.innerHTML = '<li style="padding:1rem;text-align:center;color:#dc3545;">Could not load messages. Check your admin session and connection.</li>';
    }
}

// Setup realtime subscriptions
function setupRealtimeSubscriptions() {
    // Listen for user changes
    supabase
        .channel('admin-users-changes')
        .on('postgres_changes', 
            { event: '*', schema: 'public', table: 'users' }, 
            () => {
                loadUsers();
                loadCounters();
            }
        )
        .subscribe();

    // Listen for ban lift requests
    supabase
        .channel('admin-ban-lift-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'ban_lift_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Listen for password reset requests
    supabase
        .channel('admin-reset-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'password_reset_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Listen to the live tables used by the current support and chat modules.
    supabase
        .channel('admin-support-ticket-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'support_tickets' },
            () => loadCounters()
        )
        .subscribe();

    supabase
        .channel('admin-user-chat-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'user_admin_chat' },
            () => loadCounters()
        )
        .subscribe();
}

// Mark an unread admin chat message as read.
window.markNotificationRead = async (id) => {
    try {
        const { error } = await supabase
            .from('user_admin_chat')
            .update({ is_read: true })
            .eq('id', id);
        if (error) throw error;
        const item = document.querySelector(`.notification-item[data-id="${id}"]`);
        item?.remove();
        if (!document.querySelector('#notificationList .notification-item')) {
            document.getElementById('notificationList').innerHTML = '<li style="padding:1rem;text-align:center;color:#666;">You’re all caught up. No unread messages.</li>';
        }
        await loadCounters();
    } catch (error) {
        console.error('Failed to mark message as read:', error);
        showToast('Could not mark message as read', 'error');
    }
};

window.markAllNotificationsRead = async () => {
    const admin = JSON.parse(localStorage.getItem('adminUser') || 'null');
    if (!admin?.id) return;
    try {
        const { error } = await supabase
            .from('user_admin_chat')
            .update({ is_read: true })
            .eq('receiver_id', admin.id)
            .eq('is_read', false);
        if (error) throw error;
        await Promise.all([loadNotifications(), loadCounters()]);
    } catch (error) {
        console.error('Failed to mark all messages as read:', error);
        showToast('Could not mark messages as read', 'error');
    }
};

// Close all modals
function closeAllModals() {
    document.querySelectorAll('.modal-overlay, #adminNameModal, #modal').forEach(modal => {
        if (modal) modal.style.display = 'none';
    });
}

// Show toast message
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.textContent = message;
    toast.className = `toast toast-${type}`;
    toast.style.opacity = '1';
    
    setTimeout(() => {
        toast.style.opacity = '0';
    }, 3000);
}

// Export for use in other modules
export { showToast, closeAllModals, loadCounters };

// One sidebar state controller for desktop and mobile layouts.
function setSidebarOpen(open, persist = true) {
    const sidebar = document.getElementById('sidebar');
    const mainContent = document.getElementById('mainContent');
    if (!sidebar) return;
    sidebar.classList.toggle('collapsed', !open);
    sidebar.classList.toggle('open', open);
    mainContent?.classList.toggle('full', !open);
    if (persist) localStorage.setItem('sidebarState', open ? 'open' : 'closed');
}

window.openMenu = () => setSidebarOpen(true);
window.closeMenu = () => setSidebarOpen(false);

// Escape HTML
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}