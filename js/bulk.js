import { supabase } from './supabase.js';
import { logAction, showToast } from './logs.js';
import { loadUsers, allUsers } from './users.js';

// Fetch user metadata for logging
async function fetchUserMeta(ids) {
    try {
        const { data } = await supabase
            .from('users')
            .select('id, username, full_name')
            .in('id', ids);
        return data || [];
    } catch (error) {
        console.error('Error fetching user metadata:', error);
        return [];
    }
}

// Bulk verify
window.bulkVerify = async (status) => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    if (!confirm(`${status ? 'Verify' : 'Unverify'} ${ids.length} selected user(s)?`)) {
        return;
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_verified: status,
                updated_at: new Date().toISOString()
            })
            .in('id', ids);

        if (error) throw error;

        const users = await fetchUserMeta(ids);
        for (const user of users) {
            await logAction(status ? 'Verified' : 'Unverified', null, user);
        }

        showToast(`Verification updated for ${users.length} user(s)`, 'success');
        loadUsers();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk verify error:', error);
        showToast('Failed to update verification', 'error');
    }
};

// Bulk ban
window.bulkBan = async (status) => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    if (!confirm(`${status ? 'Ban' : 'Unban'} ${ids.length} selected user(s)?`)) {
        return;
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_banned: status,
                updated_at: new Date().toISOString()
            })
            .in('id', ids);

        if (error) throw error;

        const users = await fetchUserMeta(ids);
        for (const user of users) {
            await logAction(status ? 'Banned' : 'Unbanned', null, user);
        }

        showToast(`Ban status updated for ${users.length} user(s)`, 'success');
        loadUsers();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk ban error:', error);
        showToast('Failed to update ban status', 'error');
    }
};

// Bulk delete (soft)
window.bulkDelete = async () => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    if (!confirm(`Move ${ids.length} selected user(s) to trash? They can be restored later.`)) {
        return;
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_deleted: true,
                deleted_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .in('id', ids);

        if (error) throw error;

        const users = await fetchUserMeta(ids);
        for (const user of users) {
            await logAction('Soft deleted (bulk)', null, user);
        }

        showToast(`Moved ${users.length} user(s) to trash`, 'success');
        loadUsers();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk delete error:', error);
        showToast('Failed to delete users', 'error');
    }
};

// Bulk restore
window.bulkRestore = async () => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    if (!confirm(`Restore ${ids.length} selected user(s) from trash?`)) {
        return;
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_deleted: false,
                deleted_at: null,
                updated_at: new Date().toISOString()
            })
            .in('id', ids);

        if (error) throw error;

        const users = await fetchUserMeta(ids);
        for (const user of users) {
            await logAction('Restored (bulk)', null, user);
        }

        showToast(`Restored ${users.length} user(s)`, 'success');
        loadUsers();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk restore error:', error);
        showToast('Failed to restore users', 'error');
    }
};

// Bulk furniture toggle
window.bulkFurniture = async (status) => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    if (!confirm(`${status ? 'Enable' : 'Disable'} furniture mode for ${ids.length} selected user(s)?`)) {
        return;
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                furniture: status,
                updated_at: new Date().toISOString()
            })
            .in('id', ids);

        if (error) throw error;

        const users = await fetchUserMeta(ids);
        for (const user of users) {
            await logAction(`Bulk ${status ? 'Enabled' : 'Disabled'} Furniture Mode`, null, user);
        }

        showToast(`Furniture mode ${status ? 'enabled' : 'disabled'} for ${users.length} user(s)`, 'success');
        loadUsers();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk furniture error:', error);
        showToast('Failed to update furniture mode', 'error');
    }
};

// Bulk export selected users
window.bulkExport = async () => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    try {
        const selectedUsers = allUsers.filter(u => ids.includes(u.id));
        
        const exportData = selectedUsers.map(u => ({
            id: u.id,
            username: u.username,
            full_name: u.full_name,
            email: u.email,
            phone: u.phone,
            is_verified: u.is_verified,
            is_banned: u.is_banned,
            furniture: u.furniture,
            created_at: u.created_at,
            last_login: u.last_login
        }));

        const dataStr = JSON.stringify(exportData, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `users-export-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        URL.revokeObjectURL(url);

        showToast(`Exported ${exportData.length} user(s)`, 'success');

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk export error:', error);
        showToast('Failed to export users', 'error');
    }
};

// Bulk action: send notification
window.bulkNotify = () => {
    const ids = [...document.querySelectorAll('.selectUser:checked')].map(cb => cb.dataset.id);
    if (!ids.length) {
        showToast('No users selected', 'warning');
        return;
    }

    // Show notification modal
    showNotificationModal(ids);
};

// Show notification modal for bulk messaging
function showNotificationModal(userIds) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'bulkNotificationModal';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 500px;">
            <div class="modal-header">
                <h3>Send Notification to ${userIds.length} User(s)</h3>
                <button class="modal-close" onclick="document.getElementById('bulkNotificationModal').remove()">×</button>
            </div>
            <div class="modal-body">
                <div class="form-group">
                    <label for="notificationTitle">Title</label>
                    <input type="text" id="notificationTitle" class="form-control" placeholder="Notification title" required>
                </div>
                <div class="form-group">
                    <label for="notificationMessage">Message</label>
                    <textarea id="notificationMessage" class="form-control" rows="4" placeholder="Enter your message..." required></textarea>
                </div>
                <div class="form-group">
                    <label>
                        <input type="checkbox" id="notificationEmail" checked> Send as email
                    </label>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="document.getElementById('bulkNotificationModal').remove()">Cancel</button>
                <button class="btn-primary" onclick="sendBulkNotification(${JSON.stringify(userIds)})">Send Notification</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

// Send bulk notification
window.sendBulkNotification = async (userIds) => {
    const title = document.getElementById('notificationTitle')?.value.trim();
    const message = document.getElementById('notificationMessage')?.value.trim();
    const sendEmail = document.getElementById('notificationEmail')?.checked;

    if (!title || !message) {
        showToast('Title and message are required', 'error');
        return;
    }

    const btn = document.querySelector('#bulkNotificationModal .btn-primary');
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending...';

    try {
        // Create notifications in database
        const notifications = userIds.map(userId => ({
            user_id: userId,
            title,
            message,
            type: 'admin_bulk',
            read: false,
            created_at: new Date().toISOString()
        }));

        const { error } = await supabase
            .from('user_notifications')
            .insert(notifications);

        if (error) throw error;

        // If email enabled, could trigger email sending here

        showToast(`Notification sent to ${userIds.length} user(s)`, 'success');

        // Log action
        const admin = JSON.parse(localStorage.getItem('adminUser'));
        await logAction(`Sent bulk notification: ${title}`, null, {
            id: 'bulk',
            username: admin?.username || 'admin',
            full_name: admin?.full_name || 'Admin'
        });

        // Close modal
        document.getElementById('bulkNotificationModal')?.remove();

        // Hide bulk actions
        document.getElementById('bulkActions').style.display = 'none';

    } catch (error) {
        console.error('Bulk notification error:', error);
        showToast('Failed to send notifications', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = originalText;
    }
};

// Clear selection
window.clearSelection = () => {
    document.querySelectorAll('.selectUser').forEach(cb => {
        cb.checked = false;
    });
    document.getElementById('bulkActions').style.display = 'none';
    document.getElementById('selectAll').checked = false;
};