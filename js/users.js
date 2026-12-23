import { supabase } from './supabase.js';
import './admin-preview.js';
import { logAction, showToast } from './logs.js';
import { loadCounters } from './admin.js';

export let allUsers = [];
let currentFilter = 'all';
let selectedUserIds = new Set();

// Load all users
export async function loadUsers() {
    try {
        const userTable = document.getElementById('userTable');
        if (userTable) {
            userTable.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 2rem;">Loading users...</td></tr>';
        }

        const { data, error } = await supabase
            .from('users')
            .select('id, username, full_name, email, phone, logo_url, terms, is_verified, is_banned, is_deleted, furniture, created_at, updated_at, share_approved, status')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Error loading users:', error);
            if (userTable) userTable.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:#b42318;">Could not load users: ' + escapeHtml(error.message || 'Database request failed') + '</td></tr>';
            showToast('Failed to load users: ' + (error.message || 'Database request failed'), 'error');
            return;
        }

        allUsers = data || [];
        
        // Ensure furniture column exists (for new users)
        await ensureFurnitureColumn();
        
        applyCurrentFilter();

    } catch (error) {
        console.error('Error in loadUsers:', error);
        const userTable = document.getElementById('userTable');
        if (userTable) userTable.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:#b42318;">Could not load users: ' + escapeHtml(error.message || 'Unexpected error') + '</td></tr>';
        showToast('Failed to load users: ' + (error.message || 'Unexpected error'), 'error');
    }
}

// Ensure furniture column exists in users table
async function ensureFurnitureColumn() {
    try {
        // Check if furniture column exists by trying to select it
        const { data, error } = await supabase
            .from('users')
            .select('furniture')
            .limit(1);

        // If error indicates column doesn't exist, add it
        if (error && error.message?.includes('column "furniture" does not exist')) {
            console.log('Adding furniture column to users table...');
            
            // Use RPC to add column (requires database function)
            const { error: rpcError } = await supabase.rpc('add_column_if_not_exists', {
                table_name: 'users',
                column_name: 'furniture',
                column_type: 'boolean default false'
            });

            if (rpcError) {
                // Fallback: try to update a user with furniture field to create column
                console.warn('Could not add column via RPC, will be created on first update');
            }
        }
    } catch (error) {
        console.warn('Error checking furniture column:', error);
    }
}

// Apply current filter
function applyCurrentFilter() {
    let filtered = allUsers;

    switch (currentFilter) {
        case 'verified':
            filtered = allUsers.filter(u => u.is_verified && !u.is_deleted);
            break;
        case 'banned':
            filtered = allUsers.filter(u => u.is_banned && !u.is_deleted);
            break;
        case 'deleted':
            filtered = allUsers.filter(u => u.is_deleted);
            break;
        case 'furniture':
            filtered = allUsers.filter(u => u.furniture === true && !u.is_deleted);
            break;
        case 'non_furniture':
            filtered = allUsers.filter(u => (u.furniture === false || u.furniture === null) && !u.is_deleted);
            break;
        default:
            filtered = allUsers.filter(u => !u.is_deleted);
    }

    renderUsers(filtered);
    renderOverview(filtered);
}

// Render overview stats
function renderOverview(users) {
    const totalEl = document.getElementById('totalUsers');
    const verifiedEl = document.getElementById('verifiedUsers');
    const bannedEl = document.getElementById('bannedUsers');
    const deletedEl = document.getElementById('deletedUsers');
    const furnitureEl = document.getElementById('furnitureUsers');
    const nonFurnitureEl = document.getElementById('nonFurnitureUsers');

    if (totalEl) totalEl.textContent = users.length;
    if (verifiedEl) verifiedEl.textContent = users.filter(u => u.is_verified).length;
    if (bannedEl) bannedEl.textContent = users.filter(u => u.is_banned).length;
    if (deletedEl) deletedEl.textContent = users.filter(u => u.is_deleted).length;
    if (furnitureEl) furnitureEl.textContent = users.filter(u => u.furniture === true).length;
    if (nonFurnitureEl) nonFurnitureEl.textContent = users.filter(u => (u.furniture === false || u.furniture === null)).length;
}

// Filter users by search
export function filterUsers() {
    const query = document.getElementById('searchInput')?.value.toLowerCase() || '';
    
    const filtered = allUsers.filter(u =>
        (u.full_name || '').toLowerCase().includes(query) ||
        (u.username || '').toLowerCase().includes(query) ||
        (u.email || '').toLowerCase().includes(query) ||
        (u.phone || '').toLowerCase().includes(query)
    );
    
    renderUsers(filtered);
    renderOverview(filtered);
}

