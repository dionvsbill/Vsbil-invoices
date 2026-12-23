import { supabase } from './supabase.js';
import { logAction, showToast } from './logs.js';
import { loadCounters } from './admin.js';

// Load admin branding on startup
document.addEventListener('DOMContentLoaded', loadAdminBrand);

// Load admin branding configuration
export async function loadAdminBrand() {
    try {
        const admin = JSON.parse(localStorage.getItem('adminUser'));
        
        const { data, error } = await supabase
            .from('admin_config')
            .select('*')
            .in('key', ['admin_logo', 'admin_name', 'admin_primary_color', 'admin_accent_color']);

        if (error) {
            console.error('Failed to load admin config:', error);
            return;
        }

        const config = Object.fromEntries(data?.map(i => [i.key, i.value]) || []);
        
        // Update logo
        const logoEl = document.getElementById('adminLogo');
        if (logoEl) {
            logoEl.src = config.admin_logo?.trim() || admin?.logo_url?.trim() || 'assets/vsbil-logo.svg';
            logoEl.onerror = () => { logoEl.src = 'assets/vsbil-logo.svg'; };
        }

        // Update name
        const nameEl = document.getElementById('adminName');
        if (nameEl) {
            nameEl.textContent = config.admin_name?.trim() || 'Vsbil';
        }

        // Update auth logo if present
        const authLogo = document.getElementById('authLogo');
        if (authLogo) {
            authLogo.src = config.admin_logo?.trim() || 'assets/vsbil-logo.svg';
        }

        // Update auth title
        const authTitle = document.getElementById('authTitle');
        if (authTitle) {
            authTitle.textContent = `${config.admin_name || 'Vsbil'} Admin`;
        }

        // Update footer name
        const footerName = document.getElementById('footerName');
        if (footerName) {
            footerName.textContent = config.admin_name || 'Vsbil';
        }

        // Apply custom colors
        if (config.admin_primary_color) {
            document.documentElement.style.setProperty('--primary-color', config.admin_primary_color);
        }
        if (config.admin_accent_color) {
            document.documentElement.style.setProperty('--accent-color', config.admin_accent_color);
        }

        // Update favicon
        const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
        favicon.rel = 'icon';
        favicon.id = 'dynamicFavicon';
        favicon.href = config.admin_logo?.trim() || admin?.logo_url?.trim() || 'assets/vsbil-logo.svg';
        document.head.appendChild(favicon);

        // Update manifest
        updateManifest(config, admin);

    } catch (error) {
        console.error('Error loading admin brand:', error);
    }
}

// Update web manifest
function updateManifest(config, admin) {
    try {
        const manifest = {
            name: `${config.admin_name || 'Vsbil'} Admin`,
            short_name: config.admin_name || 'Vsbil',
            description: 'Admin Dashboard for Vsbil Platform',
            start_url: '/admin.html',
            display: 'standalone',
            background_color: '#ffffff',
            theme_color: config.admin_primary_color || '#0086ca',
            orientation: 'portrait',
            scope: '/',
            icons: [
                {
                    src: config.admin_logo?.trim() || admin?.logo_url?.trim() || '/assets/vsbil-logo.svg',
                    sizes: '192x192',
                    type: 'image/png'
                },
                {
                    src: config.admin_logo?.trim() || admin?.logo_url?.trim() || '/assets/vsbil-logo.svg',
                    sizes: '512x512',
                    type: 'image/png'
                }
            ]
        };

        const existingManifest = document.querySelector('link[rel="manifest"]');
        if (existingManifest) {
            existingManifest.remove();
        }

        const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
        const manifestURL = URL.createObjectURL(blob);

        const link = document.createElement('link');
        link.rel = 'manifest';
        link.href = manifestURL;
        document.head.appendChild(link);

    } catch (error) {
        console.error('Failed to update manifest:', error);
    }
}

