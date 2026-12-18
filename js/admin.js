import './branding.js';
import { loadUsers, filterUsers, allUsers } from './users.js';
import './bulk.js';
import './modals.js';
import './realtime.js';
import { loadRecentLogs } from './logs.js';
import { supabase } from './supabase.js';

// Initialize admin panel
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Check admin authentication
        const admin = JSON.parse(localStorage.getItem('adminUser'));
        if (!admin) {
            window.location.href = 'adminlogin.html';
            return;
        }

        // Load admin branding
        await loadAdminBranding();

        // Initialize UI components
        initializeUI();

        // Load data
        await Promise.all([
            loadUsers(),
            loadRecentLogs?.(),
            loadCounters()
        ]);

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

    // Load sidebar state
    const savedState = localStorage.getItem('sidebarState');
    if (savedState === 'open') {
        sidebar?.classList.remove('collapsed');
        mainContent?.classList.remove('full');
    } else {
        sidebar?.classList.add('collapsed');
        mainContent?.classList.add('full');
    }

    // Sidebar toggle
    toggleBtn?.addEventListener('click', () => {
        sidebar?.classList.toggle('collapsed');
        mainContent?.classList.toggle('full');
        const isOpen = !sidebar?.classList.contains('collapsed');
        localStorage.setItem('sidebarState', isOpen ? 'open' : 'closed');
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

        // Support requests
        const { count: supportCount } = await supabase
            .from('support_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending');

        const totalPending = document.getElementById('total-pending-requests-count');
        if (totalPending) {
            totalPending.textContent = (banCount || 0) + (resetCount || 0) + (supportCount || 0);
        }

        // Admin unread messages
        const { count: unreadCount } = await supabase
            .from('admin_messages')
            .select('*', { count: 'exact', head: true })
            .eq('read', false);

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

// Load notifications
async function loadNotifications() {
    const notificationList = document.getElementById('notificationList');
    if (!notificationList) return;

    try {
        const { data: notifications, error } = await supabase
            .from('admin_notifications')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(10);

        if (error) throw error;

        if (!notifications?.length) {
            notificationList.innerHTML = '<li style="padding: 1rem; text-align: center; color: #666;">No new notifications</li>';
            return;
        }

        notificationList.innerHTML = notifications.map(notif => `
            <li class="notification-item ${notif.read ? 'read' : 'unread'}" data-id="${notif.id}">
                <div class="notification-content" onclick="markNotificationRead('${notif.id}')">
                    <strong>${escapeHtml(notif.title)}</strong>
                    <p>${escapeHtml(notif.message)}</p>
                    <small>${new Date(notif.created_at).toLocaleString()}</small>
                </div>
            </li>
        `).join('');

    } catch (error) {
        console.error('Failed to load notifications:', error);
        notificationList.innerHTML = '<li style="padding: 1rem; text-align: center; color: #dc3545;">Failed to load notifications</li>';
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

    // Listen for support requests
    supabase
        .channel('admin-support-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'support_requests' },
            () => loadCounters()
        )
        .subscribe();

    // Listen for admin messages
    supabase
        .channel('admin-messages-changes')
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'admin_messages' },
            () => loadCounters()
        )
        .subscribe();
}

// Mark notification as read
window.markNotificationRead = async (id) => {
    try {
        await supabase
            .from('admin_notifications')
            .update({ read: true })
            .eq('id', id);

        const item = document.querySelector(`.notification-item[data-id="${id}"]`);
        if (item) {
            item.classList.remove('unread');
            item.classList.add('read');
        }

        await loadCounters();

    } catch (error) {
        console.error('Failed to mark notification as read:', error);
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

// Menu functions
window.openMenu = () => {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
        sidebar.classList.remove('collapsed');
        document.getElementById('mainContent')?.classList.remove('full');
        localStorage.setItem('sidebarState', 'open');
    }
};

window.closeMenu = () => {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
        sidebar.classList.add('collapsed');
        document.getElementById('mainContent')?.classList.add('full');
        localStorage.setItem('sidebarState', 'closed');
    }
};

// Escape HTML
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}