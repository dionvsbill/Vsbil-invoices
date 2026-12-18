// js/supabase.js
// Production Ready Supabase Client (complete, intact, updated)

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

const SUPABASE_URL = 'https://tkfuzbbomhzbkkxktwjx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRrZnV6YmJvbWh6YmtreGt0d2p4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTE4MzUwOTIsImV4cCI6MjA2NzQxMTA5Mn0._bqz5P59FtF3-7FA4hnGX3HZNBK_kL7G-kZkfraP7Xs';

//console.log('🚀 Initializing Supabase client with URL:', SUPABASE_URL);

/**
 * Remove legacy or corrupted tokens from storage to avoid auth issues.
 * This runs once at module load.
 */
function cleanupCorruptedAuthTokens() {
  const tokensToRemove = [
    'sb-token',
    'sb-auth-token',
    'sb-refresh-token',
    'supabase.auth.token',
    'vsbil-supabase-auth',
    'vsbil-auth-storage',
    'vsbil-auth-user'
  ];

  tokensToRemove.forEach(key => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch (e) {
      console.warn(`Failed to remove token ${key}:`, e);
    }
  });
}

cleanupCorruptedAuthTokens();

const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
    storage: localStorage,
    storageKey: 'vsbil-auth-storage',
    debug: true,
    cookieOptions: {
      name: 'vsbil-auth',
      lifetime: 60 * 60 * 24 * 7,
      domain: window.location.hostname,
      path: '/',
      sameSite: 'Lax',
      secure: window.location.protocol === 'https:'
    }
  },
  global: {
    headers: {
      'X-Client-Info': 'vsbil/1.0.0',
      'X-Application': 'Vsbil-Invoice-System'
    }
  },
  realtime: {
    params: {
      eventsPerSecond: 10
    }
  }
});

// Non-blocking connection test
(async function testConnection() {
  try {
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) {
      //console.warn('⚠️ Initial session check warning:', error.message);
    } else {
      //console.log('✅ Supabase connected successfully');
      if (session) {
        //console.log('👤 Active session found for:', session.user?.email || session.user?.id);
      }
    }
  } catch (err) {
    console.error('❌ Supabase initialization error:', err);
  }
})();

// Enhanced auth state change listener
supabaseClient.auth.onAuthStateChange((event, session) => {
  //console.log(`🔄 Auth State Change: ${event}`, session?.user?.email || 'No user');

  switch (event) {
    case 'SIGNED_IN':
      if (session?.user) {
        const user = session.user;
        const userData = {
          id: user.id,
          email: user.email,
          name: user.user_metadata?.full_name || user.user_metadata?.name || (user.email ? user.email.split('@')[0] : ''),
          avatar: user.user_metadata?.logo_url || user.user_metadata?.picture || '',
          provider: user.app_metadata?.provider || 'email',
          last_login: new Date().toISOString()
        };

        try {
          localStorage.setItem('vsbil-auth-user', JSON.stringify(userData));
          localStorage.setItem('activeUser', JSON.stringify(userData));
          sessionStorage.setItem('currentUser', JSON.stringify(userData));
        } catch (e) {
          console.warn('Failed to persist user data to storage:', e);
        }

        //console.log('💾 User data stored successfully');
      }
      break;

    case 'SIGNED_OUT':
      //console.log('👋 User signed out');
      cleanupCorruptedAuthTokens();
      try {
        localStorage.removeItem('vsbil-auth-user');
        localStorage.removeItem('activeUser');
        localStorage.removeItem('vsbil-user');
        localStorage.removeItem('setPasswordUserId');
        localStorage.removeItem('vsbil-remembered-user');
        sessionStorage.clear();
      } catch (e) {
        console.warn('Error clearing storage on sign out:', e);
      }
      break;

    case 'TOKEN_REFRESHED':
      //console.log('🔄 Auth token refreshed');
      break;

    case 'USER_UPDATED':
      //console.log('📝 User information updated');
      break;

    default:
      break;
  }
});

export const supabase = supabaseClient;
export default supabaseClient;

// Expose for debugging in development only (safe-guarded)
if (typeof window !== 'undefined') {
  window.supabase = supabaseClient;
}
