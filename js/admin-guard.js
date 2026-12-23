import { supabase } from './supabase.js';
import { aiSupport } from './ai-support-client.js';

const fail = (message = 'This page requires an authorized administrator account.') => {
  console.warn(message);
  localStorage.removeItem('adminUser');
  location.replace('login.html?redirect=' + encodeURIComponent(location.pathname.split('/').pop() || 'admin.html'));
};

try {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    fail('Admin page opened without an authenticated Supabase session.');
  } else {
    const status = await aiSupport.adminStatus();
    if (status?.is_admin !== true) {
      fail('Server-side administrator role check failed.');
    } else {
      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('id, auth_user_id, username, full_name, email, logo_url')
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (profileError || !profile) {
        fail('The authenticated administrator profile could not be loaded.');
      } else {
        localStorage.setItem('adminUser', JSON.stringify({
          ...profile,
          role: status.role || 'admin',
          username: profile.username || profile.email || user.email
        }));
        document.documentElement.dataset.adminAccess = 'verified';
      }
    }
  }
} catch (error) {
  console.error('Admin access verification failed:', error);
  fail('Admin access could not be verified.');
}
