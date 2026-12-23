import { supabase } from './supabase.js';
import { attachInvoiceImport } from './invoice-import.js';
import { aiSupport } from './ai-support-client.js';

class VsbilInvoiceApp {
    constructor() {
        this.params = new URLSearchParams(window.location.search);
        this.activeUser = JSON.parse(localStorage.getItem('activeUser'));
        this.uid = this.params.get('uid') || this.activeUser?.id;
        this.invoiceIdParam = this.params.get('invoice');
        this.adminPreviewUserId = this.params.get('admin_preview');
        this.isAdminPreview = false;
        
        // Initialize all properties
        this.currentUser = null;
        this.invoiceData = null;
        this.editMode = null;
        this.originalColors = {};
        this.quillInstances = {};
        this.meterPreference = true;
        this.selectedInvoice = null;
        this.invoices = [];
        this.showcaseItems = [];
        
        // Initialize stats properly
        
        
        this.stats = {
            totalInvoices: 0,
            totalRevenue: 0,
            monthRevenue: 0,
            showcaseCount: 0,
            previousMonthRevenue: 0,
            previousMonthInvoices: 0,
            currentMonthInvoices: 0,
            currentMonthShowcase: 0,
            previousMonthShowcase: 0,
            revenueTrend: 0,
            invoicesTrend: 0,
            showcaseTrend: 0
        };
        
        this.isBanned = false;
        this.letterheadQuill = null;
        this.termsQuill = null;
        this.selectedUsername = null;
        this.isOffline = !navigator.onLine;
        this.isInitialized = false;
        
        // Initialize showcase properties
        this.showcaseData = {};
        this.achievements = [];
        this.officeLocations = [];
        
        // Initialize current totals
        this.currentSubtotal = 0;
        this.currentWorkmanship = 0;
        this.currentDiscount = 0;
        this.currentDiscountAmount = 0;
        this.currentTotalBeforeDiscount = 0;
        this.currentTotal = 0;
        this.currentTotalMeter = 0;
        this.currentDiscountType = 'percentage';
        
        // Initialize
        this.init();
    }

    loadFromLocalStorage(key, defaultValue) {
        try {
            const saved = localStorage.getItem(`${key}_${this.uid}`);
            return saved ? JSON.parse(saved) : defaultValue;
        } catch (e) {
            console.warn(`Error loading ${key} from localStorage:`, e);
            return defaultValue;
        }
    }

    saveToLocalStorage(key, value) {
        try {
            localStorage.setItem(`${key}_${this.uid}`, JSON.stringify(value));
        } catch (e) {
            console.warn(`Error saving ${key} to localStorage:`, e);
        }
    }

    async init() {
        try {
            // Wait for DOM to be ready
            if (document.readyState === 'loading') {
                await new Promise(resolve => {
                    document.addEventListener('DOMContentLoaded', resolve);
                });
            }

            // Setup network listeners first
            this.setupNetworkListeners();

            // Check authentication
            if (!await this.authenticateUser()) {
                return;
            }

            // Load invoice data if ID parameter exists
            if (this.invoiceIdParam) {
                await this.loadInvoiceData();
            }

            // Load user profile
            await this.loadUserProfile();
            
            // Only continue if user is loaded
            if (!this.currentUser) {
                return;
            }

            // Load user preferences
            this.loadUserPreferences();
            
            // Setup UI
            this.setupUI();
            
            // Setup event listeners including showcase
            this.setupEventListeners();
            this.setupShowcaseEventListeners();
            this.setupShowcaseEditListeners();
            
            // Load data including showcase
            await Promise.all([
                this.loadStats(),
                this.loadShowcaseItems(),
                this.loadShowcaseData(),
                this.loadAchievements(),
                this.loadOfficeLocations(),
                this.renderInvoices()
            ]);
            
            // Setup service worker
            this.setupServiceWorker();
            
            this.isInitialized = true;
            console.log('✅ App initialized successfully');

        } catch (error) {
            console.error('❌ App initialization failed:', error);
            this.showError('Initialization Error', 'Failed to initialize the application. Please refresh the page.');
        }
    }

    async loadShowcaseData() {
        try {
            const { data, error } = await supabase
                .from('showcase_data')
                .select('*')
                .eq('user_id', this.uid)
                .single();
                
            if (error && error.code !== 'PGRST116') {
                console.error('Error loading showcase data:', error);
            }
            
            this.showcaseData = data || {};
        } catch (error) {
            console.error('Error loading showcase data:', error);
        }
    }

    async loadAchievements() {
        try {
            const { data: achievements, error } = await supabase
                .from('user_achievements')
                .select('*')
                .eq('user_id', this.uid)
                .eq('is_active', true)
                .order('achievement_date', { ascending: false });

            if (error) {
                console.error('Error loading achievements:', error);
                return;
            }
            
            this.achievements = achievements || [];
        } catch (error) {
            console.error('Error loading achievements:', error);
            this.achievements = [];
        }
    }

    async loadOfficeLocations() {
        try {
            const { data: locations, error } = await supabase
                .from('user_locations')
                .select('*')
                .eq('user_id', this.uid)
                .eq('is_active', true);

            if (error) {
                console.error('Error loading office locations:', error);
                return;
            }
            
            this.officeLocations = locations || [];
        } catch (error) {
            console.error('Error loading office locations:', error);
            this.officeLocations = [];
        }
    }

    loadUserPreferences() {
        try {
            const preference = this.loadFromLocalStorage('meter_preference', true);
            this.meterPreference = preference;
            
            const msToggle = document.getElementById('msToggle');
            if (msToggle) {
                msToggle.value = this.meterPreference ? 'yes' : 'no';
            }
        } catch (error) {
            console.error('Error loading user preferences:', error);
            this.meterPreference = true;
        }
    }

    saveMeterPreference(enabled) {
        try {
            this.meterPreference = enabled;
            this.saveToLocalStorage('meter_preference', enabled);
            
            const message = enabled 
                ? 'Meter square calculation enabled. Price will be multiplied by meter value.' 
                : 'Meter square calculation disabled. Price will not be multiplied.';
            this.showToast(message, 'info');
        } catch (error) {
            console.error('Error saving meter preference:', error);
        }
    }

    setupNetworkListeners() {
        window.addEventListener('offline', () => {
            this.isOffline = true;
            this.showToast('You are offline. Some features may be limited.', 'warning');
            
            setTimeout(() => {
                if (!navigator.onLine) {
                    window.location.href = './offline.html';
                }
            }, 3000);
        });

        window.addEventListener('online', () => {
            this.isOffline = false;
            this.showToast('You are back online!', 'success');
            setTimeout(() => window.location.reload(), 1000);
        });
    }

    async loadInvoiceData() {
        if (!this.invoiceIdParam) return;

        try {
            const { data, error } = await supabase
                .from('invoices')
                .select('*')
                .eq('id', this.invoiceIdParam)
                .single();

            if (error) {
                console.error('Error loading invoice:', error);
                this.showError('Invoice Not Found', 'This invoice may have been deleted or does not exist.');
                return;
            }

            if (!data) {
                this.showError('Invoice Not Found', 'This invoice may have been deleted or does not exist.');
                return;
            }

            this.invoiceData = data;
            
            // Load items
            const { data: items, error: itemsError } = await supabase
                .from('invoice_items')
                .select('*')
                .eq('invoice_id', this.invoiceIdParam);

            if (itemsError) {
                console.error('Error loading invoice items:', itemsError);
            }

            this.invoiceData.items = items || [];

        } catch (error) {
            console.error('Error loading invoice data:', error);
        }
    }

    async authenticateUser() {
        // A cached localStorage profile is not an authentication credential.
        // Every private invoice operation must be backed by a current Supabase Auth session.
        try {
            const { data: { user }, error: authError } = await supabase.auth.getUser();
            if (authError || !user) {
                this.showToast('Please sign in with your Supabase account to continue.', 'error');
                setTimeout(() => {
                    window.location.href = './login.html';
                }, 1200);
                return false;
            }

            const { data: profile, error: profileError } = await supabase
                .from('users')
                .select('*')
                .eq('auth_user_id', user.id)
                .maybeSingle();

            if (profileError || !profile || profile.is_deleted || profile.is_banned || profile.status === 'banned') {
                console.error('Auth-linked profile could not be loaded:', profileError);
                this.showToast('Your account profile is not linked to Supabase Auth. Please contact support.', 'error');
                setTimeout(() => {
                    window.location.href = './login.html';
                }, 1600);
                return false;
            }

            if (this.adminPreviewUserId) {
                let adminStatus = null;
                try { adminStatus = await aiSupport.adminStatus(); } catch (statusError) {
                    console.warn('Admin preview authorization check failed:', statusError);
                }
                if (adminStatus?.is_admin !== true) {
                    this.showToast('Admin preview is not authorized for this account.', 'error');
                    setTimeout(() => { window.location.href = './users.html'; }, 1200);
                    return false;
                }
                const { data: target, error: targetError } = await supabase
                    .from('users')
                    .select('*')
                    .eq('id', this.adminPreviewUserId)
                    .maybeSingle();
                if (targetError || !target || target.is_deleted) {
                    this.showToast('The selected user could not be opened for preview.', 'error');
                    setTimeout(() => { window.location.href = './users.html'; }, 1200);
                    return false;
                }
                this.isAdminPreview = true;
                // Keep the target profile available to older view modules, but
                // retain the admin's prior local profile for restoration on exit.
                if (!localStorage.getItem('adminPreviewContext')) {
                    localStorage.setItem('adminPreviewContext', JSON.stringify({
                        originalActiveUser: localStorage.getItem('activeUser')
                    }));
                }
                localStorage.setItem('activeUser', JSON.stringify(target));
                this.activeUser = target;
                this.uid = target.id;
                document.body.classList.add('admin-preview-mode');
                this.showAdminPreviewBanner(target, profile);
                return true;
            }

            this.activeUser = profile;
            this.uid = profile.id;
            localStorage.setItem('activeUser', JSON.stringify(profile));
            return true;
        } catch (error) {
            console.error('Authentication verification failed:', error);
            this.showToast('Unable to verify your session. Please sign in again.', 'error');
            setTimeout(() => {
                window.location.href = './login.html';
            }, 1200);
            return false;
        }
    }

