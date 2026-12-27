import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';

const page = location.pathname.split('/').pop() || 'admin.html';
let verifiedProfile = null;
let verifiedRole = null;

try {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('No authenticated administrator session.');
  const status = await aiSupport.adminStatus();
  if (status?.is_admin !== true) throw new Error('Server-side administrator role check failed.');
  if (page === 'adminaccounts.html' && status.role !== 'superadmin') {
    throw new Error('Only a superadmin can manage administrator accounts.');
  }
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id, auth_user_id, username, full_name, email, logo_url')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (profileError || !profile) throw new Error('Administrator profile could not be loaded.');
  verifiedProfile = profile;
  verifiedRole = status.role || 'admin';
} catch (error) {
  console.error('Admin access verification failed:', error);
}

if (!verifiedProfile) {
  localStorage.removeItem('adminUser');
  location.replace('login.html?redirect=' + encodeURIComponent(page));
  throw new Error('Admin access denied.');
}

localStorage.setItem('adminUser', JSON.stringify({
  ...verifiedProfile,
  role: verifiedRole,
  username: verifiedProfile.username || verifiedProfile.email
}));
document.documentElement.dataset.adminAccess = 'verified';