// Upload new admin logo
window.uploadAdminLogo = async () => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    if (!admin) {
        showToast('Please login first', 'error');
        return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
            document.body.removeChild(input);
            return;
        }

        // Validate file
        if (file.size > 5 * 1024 * 1024) {
            showToast('Image must be less than 5MB', 'error');
            document.body.removeChild(input);
            return;
        }

        if (!file.type.startsWith('image/')) {
            showToast('Please upload an image file', 'error');
            document.body.removeChild(input);
            return;
        }

        const confirmUpload = confirm(`Upload "${file.name}" as admin logo?`);
        if (!confirmUpload) {
            document.body.removeChild(input);
            return;
        }

        try {
            const ext = file.name.split('.').pop();
            const path = `admin/logo-${Date.now()}.${ext}`;

            const { error: uploadErr } = await supabase.storage
                .from('media')
                .upload(path, file, { upsert: true });

            if (uploadErr) throw new Error(uploadErr.message);

            const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
            const publicUrl = urlData?.publicUrl;
            if (!publicUrl) throw new Error('Failed to get public URL');

            // Delete old config
            await supabase.from('admin_config').delete().eq('key', 'admin_logo');
            
            // Insert new config
            await supabase.from('admin_config').insert({ 
                key: 'admin_logo', 
                value: publicUrl,
                updated_by: admin.username,
                updated_at: new Date().toISOString()
            });

            // Update logo in UI
            const logoEl = document.getElementById('adminLogo');
            if (logoEl) logoEl.src = `${publicUrl}?t=${Date.now()}`;

            // Update favicon
            const favicon = document.querySelector("#dynamicFavicon");
            if (favicon) favicon.href = `${publicUrl}?t=${Date.now()}`;

            // Log action
            await logAction('Updated admin logo', null, { 
                id: 'branding', 
                username: admin.username, 
                full_name: admin.full_name || admin.username 
            });

            showToast('✅ Logo updated successfully!', 'success');

            // Reload counters
            await loadCounters();

        } catch (err) {
            showToast('❌ ' + err.message, 'error');
            console.error(err);
        }

        document.body.removeChild(input);
    });

    input.click();
};

// Edit admin name modal
window.editAdminName = () => {
    const modal = document.getElementById('adminNameModal');
    if (modal) {
        const input = document.getElementById('newAdminName');
        const currentName = document.getElementById('adminName')?.textContent;
        if (input && currentName) {
            input.value = currentName;
        }
        modal.style.display = 'flex';
    }
};

// Save admin name
window.saveAdminName = async () => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    if (!admin) {
        showToast('Please login first', 'error');
        return;
    }

    const name = document.getElementById('newAdminName')?.value?.trim();
    if (!name) {
        showToast('❌ Name cannot be empty', 'error');
        return;
    }

    try {
        // Delete old config
        await supabase.from('admin_config').delete().eq('key', 'admin_name');
        
        // Insert new config
        await supabase.from('admin_config').insert({ 
            key: 'admin_name', 
            value: name,
            updated_by: admin.username,
            updated_at: new Date().toISOString()
        });

        // Update UI
        document.getElementById('adminName').textContent = name;
        
        // Update auth title if present
        const authTitle = document.getElementById('authTitle');
        if (authTitle) {
            authTitle.textContent = `${name} Admin`;
        }

        // Update footer
        const footerName = document.getElementById('footerName');
        if (footerName) {
            footerName.textContent = name;
        }

        // Update document title
        document.title = `${name} Admin Dashboard`;

        // Close modal
        document.getElementById('adminNameModal').style.display = 'none';

        // Log action
        await logAction(`Updated admin name to "${name}"`, null, { 
            id: 'branding', 
            username: admin.username, 
            full_name: admin.full_name || admin.username 
        });

        showToast('✅ Name updated successfully!', 'success');

        // Reload counters
        await loadCounters();

    } catch (err) {
        showToast('❌ Failed to update name', 'error');
        console.error(err);
    }
};

