class AppRouter {
  constructor() {
    this.currentUser = null;
    this.authState = null;
  }
  
  async init() {
    await this.checkAuthState();
    this.routeToPage();
  }
  
  async checkAuthState() {
    try {
      // Check Supabase session
      const { data: { session }, error } = await supabase.auth.getSession();
      
      if (session) {
        this.authState = 'supabase';
        this.currentUser = {
          authId: session.user.id,
          email: session.user.email,
          metadata: session.user.user_metadata
        };
        return;
      }
      
      // Check legacy session
      const legacyUser = JSON.parse(localStorage.getItem('activeUser') || '{}');
      if (legacyUser.id) {
        this.authState = 'legacy';
        this.currentUser = legacyUser;
        return;
      }
      
      // Check URL parameter
      const urlParams = new URLSearchParams(window.location.search);
      const urlUid = urlParams.get('uid');
      
      if (urlUid) {
        const { data: user, error } = await supabase
          .from('users')
          .select('*')
          .eq('id', urlUid)
          .single();
        
        if (!error && user) {
          this.authState = 'legacy_url';
          this.currentUser = user;
          localStorage.setItem('activeUser', JSON.stringify(user));
          localStorage.setItem('vsbil-uid', user.id);
          return;
        }
      }
      
      this.authState = 'unauthenticated';
      
    } catch (error) {
      console.error('Auth check error:', error);
      this.authState = 'error';
    }
  }
  
  routeToPage() {
    const currentPage = window.location.pathname.split('/').pop();
    
    switch (this.authState) {
      case 'supabase':
        // User authenticated via Supabase
        this.handleSupabaseUser(currentPage);
        break;
        
      case 'legacy':
      case 'legacy_url':
        // Legacy user (needs migration)
        this.handleLegacyUser(currentPage);
        break;
        
      case 'unauthenticated':
        // Redirect to login
        if (!currentPage.includes('login.html') &&
          !currentPage.includes('index.html') &&
          !currentPage.includes('register.html')) {
          window.location.href = './login.html';
        }
        break;
        
      case 'error':
        // Show error page
        window.location.href = './error.html?code=auth_failed';
        break;
    }
  }
  
  async handleSupabaseUser(currentPage) {
    // Get user's database record
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .or(`auth_user_id.eq.${this.currentUser.authId},email.eq.${this.currentUser.email}`)
      .single();
    
    if (error || !user) {
      // User doesn't exist in database yet (new signup)
      if (currentPage !== 'complete-profile.html') {
        window.location.href = './complete-profile.html';
      }
      return;
    }
    
    // Store user data
    window.uid = user.id;
    window.userData = user;
    localStorage.setItem('activeUser', JSON.stringify(user));
    
    // If on login/register page, redirect to dashboard
    if (currentPage.includes('login.html') ||
      currentPage.includes('register.html') ||
      currentPage.includes('auth/callback.html')) {
      window.location.href = `./user.html?uid=${user.id}`;
    }
  }
  
  handleLegacyUser(currentPage) {
    window.uid = this.currentUser.id;
    window.userData = this.currentUser;
    
    // If user needs migration, show prompt on dashboard
    if (currentPage === 'user.html') {
      if (!this.currentUser.auth_user_id || !this.currentUser.email) {
        this.showMigrationBanner();
      }
    }
  }
  
  showMigrationBanner() {
    // Add migration banner to the page
    const banner = document.createElement('div');
    banner.className = 'migration-banner';
    banner.innerHTML = `
      <div style="background: linear-gradient(135deg, #0086ca, #0069a0); 
                  color: white; 
                  padding: 15px 20px; 
                  border-radius: 10px; 
                  margin: 20px; 
                  display: flex; 
                  justify-content: space-between; 
                  align-items: center;">
        <div>
          <i class="fas fa-shield-alt" style="margin-right: 10px;"></i>
          <strong>Upgrade your account</strong> for enhanced security and features
        </div>
        <div>
          <button id="migrateNow" class="btn btn-success" style="padding: 8px 20px;">
            <i class="fas fa-arrow-up"></i> Upgrade Now
          </button>
          <button id="migrateLater" class="btn btn-secondary" style="padding: 8px 15px; margin-left: 10px;">
            Later
          </button>
        </div>
      </div>
    `;
    
    document.body.prepend(banner);
    
    document.getElementById('migrateNow').addEventListener('click', () => {
      window.location.href = `./migrate-account.html?uid=${window.uid}`;
    });
    
    document.getElementById('migrateLater').addEventListener('click', () => {
      banner.remove();
      localStorage.setItem('skip_migration_until', Date.now() + (24 * 60 * 60 * 1000)); // 24 hours
    });
  }
}

// Initialize router on page load
document.addEventListener('DOMContentLoaded', () => {
  const router = new AppRouter();
  router.init();
});