// Render users table
function renderUsers(users) {
    const userTable = document.getElementById('userTable');
    const bulkActions = document.getElementById('bulkActions');
    const selectAll = document.getElementById('selectAll');
    
    if (!userTable) return;
    
    userTable.innerHTML = '';
    selectedUserIds.clear();
    
    if (bulkActions) bulkActions.style.display = 'none';
    if (selectAll) selectAll.checked = false;
    
    if (!users || users.length === 0) {
        userTable.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem;">No users found</td></tr>';
        return;
    }
    
    for (const user of users) {
        const tr = document.createElement('tr');
        tr.classList.add('user-row');
        tr.dataset.userId = user.id;
        
        const badge = user.is_verified ?
            `<span class="verified-badge" title="Verified">✓</span>` :
            '';
        
        const furnitureBadge = user.furniture === true ?
            `<span class="furniture-badge" title="Furniture Business">🪑</span>` :
            '';
        
        const logo = user.logo_url?.trim() || 'default-logo.png';
        const termsUrl = user.terms || user.terms_url;
        const terms = termsUrl ? `<a href="${escapeHtml(termsUrl)}" target="_blank" rel="noopener noreferrer" class="terms-link">📄 View Terms</a>` : '—';
        
        let status = '';
        if (user.is_deleted) {
            status = '<span class="status-badge deleted">Deleted</span>';
        } else if (user.is_banned) {
            status = '<span class="status-badge banned">Banned</span>';
        } else if (user.is_verified) {
            status = '<span class="status-badge verified">Verified</span>';
        } else {
            status = '<span class="status-badge pending">Pending</span>';
        }
        
        tr.innerHTML = `
            <td>
                <div style="display: flex; align-items: center; gap: 0.75rem;">
                    <input type="checkbox" class="selectUser" data-id="${user.id}" onchange="updateBulkActions()">
                    <img src="${logo}" class="user-avatar" onerror="this.src='default-logo.png'" />
                    <div class="user-info">
                        <span class="user-name">${escapeHtml(user.full_name || user.username)} ${badge} ${furnitureBadge}</span>
                        <span class="user-username">@${escapeHtml(user.username || 'unknown')}</span>
                    </div>
                </div>
            </td>
            <td>${status}</td>
            <td class="terms-cell">${terms}</td>
            <td>
                <div class="action-buttons">
                    ${user.is_deleted
                        ? `<button class="btn-icon restore" onclick="restoreUser('${user.id}')" title="Restore User">♻️</button>
                           <button class="btn-icon delete-permanent" onclick="permanentlyDeleteUser('${user.id}')" title="Delete Permanently">🗑️</button>`
                        : `<button class="btn-icon copy" onclick="copyUserLink('${user.id}')" title="Copy Profile Link">📎</button>
                           <button class="btn-icon preview-user" onclick="window.openAdminUserPreview?.('${user.id}')" title="View as user (read-only)">👤</button>
                           <button class="btn-icon upload" onclick="prepareUpload('${user.id}', 'logo')" title="Upload Logo">🖼️</button>
                           <button class="btn-icon upload" onclick="prepareUpload('${user.id}', 'terms')" title="Upload Terms">📄</button>
                           <button class="btn-icon edit" onclick="openEditModal('${user.id}', '${user.username}', \`${escapeHtml(user.full_name || '')}\`, '${user.phone || ''}')" title="Edit User">✏️</button>
                           <button class="btn-icon ${user.is_verified ? 'unverify' : 'verify'}" onclick="toggleVerify('${user.id}', ${!user.is_verified})" title="${user.is_verified ? 'Unverify' : 'Verify'} User">
                               ${user.is_verified ? '✓' : '✓'}
                           </button>
                           <button class="btn-icon ${user.is_banned ? 'unban' : 'ban'}" onclick="toggleBan('${user.id}', ${!user.is_banned})" title="${user.is_banned ? 'Unban' : 'Ban'} User">
                               ${user.is_banned ? '🔓' : '🔒'}
                           </button>
                           <button class="btn-icon ${user.furniture ? 'furniture-active' : 'furniture'}" onclick="toggleFurniture('${user.id}', ${!user.furniture})" title="${user.furniture ? 'Disable' : 'Enable'} Furniture Mode">
                               🪑
                           </button>
                           <button class="btn-icon delete" onclick="softDeleteUser('${user.id}')" title="Delete User">🗑️</button>`
                    }
                </div>
            </td>
        `;
        
        tr.addEventListener('click', (e) => {
            if (!e.target.closest('button') && !e.target.closest('input[type="checkbox"]') && !e.target.closest('a')) {
                viewUserPage(user.id);
            }
        });
        
        userTable.appendChild(tr);
    }
}

