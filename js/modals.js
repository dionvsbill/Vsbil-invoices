import { supabase } from './supabase.js';
import { logAction, showToast } from './logs.js';
import { loadUsers } from './users.js';

let editingUserId = null;

// Open add user modal
window.openAddUserModal = () => {
  editingUserId = null;
  document.getElementById('modalTitle').textContent = 'Add New User';
  document.getElementById('modalUsername').value = '';
  document.getElementById('modalFullName').value = '';
  document.getElementById('modalEmail').value = '';
  document.getElementById('modalPhone').value = '';
  document.getElementById('modalPassword').value = '';
  document.getElementById('modalFurniture').checked = false;
  document.getElementById('modalPassword').style.display = 'block';
  document.getElementById('modalPhone').style.display = 'block';
  document.getElementById('modalEmail').style.display = 'block';
  document.getElementById('modalFurniture').style.display = 'block';
  document.getElementById('modal').style.display = 'flex';
};

// Open edit user modal
window.openEditModal = (id, username, fullName, phone = '', email = '') => {
  editingUserId = id;
  document.getElementById('modalTitle').textContent = 'Edit User';
  document.getElementById('modalUsername').value = username;
  document.getElementById('modalFullName').value = fullName;
  document.getElementById('modalPhone').value = phone || '';
  document.getElementById('modalEmail').value = email || '';
  document.getElementById('modalPassword').style.display = 'none';
  document.getElementById('modalPhone').style.display = 'block';
  document.getElementById('modalEmail').style.display = 'block';
  document.getElementById('modalFurniture').style.display = 'block';
  
  // Load user's current furniture status
  loadUserFurnitureStatus(id);
  
  document.getElementById('modal').style.display = 'flex';
};

// Load user's furniture status for editing
async function loadUserFurnitureStatus(userId) {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('furniture')
      .eq('id', userId)
      .single();
    
    if (!error && data) {
      document.getElementById('modalFurniture').checked = data.furniture === true;
    }
  } catch (error) {
    console.warn('Could not load furniture status:', error);
  }
}

// Close modal
window.closeModal = () => {
  document.getElementById('modal').style.display = 'none';
  editingUserId = null;
};

// Submit modal (add/edit user)
window.submitModal = async () => {
  const rawUsername = document.getElementById('modalUsername').value.trim();
  const normalizedUsername = rawUsername.toLowerCase().replace(/\s+/g, '_');
  const full_name = document.getElementById('modalFullName').value.trim();
  const phone = document.getElementById('modalPhone').value.trim();
  const email = document.getElementById('modalEmail').value.trim();
  const password = document.getElementById('modalPassword').value.trim();
  const furniture = document.getElementById('modalFurniture').checked;
  
  // Validation
  if (!normalizedUsername || !full_name) {
    showToast('Username and full name are required', 'error');
    return;
  }
  
  if (!editingUserId && !password) {
    showToast('Password is required for new users', 'error');
    return;
  }
  
  // Validate phone if provided
  if (phone) {
    const cleanedPhone = phone.replace(/\D/g, '');
    if (cleanedPhone.length < 9 || cleanedPhone.length > 15) {
      showToast('Please enter a valid phone number', 'error');
      return;
    }
  }
  
  // Validate email if provided
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Please enter a valid email address', 'error');
    return;
  }
  
  const admin = JSON.parse(localStorage.getItem('adminUser'));
  
  try {
    if (editingUserId) {
      // Update existing user
      const updates = {
        username: normalizedUsername,
        full_name,
        phone: phone || null,
        email: email || null,
        furniture,
        updated_at: new Date().toISOString()
      };
      
      const { error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', editingUserId);
      
      if (error) throw error;
      
      await logAction(`Updated user ${normalizedUsername}`, null, {
        id: editingUserId,
        username: normalizedUsername,
        full_name
      });
      
      showToast('User updated successfully!', 'success');
    } else {
      // Check if username exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('username', normalizedUsername)
        .maybeSingle();
      
      if (existingUser) {
        showToast('Username already exists', 'error');
        return;
      }
      
      // Check if email exists
      if (email) {
        const { data: existingEmail } = await supabase
          .from('users')
          .select('id')
          .eq('email', email.toLowerCase())
          .maybeSingle();
        
        if (existingEmail) {
          showToast('Email already exists', 'error');
          return;
        }
      }
      
      // Create new user
      const newUser = {
        username: normalizedUsername,
        full_name,
        phone: phone || null,
        email: email?.toLowerCase() || null,
        password_hash: password, // Note: In production, hash this
        furniture: furniture || false,
        is_verified: false,
        is_banned: false,
        is_deleted: false,
        must_change_password: true,
        failed_login_attempts: 0,
        name_change_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      
      const { error } = await supabase
        .from('users')
        .insert([newUser]);
      
      if (error) {
        if (error.code === '23505') {
          showToast('Username or email already exists', 'error');
        } else {
          throw error;
        }
        return;
      }
      
      await logAction(`Added user ${normalizedUsername}`, null, {
        username: normalizedUsername,
        full_name
      });
      
      showToast('✅ User added successfully!', 'success');
    }
    
    closeModal();
    loadUsers();
    
  } catch (error) {
    console.error('Modal submit error:', error);
    showToast('Failed to save user: ' + error.message, 'error');
  }
};

// Bulk furniture toggle modal
window.openBulkFurnitureModal = () => {
  const selected = document.querySelectorAll('.selectUser:checked').length;
  if (selected === 0) {
    showToast('No users selected', 'warning');
    return;
  }
  
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.id = 'bulkFurnitureModal';
  modal.innerHTML = `
        <div class="modal-content" style="max-width: 400px;">
            <div class="modal-header">
                <h3>Bulk Furniture Mode</h3>
                <button class="modal-close" onclick="document.getElementById('bulkFurnitureModal').remove()">×</button>
            </div>
            <div class="modal-body">
                <p>Update furniture mode for ${selected} selected user(s):</p>
                <div class="bulk-options">
                    <button class="btn-primary" onclick="bulkFurniture(true)">✅ Enable Furniture</button>
                    <button class="btn-secondary" onclick="bulkFurniture(false)">❌ Disable Furniture</button>
                </div>
            </div>
        </div>
    `;
  
  document.body.appendChild(modal);
};