// Upload admin banner
window.uploadAdminBanner = async () => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    if (!admin) {
        showToast('Please login first', 'error');
        return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
            document.body.removeChild(input);
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            showToast('Image must be less than 5MB', 'error');
            document.body.removeChild(input);
            return;
        }

        const confirmUpload = confirm(`Upload "${file.name}" as admin banner?`);
        if (!confirmUpload) {
            document.body.removeChild(input);
            return;
        }

        try {
            const ext = file.name.split('.').pop();
            const path = `admin/banner-${Date.now()}.${ext}`;

            const { error: uploadErr } = await supabase.storage
                .from('media')
                .upload(path, file, { upsert: true });

            if (uploadErr) throw new Error(uploadErr.message);

            const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
            const publicUrl = urlData?.publicUrl;
            if (!publicUrl) throw new Error('Failed to get public URL');

            await supabase.from('admin_config').delete().eq('key', 'admin_banner');
            await supabase.from('admin_config').insert({ 
                key: 'admin_banner', 
                value: publicUrl,
                updated_by: admin.username,
                updated_at: new Date().toISOString()
            });

            await logAction('Updated admin banner', null, { 
                id: 'branding', 
                username: admin.username, 
                full_name: admin.full_name || admin.username 
            });

            showToast('✅ Banner updated!', 'success');

        } catch (err) {
            showToast('❌ ' + err.message, 'error');
            console.error(err);
        }

        document.body.removeChild(input);
    });

    input.click();
};

// Update primary color
window.updatePrimaryColor = async (color) => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    if (!admin) return;

    try {
        await supabase.from('admin_config').delete().eq('key', 'admin_primary_color');
        await supabase.from('admin_config').insert({ 
            key: 'admin_primary_color', 
            value: color,
            updated_by: admin.username
        });

        document.documentElement.style.setProperty('--primary-color', color);

        await logAction('Updated admin primary color', null, { 
            id: 'branding', 
            username: admin.username, 
            full_name: admin.full_name || admin.username 
        });

    } catch (error) {
        console.error('Failed to update color:', error);
    }
};

// Update accent color
window.updateAccentColor = async (color) => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    if (!admin) return;

    try {
        await supabase.from('admin_config').delete().eq('key', 'admin_accent_color');
        await supabase.from('admin_config').insert({ 
            key: 'admin_accent_color', 
            value: color,
            updated_by: admin.username
        });

        document.documentElement.style.setProperty('--accent-color', color);

        await logAction('Updated admin accent color', null, { 
            id: 'branding', 
            username: admin.username, 
            full_name: admin.full_name || admin.username 
        });

    } catch (error) {
        console.error('Failed to update color:', error);
    }
};

// Switch role (superadmin only)
window.switchRole = () => {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    const role = admin?.role || 'superadmin';
    
    if (role !== 'superadmin') {
        showToast('❌ Only superadmin can switch roles', 'error');
        return;
    }

    const confirmed = confirm('Switch to support role? You will lose some privileges.');
    if (!confirmed) return;

    admin.role = 'support';
    localStorage.setItem('adminRole', 'support');
    localStorage.setItem('adminUser', JSON.stringify(admin));
    
    showToast('🔁 Switched to support role', 'success');
    
    // Reload to apply role changes
    setTimeout(() => location.reload(), 1000);
};

// Logout
window.logout = () => {
    const confirmed = confirm('Are you sure you want to logout?');
    if (!confirmed) return;

    localStorage.removeItem('adminUser');
    localStorage.removeItem('adminRole');
    
    showToast('Logged out successfully', 'success');
    
    setTimeout(() => {
        window.location.href = 'adminlogin.html';
    }, 500);
};

// Dark mode toggle (legacy support)
if (localStorage.getItem('darkMode') === 'on') {
    document.body.classList.add('dark');
}

document.getElementById('toggleDarkMode')?.addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem(
        'darkMode',
        document.body.classList.contains('dark') ? 'on' : 'off'
    );
});