// Toggle furniture mode
window.toggleFurniture = async (id, status) => {
    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                furniture: status,
                updated_at: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        await logAction(status ? 'Enabled Furniture Mode' : 'Disabled Furniture Mode', null, user);
        
        showToast(`Furniture mode ${status ? 'enabled' : 'disabled'}!`, 'success');
        loadUsers();

    } catch (error) {
        console.error('Error toggling furniture:', error);
        showToast('Failed to update furniture mode', 'error');
    }
};

// Bulk toggle furniture
window.bulkToggleFurniture = async (status) => {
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

        const { data: users } = await supabase
            .from('users')
            .select('id, username, full_name')
            .in('id', ids);

        for (const user of users || []) {
            await logAction(`Bulk ${status ? 'Enabled' : 'Disabled'} Furniture Mode`, null, user);
        }

        showToast(`Furniture mode ${status ? 'enabled' : 'disabled'} for ${ids.length} user(s)`, 'success');
        loadUsers();

    } catch (error) {
        console.error('Bulk furniture error:', error);
        showToast('Failed to update furniture mode', 'error');
    }
};

// Toggle verification
window.toggleVerify = async (id, status) => {
    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_verified: status,
                updated_at: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        await logAction(status ? 'Verified' : 'Unverified', null, user);
        showToast(`Verification updated!`, 'success');
        loadUsers();

    } catch (error) {
        console.error('Error toggling verify:', error);
        showToast('Failed to update verification', 'error');
    }
};

// Toggle ban
window.toggleBan = async (id, status) => {
    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_banned: status,
                updated_at: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        await logAction(status ? 'Banned' : 'Unbanned', null, user);
        showToast(`Ban status updated!`, 'success');
        loadUsers();

    } catch (error) {
        console.error('Error toggling ban:', error);
        showToast('Failed to update ban status', 'error');
    }
};

// Soft delete user
window.softDeleteUser = async (id) => {
    if (!confirm('Are you sure you want to delete this user? They can be restored later.')) return;

    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_deleted: true,
                deleted_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        await logAction('Soft deleted', null, user);
        showToast('User moved to trash', 'success');
        loadUsers();

    } catch (error) {
        console.error('Error soft deleting user:', error);
        showToast('Failed to delete user', 'error');
    }
};

// Restore user
window.restoreUser = async (id) => {
    try {
        const { error } = await supabase
            .from('users')
            .update({ 
                is_deleted: false,
                deleted_at: null,
                updated_at: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        await logAction('Restored', null, user);
        showToast('User restored', 'success');
        loadUsers();

    } catch (error) {
        console.error('Error restoring user:', error);
        showToast('Failed to restore user', 'error');
    }
};

// Permanently delete user
window.permanentlyDeleteUser = async (id) => {
    if (!confirm('⚠️ PERMANENTLY DELETE this user? This CANNOT be undone and will remove all associated data.')) return;

    try {
        const { data: user } = await supabase
            .from('users')
            .select('id, username, full_name')
            .eq('id', id)
            .single();

        // Delete from auth if has auth_user_id
        if (user?.auth_user_id) {
            try {
                await supabase.auth.admin.deleteUser(user.auth_user_id);
            } catch (authError) {
                console.warn('Could not delete from auth:', authError);
            }
        }

        // Delete from database
        const { error } = await supabase
            .from('users')
            .delete()
            .eq('id', id);

        if (error) throw error;

        await logAction('Permanently deleted', null, user);
        showToast('✅ User permanently deleted', 'success');
        loadUsers();

    } catch (error) {
        console.error('Error permanently deleting user:', error);
        showToast('❌ Failed to delete user permanently', 'error');
    }
};

// Copy user profile link
window.copyUserLink = (uid) => {
    const url = `${window.location.origin}/user.html?uid=${uid}`;
    navigator.clipboard.writeText(url)
        .then(() => showToast('Link copied to clipboard!', 'success'))
        .catch(() => {
            // Fallback
            const textarea = document.createElement('textarea');
            textarea.value = url;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            showToast('Link copied to clipboard!', 'success');
        });
};

// View user page
window.viewUserPage = async (uid) => {
    try {
        const { data: user } = await supabase
            .from('users')
            .select('id, is_deleted')
            .eq('id', uid)
            .single();

        if (!user || user.is_deleted) {
            alert('User not found or deleted');
            return;
        }

        window.open(`/user.html?uid=${uid}`, '_blank');

    } catch (error) {
        console.error('Error viewing user:', error);
        alert('Could not load user page');
    }
};

// Prepare upload (logo or terms)
window.prepareUpload = (userId, type) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = type === 'logo' ? 'image/*' : '.pdf,.doc,.docx,.txt';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
            document.body.removeChild(input);
            return;
        }

        // Validate file
        if (type === 'logo' && file.size > 5 * 1024 * 1024) {
            showToast('Image must be less than 5MB', 'error');
            document.body.removeChild(input);
            return;
        }

        if (type === 'terms' && file.size > 10 * 1024 * 1024) {
            showToast('File must be less than 10MB', 'error');
            document.body.removeChild(input);
            return;
        }

        try {
            const ext = file.name.split('.').pop();
            const path = `user-${userId}/${type}-${Date.now()}.${ext}`;

            const { error: uploadErr } = await supabase.storage
                .from('media')
                .upload(path, file, { upsert: true });

            if (uploadErr) throw uploadErr;

            const { data: urlData } = supabase.storage
                .from('media')
                .getPublicUrl(path);
            
            const publicUrl = urlData?.publicUrl;
            if (!publicUrl) throw new Error('Failed to get public URL');

            const field = type === 'logo' ? { logo_url: publicUrl } : { terms_url: publicUrl };
            
            const { error: updateError } = await supabase
                .from('users')
                .update({ 
                    ...field, 
                    updated_at: new Date().toISOString() 
                })
                .eq('id', userId);

            if (updateError) throw updateError;

            const { data: userMeta } = await supabase
                .from('users')
                .select('id, username, full_name')
                .eq('id', userId)
                .single();

            await logAction(`Uploaded ${type}`, null, userMeta);
            showToast(`${type === 'logo' ? 'Logo' : 'Terms'} updated successfully!`, 'success');
            loadUsers();

        } catch (error) {
            console.error('Upload error:', error);
            showToast('Upload failed: ' + error.message, 'error');
        }

        document.body.removeChild(input);
    });

    input.click();
};