    showAdminPreviewBanner(target, adminProfile) {
        if (document.getElementById('adminPreviewBanner')) return;
        const banner = document.createElement('div');
        banner.id = 'adminPreviewBanner';
        banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;padding:10px 14px;background:#172b3a;color:#fff;font:600 13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.2)';
        const label = document.createElement('span');
        label.textContent = 'Read-only admin preview: ' + (target.full_name || target.username || 'User') + ' · You are signed in as ' + (adminProfile.full_name || adminProfile.username || 'Admin');
        const exit = document.createElement('button');
        exit.type = 'button';
        exit.textContent = 'Exit preview';
        exit.style.cssText = 'border:1px solid rgba(255,255,255,.55);border-radius:8px;padding:7px 12px;background:#fff;color:#172b3a;font-weight:700;cursor:pointer';
        exit.addEventListener('click', () => { window.location.href = './users.html'; });
        banner.append(label, exit);
        document.body.appendChild(banner);
        document.body.style.paddingTop = '48px';
        document.addEventListener('submit', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            this.showToast('Read-only preview: saving is disabled.', 'warning');
        }, true);
        document.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button || button === exit) return;
            const labelText = [
                button.innerText,
                button.getAttribute('aria-label'),
                button.getAttribute('title'),
                button.getAttribute('onclick')
            ].filter(Boolean).join(' ').toLowerCase();
            if (/new invoice|create|save|delete|remove|update|upload|send|share|add item|edit|submit|restore|verify|ban|reset|toggle|approve|resolve/.test(labelText)) {
                event.preventDefault();
                event.stopImmediatePropagation();
                this.showToast('Read-only preview: this action is disabled.', 'warning');
            }
        }, true);
    }

    async loadUserProfile() {
        console.log('Loading user profile for UID:', this.uid);
        
        if (!this.uid) {
            console.error('No user ID available');
            this.showUserNotFound();
            return;
        }

        try {
            const { data: user, error } = await supabase
                .from('users')
                .select(`
                    *,
                    user_profiles (
                        awards,
                        certifications,
                        education,
                        portfolio_url,
                        website,
                        social_links
                    )
                `)
                .eq('id', this.uid)
                .maybeSingle();

            console.log('User query result:', { user, error });

            if (error) {
                console.error('Database error loading user:', error);
                this.showUserNotFound();
                return;
            }

            if (!user) {
                console.log('User not found');
                this.showUserNotFound();
                return;
            }

            if (user.is_deleted) {
                console.log('User is deleted');
                this.showUserNotFound();
                return;
            }

            this.currentUser = user;
            this.isBanned = user.is_banned || false;
            
            console.log('User loaded successfully:', {
                id: user.id,
                username: user.username,
                is_banned: this.isBanned
            });

            // Setup user interface
            this.injectDynamicAssets(user);
            this.applyUserBranding(user);
            this.setupUserInterface(user);
            
            if (this.isBanned) {
                console.log('User is banned, restricting access');
                this.restrictBannedUser();
            }

        } catch (error) {
            console.error('❌ Error loading user profile:', error);
            console.error('Error stack:', error.stack);
            this.showUserNotFound();
        }
    }

    injectDynamicAssets(user) {
        try {
            // Remove existing manifest
            const existingManifest = document.querySelector('link[rel="manifest"]');
            if (existingManifest) {
                existingManifest.remove();
            }

            const manifest = {
                name: `${user.full_name || 'Vsbil'} Invoice`,
                short_name: user.username || 'Vsbil',
                description: 'Create, manage, and share invoices with full branding.',
                start_url: `/user.html?uid=${user.id}`,
                display: 'standalone',
                background_color: '#ffffff',
                theme_color: user.primary_color || '#0086ca',
                orientation: 'portrait',
                scope: '/',
                icons: [
                    {
                        src: user.logo_url || '/assets/vsbil-logo.svg',
                        sizes: '192x192',
                        type: 'image/png'
                    },
                    {
                        src: user.logo_url || '/assets/vsbil-logo.svg',
                        sizes: '512x512',
                        type: 'image/png'
                    }
                ]
            };

            const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
            const manifestURL = URL.createObjectURL(blob);
            
            const link = document.createElement('link');
            link.rel = 'manifest';
            link.href = manifestURL;
            document.head.appendChild(link);

            // Inject meta tags
            this.injectMetaTags(user);
            
            // Inject apple touch icon
            this.injectAppleTouchIcon(user.logo_url);

        } catch (error) {
            console.error('Error injecting dynamic assets:', error);
        }
    }

    injectMetaTags(user) {
        try {
            // Remove existing meta tags
            const existingTags = document.querySelectorAll('meta[property^="og:"], meta[name="theme-color"]');
            existingTags.forEach(tag => tag.remove());

            const logo = user.logo_url || '/assets/vsbil-logo.svg';
            const title = `${user.full_name || 'Vsbil'} | Invoice Dashboard`;
            
            const tags = [
                { property: 'og:title', content: title },
                { property: 'og:description', content: 'Create and share branded invoices' },
                { property: 'og:image', content: logo },
                { property: 'og:type', content: 'website' },
                { name: 'theme-color', content: user.primary_color || '#0086ca' }
            ];

            tags.forEach(tag => {
                const meta = document.createElement('meta');
                if (tag.property) {
                    meta.setAttribute('property', tag.property);
                }
                if (tag.name) {
                    meta.setAttribute('name', tag.name);
                }
                meta.content = tag.content;
                document.head.appendChild(meta);
            });

        } catch (error) {
            console.error('Error injecting meta tags:', error);
        }
    }

    injectAppleTouchIcon(logoUrl) {
        try {
            const existingIcon = document.querySelector('link[rel="apple-touch-icon"]');
            if (existingIcon) {
                existingIcon.remove();
            }
            
            const link = document.createElement('link');
            link.rel = 'apple-touch-icon';
            link.sizes = '180x180';
            link.href = logoUrl || 'assets/vsbil-logo.svg';
            document.head.appendChild(link);
        } catch (error) {
            console.error('Error injecting apple touch icon:', error);
        }
    }

    applyUserBranding(user) {
        try {
            const colors = {
                primary: user.primary_color || '#0086ca',
                accent: user.accent_color || '#f2f5f8',
                text: user.text_color || '#333333'
            };

            Object.entries(colors).forEach(([key, value]) => {
                document.documentElement.style.setProperty(`--${key}-color`, value);
                if (key !== 'text') {
                    this.setRGBVariables(value, key);
                }
            });
            // All user-facing modal headers follow the selected brand primary colour.
            document.documentElement.style.setProperty('--modal-header-bg', colors.primary);
            const modalHex = String(colors.primary || '#0086ca').replace('#', '');
            const modalRgb = modalHex.length === 3
                ? modalHex.split('').map(char => parseInt(char + char, 16))
                : [0, 2, 4].map(index => parseInt(modalHex.slice(index, index + 2), 16));
            const modalLinear = modalRgb.map(channel => {
                const value = channel / 255;
                return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
            });
            const modalLuminance = 0.2126 * modalLinear[0] + 0.7152 * modalLinear[1] + 0.0722 * modalLinear[2];
            document.documentElement.style.setProperty('--modal-header-color', modalLuminance > 0.48 ? '#172b3a' : '#ffffff');
        } catch (error) {
            console.error('Error applying user branding:', error);
        }
    }

    setRGBVariables(hex, prefix) {
        try {
            hex = hex.replace('#', '');
            if (hex.length === 3) {
                hex = hex.split('').map(c => c + c).join('');
            }
            const r = parseInt(hex.substring(0, 2), 16);
            const g = parseInt(hex.substring(2, 4), 16);
            const b = parseInt(hex.substring(4, 6), 16);
            document.documentElement.style.setProperty(`--${prefix}-r`, r);
            document.documentElement.style.setProperty(`--${prefix}-g`, g);
            document.documentElement.style.setProperty(`--${prefix}-b`, b);
        } catch (error) {
            console.error('Error setting RGB variables:', error);
        }
    }

    setupUserInterface(user) {
        try {
            // Update favicon
            const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
            favicon.rel = 'icon';
            favicon.id = 'dynamicFavicon';
            favicon.href = user.logo_url || 'assets/vsbil-logo.svg';
            document.head.appendChild(favicon);

            // Update document title
            document.title = `${user.full_name || user.username || 'Vsbil'} — Vsbil Invoice`;

            // Update all user interface elements
            this.updateProfileElements(user);
            this.updateLogoElements(user.logo_url);
            this.updateFooterElements(user);

        } catch (error) {
            console.error('Error setting up user interface:', error);
        }
    }

    updateProfileElements(user) {
        try {
            const footerName = user.full_name || user.username || 'Vsbil';
            const truncated = footerName.length > 15 ? footerName.slice(0, 12) + '...' : footerName;

            // Update footer
            const footerUsername = document.getElementById('footerUsername');
            if (footerUsername) footerUsername.textContent = footerName;
            
            const footerYear = document.getElementById('footerYear');
            if (footerYear) footerYear.textContent = new Date().getFullYear();

            // Update navigation
            const navUserName = document.getElementById('navUserName');
            if (navUserName) navUserName.textContent = "@" + (user.username || user.full_name?.split(' ')[0] || 'user');
            
            const navUserPhone = document.getElementById('navUserPhone');
            if (navUserPhone) navUserPhone.textContent = user.phone || 'No phone added';

            // Update profile names
            const profileName = document.getElementById('profileName');
            if (profileName) {
                profileName.innerHTML = `${user.full_name || user.username} ${
                    user.is_verified ? '<span class="verified-badge" title="Verified"><svg><use href="#verified-icon"></use></svg></span>' : ''
                }`;
            }
            
            const hprofileName = document.getElementById('hprofileName');
            if (hprofileName) hprofileName.textContent = truncated;

        } catch (error) {
            console.error('Error updating profile elements:', error);
        }
    }

    updateLogoElements(logoUrl) {
        try {
            // Update profile logos
            const profileLogo = document.getElementById('profileLogo');
            if (profileLogo) profileLogo.src = logoUrl || 'assets/vsbil-logo.svg';
            
            const hprofileLogo = document.getElementById('hprofileLogo');
            if (hprofileLogo) hprofileLogo.src = logoUrl || 'assets/vsbil-logo.svg';

            // Update header logo
            const headerLogo = document.querySelector('header img');
            if (headerLogo) headerLogo.src = logoUrl || 'assets/vsbil-logo.svg';

        } catch (error) {
            console.error('Error updating logo elements:', error);
        }
    }

    updateFooterElements(user) {
        try {
            const footerName = document.getElementById('footerName');
            if (footerName) {
                footerName.textContent = user.full_name || user.username || 'Vsbil';
            }
        } catch (error) {
            console.error('Error updating footer elements:', error);
        }
    }

    setupUI() {
        try {
            this.setupNavigation();
            this.setupModals();
            this.setupInvoiceForm();
            this.setupEditors();
            this.setupStatsUI();
            this.setupShowcaseModal();
        } catch (error) {
            console.error('Error setting up UI:', error);
        }
    }

    setupNavigation() {
        try {
            const sidebar = document.getElementById('sidebar');
            const toggleNav = document.getElementById('toggleNav');
            const closeNav = document.getElementById('closeNav');

            if (toggleNav && sidebar) {
                toggleNav.addEventListener('click', () => {
                    sidebar.classList.add('open');
                    this.closeAllModals();
                });
            }

            if (closeNav && sidebar) {
                closeNav.addEventListener('click', () => {
                    sidebar.classList.remove('open');
                });
            }

            // Setup logout buttons
            ['logOut', 'hlogOut'].forEach(id => {
                const button = document.getElementById(id);
                if (button) {
                    button.addEventListener('click', () => {
                        if (confirm('Are you sure you want to log out?')) {
                            localStorage.clear();
                            window.location.href = './invoice-login.html';
                        }
                    });
                }
            });

        } catch (error) {
            console.error('Error setting up navigation:', error);
        }
    }

    setupModals() {
        // Define global modal functions
        window.showModal = (id) => {
            try {
                const modal = document.getElementById(id);
                if (!modal) return;
                
                // Close all other modals
                document.querySelectorAll('.modal.show, .modal:not(.hidden)').forEach(otherModal => {
                    if (otherModal.id !== id) {
                        otherModal.classList.remove('show');
                        setTimeout(() => otherModal.classList.add('hidden'), 10);
                    }
                });
                
                modal.classList.remove('hidden');
                setTimeout(() => modal.classList.add('show'), 10);
                document.body.style.overflow = 'hidden';
                
            } catch (error) {
                console.error('Error showing modal:', error);
            }
        };

        window.hideModal = (id) => {
            try {
                const modal = document.getElementById(id);
                if (!modal) return;
                
                modal.classList.remove('show');
                setTimeout(() => {
                    modal.classList.add('hidden');
                    document.body.style.overflow = '';
                }, 300);
            } catch (error) {
                console.error('Error hiding modal:', error);
            }
        };
    }

    closeAllModals() {
        try {
            ['editProfileSection', 'letterheadEditor', 'termsEditorSection', 'colorForm', 'invoiceCreationChoice', 'invoiceFormSection', 
             'showcaseUploadModal', 'manageShowcaseModal', 'editShowcaseModal', 'editProfileDataModal',
             'achievementsModal', 'officeLocationsModal', 'sharePortfolioModal']
                .forEach(id => window.hideModal(id));
        } catch (error) {
            console.error('Error closing modals:', error);
        }
    }

    setupInvoiceForm() {
        try {
            const form = document.getElementById('invoiceForm');
            const itemRows = document.getElementById('itemRows');
            const addItemBtn = document.getElementById('addItemBtn');
            const msToggle = document.getElementById('msToggle');
            const workmanshipInput = document.getElementById('workmanship');
            const discountInput = document.getElementById('discount');
            const discountTypeSelect = document.getElementById('discountType');
            
            // Set initial meter preference
            if (msToggle) {
                msToggle.value = this.meterPreference ? 'yes' : 'no';
                this.toggleMeterSquare(this.meterPreference);
            }
            
            // Handle meter toggle change
            if (msToggle) {
                msToggle.addEventListener('change', (e) => {
                    const enabled = e.target.value === 'yes';
                    this.saveMeterPreference(enabled);
                    this.toggleMeterSquare(enabled);
                });
            }
            
            // Add item button
            if (addItemBtn) {
                addItemBtn.addEventListener('click', () => this.addItemRow());
            }
            
            // Form submission
            if (form) {
                form.addEventListener('submit', (e) => this.saveInvoice(e));
            }
            
            // Add event listeners for immediate calculation updates
            if (workmanshipInput) {
                workmanshipInput.addEventListener('input', () => this.updateAmounts());
                workmanshipInput.addEventListener('change', () => this.updateAmounts());
            }
            
            if (discountInput) {
                discountInput.addEventListener('input', () => this.updateAmounts());
                discountInput.addEventListener('change', () => this.updateAmounts());
            }
            
            if (discountTypeSelect) {
                discountTypeSelect.addEventListener('change', () => this.updateAmounts());
            }
            
            // Set today's date as default
            const today = new Date().toISOString().split('T')[0];
            const dateInput = document.getElementById('invoiceDate');
            if (dateInput) dateInput.value = today;
            
            // Add first item row
            this.addItemRow();
            
            // Initialize amounts
            this.updateAmounts();
            
        } catch (error) {
            console.error('Error setting up invoice form:', error);
        }
    }

    addItemRow(data = {}) {
        try {
            const itemRows = document.getElementById('itemRows');
            if (!itemRows) return;
            
            const show = this.meterPreference;
            
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><input class="item" value="${this.escapeHtml(data.item || '')}" placeholder="Item Description" required></td>
                <td><div class="invoice-qty-fields" style="display:flex;gap:4px;align-items:center;min-width:118px"><input type="number" class="qty" step="0.01" min="0.01" value="${data.qty ?? 1}" required aria-label="Quantity" style="width:58%"><input type="text" class="qty-unit" value="${this.escapeHtml(data.qty_unit || '')}" placeholder="Unit" aria-label="Quantity unit" style="width:42%;min-width:52px"></div></td>
                <td class="meter-cell" style="${show ? '' : 'display:none'}">
                    <input type="number" class="meter" step="0.01" min="0.01" value="${data.meter || 1}" placeholder="M²">
                </td>
                <td><input type="number" class="price item-price" step="0.01" min="0" value="${data.price || 0}" placeholder="Unit Price" required></td>
                <td class="amount">0.00</td>
                <td><button type="button" class="remove-btn" title="Remove item">×</button></td>
            `;
            
            itemRows.appendChild(row);
            
            // Add input event listeners for all inputs
            const inputs = row.querySelectorAll('input');
            inputs.forEach(input => {
                input.addEventListener('input', () => this.updateAmounts());
                input.addEventListener('change', () => this.updateAmounts());
            });
            
            // Remove button
            const removeBtn = row.querySelector('.remove-btn');
            if (removeBtn) {
                removeBtn.addEventListener('click', () => {
                    if (itemRows.children.length > 1) {
                        row.remove();
                        this.updateAmounts();
                    } else {
                        this.showToast('At least one item is required', 'warning');
                    }
                });
            }
            
            this.updateAmounts();
        } catch (error) {
            console.error('Error adding item row:', error);
        }
    }

    toggleMeterSquare(show) {
        try {
            const meterHeaders = document.querySelectorAll('.meter-th');
            const meterCells = document.querySelectorAll('.meter-td, .meter-cell');
            
            meterHeaders.forEach(el => {
                if (el) el.style.display = show ? '' : 'none';
            });
            
            meterCells.forEach(el => {
                if (el) el.style.display = show ? '' : 'none';
            });

            if (!show) {
                // Reset all meter inputs to 1
                document.querySelectorAll('.meter').forEach(input => {
                    if (input) input.value = 1;
                });
            }

            this.updateAmounts();
        } catch (error) {
            console.error('Error toggling meter square:', error);
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    updateAmounts() {
        try {
            const itemRows = document.getElementById('itemRows');
            if (!itemRows) return;
            
            let subtotal = 0;
            let totalMeter = 0;
            const useMeter = this.meterPreference;
            let hasInvalidMeter = false;
            
            // Calculate subtotal from all items
            Array.from(itemRows.children).forEach(row => {
                const qtyInput = row.querySelector('.qty');
                const priceInput = row.querySelector('.price');
                const meterInput = row.querySelector('.meter');
                const amountDisplay = row.querySelector('.amount');
                
                const qty = parseFloat(qtyInput?.value) || 0;
                const price = parseFloat(priceInput?.value) || 0;
                const meter = useMeter ? (parseFloat(meterInput?.value) || 0) : 1;
                
                let amount = 0;
                
                if (useMeter) {
                    // Validate meter
                    if (meter <= 0) {
                        hasInvalidMeter = true;
                        if (meterInput) {
                            meterInput.style.borderColor = 'red';
                        }
                    } else if (meterInput) {
                        meterInput.style.borderColor = '';
                        totalMeter += meter;
                    }
                    amount = qty * price * meter;
                } else {
                    // When not using meter
                    amount = qty * price;
                    if (meterInput) {
                        meterInput.style.borderColor = '';
                    }
                }
                
                if (amountDisplay) {
                    amountDisplay.textContent = amount.toFixed(2);
                    amountDisplay.setAttribute('data-amount', amount);
                }
                
                subtotal += amount;
            });
            
            // Get workmanship and discount values
            const workmanshipInput = document.getElementById('workmanship');
            const discountInput = document.getElementById('discount');
            const discountTypeSelect = document.getElementById('discountType');
            
            const workmanship = workmanshipInput ? Math.max(0, parseFloat(workmanshipInput.value) || 0) : 0;
            const discountValue = discountInput ? Math.max(0, parseFloat(discountInput.value) || 0) : 0;
            const discountType = discountTypeSelect ? discountTypeSelect.value : 'percentage';
            
            // Calculate total BEFORE discount (including workmanship)
            const totalBeforeDiscount = subtotal + workmanship;
            
            // Calculate discount amount based on discount type
            let discountAmount = 0;
            if (discountType === 'percentage') {
                // Percentage discount: Apply to totalBeforeDiscount
                // Cap at 100% to avoid negative totals
                discountAmount = totalBeforeDiscount * (Math.min(discountValue, 100) / 100);
            } else {
                // Fixed amount discount: Apply the fixed amount (capped at totalBeforeDiscount)
                discountAmount = Math.min(discountValue, totalBeforeDiscount);
            }
            
            // Calculate FINAL total (never negative)
            const finalTotal = Math.max(0, totalBeforeDiscount - discountAmount);
            
            // Update ALL displays immediately
            const subtotalDisplay = document.getElementById('subtotalDisplay');
            const workmanshipDisplay = document.getElementById('workmanshipDisplay');
            const discountDisplay = document.getElementById('discountDisplay');
            const grandTotalDisplay = document.getElementById('grandTotalDisplay');
            const totalBeforeDiscountDisplay = document.getElementById('totalBeforeDiscountDisplay');
            
            if (subtotalDisplay) {
                subtotalDisplay.textContent = subtotal.toFixed(2);
            }
            
            if (workmanshipDisplay) {
                workmanshipDisplay.textContent = workmanship.toFixed(2);
            }
            
            if (discountDisplay) {
                discountDisplay.textContent = discountAmount.toFixed(2);
            }
            
            if (totalBeforeDiscountDisplay) {
                totalBeforeDiscountDisplay.textContent = totalBeforeDiscount.toFixed(2);
            }
            
            if (grandTotalDisplay) {
                grandTotalDisplay.textContent = `GHS ${finalTotal.toFixed(2)}`;
            }
            
            // Update meter total row
            const meterTotalRow = document.getElementById('meterTotalRow');
            const meterDisplay = document.getElementById('totalMeterDisplay');
            
            if (useMeter && meterTotalRow && meterDisplay) {
                meterTotalRow.style.display = '';
                meterDisplay.textContent = totalMeter.toFixed(2);
            } else if (meterTotalRow) {
                meterTotalRow.style.display = 'none';
            }
            
            // Show warning for invalid meter values
            const warningBanner = document.getElementById('meterWarning');
            if (warningBanner) {
                warningBanner.style.display = hasInvalidMeter ? 'block' : 'none';
            }
            
            // Store ALL values for saving
            this.currentSubtotal = subtotal;
            this.currentWorkmanship = workmanship;
            this.currentDiscount = discountValue;
            this.currentDiscountAmount = discountAmount;
            this.currentTotalBeforeDiscount = totalBeforeDiscount;
            this.currentTotal = finalTotal;
            this.currentTotalMeter = totalMeter;
            this.currentDiscountType = discountType;
            
        } catch (error) {
            console.error('Error updating amounts:', error);
            this.showToast('Error calculating invoice totals. Please check your inputs.', 'error');
        }
    }

    async saveInvoice(e) {
        if (this.isAdminPreview) { e?.preventDefault?.(); this.showToast('Read-only admin preview: invoices cannot be changed.', 'warning'); return; }
        if (!e) return;
        
        e.preventDefault();
        
        if (this.isOffline) {
            this.showToast('Cannot save invoice while offline', 'error');
            return;
        }

        // Re-check the real Auth session immediately before any private invoice write.
        // A cached activeUser object is never accepted as proof of identity.
        try {
            const { data: { user: sessionUser }, error: sessionError } = await supabase.auth.getUser();
            if (sessionError || !sessionUser ||
                sessionUser.id !== this.currentUser?.auth_user_id ||
                this.uid !== this.currentUser?.id) {
                this.showToast('Your secure session has expired. Please sign in again.', 'error');
                setTimeout(() => { window.location.href = './login.html'; }, 900);
                return;
            }
        } catch (sessionCheckError) {
            console.error('Invoice session verification failed:', sessionCheckError);
            this.showToast('Unable to verify your secure session. Please sign in again.', 'error');
            setTimeout(() => { window.location.href = './login.html'; }, 900);
            return;
        }
        
        try {
            // Validate form
            const customerNameInput = document.getElementById('customerName');
            if (!customerNameInput || !customerNameInput.value.trim()) {
                this.showToast('Customer name is required', 'error');
                return;
            }
            
            const customerName = customerNameInput.value.trim();
            
            const items = this.collectInvoiceItems();
            if (items.length === 0) {
                this.showToast('Please add at least one item', 'error');
                return;
            }
            
            // Validate items
            for (const item of items) {
                if (!item.item?.trim()) {
                    this.showToast('Item description is required', 'error');
                    return;
                }
                if (item.qty <= 0) {
                    this.showToast('Quantity must be greater than 0', 'error');
                    return;
                }
                if (item.price < 0) {
                    this.showToast('Price cannot be negative', 'error');
                    return;
                }
                if (this.meterPreference && item.meter <= 0) {
                    this.showToast('Meter value must be greater than 0', 'error');
                    return;
                }
            }
            
            const showMeter = this.meterPreference;
            
            const invoiceData = {
                user_id: this.uid,
                date: document.getElementById('invoiceDate')?.value || new Date().toISOString().split('T')[0],
                customer_name: customerName,
                customer_address: document.getElementById('customerAddress')?.value || '',
                discount: this.currentDiscount || 0,
                discount_type: this.currentDiscountType || 'percentage',
                workmanship: parseFloat(document.getElementById('workmanship')?.value) || 0,
                show_meter_square: showMeter,
                subtotal: this.currentSubtotal || 0,
                total: this.currentTotal || 0,
                total_meter: showMeter ? (this.currentTotalMeter || 0) : 0,
                created_by: this.currentUser?.username
            };
            
            let invoiceId;
            
            if (this.editMode) {
                // Update existing invoice
                const { error } = await supabase
                    .from('invoices')
                    .update(invoiceData)
                    .eq('id', this.editMode);
                
                if (error) throw error;
                invoiceId = this.editMode;
                
                // Delete old items
                await supabase.from('invoice_items').delete().eq('invoice_id', invoiceId);
            } else {
                // Create new invoice
                const { data, error } = await supabase
                    .from('invoices')
                    .insert([invoiceData])
                    .select()
                    .single();
                
                if (error) throw error;
                invoiceId = data.id;
            }
            
            // Save items
            const itemInserts = items.map(item => ({
                invoice_id: invoiceId,
                item: item.item,
                qty: item.qty,
                qty_unit: item.qty_unit || '',
                price: item.price,
                meter: showMeter ? (item.meter || 1) : 1,
                amount: item.amount
            }));
            
            const { error: itemsError } = await supabase
                .from('invoice_items')
                .insert(itemInserts);
            
            if (itemsError) throw itemsError;
            
            this.showToast(`Invoice ${this.editMode ? 'updated' : 'created'} successfully!`, 'success');
            window.hideModal('invoiceFormSection');
            this.editMode = null;
            
            // Reload data
            await Promise.all([
                this.loadStats(),
                this.renderInvoices()
            ]);
            
            // Select the new/updated invoice
            if (invoiceId) {
                const { data: newInvoice } = await supabase
                    .from('invoices')
                    .select('*')
                    .eq('id', invoiceId)
                    .single();
                
                if (newInvoice) {
                    await this.selectInvoice(newInvoice);
                }
            }
            
        } catch (error) {
            console.error('Save error:', error);
            const message = /row-level security|unauthorized|jwt|401/i.test(error?.message || '')
                ? 'Your secure session or invoice permissions need attention. Please sign in again.'
                : (error?.message || 'Failed to save invoice. Please try again.');
            this.showToast(message, 'error');
        }
    }

    collectInvoiceItems() {
        try {
            const itemRows = document.getElementById('itemRows');
            if (!itemRows) return [];
            
            const useMeter = this.meterPreference;
            
            return Array.from(itemRows.children)
                .filter(row => {
                    const itemInput = row.querySelector('.item');
                    return itemInput && itemInput.value.trim();
                })
                .map(row => {
                    const qty = parseFloat(row.querySelector('.qty')?.value) || 0;
                    const price = parseFloat(row.querySelector('.price')?.value) || 0;
                    const meter = useMeter ? (parseFloat(row.querySelector('.meter')?.value) || 0) : 1;
                    const amount = qty * price * meter;
                    
                    return {
                        item: row.querySelector('.item').value,
                        qty: qty,
                        qty_unit: row.querySelector('.qty-unit')?.value?.trim() || '',
                        price: price,
                        meter: meter,
                        amount: amount
                    };
                });
        } catch (error) {
            console.error('Error collecting invoice items:', error);
            return [];
        }
    }

    setupEditors() {
        try {
            // Check if Quill is available
            if (typeof Quill === 'undefined') {
                console.warn('Quill editor not available');
                return;
            }

            // Setup letterhead editor
            this.setupQuillEditor('letterheadInput', '#saveLetterheadBtn', async (content) => {
                const sanitizedContent = this.sanitizeHTML(content);
                const { error } = await supabase
                    .from('users')
                    .update({ letterhead: sanitizedContent })
                    .eq('id', this.uid);

                if (error) throw error;
                this.showToast('Letterhead saved successfully!', 'success');
            });

            // Setup terms editor
            this.setupQuillEditor('termsEditor', '#saveTermsBtn', async (content) => {
                const sanitizedContent = this.sanitizeHTML(content);
                const { error } = await supabase
                    .from('users')
                    .update({ terms: sanitizedContent })
                    .eq('id', this.uid);

                if (error) throw error;
                this.showToast('Terms & Conditions saved!', 'success');
            });

        } catch (error) {
            console.error('Error setting up editors:', error);
        }
    }

    setupQuillEditor(elementId, saveButtonId, saveCallback) {
        try {
            const editorElement = document.getElementById(elementId);
            if (!editorElement) return;

            const quill = new Quill(editorElement, {
                theme: 'snow',
                placeholder: elementId === 'letterheadInput' 
                    ? 'Enter your business details, contact information, and services offered...' 
                    : 'Enter your terms and conditions...',
                modules: {
                    toolbar: [
                        [{ header: [3, 4, false] }],
                        ['bold', 'italic', 'underline'],
                        [{ color: [] }, { background: [] }],
                        [{ list: 'ordered' }, { list: 'bullet' }],
                        ['link'],
                        ['clean']
                    ]
                }
            });

            this.quillInstances[elementId] = quill;

            const saveBtn = document.querySelector(saveButtonId);
            if (saveBtn) {
                saveBtn.addEventListener('click', async () => {
                    try {
                        await saveCallback(quill.root.innerHTML);
                        window.hideModal(elementId === 'letterheadInput' ? 'letterheadEditor' : 'termsEditorSection');
                    } catch (error) {
                        console.error('Save error:', error);
                        this.showToast('Failed to save', 'error');
                    }
                });
            }
        } catch (error) {
            console.error(`Error setting up Quill editor ${elementId}:`, error);
        }
    }

    sanitizeHTML(html) {
        try {
            const div = document.createElement('div');
            div.innerHTML = html;
            
            // Remove scripts and styles
            const scripts = div.querySelectorAll('script, style, iframe, frame, frameset');
            scripts.forEach(el => el.remove());
            
            const allowedTags = ['b', 'i', 'strong', 'em', 'u', 'a', 'p', 'br', 'h3', 'h4', 'ul', 'ol', 'li'];
            const allowedAttrs = ['href', 'target', 'style'];
            
            const walker = document.createTreeWalker(div, NodeFilter.SHOW_ELEMENT);
            while (walker.nextNode()) {
                const node = walker.currentNode;
                
                if (!allowedTags.includes(node.tagName.toLowerCase())) {
                    node.replaceWith(...node.childNodes);
                    continue;
                }
                
                Array.from(node.attributes).forEach(attr => {
                    if (!allowedAttrs.includes(attr.name)) {
                        node.removeAttribute(attr.name);
                    }
                });
                
                if (node.tagName.toLowerCase() === 'a') {
                    node.setAttribute('target', '_blank');
                    node.setAttribute('rel', 'noopener noreferrer');
                }
            }
            
            return div.innerHTML;
        } catch (error) {
            console.error('Error sanitizing HTML:', error);
            return html;
        }
    }

    setupStatsUI() {
        try {
            // Initialize stat cards with loading state
            document.querySelectorAll('.stat-card').forEach(card => {
                if (card) card.classList.add('loading');
            });
        } catch (error) {
            console.error('Error setting up stats UI:', error);
        }
    }

    async loadStats() {
        if (!this.uid) return;

        const toLocalDate = value => {
            if (!value) return null;
            const raw = String(value).slice(0, 10);
            const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const date = match
                ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
                : new Date(value);
            if (Number.isNaN(date.getTime())) return null;
            return new Date(date.getFullYear(), date.getMonth(), date.getDate());
        };
        const inRange = (date, start, endExclusive) => date && date >= start && date < endExclusive;
        const changePercent = (current, previous) => previous > 0
            ? Number((((current - previous) / previous) * 100).toFixed(1))
            : (current > 0 ? null : 0);

        try {
            const [{ data: invoices, error }, { data: showcaseItems, error: showcaseError }] = await Promise.all([
                supabase.from('invoices').select('total, date, created_at').eq('user_id', this.uid),
                supabase.from('showcase_items').select('created_at').eq('user_id', this.uid).eq('is_active', true)
            ]);
            if (error) throw error;
            if (showcaseError) console.warn('Showcase trend data unavailable:', showcaseError);

            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
            const currentEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
            const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const previousMonthDays = Math.min(today.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate());
            const previousEnd = new Date(previousStart.getFullYear(), previousStart.getMonth(), previousMonthDays + 1);

            const rows = invoices || [];
            let totalRevenue = 0;
            let currentMonthRevenue = 0;
            let previousMonthRevenue = 0;
            let currentMonthInvoices = 0;
            let previousMonthInvoices = 0;

            rows.forEach(invoice => {
                const amount = Number(invoice.total) || 0;
                const date = toLocalDate(invoice.date || invoice.created_at);
                totalRevenue += amount;
                if (inRange(date, currentStart, currentEnd)) {
                    currentMonthRevenue += amount;
                    currentMonthInvoices++;
                } else if (inRange(date, previousStart, previousEnd)) {
                    previousMonthRevenue += amount;
                    previousMonthInvoices++;
                }
            });

            const activeShowcase = showcaseItems || [];
            const currentMonthShowcase = activeShowcase.filter(item => inRange(toLocalDate(item.created_at), currentStart, currentEnd)).length;
            const previousMonthShowcase = activeShowcase.filter(item => inRange(toLocalDate(item.created_at), previousStart, previousEnd)).length;

            this.stats = {
                totalInvoices: rows.length,
                totalRevenue,
                monthRevenue: currentMonthRevenue,
                showcaseCount: activeShowcase.length,
                currentMonthInvoices,
                previousMonthInvoices,
                previousMonthRevenue,
                currentMonthShowcase,
                previousMonthShowcase,
                revenueTrend: changePercent(currentMonthRevenue, previousMonthRevenue),
                invoicesTrend: changePercent(currentMonthInvoices, previousMonthInvoices),
                showcaseTrend: changePercent(currentMonthShowcase, previousMonthShowcase)
            };

            this.updateStatsUI();
        } catch (error) {
            console.error('Failed to load dashboard statistics:', error);
            this.showToast('Failed to load statistics. Please refresh to try again.', 'error');
        }
    }

    updateStatsUI() {
        const trendText = (current, previous) => {
            if (previous === 0) return current > 0 ? 'NEW' : '0.0%';
            const percent = ((current - previous) / previous) * 100;
            return `${percent >= 0 ? '↑' : '↓'} ${Math.abs(percent).toFixed(1)}%`;
        };
        const trendClass = (current, previous) => previous === 0
            ? (current > 0 ? 'trend-up' : 'stat-trend')
            : (current >= previous ? 'trend-up' : 'trend-down');
        const setTrend = (id, current, previous) => {
            const element = document.getElementById(id);
            if (!element) return;
            element.textContent = trendText(current, previous);
            element.className = `stat-trend ${trendClass(current, previous)}`;
        };
        const setValue = (id, value, formatter = value => String(value)) => {
            const element = document.getElementById(id);
            if (!element) return;
            element.textContent = formatter(value);
            element.closest('.stat-card')?.classList.remove('loading');
        };

        setValue('totalInvoices', this.stats.totalInvoices);
        setTrend('invoicesTrend', this.stats.currentMonthInvoices, this.stats.previousMonthInvoices);
        setValue('invoicesDetail', this.stats.currentMonthInvoices,
            current => `This month: ${current} · Previous period: ${this.stats.previousMonthInvoices}`);

        setValue('totalRevenue', this.stats.totalRevenue,
            value => `GHS ${value.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        setTrend('revenueTrend', this.stats.monthRevenue, this.stats.previousMonthRevenue);
        setValue('revenueDetail', this.stats.monthRevenue,
            current => `Month to date: GHS ${current.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · Previous: GHS ${this.stats.previousMonthRevenue.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

        setValue('monthRevenue', this.stats.monthRevenue,
            value => `GHS ${value.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        setTrend('monthTrend', this.stats.monthRevenue, this.stats.previousMonthRevenue);
        setValue('monthDetail', this.stats.monthRevenue, () => 'Compared with the same number of days last month');

        setValue('showcaseCount', this.stats.showcaseCount);
        setTrend('showcaseTrend', this.stats.currentMonthShowcase, this.stats.previousMonthShowcase);
        setValue('showcaseDetail', this.stats.currentMonthShowcase,
            current => `Added this month: ${current} · Previous period: ${this.stats.previousMonthShowcase}`);
    }

    setupEventListeners() {
        try {
            this.setupProfileEditor();
            this.setupColorCustomization();
            this.setupToggleViewButtons();
            
            // Setup all modal and button event listeners
            this.setupModalEventListeners();

        } catch (error) {
            console.error('Error setting up event listeners:', error);
        }
    }

    setupModalEventListeners() {
        try {
            // Invoice buttons
            this.setupButtonListener('newInvoiceBtn', (event) => {
                event?.preventDefault();
                window.showModal('invoiceCreationChoice');
            });
            
            this.setupButtonListener('hnewInvoiceBtn', (event) => {
                event?.preventDefault();
                window.showModal('invoiceCreationChoice');
            });

            // Showcase buttons
            this.setupButtonListener('showcaseBtn', () => {
                window.location.href = `./showcase.html?uid=${this.uid}`;
            });
            
            this.setupButtonListener('hshowcaseBtn', () => {
                window.location.href = `./showcase.html?uid=${this.uid}`;
            });

            // Letterhead Editor
            this.setupButtonListener('toggleLetterheadBtn', () => {
                this.closeAllModals();
                const letterheadQuill = this.quillInstances['letterheadInput'];
                if (letterheadQuill && this.currentUser) {
                    letterheadQuill.root.innerHTML = this.currentUser.letterhead || '';
                }
                window.showModal('letterheadEditor');
            });

            this.setupButtonListener('htoggleLetterheadBtn', () => {
                this.closeAllModals();
                const letterheadQuill = this.quillInstances['letterheadInput'];
                if (letterheadQuill && this.currentUser) {
                    letterheadQuill.root.innerHTML = this.currentUser.letterhead || '';
                }
                window.showModal('letterheadEditor');
            });

            // Terms Editor
            this.setupButtonListener('toggleTermsEditorBtn', () => {
                this.openTermsEditor();
            });

            this.setupButtonListener('htoggleTermsEditorBtn', () => {
                this.openTermsEditor();
            });

            // Cancel buttons
            document.querySelectorAll('.cancel-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const modal = e.target.closest('.modal');
                    if (modal) {
                        window.hideModal(modal.id);
                    }
                });
            });

        } catch (error) {
            console.error('Error setting up modal event listeners:', error);
        }
    }

    setupButtonListener(id, handler) {
        const button = document.getElementById(id);
        if (button) {
            button.addEventListener('click', handler);
        }
    }

    openTermsEditor() {
        this.closeAllModals();
        
        const fallbackTerms = `
<h4>🚚 Delivery Terms</h4>
<p><strong>Delivery Location:</strong> Delivery is made to the address provided by the client. Additional charges may apply for difficult access or locations beyond standard service areas.</p>
<p><strong>Installation:</strong> For items requiring on-site assembly or fitting, our team will coordinate a suitable time with the client after delivery.</p>
<p><strong>Ownership:</strong> Ownership of goods transfers only upon full payment.</p>
<p><strong>Delays:</strong> While we strive for timely delivery, unforeseen delays (such as material shortages or extreme weather) will be communicated promptly.</p>

<h4>💰 Payment Terms</h4>
<p><strong>Deposit Requirement:</strong> A minimum 70% deposit is required to begin production. The remaining 30% is due on delivery or installation.</p>
<p><strong>Accepted Methods:</strong> We accept bank transfers, mobile money, Cash and verified digital payments.</p>
<p><strong>Late Payments:</strong> Payments made beyond the agreed terms may attract a fee of 5% per week of the outstanding balance.</p>
<p><strong>Cancellations:</strong> Orders canceled after production begins may incur material and labor deductions.</p>
<p><strong>Refunds:</strong> Custom orders are non-refundable once materials are purchased or production begins.</p>
`;
        
        const savedTerms = (this.currentUser?.terms || '').trim();
        const isEmpty = !savedTerms || savedTerms === '<p><br></p>' || savedTerms.replace(/<[^>]*>/g, '').trim() === '';
        
        const termsQuill = this.quillInstances['termsEditor'];
        if (termsQuill) {
            termsQuill.root.innerHTML = isEmpty ? fallbackTerms : savedTerms;
        }
        
        window.showModal('termsEditorSection');
    }

    setupToggleViewButtons() {
        try {
            // Toggle between grid and list view
            const toggleViewBtn = document.getElementById('toggleView');
            const viewAllBtn = document.getElementById('viewAll');
            
            if (toggleViewBtn) {
                toggleViewBtn.addEventListener('click', () => {
                    const invoicesContainer = document.getElementById('conversations');
                    if (invoicesContainer) {
                        const isGridView = invoicesContainer.classList.contains('grid-view');
                        invoicesContainer.classList.toggle('grid-view');
                        invoicesContainer.classList.toggle('list-view');
                        
                        const icon = toggleViewBtn.querySelector('svg');
                        if (icon) {
                            icon.innerHTML = isGridView 
                                ? '<use href="#list-icon"></use>' 
                                : '<use href="#grid-icon"></use>';
                            toggleViewBtn.title = isGridView ? 'Switch to list view' : 'Switch to grid view';
                        }
                        
                        this.showToast(`Switched to ${isGridView ? 'list' : 'grid'} view`, 'info');
                    }
                });
            }
            
            if (viewAllBtn) {
                viewAllBtn.addEventListener('click', () => {
                    // Show all invoices (remove any filters)
                    const searchInput = document.getElementById('invoiceSearch');
                    if (searchInput) {
                        searchInput.value = '';
                    }
                    
                    document.querySelectorAll('.conversation-item').forEach(item => {
                        if (item) item.style.display = '';
                    });
                    
                    this.showToast('Showing all invoices', 'info');
                });
            }
        } catch (error) {
            console.error('Error setting up toggle view buttons:', error);
        }
    }

    setupProfileEditor() {
        try {
            const editProfileBtn = document.getElementById('editProfileBtn');
            const heditProfileBtn = document.getElementById('heditProfileBtn');
            const saveProfileBtn = document.getElementById('saveProfileBtn');
            const usernameSuggestions = document.getElementById('usernameSuggestions');
            
            const showEditor = () => {
                const editNameInput = document.getElementById('editNameInput');
                const editPhoneInput = document.getElementById('editPhoneInput');
                
                if (editNameInput) editNameInput.value = this.currentUser?.full_name || '';
                if (editPhoneInput) editPhoneInput.value = this.currentUser?.phone || '';
                
                // Clear logo input
                const logoInput = document.getElementById('editLogoInput');
                if (logoInput) logoInput.value = '';
                
                // Clear username suggestions
                if (usernameSuggestions) usernameSuggestions.innerHTML = '';
                
                this.selectedUsername = null;
                
                window.showModal('editProfileSection');
            };

            if (editProfileBtn) editProfileBtn.addEventListener('click', showEditor);
            if (heditProfileBtn) heditProfileBtn.addEventListener('click', showEditor);

            // Generate username suggestions
            const editNameInput = document.getElementById('editNameInput');
            if (editNameInput) {
                editNameInput.addEventListener('input', async (e) => {
                    const fullName = e.target.value.trim();
                    if (fullName.length < 3) {
                        if (usernameSuggestions) usernameSuggestions.innerHTML = '';
                        return;
                    }
                    
                    const suggestions = await this.generateUsernameSuggestions(fullName);
                    this.displayUsernameSuggestions(suggestions, usernameSuggestions);
                });
            }

            if (saveProfileBtn) {
                saveProfileBtn.addEventListener('click', async () => {
                    await this.saveProfile();
                });
            }
        } catch (error) {
            console.error('Error setting up profile editor:', error);
        }
    }

    async generateUsernameSuggestions(fullName) {
        try {
            const parts = fullName.toLowerCase().split(/\s+/).filter(p => p.length > 2);
            if (parts.length === 0) return [];
            
            const candidates = [];
            
            // Generate various username combinations
            if (parts.length >= 2) {
                candidates.push(`${parts[0]}_${parts[1]}`);
                candidates.push(`${parts[0]}${parts[1]}`);
            }
            
            if (parts.length >= 3) {
                candidates.push(`${parts[0]}_${parts[2]}`);
            }
            
            // Add some random options
            candidates.push(`${parts[0]}${Math.floor(100 + Math.random() * 900)}`);
            candidates.push(`${parts[0]}_${Math.floor(100 + Math.random() * 900)}`);
            
            // Check availability
            const available = [];
            for (const candidate of candidates.slice(0, 5)) {
                const { data } = await supabase
                    .from('users')
                    .select('id')
                    .eq('username', candidate)
                    .neq('id', this.uid)
                    .maybeSingle();
                
                if (!data) available.push(candidate);
                if (available.length >= 3) break;
            }
            
            return available;
        } catch (error) {
            console.error('Error generating username suggestions:', error);
            return [];
        }
    }

    displayUsernameSuggestions(suggestions, container) {
        try {
            if (!container) return;
            
            if (suggestions.length === 0) {
                container.innerHTML = '<div class="no-suggestions">No suggestions available</div>';
                return;
            }
            
            container.innerHTML = suggestions
                .map(name => `<button class="username-suggestion" data-username="${name}">${name}</button>`)
                .join('');
            
            container.querySelectorAll('.username-suggestion').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const username = e.target.dataset.username;
                    this.selectedUsername = username;
                    
                    // Highlight selected suggestion
                    container.querySelectorAll('.username-suggestion').forEach(b => {
                        b.classList.remove('selected');
                    });
                    e.target.classList.add('selected');
                });
            });
        } catch (error) {
            console.error('Error displaying username suggestions:', error);
        }
    }

    async saveProfile() {
        try {
            const editNameInput = document.getElementById('editNameInput');
            const editPhoneInput = document.getElementById('editPhoneInput');
            
            if (!editNameInput || !editPhoneInput) {
                this.showToast('Form elements not found', 'error');
                return;
            }
            
            const full_name = editNameInput.value.trim();
            const phone = editPhoneInput.value.trim();
            
            if (!full_name || !phone) {
                this.showToast('Full name and phone number are required', 'error');
                return;
            }

            // Validate Ghana phone number
            let cleanedPhone = phone.replace(/\D/g, '');
            if (cleanedPhone.startsWith('0')) {
                cleanedPhone = '233' + cleanedPhone.slice(1);
            }
            if (cleanedPhone.startsWith('+233')) {
                cleanedPhone = cleanedPhone.replace('+', '');
            }
            
            if (cleanedPhone.length !== 12 || !cleanedPhone.startsWith('233')) {
                this.showToast('Please enter a valid Ghana phone number (e.g., 0541234567)', 'error');
                return;
            }

            const updates = { 
                full_name, 
                phone: cleanedPhone 
            };
            
            // Handle logo upload
            const logoInput = document.getElementById('editLogoInput');
            if (logoInput?.files?.length > 0) {
                const logoUrl = await this.uploadLogo(logoInput.files[0]);
                updates.logo_url = logoUrl;
            }
            
            // Handle username if changed
            if (this.selectedUsername && this.selectedUsername !== this.currentUser?.username) {
                updates.username = this.selectedUsername;
            }

            const { error } = await supabase
                .from('users')
                .update(updates)
                .eq('id', this.uid);

            if (error) {
                if (error.message.includes('username')) {
                    this.showToast('Username already taken. Please choose another.', 'error');
                } else {
                    throw error;
                }
                return;
            }

            this.showToast('Profile updated successfully!', 'success');
            window.hideModal('editProfileSection');
            
            // Reload page after a delay to show changes
            setTimeout(() => window.location.reload(), 1000);
            
        } catch (error) {
            console.error('Profile update error:', error);
            this.showToast('Failed to update profile', 'error');
        }
    }

    async uploadLogo(file) {
        try {
            if (!file.type.startsWith('image/')) {
                throw new Error('Please upload an image file');
            }
            
            if (file.size > 5 * 1024 * 1024) { // 5MB limit
                throw new Error('Image size should be less than 5MB');
            }
            
            const fileExt = file.name.split('.').pop();
            const fileName = `user-${this.uid}/logo-${Date.now()}.${fileExt}`;
            const filePath = `logos/${fileName}`;

            const { error: uploadError } = await supabase.storage
                .from('media')
                .upload(filePath, file, { 
                    upsert: true,
                    cacheControl: '3600'
                });

            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage
                .from('media')
                .getPublicUrl(filePath);

            return publicUrl;
        } catch (error) {
            console.error('Error uploading logo:', error);
            throw error;
        }
    }

    setupColorCustomization() {
        try {
            const customizeBtn = document.getElementById('customizeColorsBtn');
            const hcustomizeBtn = document.getElementById('hcustomizeColorsBtn');
            const saveColorsBtn = document.getElementById('saveColorsBtn');
            const cancelColorsBtn = document.getElementById('cancelColorsBtn');
            const resetColorsBtn = document.getElementById('resetColorsBtn');

            const showColorEditor = async () => {
                this.closeAllModals();
                
                const { data: user } = await supabase
                    .from('users')
                    .select('primary_color, accent_color, text_color')
                    .eq('id', this.uid)
                    .single();

                if (!user) {
                    this.showToast('Failed to load user colors', 'error');
                    return;
                }

                this.originalColors = {
                    primary: user.primary_color || '#0086ca',
                    accent: user.accent_color || '#f2f5f8',
                    text: user.text_color || '#333333'
                };

                const primaryColorInput = document.getElementById('primaryColor');
                const accentColorInput = document.getElementById('accentColor');
                const textColorInput = document.getElementById('textColor');
                
                if (primaryColorInput) primaryColorInput.value = this.originalColors.primary;
                if (accentColorInput) accentColorInput.value = this.originalColors.accent;
                if (textColorInput) textColorInput.value = this.originalColors.text;

                window.showModal('colorForm');
            };

            if (customizeBtn) customizeBtn.addEventListener('click', showColorEditor);
            if (hcustomizeBtn) hcustomizeBtn.addEventListener('click', showColorEditor);

            // Live preview of color changes
            ['primaryColor', 'accentColor', 'textColor'].forEach(id => {
                const input = document.getElementById(id);
                if (input) {
                    input.addEventListener('input', (e) => {
                        const colors = {
                            primary_color: document.getElementById('primaryColor')?.value || '#0086ca',
                            accent_color: document.getElementById('accentColor')?.value || '#f2f5f8',
                            text_color: document.getElementById('textColor')?.value || '#333333'
                        };
                        this.applyUserBranding({ ...this.currentUser, ...colors });
                    });
                }
            });

            if (saveColorsBtn) {
                saveColorsBtn.addEventListener('click', async () => {
                    const colors = {
                        primary_color: document.getElementById('primaryColor')?.value || '#0086ca',
                        accent_color: document.getElementById('accentColor')?.value || '#f2f5f8',
                        text_color: document.getElementById('textColor')?.value || '#333333'
                    };

                    try {
                        const { error } = await supabase
                            .from('users')
                            .update(colors)
                            .eq('id', this.uid);

                        if (error) throw error;

                        this.showToast('Colors updated successfully!', 'success');
                        window.hideModal('colorForm');
                        
                        // Update activeUser in localStorage
                        if (this.activeUser) {
                            this.activeUser = { ...this.activeUser, ...colors };
                            localStorage.setItem('activeUser', JSON.stringify(this.activeUser));
                        }
                        
                        // Reload after a delay
                        setTimeout(() => window.location.reload(), 1000);
                        
                    } catch (error) {
                        console.error('Color save error:', error);
                        this.showToast('Failed to save colors', 'error');
                    }
                });
            }

            if (cancelColorsBtn) {
                cancelColorsBtn.addEventListener('click', () => {
                    // Restore original colors
                    this.applyUserBranding({ ...this.currentUser, ...this.originalColors });
                    window.hideModal('colorForm');
                });
            }

            if (resetColorsBtn) {
                resetColorsBtn.addEventListener('click', () => {
                    const defaultColors = {
                        primary_color: '#0086ca',
                        accent_color: '#f2f5f8',
                        text_color: '#333333'
                    };
                    
                    const primaryColorInput = document.getElementById('primaryColor');
                    const accentColorInput = document.getElementById('accentColor');
                    const textColorInput = document.getElementById('textColor');
                    
                    if (primaryColorInput) primaryColorInput.value = defaultColors.primary_color;
                    if (accentColorInput) accentColorInput.value = defaultColors.accent_color;
                    if (textColorInput) textColorInput.value = defaultColors.text_color;
                    
                    this.applyUserBranding({ ...this.currentUser, ...defaultColors });
                });
            }
        } catch (error) {
            console.error('Error setting up color customization:', error);
        }
    }

    resetInvoiceForm() {
        try {
            const form = document.getElementById('invoiceForm');
            if (form) {
                form.reset();
                const title = document.getElementById('invoiceFormTitle');
                if (title) title.textContent = 'Create New Invoice';
            }
            
            const itemRows = document.getElementById('itemRows');
            if (itemRows) itemRows.innerHTML = '';
            
            const today = new Date().toISOString().split('T')[0];
            const dateInput = document.getElementById('invoiceDate');
            if (dateInput) dateInput.value = today;
            
            const msToggle = document.getElementById('msToggle');
            if (msToggle) {
                msToggle.value = this.meterPreference ? 'yes' : 'no';
                this.toggleMeterSquare(this.meterPreference);
            }
            
            this.addItemRow();
            this.editMode = null;
        } catch (error) {
            console.error('Error resetting invoice form:', error);
        }
    }

    async renderInvoices() {
        const conversationsList = document.getElementById('conversations');
        if (!conversationsList) {
            console.error('Conversations list element not found');
            return;
        }

        // Show loading state
        conversationsList.innerHTML = `
            <div class="loading-invoices">
                <div class="spinner"></div>
                <p>Loading invoices...</p>
            </div>
        `;

        try {
            const { data: invoices, error } = await supabase
                .from('invoices')
                .select('*')
                .eq('user_id', this.uid)
                .or('is_deleted.is.null,is_deleted.eq.false')
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Error fetching invoices:', error);
                throw error;
            }

            this.invoices = invoices || [];
            console.log('Invoices loaded:', this.invoices.length);

            if (this.invoices.length === 0) {
                conversationsList.innerHTML = `
                    <div class="empty-conversations">
                        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--text-light)" stroke-width="1.5">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                        </svg>
                        <h3>No Invoices Yet</h3>
                        <p>Create your first invoice to get started</p>
                        <button id="createFirstInvoice" class="btn-primary">Create First Invoice</button>
                        <button id="showDeletedInvoicesEmpty" class="btn-secondary btn-small" style="margin-top:10px">Recently deleted invoices</button>
                    </div>
                `;

                const createBtn = document.getElementById('createFirstInvoice');
                if (createBtn) {
                    createBtn.addEventListener('click', () => {
                        window.showModal('invoiceCreationChoice');
                    });
                }
                document.getElementById('showDeletedInvoicesEmpty')?.addEventListener('click', () => this.showDeletedInvoices());

                return;
            }

            conversationsList.innerHTML = '';
            const trashButton = document.createElement('button');
            trashButton.type = 'button';
            trashButton.className = 'btn-secondary btn-small';
            trashButton.style.cssText = 'width:calc(100% - 16px);margin:8px;justify-content:center';
            trashButton.innerHTML = '<i class="fas fa-trash-restore"></i> Recently deleted invoices';
            trashButton.addEventListener('click', () => this.showDeletedInvoices());
            conversationsList.appendChild(trashButton);

            // Load items for each invoice
            for (const invoice of this.invoices) {
                const { data: items } = await supabase
                    .from('invoice_items')
                    .select('*')
                    .eq('invoice_id', invoice.id);

                invoice.items = items || [];
                
                const conversationItem = this.createConversationItem(invoice);
                if (conversationItem) {
                    conversationsList.appendChild(conversationItem);
                }
            }
            
            // Setup search functionality
            this.setupInvoiceSearch();
            
            // Select the first invoice by default if none selected
            if (this.invoices.length > 0 && !this.selectedInvoice) {
                await this.selectInvoice(this.invoices[0]);
            }

        } catch (error) {
            console.error('Error rendering invoices:', error);
            conversationsList.innerHTML = `
                <div class="empty-conversations">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--text-light)" stroke-width="1.5">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <h3>Failed to Load Invoices</h3>
                    <p>Please check your connection and try again</p>
                    <button onclick="window.location.reload()" class="btn-secondary">Retry</button>
                </div>
            `;
        }
    }

    async showDeletedInvoices() {
        const existing = document.getElementById('vsbilDeletedInvoicesOverlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'vsbilDeletedInvoicesOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(8,20,32,.62);display:flex;align-items:center;justify-content:center;padding:16px';
        const panel = document.createElement('section');
        panel.style.cssText = 'width:min(620px,100%);max-height:82vh;overflow:auto;background:#fff;color:#172b3a;border-radius:14px;padding:18px;box-shadow:0 20px 70px rgba(0,0,0,.3)';
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px';
        const title = document.createElement('h3');
        title.textContent = 'Recently deleted invoices';
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn-secondary btn-small';
        close.textContent = 'Close';
        close.addEventListener('click', () => overlay.remove());
        header.append(title, close);
        const list = document.createElement('div');
        list.textContent = 'Loading deleted invoices…';
        panel.append(header, list);
        overlay.appendChild(panel);
        overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);

        try {
            const { data, error } = await supabase.from('invoices')
                .select('id,customer_name,date,total,created_at')
                .eq('user_id', this.uid)
                .eq('is_deleted', true)
                .order('created_at', { ascending: false })
                .limit(50);
            if (error) throw error;
            list.replaceChildren();
            if (!data?.length) {
                const empty = document.createElement('p');
                empty.textContent = 'There are no deleted invoices to restore.';
                list.appendChild(empty);
                return;
            }
            data.forEach(invoice => {
                const row = document.createElement('div');
                row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid #e2e8f0';
                const details = document.createElement('div');
                const name = document.createElement('strong');
                name.textContent = invoice.customer_name || 'Untitled invoice';
                const meta = document.createElement('div');
                meta.style.cssText = 'font-size:12px;color:#64748b;margin-top:4px';
                meta.textContent = (invoice.date || invoice.created_at || '') + (invoice.total != null ? ' · Total ' + invoice.total : '');
                details.append(name, meta);
                const restore = document.createElement('button');
                restore.type = 'button';
                restore.className = 'btn-primary btn-small';
                restore.textContent = 'Restore';
                restore.addEventListener('click', async () => {
                    restore.disabled = true;
                    restore.textContent = 'Restoring…';
                    try {
                        const { data: restored, error: restoreError } = await supabase.from('invoices')
                            .update({ is_deleted: false })
                            .eq('id', invoice.id)
                            .eq('user_id', this.uid)
                            .eq('is_deleted', true)
                            .select('id')
                            .maybeSingle();
                        if (restoreError) throw restoreError;
                        if (!restored) throw new Error('This invoice could not be restored.');
                        this.selectedInvoice = null;
                        overlay.remove();
                        await this.renderInvoices();
                        await this.loadStats();
                        this.showToast('Invoice restored successfully.', 'success');
                    } catch (error) {
                        restore.disabled = false;
                        restore.textContent = 'Restore';
                        this.showToast(error.message || 'Could not restore this invoice.', 'error');
                    }
                });
                row.append(details, restore);
                list.appendChild(row);
            });
        } catch (error) {
            list.textContent = error.message || 'Could not load deleted invoices.';
        }
    }

    createConversationItem(invoice) {
        try {
            const div = document.createElement('div');
            div.className = 'conversation-item';
            div.dataset.invoiceId = invoice.id;
            
            const firstLetter = invoice.customer_name ? invoice.customer_name.charAt(0).toUpperCase() : '?';
            const avatarColor = this.getAvatarColor(invoice.customer_name);
            
            const invoiceDate = new Date(invoice.date || invoice.created_at);
            const formattedDate = invoiceDate.toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short'
            });
            
            const addressPreview = invoice.customer_address 
                ? (invoice.customer_address.length > 30 
                    ? invoice.customer_address.substring(0, 30) + '...' 
                    : invoice.customer_address)
                : 'No address';
            
            div.innerHTML = `
                <div class="conversation-avatar" style="background: ${avatarColor}">${firstLetter}</div>
                <div class="conversation-details">
                    <div class="conversation-name">${this.escapeHtml(invoice.customer_name || 'Unknown Customer')}</div>
                    <div class="conversation-preview">${this.escapeHtml(addressPreview)}</div>
                </div>
                <div class="conversation-meta">
                    <div class="conversation-amount">GHS ${(invoice.total || 0).toFixed(2)}</div>
                    <div class="conversation-date">${formattedDate}</div>
                    <div class="conversation-actions">
                        <button class="btn-icon edit-invoice-btn" title="Edit Invoice">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="0" stroke="currentColor" stroke-width="2">
                                <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3Z" />
                            </svg>
                        </button>
                        <button class="btn-icon share-invoice-btn" title="Share Invoice">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="0" stroke="currentColor" stroke-width="2">
                                <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/>
                            </svg>
                        </button>
                        <button class="btn-icon delete-invoice-btn" title="Delete Invoice">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="0" stroke="currentColor" stroke-width="2">
                                <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                            </svg>
                        </button>
                    </div>
                </div>
            `;

            // Select invoice on click
            div.addEventListener('click', (e) => {
                if (e.target.closest('.conversation-actions')) return;
                this.selectInvoice(invoice);
            });
            

            // Edit button
            const editBtn = div.querySelector('.edit-invoice-btn');
            if (editBtn) {
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.loadInvoiceForEdit(invoice);
                });
            }

            // Share button
            const shareBtn = div.querySelector('.share-invoice-btn');
            if (shareBtn) {
                shareBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.shareInvoice(invoice.id);
                });
            }

            // Delete button
            const deleteBtn = div.querySelector('.delete-invoice-btn');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.deleteInvoice(invoice.id);
                });
            }

            return div;
        } catch (error) {
            console.error('Error creating conversation item:', error);
            return null;
        }
    }

    getAvatarColor(name) {
        try {
            if (!name) return '#0086ca';
            
            const colors = [
                '#0086ca', // Primary blue
                '#10b981', // Success green
                '#f59e0b', // Warning orange
                '#ef4444', // Error red
                '#8b5cf6', // Purple
                '#ec4899', // Pink
                '#06b6d4', // Cyan
                '#84cc16', // Lime
            ];
            
            let hash = 0;
            for (let i = 0; i < name.length; i++) {
                hash = name.charCodeAt(i) + ((hash << 5) - hash);
            }
            
            return colors[Math.abs(hash) % colors.length];
        } catch (error) {
            console.error('Error getting avatar color:', error);
            return '#0086ca';
        }
    }

    async selectInvoice(invoice) {
        try {
            // Remove active class from all items
            document.querySelectorAll('.conversation-item').forEach(item => {
                item.classList.remove('active');
            });
            
            // Add active class to selected item
            const selectedItem = document.querySelector(`[data-invoice-id="${invoice.id}"]`);
            if (selectedItem) {
                selectedItem.classList.add('active');
            }
            
            this.selectedInvoice = invoice;
            
            // Load items if not already loaded
            if (!invoice.items || invoice.items.length === 0) {
                const { data: items } = await supabase
                    .from('invoice_items')
                    .select('*')
                    .eq('invoice_id', invoice.id);
                invoice.items = items || [];
            }
            
            // Update preview
            this.updateInvoicePreview(invoice);
        } catch (error) {
            console.error('Error selecting invoice:', error);
        }
    }

    updateInvoicePreview(invoice) {
        try {
            const previewAvatar = document.getElementById('previewAvatar');
            const previewCustomerName = document.getElementById('previewCustomerName');
            const previewInvoiceDate = document.getElementById('previewInvoiceDate');
            const previewContent = document.getElementById('previewContent');
            const mobilePreviewContent = document.getElementById('mobilePreviewContent');
            const previewFooter = document.getElementById('previewFooter');
            
            // Update header info
            if (previewAvatar) {
                const firstLetter = invoice.customer_name ? invoice.customer_name.charAt(0).toUpperCase() : '?';
                const avatarColor = this.getAvatarColor(invoice.customer_name);
                previewAvatar.textContent = firstLetter;
                previewAvatar.style.background = avatarColor;
            }
            
            if (previewCustomerName) {
                previewCustomerName.textContent = invoice.customer_name || 'Unknown Customer';
            }
            
            if (previewInvoiceDate) {
                const invoiceDate = new Date(invoice.date || invoice.created_at);
                previewInvoiceDate.textContent = invoiceDate.toLocaleDateString('en-GB', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                });
            }
            
            // Generate preview HTML
            const previewHTML = this.generateInvoicePreviewHTML(invoice);
            
            if (previewContent) {
                previewContent.innerHTML = previewHTML;
            }
            
            if (mobilePreviewContent) {
                mobilePreviewContent.innerHTML = previewHTML;
            }
            
            // Show footer with actions
            if (previewFooter) {
                previewFooter.style.display = 'flex';
            }
            
            // Setup preview actions
            this.setupPreviewActions(invoice);
            
            // Show mobile preview on small screens
            if (window.innerWidth < 768) {
                // Check if mobile preview function exists
                if (typeof window.showMobilePreview === 'function') {
                    window.showMobilePreview();
                }
            }
        } catch (error) {
            console.error('Error updating invoice preview:', error);
        }
    }

    generateInvoicePreviewHTML(invoice) {
        try {
            const showMeter = invoice.show_meter_square;
            const totalMeter = invoice.total_meter || 0;
            const logoUrl = this.currentUser?.logo_url || 'assets/vsbil-logo.svg';
            const userFullName = this.currentUser?.full_name || this.currentUser?.username || 'Vsbil';
            
            // Calculate discount amount based on discount type
            let discountAmount = 0;
            const discountType = invoice.discount_type || 'percentage';
            
            if (invoice.discount > 0) {
                const totalBeforeDiscount = (invoice.subtotal || 0) + (invoice.workmanship || 0);
                
                if (discountType === 'percentage') {
                    discountAmount = totalBeforeDiscount * (invoice.discount / 100);
                } else {
                    discountAmount = Math.min(invoice.discount, totalBeforeDiscount);
                }
            }
            
            // Use the working format from second code - no escaping for letterhead/terms
            let headerHTML = '';
            if (this.currentUser?.letterhead) {
                headerHTML = `
      <div class="letterhead-container" style="margin-bottom: 2rem;">
        <img src="${logoUrl}" class="letterhead-logo" alt="Logo" style="max-width: 80px; margin-bottom: 1rem;">
        <div class="letterhead-text">${this.currentUser.letterhead}</div>
      </div>
    `;
            } else {
                headerHTML = `
      <div style="text-align: center; margin-bottom: 2rem;">
        <img src="${logoUrl}" alt="Logo" style="max-width: 100px;">
      </div>
    `;
            }
            
            return `
    <div class="invoice-preview">
      ${headerHTML}
      
      <div class="preview-header-section">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
          <div>
            <h2 style="color: var(--primary-color); margin: 0;">INVOICE</h2>
            <p style="color: var(--text-light); margin: 0.25rem 0;">#${invoice.id.substring(0, 8)}</p>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 1.5rem; font-weight: 700; color: var(--primary-color);">
              GHS ${invoice.total?.toFixed(2) || '0.00'}
            </div>
            <p style="color: var(--text-light); margin: 0.25rem 0;">Total Amount</p>
          </div>
        </div>
        
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-bottom: 2rem;">
          <div>
            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem;">From</h4>
            <p style="margin: 0.25rem 0;"><strong>${this.escapeHtml(userFullName)}</strong></p>
            ${this.currentUser?.phone ? `<p style="margin: 0.25rem 0;">${this.escapeHtml(this.currentUser.phone)}</p>` : ''}
          </div>
          <div>
            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem;">Bill To</h4>
            <p style="margin: 0.25rem 0;"><strong>Customer: ${this.escapeHtml(invoice.customer_name || 'Customer')}</strong></p>
            ${invoice.customer_address ? `<p style="margin: 0.25rem 0;">${this.escapeHtml(invoice.customer_address)}</p>` : '<p style="margin: 0.25rem 0; color: var(--text-light);">No address provided</p>'}
          </div>
        </div>
      </div>
      
      <div class="preview-table-section" style="margin-bottom: 2rem;">
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="background: var(--accent-color);">
              <th style="padding: 1rem; text-align: left;">Description</th>
              <th style="padding: 1rem; text-align: center;">Qty</th>
              ${showMeter ? '<th style="padding: 1rem; text-align: center;">M²</th>' : ''}
              <th style="padding: 1rem; text-align: right;">Unit Price</th>
              <th style="padding: 1rem; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${(invoice.items || []).map(item => `
              <tr style="border-bottom: 1px solid var(--border-color);">
                <td style="padding: 1rem;">${this.escapeHtml(item.item || 'Item')}</td>
                <td style="padding: 1rem; text-align: center;">${item.qty || 0}${item.qty_unit ? ' ' + this.escapeHtml(item.qty_unit) : ''}</td>
                ${showMeter ? `<td style="padding: 1rem; text-align: center;">${item.meter || 1}</td>` : ''}
                <td style="padding: 1rem; text-align: right;">GHS ${item.price?.toFixed(2) || '0.00'}</td>
                <td style="padding: 1rem; text-align: right; font-weight: 600;">GHS ${item.amount?.toFixed(2) || '0.00'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      
      <div class="preview-summary-section">
        <div style="display: flex; justify-content: flex-end;">
          <div style="width: 300px;">
            ${showMeter && totalMeter > 0 ? `
              <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                <span>Total Meter:</span>
                <span style="font-weight: 600;">${totalMeter.toFixed(2)} m²</span>
              </div>
            ` : ''}
            <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
              <span>Subtotal:</span>
              <span>GHS ${(invoice.subtotal || 0).toFixed(2)}</span>
            </div>
            ${invoice.workmanship ? `
              <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                <span>Workmanship:</span>
                <span>GHS ${(invoice.workmanship || 0).toFixed(2)}</span>
              </div>
            ` : ''}
            ${invoice.discount > 0 ? `
              <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                <span>${discountType === 'percentage' ? `Discount (${invoice.discount}%)` : 'Discount'}:</span>
                <span>- GHS ${discountAmount.toFixed(2)}</span>
              </div>
            ` : ''}
            <div style="display: flex; justify-content: space-between; padding: 1rem 0; font-size: 1.25rem; font-weight: 700; color: var(--primary-color);">
              <span>TOTAL:</span>
              <span>GHS ${(invoice.total || 0).toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
      
      ${this.currentUser?.terms ? `
        <div class="preview-terms-section" style="margin-top: 3rem; padding-top: 2rem; border-top: 2px solid var(--accent-color);">
          <h4 style="color: var(--primary-color); margin-bottom: 1rem;">Terms & Conditions</h4>
          <div style="color: var(--text-light); font-size: 0.9rem;">
            ${this.currentUser.terms}
          </div>
        </div>
      ` : ''}
      
      <div class="preview-footer-section" style="margin-top: 3rem; padding-top: 2rem; border-top: 1px solid var(--border-color); text-align: center; color: var(--text-light); font-size: 0.875rem;">
        <p>Thank you for your business!</p>
        <p>Generated by ${this.escapeHtml(userFullName)}</p>
      </div>
    </div>
  `;
        } catch (error) {
            console.error('Error generating invoice preview HTML:', error);
            return '<div class="error-preview">Error loading invoice preview</div>';
        }
    }

    setupPreviewActions(invoice) {
        try {
            const editPreviewBtn = document.getElementById('editPreview');
            const duplicatePreviewBtn = document.getElementById('duplicatePreview');
            const sharePreviewBtn = document.getElementById('sharePreview');
            const printPreviewBtn = document.getElementById('printPreview');
            
            if (editPreviewBtn) {
                editPreviewBtn.onclick = () => {
                    this.loadInvoiceForEdit(invoice);
                };
            }
            
            if (duplicatePreviewBtn) {
                duplicatePreviewBtn.onclick = () => {
                    this.duplicateInvoice(invoice);
                };
            }
            
            if (sharePreviewBtn) {
                sharePreviewBtn.onclick = () => {
                    this.shareInvoice(invoice.id);
                };
            }
            
            if (printPreviewBtn) {
                printPreviewBtn.onclick = () => {
                    this.printInvoice(invoice);
                };
            }
        } catch (error) {
            console.error('Error setting up preview actions:', error);
        }
    }

    setupInvoiceSearch() {
        try {
            const searchInput = document.getElementById('invoiceSearch');
            if (!searchInput) return;

            searchInput.addEventListener('input', (e) => {
                const searchTerm = e.target.value.toLowerCase();
                const conversationItems = document.querySelectorAll('.conversation-item');
                
                conversationItems.forEach(item => {
                    if (!item) return;
                    
                    const customerName = item.querySelector('.conversation-name')?.textContent.toLowerCase() || '';
                    const address = item.querySelector('.conversation-preview')?.textContent.toLowerCase() || '';
                    const amount = item.querySelector('.conversation-amount')?.textContent.toLowerCase() || '';
                    
                    if (customerName.includes(searchTerm) || 
                        address.includes(searchTerm) || 
                        amount.includes(searchTerm)) {
                        item.style.display = '';
                    } else {
                        item.style.display = 'none';
                    }
                });
            });
        } catch (error) {
            console.error('Error setting up invoice search:', error);
        }
    }

    async duplicateInvoice(invoice) {
        try {
            if (!confirm('Duplicate this invoice?')) return;

            // Create a copy of the invoice without ID
            const newInvoice = {
                ...invoice,
                id: undefined,
                customer_name: `${invoice.customer_name || 'Invoice'} (Copy)`,
                created_at: undefined,
                updated_at: undefined
            };

            delete newInvoice.id;
            delete newInvoice.created_at;
            delete newInvoice.updated_at;

            // Insert the duplicate
            const { data: createdInvoice, error } = await supabase
                .from('invoices')
                .insert([newInvoice])
                .select()
                .single();

            if (error) throw error;
            const invoiceId = createdInvoice.id;

            // Duplicate items
            if (invoice.items && invoice.items.length > 0) {
                const newItems = invoice.items.map(item => ({
                    ...item,
                    id: undefined,
                    invoice_id: invoiceId
                }));

                const { error: itemsError } = await supabase
                    .from('invoice_items')
                    .insert(newItems);

                if (itemsError) throw itemsError;
            }

            this.showToast('Invoice duplicated successfully!', 'success');
            
            // Reload and select the new invoice
            await this.renderInvoices();
            if (createdInvoice) {
                await this.selectInvoice(createdInvoice);
            }

        } catch (error) {
            console.error('Error duplicating invoice:', error);
            this.showToast('Failed to duplicate invoice', 'error');
        }
    }

    async loadInvoiceForEdit(invoice) {
        try {
            this.editMode = invoice.id;
            
            // Populate form fields
            const dateInput = document.getElementById('invoiceDate');
            const customerNameInput = document.getElementById('customerName');
            const customerAddressInput = document.getElementById('customerAddress');
            const discountInput = document.getElementById('discount');
            const workmanshipInput = document.getElementById('workmanship');
            const msToggle = document.getElementById('msToggle');
            const discountTypeSelect = document.getElementById('discountType');
            
            if (dateInput) dateInput.value = invoice.date || '';
            if (customerNameInput) customerNameInput.value = invoice.customer_name || '';
            if (customerAddressInput) customerAddressInput.value = invoice.customer_address || '';
            if (discountInput) discountInput.value = invoice.discount || 0;
            if (workmanshipInput) workmanshipInput.value = invoice.workmanship || 0;
            if (msToggle) msToggle.value = invoice.show_meter_square ? 'yes' : 'no';
            if (discountTypeSelect) discountTypeSelect.value = invoice.discount_type || 'percentage';
            
            // Update title
            const title = document.getElementById('invoiceFormTitle');
            if (title) title.textContent = 'Edit Invoice';
            
            // Clear and populate items
            const itemRows = document.getElementById('itemRows');
            if (itemRows) {
                itemRows.innerHTML = '';
                
                if (invoice.items && invoice.items.length > 0) {
                    invoice.items.forEach(item => this.addItemRow(item));
                } else {
                    this.addItemRow();
                }
            }
            
            // Update amounts
            this.updateAmounts();
            
            // Show modal
            window.showModal('invoiceFormSection');
        } catch (error) {
            console.error('Error loading invoice for edit:', error);
        }
    }

    async deleteInvoice(invoiceId) {
        try {
            if (!confirm('Move this invoice to Recently deleted? You can restore it later.')) return;

            // Soft-delete the invoice. Keep its item rows so the owner can restore
            // it after an accidental deletion without losing the original contents.
            const { data: deletedInvoice, error: invoiceError } = await supabase
                .from('invoices')
                .update({ is_deleted: true })
                .eq('id', invoiceId)
                .eq('user_id', this.uid)
                .select('id')
                .maybeSingle();
            if (invoiceError) throw invoiceError;
            if (!deletedInvoice) throw new Error('Invoice was not deleted. Check that it belongs to your account.');
            
            // Clear selection if deleted invoice was selected
            if (this.selectedInvoice && this.selectedInvoice.id === invoiceId) {
                this.selectedInvoice = null;
                const previewContent = document.getElementById('previewContent');
                if (previewContent) {
                    previewContent.innerHTML = `
                        <div class="empty-preview">
                            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--text-light)" stroke-width="1.5">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                <polyline points="14 2 14 8 20 8"></polyline>
                                <line x1="16" y1="13" x2="8" y2="13"></line>
                                <line x1="16" y1="17" x2="8" y2="17"></line>
                                <polyline points="10 9 9 9 8 9"></polyline>
                            </svg>
                            <h3>No Invoice Selected</h3>
                            <p>Select an invoice from the list to preview it here</p>
                        </div>
                    `;
                }
                
                const previewFooter = document.getElementById('previewFooter');
                if (previewFooter) {
                    previewFooter.style.display = 'none';
                }
            }
            
            // Reload stats and invoices
            await Promise.all([
                this.loadStats(),
                this.renderInvoices()
            ]);
            
            this.showToast('Invoice moved to Recently deleted. You can restore it later.', 'success');
            
        } catch (error) {
            console.error('Error deleting invoice:', error);
            this.showToast('Failed to delete invoice', 'error');
        }
    }

    shareInvoice(invoiceId) {
        try {
            // IMPORTANT: Use the same format as the original code
            const shareUrl = `./shared-invoice.html?id=${invoiceId}&uid=${this.uid}`;
            
            // Navigate to the shared invoice page directly (like the original code)
            window.location.href = shareUrl;
            
        } catch (error) {
            console.error('Error sharing invoice:', error);
            this.showToast('Failed to share invoice', 'error');
        }
    }

    copyToClipboard(text) {
        try {
            navigator.clipboard.writeText(text)
                .then(() => this.showToast('Link copied to clipboard', 'success'))
                .catch(() => {
                    // Fallback for older browsers
                    const textArea = document.createElement('textarea');
                    textArea.value = text;
                    document.body.appendChild(textArea);
                    textArea.select();
                    document.execCommand('copy');
                    document.body.removeChild(textArea);
                    this.showToast('Link copied to clipboard', 'success');
                });
        } catch (error) {
            console.error('Error copying to clipboard:', error);
            this.showToast('Failed to copy link', 'error');
        }
    }

    printInvoice(invoice) {
        try {
            const previewContent = document.getElementById('previewContent');
            if (!previewContent) {
                this.showToast('Nothing to print', 'error');
                return;
            }
            
            const printContent = previewContent.innerHTML;
            
            const printWindow = window.open('', '_blank', 'width=800,height=600');
            if (!printWindow) {
                this.showToast('Please allow pop-ups to print', 'error');
                return;
            }
            
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>Invoice Print - ${invoice.customer_name || 'Invoice'}</title>
                    <style>
                        body { 
                            font-family: Arial, sans-serif; 
                            margin: 0; 
                            padding: 20px; 
                            color: #333;
                        }
                        .invoice-preview {
                            max-width: 800px;
                            margin: 0 auto;
                        }
                        table {
                            width: 100%;
                            border-collapse: collapse;
                            margin: 20px 0;
                        }
                        th, td {
                            border: 1px solid #ddd;
                            padding: 8px;
                            text-align: left;
                        }
                        th {
                            background-color: #f2f2f2;
                        }
                        .text-right { text-align: right; }
                        .text-center { text-align: center; }
                        @media print {
                            body { margin: 0; padding: 0; }
                            @page { margin: 1cm; }
                        }
                    </style>
                </head>
                <body>
                    ${printContent}
                    <script>
                        window.onload = function() {
                            window.print();
                            setTimeout(function() {
                                window.close();
                            }, 1000);
                        }
                    <\/script>
                </body>
                </html>
            `);
            printWindow.document.close();
        } catch (error) {
            console.error('Error printing invoice:', error);
            this.showToast('Failed to print invoice', 'error');
        }
    }

    // Showcase functionality
    async loadShowcaseItems() {
        try {
            const showcaseCarousel = document.getElementById('showcaseCarousel');
            if (!showcaseCarousel) return;

            const { data: items, error } = await supabase
                .from('showcase_items')
                .select('*')
                .eq('user_id', this.uid)
                .eq('is_active', true)
                .order('created_at', { ascending: false })
                .limit(10);

            if (error) {
                console.error('Error loading showcase items:', error);
                throw error;
            }

            this.showcaseItems = items || [];
            this.renderShowcaseCarousel();
            this.updateShowcaseStats();

        } catch (error) {
            console.error('Error loading showcase items:', error);
            this.renderShowcaseCarousel();
        }
    }

    renderShowcaseCarousel() {
        const showcaseCarousel = document.getElementById('showcaseCarousel');
        if (!showcaseCarousel) return;

        if (!this.showcaseItems.length) {
            showcaseCarousel.innerHTML = `
                <div class="showcase-empty">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                        <circle cx="8.5" cy="8.5" r="1.5"/>
                        <polyline points="21 15 16 10 5 21"/>
                    </svg>
                    <p>No portfolio items yet</p>
                    <button id="addFirstShowcase" class="btn-secondary" style="margin-top: 1rem;">Add Your First Work</button>
                </div>
            `;
            
            // Add event listener to the button
            setTimeout(() => {
                const addBtn = document.getElementById('addFirstShowcase');
                if (addBtn) {
                    addBtn.addEventListener('click', () => {
                        window.showModal('showcaseUploadModal');
                    });
                }
            }, 100);
            return;
        }

        showcaseCarousel.innerHTML = this.showcaseItems.map(item => `
            <div class="showcase-item" onclick="window.location.href='./showcase.html?uid=${this.uid}'">
                ${item.media_type === 'image' 
                    ? `<img src="${item.media_url}" alt="${item.caption || 'Showcase item'}" loading="lazy">`
                    : `<video src="${item.media_url}" muted playsinline></video>`}
                ${item.caption ? `<div class="showcase-caption">${this.escapeHtml(item.caption)}</div>` : ''}
            </div>
        `).join('');
    }

    updateShowcaseStats() {
        // Keep the full active-item count from loadStats(); the carousel intentionally loads only 10 items.
        const showcaseCountEl = document.getElementById('showcaseCount');
        if (showcaseCountEl) {
            showcaseCountEl.textContent = this.stats.showcaseCount.toString();
            showcaseCountEl.closest('.stat-card')?.classList.remove('loading');
        }

        const showcaseTrendEl = document.getElementById('showcaseTrend');
        if (showcaseTrendEl) {
            const current = Number(this.stats.currentMonthShowcase) || 0;
            const previous = Number(this.stats.previousMonthShowcase) || 0;
            const trend = previous > 0
                ? ((current - previous) / previous) * 100
                : (current > 0 ? null : 0);
            showcaseTrendEl.textContent = trend === null
                ? 'NEW'
                : `${trend >= 0 ? '↑' : '↓'} ${Math.abs(trend).toFixed(1)}%`;
            showcaseTrendEl.className = `stat-trend ${trend === null || trend >= 0 ? 'trend-up' : 'trend-down'}`;
        }

        const showcaseDetailEl = document.getElementById('showcaseDetail');
        if (showcaseDetailEl) {
            showcaseDetailEl.textContent = `Added this month: ${this.stats.currentMonthShowcase || 0} · Previous period: ${this.stats.previousMonthShowcase || 0}`;
        }
    }

    setupShowcaseEventListeners() {
        try {
            // Upload showcase button
            const uploadBtn = document.getElementById('uploadShowcaseBtn');
            const huploadBtn = document.getElementById('huploadShowcaseBtn');
            
            if (uploadBtn) {
                uploadBtn.addEventListener('click', () => {
                    window.showModal('showcaseUploadModal');
                });
            }
            
            if (huploadBtn) {
                huploadBtn.addEventListener('click', () => {
                    window.showModal('showcaseUploadModal');
                });
            }
            
            // Showcase button (view portfolio)
            const showcaseBtn = document.getElementById('showcaseBtn');
            const hshowcaseBtn = document.getElementById('hshowcaseBtn');
            
            if (showcaseBtn) {
                showcaseBtn.addEventListener('click', () => {
                    window.location.href = `./showcase.html?uid=${this.uid}`;
                });
            }
            
            if (hshowcaseBtn) {
                hshowcaseBtn.addEventListener('click', () => {
                    window.location.href = `./showcase.html?uid=${this.uid}`;
                });
            }
            
            // Manage showcase button
            const manageBtn = document.getElementById('manageShowcaseBtn');
            if (manageBtn) {
                manageBtn.addEventListener('click', () => {
                    this.openManageShowcaseModal();
                });
            }
            
            // View portfolio button (client view)
            const viewPortfolioBtn = document.getElementById('viewPortfolioBtn');
            if (viewPortfolioBtn) {
                viewPortfolioBtn.addEventListener('click', () => {
                    window.open(`./showcase-client.html?uid=${this.uid}`, '_blank');
                });
            }
            
            // Share portfolio button
            const sharePortfolioBtn = document.getElementById('sharePortfolioBtn');
            if (sharePortfolioBtn) {
                sharePortfolioBtn.addEventListener('click', () => {
                    this.openSharePortfolioModal();
                });
            }
            
            // Save showcase button
            const saveBtn = document.getElementById('saveShowcaseBtn');
            if (saveBtn) {
                saveBtn.addEventListener('click', () => {
                    this.saveShowcaseItem();
                });
            }
            
        } catch (error) {
            console.error('Error setting up showcase event listeners:', error);
        }
    }

    setupShowcaseModal() {
        try {
            // Create showcase modal if it doesn't exist
            if (!document.getElementById('showcaseUploadModal')) {
                const modalHTML = `
                    <div id="showcaseUploadModal" class="modal hidden">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h2>Upload Portfolio Item</h2>
                                <button class="close-modal" onclick="hideModal('showcaseUploadModal')">&times;</button>
                            </div>
                            <div class="modal-body">
                                <div class="upload-preview" id="showcasePreview"></div>
                                <div class="upload-form">
                                    <input type="file" id="showcaseMediaInput" accept="image/*,video/*" class="file-input">
                                    <div class="form-group">
                                        <label for="showcaseCaption">Caption (Optional)</label>
                                        <input type="text" id="showcaseCaption" placeholder="Describe your work...">
                                    </div>
                                    <div class="form-group">
                                        <label for="showcaseRole">Your Role</label>
                                        <input type="text" id="showcaseRole" placeholder="e.g., Lead Designer, Developer">
                                    </div>
                                    <div class="form-group">
                                        <label for="showcaseTech">Technologies/Methods Used</label>
                                        <input type="text" id="showcaseTech" placeholder="e.g., React, Photoshop, 3D Modeling">
                                    </div>
                                    <div class="form-group">
                                        <label for="showcaseResults">Results/Outcome</label>
                                        <textarea id="showcaseResults" placeholder="Describe the results achieved..."></textarea>
                                    </div>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button class="btn-secondary" onclick="hideModal('showcaseUploadModal')">Cancel</button>
                                <button id="saveShowcaseBtn" class="btn-primary">Upload to Portfolio</button>
                            </div>
                        </div>
                    </div>
                `;
                document.body.insertAdjacentHTML('beforeend', modalHTML);
            }
            
            // Setup media preview
            const mediaInput = document.getElementById('showcaseMediaInput');
            const preview = document.getElementById('showcasePreview');
            
            if (mediaInput && preview) {
                mediaInput.addEventListener('change', (e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    
                    preview.innerHTML = '';
                    
                    if (file.type.startsWith('image/')) {
                        const img = document.createElement('img');
                        img.src = URL.createObjectURL(file);
                        img.style.maxWidth = '100%';
                        img.style.maxHeight = '300px';
                        img.style.objectFit = 'contain';
                        preview.appendChild(img);
                    } else if (file.type.startsWith('video/')) {
                        const video = document.createElement('video');
                        video.src = URL.createObjectURL(file);
                        video.controls = true;
                        video.style.maxWidth = '100%';
                        video.style.maxHeight = '300px';
                        preview.appendChild(video);
                    }
                });
            }
            
        } catch (error) {
            console.error('Error setting up showcase modal:', error);
        }
    }

    setupShowcaseEditListeners() {
        try {
            // Edit showcase button in manage modal
            document.addEventListener('click', (e) => {
                if (e.target.closest('.manage-btn.edit')) {
                    const itemId = e.target.closest('.manage-showcase-item').dataset.id;
                    this.editShowcaseItem(itemId);
                }
            });
            
            // Update showcase button
            const updateBtn = document.getElementById('updateShowcaseBtn');
            if (updateBtn) {
                updateBtn.addEventListener('click', () => {
                    this.updateShowcaseItem();
                });
            }
            
            // Edit profile data button
            const editProfileDataBtn = document.getElementById('editProfileDataBtn');
            if (!editProfileDataBtn) {
                // Create the button if it doesn't exist
                const createButton = () => {
                    const sidebarNav = document.querySelector('.sidebar-nav');
                    if (sidebarNav) {
                        const editProfileDataBtn = document.createElement('a');
                        editProfileDataBtn.id = 'editProfileDataBtn';
                        editProfileDataBtn.className = 'nav-item';
                        editProfileDataBtn.innerHTML = `
                            <svg class="nav-icon"><use href="#portfolio-icon"></use></svg>
                            Edit Portfolio Profile
                        `;
                        sidebarNav.insertBefore(editProfileDataBtn, sidebarNav.querySelector('#logOut'));
                    }
                };
                createButton();
            }
            
            // Add event listener to edit profile data button
            document.addEventListener('click', (e) => {
                if (e.target.id === 'editProfileDataBtn' || e.target.closest('#editProfileDataBtn')) {
                    this.openEditProfileDataModal();
                }
            });
            
            // Update profile data button
            const updateProfileDataBtn = document.getElementById('updateProfileDataBtn');
            if (updateProfileDataBtn) {
                updateProfileDataBtn.addEventListener('click', () => {
                    this.updateProfileData();
                });
            }
            
            // Manage achievements button
            const manageAchievementsBtn = document.getElementById('manageAchievementsBtn');
            if (manageAchievementsBtn) {
                manageAchievementsBtn.addEventListener('click', () => {
                    this.openAchievementsModal();
                });
            }
            
            // Manage office locations button
            const manageLocationsBtn = document.getElementById('manageLocationsBtn');
            if (manageLocationsBtn) {
                manageLocationsBtn.addEventListener('click', () => {
                    this.openOfficeLocationsModal();
                });
            }
        } catch (error) {
            console.error('Error setting up showcase edit listeners:', error);
        }
    }

    async saveShowcaseItem() {
        const mediaInput = document.getElementById('showcaseMediaInput');
        const caption = document.getElementById('showcaseCaption')?.value.trim();
        const role = document.getElementById('showcaseRole')?.value.trim();
        const technologies = document.getElementById('showcaseTech')?.value.trim();
        const results = document.getElementById('showcaseResults')?.value.trim();
        
        if (!mediaInput || !mediaInput.files || !mediaInput.files.length) {
            this.showToast('Please select a file to upload', 'error');
            return;
        }
        
        const file = mediaInput.files[0];
        const saveBtn = document.getElementById('saveShowcaseBtn');
        
        if (!saveBtn) return;
        
        // Disable button and show loading state
        const originalText = saveBtn.textContent;
        saveBtn.disabled = true;
        saveBtn.innerHTML = `
            <span class="spinner" style="width: 16px; height: 16px; margin-right: 8px;"></span>
            Uploading...
        `;
        
        try {
            // 1. Upload to Supabase Storage
            const fileExt = file.name.split('.').pop().toLowerCase();
            const timestamp = Date.now();
            const randomString = Math.random().toString(36).substring(2, 15);
            const fileName = `${this.uid}/${timestamp}_${randomString}.${fileExt}`;
            const filePath = `showcase/${fileName}`;
            
            const { data: uploadData, error: uploadError } = await supabase.storage
                .from('media')
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: false
                });
                
            if (uploadError) {
                console.error('Storage upload error:', uploadError);
                throw new Error(`Upload failed: ${uploadError.message}`);
            }
            
            // 2. Get public URL
            const { data: urlData } = supabase.storage
                .from('media')
                .getPublicUrl(filePath);
                
            if (!urlData?.publicUrl) {
                throw new Error('Failed to get public URL');
            }
            
            // 3. Insert into showcase_items table
            const mediaType = file.type.startsWith('image/') ? 'image' : 'video';
            
            const { data: insertData, error: dbError } = await supabase
                .from('showcase_items')
                .insert([{
                    user_id: this.uid,
                    media_url: urlData.publicUrl,
                    media_type: mediaType,
                    caption: caption || null,
                    sort_order: this.showcaseItems.length,
                    is_active: true
                }])
                .select()
                .single();
                
            if (dbError) {
                console.error('Database insert error:', dbError);
                throw new Error(`Database error: ${dbError.message}`);
            }
            
            // 4. Save project details if provided
            if (role || technologies || results) {
                await supabase
                    .from('showcase_item_details')
                    .insert([{
                        item_id: insertData.id,
                        role: role || null,
                        technologies: technologies || null,
                        results: results || null,
                        project_type: 'portfolio'
                    }]);
            }
            
            // 5. Close modal and reset
            window.hideModal('showcaseUploadModal');
            mediaInput.value = '';
            document.getElementById('showcaseCaption').value = '';
            document.getElementById('showcaseRole').value = '';
            document.getElementById('showcaseTech').value = '';
            document.getElementById('showcaseResults').value = '';
            document.getElementById('showcasePreview').innerHTML = '';
            
            // 6. Reload showcase items
            await this.loadShowcaseItems();
            await this.loadStats(); // Update stats
            
            this.showToast('Successfully added to portfolio!', 'success');
            
        } catch (error) {
            console.error('Upload error:', error);
            this.showToast(`Upload failed: ${error.message}`, 'error');
        } finally {
            // Re-enable button
            saveBtn.disabled = false;
            saveBtn.textContent = originalText;
        }
    }

    async openManageShowcaseModal() {
        try {
            // Load showcase items for management
            const { data: items, error } = await supabase
                .from('showcase_items')
                .select(`
                    *,
                    showcase_item_details (
                        role,
                        technologies,
                        results
                    )
                `)
                .eq('user_id', this.uid)
                .eq('is_active', true)
                .order('created_at', { ascending: false });
                
            if (error) {
                console.error('Error loading showcase items:', error);
                this.showToast('Failed to load portfolio items', 'error');
                return;
            }
            
            const grid = document.getElementById('manageShowcaseGrid');
            const empty = document.getElementById('manageShowcaseEmpty');
            
            if (!grid || !empty) return;
            
            if (!items || items.length === 0) {
                grid.innerHTML = '';
                empty.style.display = 'block';
            } else {
                empty.style.display = 'none';
                grid.innerHTML = items.map(item => `
                    <div class="manage-showcase-item" data-id="${item.id}">
                        <div class="manage-showcase-media">
                            ${item.media_type === 'image' 
                                ? `<img src="${item.media_url}" alt="${item.caption || 'Portfolio item'}">`
                                : `<video src="${item.media_url}" muted playsinline></video>`}
                        </div>
                        <div class="manage-showcase-content">
                            <div class="manage-showcase-caption">${item.caption || 'No caption'}</div>
                            ${item.showcase_item_details?.[0] ? `
                                <div class="manage-showcase-details">
                                    <small>${item.showcase_item_details[0].role || ''}</small>
                                </div>
                            ` : ''}
                            <div class="manage-showcase-actions">
                                <button class="manage-btn edit">
                                    Edit
                                </button>
                                <button class="manage-btn delete" onclick="app.deleteShowcaseItem('${item.id}')">
                                    Delete
                                </button>
                            </div>
                        </div>
                    </div>
                `).join('');
            }
            
            window.showModal('manageShowcaseModal');
            
        } catch (error) {
            console.error('Error opening manage showcase modal:', error);
            this.showToast('Failed to load portfolio items', 'error');
        }
    }

    async editShowcaseItem(itemId) {
        try {
            // Load item details
            const { data: item, error } = await supabase
                .from('showcase_items')
                .select(`
                    *,
                    showcase_item_details (
                        role,
                        technologies,
                        results,
                        project_type
                    )
                `)
                .eq('id', itemId)
                .single();
                
            if (error) throw error;
            
            // Populate edit form
            document.getElementById('editShowcaseId').value = itemId;
            document.getElementById('editShowcaseCaption').value = item.caption || '';
            
            // Set preview
            const preview = document.getElementById('editShowcasePreview');
            if (item.media_type === 'image') {
                preview.innerHTML = `<img src="${item.media_url}" alt="Preview" style="max-width: 100%; max-height: 200px; object-fit: contain;">`;
            } else {
                preview.innerHTML = `<video src="${item.media_url}" controls style="max-width: 100%; max-height: 200px;"></video>`;
            }
            
            // Set project details
            const details = item.showcase_item_details?.[0] || {};
            document.getElementById('editShowcaseRole').value = details.role || '';
            document.getElementById('editShowcaseTech').value = details.technologies || '';
            document.getElementById('editShowcaseResults').value = details.results || '';
            
            // Show modal
            window.showModal('editShowcaseModal');
            
        } catch (error) {
            console.error('Error loading showcase item for edit:', error);
            this.showToast('Failed to load item for editing', 'error');
        }
    }

    async updateShowcaseItem() {
        try {
            const itemId = document.getElementById('editShowcaseId').value;
            const caption = document.getElementById('editShowcaseCaption').value.trim();
            const role = document.getElementById('editShowcaseRole').value.trim();
            const technologies = document.getElementById('editShowcaseTech').value.trim();
            const results = document.getElementById('editShowcaseResults').value.trim();
            
            // Update main item
            const { error: itemError } = await supabase
                .from('showcase_items')
                .update({
                    caption: caption || null,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
                
            if (itemError) throw itemError;
            
            // Update or create details
            const { data: existingDetails, error: detailsCheckError } = await supabase
                .from('showcase_item_details')
                .select('id')
                .eq('item_id', itemId)
                .maybeSingle();
                
            if (existingDetails) {
                // Update existing details
                const { error: updateDetailsError } = await supabase
                    .from('showcase_item_details')
                    .update({
                        role: role || null,
                        technologies: technologies || null,
                        results: results || null,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', existingDetails.id);
                    
                if (updateDetailsError) throw updateDetailsError;
            } else if (role || technologies || results) {
                // Create new details
                const { error: createDetailsError } = await supabase
                    .from('showcase_item_details')
                    .insert([{
                        item_id: itemId,
                        role: role || null,
                        technologies: technologies || null,
                        results: results || null,
                        project_type: 'portfolio'
                    }]);
                    
                if (createDetailsError) throw createDetailsError;
            }
            
            // Close modal
            window.hideModal('editShowcaseModal');
            
            // Refresh manage modal
            await this.openManageShowcaseModal();
            
            this.showToast('Portfolio item updated successfully!', 'success');
            
        } catch (error) {
            console.error('Error updating showcase item:', error);
            this.showToast('Failed to update portfolio item', 'error');
        }
    }

    async deleteShowcaseItem(itemId) {
        try {
            if (!confirm('Are you sure you want to delete this portfolio item? This action cannot be undone.')) {
                return;
            }
            
            // Soft delete by setting is_active to false
            const { error } = await supabase
                .from('showcase_items')
                .update({ 
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
                
            if (error) throw error;
            
            this.showToast('Portfolio item deleted successfully', 'success');
            
            // Refresh the manage modal
            await this.openManageShowcaseModal();
            await this.loadShowcaseItems();
            await this.loadStats();
            
        } catch (error) {
            console.error('Error deleting showcase item:', error);
            this.showToast('Failed to delete portfolio item', 'error');
        }
    }

    async openEditProfileDataModal() {
        try {
            // Load existing profile data
            const { data: profileData, error } = await supabase
                .from('showcase_data')
                .select('*')
                .eq('user_id', this.uid)
                .single();
                
            if (error && error.code !== 'PGRST116') {
                console.error('Error loading profile data:', error);
            }
            
            // Populate form
            document.getElementById('editProfileBio').value = profileData?.bio || this.currentUser?.bio || '';
            document.getElementById('editProfileTitle').value = profileData?.title || this.currentUser?.title || '';
            
            // Handle skills
            let skills = [];
            if (profileData?.skills) {
                try {
                    skills = typeof profileData.skills === 'string' 
                        ? JSON.parse(profileData.skills)
                        : profileData.skills;
                } catch (e) {
                    skills = Array.isArray(profileData.skills) ? profileData.skills : [];
                }
            } else if (this.currentUser?.skills) {
                try {
                    skills = typeof this.currentUser.skills === 'string'
                        ? JSON.parse(this.currentUser.skills)
                        : this.currentUser.skills;
                } catch (e) {
                    skills = [];
                }
            }
            
            document.getElementById('editProfileSkills').value = skills.join(', ');
            document.getElementById('editProfileExperience').value = profileData?.experience_years || this.currentUser?.experience_years || 0;
            document.getElementById('editProfileClients').value = profileData?.client_count || this.currentUser?.client_count || 0;
            
            // Show modal
            window.showModal('editProfileDataModal');
            
        } catch (error) {
            console.error('Error opening edit profile data modal:', error);
            this.showToast('Failed to load profile data', 'error');
        }
    }

    async updateProfileData() {
        try {
            const bio = document.getElementById('editProfileBio').value.trim();
            const title = document.getElementById('editProfileTitle').value.trim();
            const skillsText = document.getElementById('editProfileSkills').value.trim();
            const experience = parseInt(document.getElementById('editProfileExperience').value) || 0;
            const clientCount = parseInt(document.getElementById('editProfileClients').value) || 0;
            
            // Parse skills
            const skills = skillsText.split(',').map(skill => skill.trim()).filter(skill => skill.length > 0);
            
            // Check if profile data exists
            const { data: existingData, error: checkError } = await supabase
                .from('showcase_data')
                .select('id')
                .eq('user_id', this.uid)
                .single();
                
            if (checkError && checkError.code !== 'PGRST116') {
                console.error('Error checking profile data:', checkError);
            }
            
            const profileData = {
                user_id: this.uid,
                bio: bio || null,
                title: title || null,
                skills: skills.length > 0 ? JSON.stringify(skills) : null,
                experience_years: experience,
                client_count: clientCount,
                updated_at: new Date().toISOString()
            };
            
            if (existingData) {
                // Update existing
                const { error } = await supabase
                    .from('showcase_data')
                    .update(profileData)
                    .eq('id', existingData.id);
                    
                if (error) throw error;
            } else {
                // Create new
                const { error } = await supabase
                    .from('showcase_data')
                    .insert([profileData]);
                    
                if (error) throw error;
            }
            
            // Also update user table for backward compatibility
            const { error: userError } = await supabase
                .from('users')
                .update({
                    bio: bio || null,
                    title: title || null,
                    skills: skills.length > 0 ? JSON.stringify(skills) : null,
                    experience_years: experience,
                    client_count: clientCount
                })
                .eq('id', this.uid);
                
            if (userError) console.error('Error updating user table:', userError);
            
            // Close modal
            window.hideModal('editProfileDataModal');
            
            // Reload user profile
            await this.loadUserProfile();
            
            this.showToast('Profile data updated successfully!', 'success');
            
        } catch (error) {
            console.error('Error updating profile data:', error);
            this.showToast('Failed to update profile data', 'error');
        }
    }

    async openAchievementsModal() {
        try {
            // Load achievements
            await this.loadAchievements();
            
            const grid = document.getElementById('achievementsGrid');
            const empty = document.getElementById('achievementsEmpty');
            
            if (!grid || !empty) return;
            
            if (!this.achievements.length) {
                grid.innerHTML = '';
                empty.style.display = 'block';
            } else {
                empty.style.display = 'none';
                grid.innerHTML = this.achievements.map(achievement => `
                    <div class="achievement-item" data-id="${achievement.id}">
                        <div class="achievement-icon">
                            <i class="${this.getAchievementIcon(achievement.type)}"></i>
                        </div>
                        <div class="achievement-content">
                            <h4>${this.escapeHtml(achievement.title)}</h4>
                            <p class="achievement-date">
                                ${new Date(achievement.achievement_date).toLocaleDateString('en-US', { 
                                    month: 'short', 
                                    year: 'numeric' 
                                })}
                            </p>
                            ${achievement.description ? `
                                <p class="achievement-desc">${this.escapeHtml(achievement.description)}</p>
                            ` : ''}
                        </div>
                        <div class="achievement-actions">
                            <button class="manage-btn edit" onclick="app.editAchievement('${achievement.id}')">
                                Edit
                            </button>
                            <button class="manage-btn delete" onclick="app.deleteAchievement('${achievement.id}')">
                                Delete
                            </button>
                        </div>
                    </div>
                `).join('');
            }
            
            window.showModal('achievementsModal');
            
        } catch (error) {
            console.error('Error opening achievements modal:', error);
            this.showToast('Failed to load achievements', 'error');
        }
    }

    getAchievementIcon(type) {
        const icons = {
            award: 'fas fa-trophy',
            certification: 'fas fa-certificate',
            education: 'fas fa-graduation-cap',
            publication: 'fas fa-book',
            speaking: 'fas fa-microphone',
            client: 'fas fa-user-tie',
            default: 'fas fa-star'
        };
        return icons[type] || icons.default;
    }

    async openOfficeLocationsModal() {
        try {
            // Load office locations
            await this.loadOfficeLocations();
            
            const grid = document.getElementById('locationsGrid');
            const empty = document.getElementById('locationsEmpty');
            
            if (!grid || !empty) return;
            
            if (!this.officeLocations.length) {
                grid.innerHTML = '';
                empty.style.display = 'block';
            } else {
                empty.style.display = 'none';
                grid.innerHTML = this.officeLocations.map(location => `
                    <div class="location-item" data-id="${location.id}">
                        <div class="location-icon">
                            <i class="fas fa-map-marker-alt"></i>
                        </div>
                        <div class="location-content">
                            <h4>${this.escapeHtml(location.name || 'Office')}</h4>
                            <p class="location-address">${this.escapeHtml(location.address || 'No address')}</p>
                            ${location.phone ? `<p class="location-phone"><i class="fas fa-phone"></i> ${this.escapeHtml(location.phone)}</p>` : ''}
                            ${location.hours ? `<p class="location-hours"><i class="far fa-clock"></i> ${this.escapeHtml(location.hours)}</p>` : ''}
                        </div>
                        <div class="location-actions">
                            <button class="manage-btn edit" onclick="app.editOfficeLocation('${location.id}')">
                                Edit
                            </button>
                            <button class="manage-btn delete" onclick="app.deleteOfficeLocation('${location.id}')">
                                Delete
                            </button>
                        </div>
                    </div>
                `).join('');
            }
            
            window.showModal('officeLocationsModal');
            
        } catch (error) {
            console.error('Error opening office locations modal:', error);
            this.showToast('Failed to load office locations', 'error');
        }
    }

    async openSharePortfolioModal() {
        try {
            const portfolioUrl = `${window.location.origin}/showcase-client.html?uid=${this.uid}`;
            const message = `Check out my portfolio on Vsbil: ${portfolioUrl}`;
            
            // Create modal if it doesn't exist
            if (!document.getElementById('sharePortfolioModal')) {
                const modalHTML = `
                    <div id="sharePortfolioModal" class="modal hidden">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h2>Share Your Portfolio</h2>
                                <button class="close-modal" onclick="hideModal('sharePortfolioModal')">&times;</button>
                            </div>
                            <div class="modal-body">
                                <div class="share-url-container">
                                    <input type="text" readonly value="${portfolioUrl}" id="portfolioUrlInput">
                                    <button onclick="app.copyPortfolioUrl()" class="btn-secondary">Copy Link</button>
                                </div>
                                <div class="share-buttons">
                                    <button onclick="app.shareViaWhatsApp('${encodeURIComponent(portfolioUrl)}', '${encodeURIComponent(message)}')" class="share-btn whatsapp">
                                        <i class="fab fa-whatsapp"></i> WhatsApp
                                    </button>
                                    <button onclick="app.shareViaFacebook('${encodeURIComponent(portfolioUrl)}')" class="share-btn facebook">
                                        <i class="fab fa-facebook"></i> Facebook
                                    </button>
                                    <button onclick="app.shareViaTelegram('${encodeURIComponent(portfolioUrl)}', '${encodeURIComponent(message)}')" class="share-btn telegram">
                                        <i class="fab fa-telegram"></i> Telegram
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
                document.body.insertAdjacentHTML('beforeend', modalHTML);
            }
            
            window.showModal('sharePortfolioModal');
            
        } catch (error) {
            console.error('Error opening share portfolio modal:', error);
            this.showToast('Failed to open share modal', 'error');
        }
    }

    copyPortfolioUrl() {
        const input = document.getElementById('portfolioUrlInput');
        if (input) {
            input.select();
            document.execCommand('copy');
            this.showToast('Portfolio link copied to clipboard!', 'success');
        }
    }

    shareViaWhatsApp(url, message) {
        const whatsappUrl = `https://wa.me/?text=${message}`;
        window.open(whatsappUrl, '_blank');
    }

    shareViaFacebook(url) {
        const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${url}`;
        window.open(facebookUrl, '_blank');
    }

    shareViaTelegram(url, message) {
        const telegramUrl = `https://t.me/share/url?url=${url}&text=${message}`;
        window.open(telegramUrl, '_blank');
    }

    setupServiceWorker() {
        try {
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.register('/sw.js')
                    .then(reg => {
                        console.log('✅ Service Worker registered:', reg);
                    })
                    .catch(err => {
                        console.error('❌ Service Worker registration failed:', err);
                    });
            }

            // Install prompt
            let deferredPrompt;
            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                deferredPrompt = e;
                
                const installBtn = document.getElementById('installBtn');
                if (installBtn) {
                    installBtn.style.display = 'block';
                    installBtn.addEventListener('click', () => {
                        if (deferredPrompt) {
                            deferredPrompt.prompt();
                            deferredPrompt.userChoice.then(choice => {
                                if (choice.outcome === 'accepted') {
                                    console.log('✅ App installed');
                                }
                                deferredPrompt = null;
                                installBtn.style.display = 'none';
                            });
                        }
                    });
                }
            });
        } catch (error) {
            console.error('Error setting up service worker:', error);
        }
    }

    restrictBannedUser() {
        try {
            // Disable all interactive elements
            document.querySelectorAll('button, input, select, textarea, a').forEach(el => {
                if (el) {
                    el.style.pointerEvents = 'none';
                    el.style.opacity = '0.5';
                }
            });

            // Show banner
            const banner = document.createElement('div');
            banner.className = 'banned-banner';
            banner.innerHTML = `
                <div class="banned-content">
                    <span>🚫 This account has been restricted.</span>
                    <a href="./request-ban-lift.html" class="ban-lift-link">Request ban lift</a>
                </div>
            `;
            document.body.insertBefore(banner, document.body.firstChild);
        } catch (error) {
            console.error('Error restricting banned user:', error);
        }
    }

    showUserNotFound() {
        try {
            document.body.innerHTML = `
                <div class="user-not-found">
                    <img src="assets/vsbil-logo.svg" alt="Logo" style="max-width: 100px; margin-bottom: 1rem;">
                    <h2>User Not Found</h2>
                    <p>This user may have been deleted or does not exist.</p>
                    <button id="logoutBtn" class="btn-primary">Login to another account</button>
                </div>
            `;

            const logoutBtn = document.getElementById('logoutBtn');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', () => {
                    localStorage.removeItem('activeUser');
                    window.location.href = '/invoice-login.html';
                });
            }
        } catch (error) {
            console.error('Error showing user not found:', error);
            document.body.innerHTML = `
                <div style="padding: 2rem; text-align: center;">
                    <h2>Error</h2>
                    <p>Unable to load user information. Please try again later.</p>
                    <button onclick="window.location.href='/invoice-login.html'">Go to Login</button>
                </div>
            `;
        }
    }

    showError(title, message) {
        try {
            document.body.innerHTML = `
                <div class="error-container">
                    <h2>${this.escapeHtml(title)}</h2>
                    <p>${this.escapeHtml(message)}</p>
                    <button onclick="window.history.back()" class="btn-secondary">Go Back</button>
                </div>
            `;
        } catch (error) {
            console.error('Error showing error:', error);
            document.body.innerHTML = `
                <div style="padding: 2rem; text-align: center;">
                    <h2>Error</h2>
                    <p>An unexpected error occurred. Please refresh the page.</p>
                </div>
            `;
        }
    }

    showToast(message, type = 'info') {
        try {
            // Remove existing toasts
            const existingToasts = document.querySelectorAll('.toast');
            existingToasts.forEach(toast => {
                if (toast.parentNode) {
                    toast.parentNode.removeChild(toast);
                }
            });
            
            const toast = document.createElement('div');
            toast.className = `toast toast-${type}`;
            toast.textContent = message;
            
            document.body.appendChild(toast);
            
            // Show toast
            setTimeout(() => toast.classList.add('show'), 10);
            
            // Auto-remove after 3 seconds
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => {
                    if (toast.parentNode) {
                        document.body.removeChild(toast);
                    }
                }, 300);
            }, 3000);
        } catch (error) {
            console.error('Error showing toast:', error);
        }
    }
}

// Initialize the app
document.addEventListener('DOMContentLoaded', () => {
    const app = new VsbilInvoiceApp();
    window.app = app;
    attachInvoiceImport(app);
});