// Update bulk actions visibility
window.updateBulkActions = () => {
    const checkboxes = document.querySelectorAll('.selectUser:checked');
    const bulkActions = document.getElementById('bulkActions');
    const selectedCount = document.getElementById('selectedCount');
    const selectAll = document.getElementById('selectAll');

    if (!bulkActions || !selectedCount) return;

    if (checkboxes.length > 0) {
        bulkActions.style.display = 'flex';
        selectedCount.textContent = `${checkboxes.length} user(s) selected`;
    } else {
        bulkActions.style.display = 'none';
    }

    if (selectAll) {
        const allCheckboxes = document.querySelectorAll('.selectUser');
        selectAll.checked = allCheckboxes.length > 0 && checkboxes.length === allCheckboxes.length;
        selectAll.indeterminate = checkboxes.length > 0 && checkboxes.length < allCheckboxes.length;
    }
};

// Select all users
window.selectAllUsers = () => {
    const selectAll = document.getElementById('selectAll');
    const checkboxes = document.querySelectorAll('.selectUser');
    
    checkboxes.forEach(cb => {
        cb.checked = selectAll.checked;
    });
    
    updateBulkActions();
};

// Escape HTML for security
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Filter event listeners
document.addEventListener('DOMContentLoaded', () => {
    // Filter buttons
    document.getElementById('filterTotal')?.addEventListener('click', () => {
        currentFilter = 'all';
        applyCurrentFilter();
        highlightActiveFilter('filterTotal');
    });

    document.getElementById('filterVerified')?.addEventListener('click', () => {
        currentFilter = 'verified';
        applyCurrentFilter();
        highlightActiveFilter('filterVerified');
    });

    document.getElementById('filterBanned')?.addEventListener('click', () => {
        currentFilter = 'banned';
        applyCurrentFilter();
        highlightActiveFilter('filterBanned');
    });

    document.getElementById('filterDeleted')?.addEventListener('click', () => {
        currentFilter = 'deleted';
        applyCurrentFilter();
        highlightActiveFilter('filterDeleted');
    });

    document.getElementById('filterFurniture')?.addEventListener('click', () => {
        currentFilter = 'furniture';
        applyCurrentFilter();
        highlightActiveFilter('filterFurniture');
    });

    document.getElementById('filterNonFurniture')?.addEventListener('click', () => {
        currentFilter = 'non_furniture';
        applyCurrentFilter();
        highlightActiveFilter('filterNonFurniture');
    });

    // Select all checkbox
    document.getElementById('selectAll')?.addEventListener('change', selectAllUsers);
});

// Highlight active filter
function highlightActiveFilter(activeId) {
    document.querySelectorAll('.filter-card').forEach(card => {
        card.classList.remove('active');
    });
    document.getElementById(activeId)?.classList.add('active');
}