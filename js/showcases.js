import { supabase } from './supabase.js';
import { authService } from './auth-service.js';

class ShowcaseClientView {
    constructor() {
        this.params = new URLSearchParams(window.location.search);
        this.uid = this.params.get('uid');
        this.itemId = this.params.get('itemId');
        this.invoiceId = this.params.get('invoiceId');
        this.currentUser = null;
        this.items = [];
        this.showcaseData = {};
        this.previewItem = null;
        this.isClientView = true;
        this.activeComments = {};
        this.commentInputs = {};
        this.selectedRating = 0;
        this.userLikes = new Map();
        this.happyClients = 0;
        this.userRating = null;
        
        // Achievements and locations
        this.achievements = [];
        this.officeLocations = [];
        this.userPosition = null;
        
        this.customerName = this.getCustomerName();
        this.customerPhone = this.getCustomerPhone();
        this.clientId = this.getClientId();
        this.isPortfolioOwner = false;
        
        this.currentModal = null;
        this.settingsModal = null;
        this.aboutPopup = null;
        
        // Settings
        this.settings = {
            viewPreference: localStorage.getItem('portfolio_view_preference') || 'feed',
            darkMode: localStorage.getItem('portfolio_dark_mode') === 'true',
            allowComments: true,
            allowRatings: true,
            showContactInfo: true,
            primaryColor: '#007bff'
        };
        
        this.initialize();
    }
    
    // Customer and client management
    getCustomerName() {
        const urlCustomerName = this.params.get('customerName');
        if (urlCustomerName) {
            const name = decodeURIComponent(urlCustomerName);
            sessionStorage.setItem('showcase_customer_name', name);
            localStorage.setItem(`showcase_customer_${this.uid}`, name);
            return name;
        }
        
        const sessionCustomer = sessionStorage.getItem('showcase_customer_name');
        if (sessionCustomer) {
            return sessionCustomer;
        }
        
        const localCustomer = localStorage.getItem(`showcase_customer_${this.uid}`);
        return localCustomer;
    }
    // Add this method to your ShowcaseClientView class
    showContactOptions() {
        const phone = this.currentUser?.phone;
        const email = this.currentUser?.email;
        
        if (!phone && !email) {
            this.showToast('No contact information available', 'info');
            return;
        }
        
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'contactModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3 class="modal-title">Contact Options</h3>
                <button class="modal-close" id="closeContact">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="modal-body">
                <div class="contact-options">
                    ${phone ? `
                    <a href="tel:${this.formatPhoneForCall(phone)}" class="contact-option phone">
                        <i class="fas fa-phone"></i>
                        <div>
                            <span class="option-label">Call</span>
                            <span class="option-value">${phone}</span>
                        </div>
                    </a>
                    ` : ''}
                    ${phone ? `
                    <a href="https://wa.me/${this.formatPhoneForWhatsApp(phone)}" class="contact-option whatsapp" target="_blank">
                        <i class="fab fa-whatsapp"></i>
                        <div>
                            <span class="option-label">WhatsApp</span>
                            <span class="option-value">Chat now</span>
                        </div>
                    </a>
                    ` : ''}
                    ${email ? `
                    <a href="mailto:${email}" class="contact-option email">
                        <i class="fas fa-envelope"></i>
                        <div>
                            <span class="option-label">Email</span>
                            <span class="option-value">${email}</span>
                        </div>
                    </a>
                    ` : ''}
                </div>
            </div>
        </div>
    `;
        
        document.body.appendChild(modal);
        
        modal.querySelector('#closeContact').addEventListener('click', () => {
            modal.remove();
        });
        
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }
    getCustomerPhone() {
        const phoneFromInvoice = this.params.get('customerPhone') ||
            sessionStorage.getItem('showcase_customer_phone');
        
        if (phoneFromInvoice) {
            sessionStorage.setItem('showcase_customer_phone', phoneFromInvoice);
            localStorage.setItem(`showcase_customer_phone_${this.uid}`, phoneFromInvoice);
            return phoneFromInvoice;
        }
        
        return localStorage.getItem(`showcase_customer_phone_${this.uid}`);
    }
    
    getClientId() {
        if (this.invoiceId) {
            const invoiceClientId = `invoice_${this.invoiceId}_${this.uid}`;
            localStorage.setItem('showcase_client_id', invoiceClientId);
            localStorage.setItem('showcase_invoice_access', 'true');
            return invoiceClientId;
        }
        
        let clientId = localStorage.getItem('showcase_client_id');
        
        if (!clientId) {
            if (this.customerPhone) {
                clientId = `phone_${this.customerPhone}`;
            } else {
                clientId = 'guest_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            }
            localStorage.setItem('showcase_client_id', clientId);
        }
        
        return clientId;
    }
    
    async initialize() {
        try {
            if (!this.uid) {
                this.showError('Invalid Portfolio', 'This portfolio link is invalid. Please check the URL.');
                return;
            }
            
            // Load settings
            this.loadSettings();
            
            // Set up theme
            this.setupTheme();
            
            await this.checkPortfolioOwner();
            await this.loadUserProfile();
            await this.loadShowcaseData();
            await this.loadShowcaseItems();
            await this.loadRatings();
            await this.loadUserRating();
            await this.calculateHappyClients();
            
            // Load achievements and locations
            await this.loadAchievements();
            await this.loadLocations();
            
            this.setupEventListeners();
            this.initCommentSystem();
            this.prefillCustomerName();
            this.setupContactButtons();
            this.setupSharing();
            
            // Apply view preference
            this.applyViewPreference();
            
            if (this.itemId) {
                await this.autoPreviewItem();
            }
            
            if (this.isPortfolioOwner) {
                this.addOwnerControls();
            }
            
            // Auto-show rating modal after delay
            this.setupAutoRatingModal();
            
            // Hide loading state
            this.hideLoadingState();
            
        } catch (error) {
            console.error('Initialization error:', error);
            this.showErrorState();
        }
    }
    
    // Theme Management
    setupTheme() {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (this.settings.darkMode === null && prefersDark) {
            this.settings.darkMode = true;
        }
        
        this.applyTheme();
        
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
            if (this.settings.darkMode === null) {
                this.settings.darkMode = e.matches;
                this.applyTheme();
            }
        });
    }
    
    applyTheme() {
        document.documentElement.setAttribute('data-theme',
            this.settings.darkMode ? 'dark' : 'light');
        
        if (this.currentUser?.primary_color) {
            document.documentElement.style.setProperty('--primary-color', this.currentUser.primary_color);
            this.settings.primaryColor = this.currentUser.primary_color;
        }
    }
    
    // Settings Management
    loadSettings() {
        const savedSettings = localStorage.getItem('portfolio_settings');
        if (savedSettings) {
            try {
                this.settings = { ...this.settings, ...JSON.parse(savedSettings) };
            } catch (e) {
                console.warn('Failed to parse saved settings');
            }
        }
    }
    
    saveSettings() {
        localStorage.setItem('portfolio_settings', JSON.stringify(this.settings));
        localStorage.setItem('portfolio_view_preference', this.settings.viewPreference);
        localStorage.setItem('portfolio_dark_mode', this.settings.darkMode);
    }
    
    // Apply view preference
    applyViewPreference() {
        const galleryView = document.getElementById('galleryView');
        const feedView = document.getElementById('feedView');
        const gridViewBtn = document.querySelector('[data-view="grid"]');
        const feedViewBtn = document.querySelector('[data-view="feed"]');
        
        if (!galleryView || !feedView || !gridViewBtn || !feedViewBtn) return;
        
        if (this.settings.viewPreference === 'grid') {
            galleryView.classList.remove('hidden');
            feedView.classList.add('hidden');
            gridViewBtn.classList.add('active');
            feedViewBtn.classList.remove('active');
        } else {
            galleryView.classList.add('hidden');
            feedView.classList.remove('hidden');
            feedViewBtn.classList.add('active');
            gridViewBtn.classList.remove('active');
        }
    }
    
    async checkPortfolioOwner() {
        try {
            const { authenticated, user } = await authService.checkAuth();
            
            if (authenticated && user && user.id === this.uid) {
                this.isPortfolioOwner = true;
                this.clientId = `owner_${this.uid}`;
                localStorage.setItem('showcase_client_id', this.clientId);
            }
        } catch (error) {
            const userData = JSON.parse(localStorage.getItem('supabase.auth.token') || '{}');
            if (userData && userData.user && userData.user.id === this.uid) {
                this.isPortfolioOwner = true;
                this.clientId = `owner_${this.uid}`;
                localStorage.setItem('showcase_client_id', this.clientId);
            }
        }
    }
    
    addOwnerControls() {
        const addItemBtn = document.getElementById('addItemBtn');
        const settingsBtn = document.getElementById('settingsBtn');
        
        if (addItemBtn) addItemBtn.style.display = 'flex';
        if (settingsBtn) settingsBtn.style.display = 'flex';
        
        this.addEditButtonToProfile();
        this.addSettingsButtonToHeader();
        this.addFloatingActions();
    }
    
    addEditButtonToProfile() {
        const profileActions = document.querySelector('.actions-grid');
        if (profileActions && !document.querySelector('#editProfileBtn')) {
            const editBtn = document.createElement('button');
            editBtn.className = 'action-btn';
            editBtn.id = 'editProfileBtn';
            editBtn.innerHTML = '<i class="fas fa-edit"></i><span class="action-label">Edit Profile</span>';
            editBtn.addEventListener('click', () => this.showSettingsModal('profile'));
            profileActions.appendChild(editBtn);
        }
    }
    
    addSettingsButtonToHeader() {
        const headerActions = document.getElementById('headerActions');
        if (headerActions && !document.querySelector('.header-settings-btn')) {
            const settingsBtn = document.createElement('button');
            settingsBtn.className = 'action-btn header-settings-btn';
            settingsBtn.style.cssText = 'padding: 8px 16px; border-radius: var(--radius-md); background: var(--bg-secondary);';
            settingsBtn.innerHTML = '<i class="fas fa-cog"></i>';
            settingsBtn.title = 'Settings';
            settingsBtn.addEventListener('click', () => this.showSettingsModal());
            headerActions.appendChild(settingsBtn);
        }
    }
    
    addFloatingActions() {
        const fab = document.querySelector('.fab');
        if (fab && !fab.querySelector('#addItemFab')) {
            // Add achievement button
            const achievementBtn = document.createElement('button');
            achievementBtn.className = 'fab-item';
            achievementBtn.id = 'addAchievementFab';
            achievementBtn.innerHTML = '<i class="fas fa-trophy"></i>';
            achievementBtn.title = 'Add Achievement';
            achievementBtn.addEventListener('click', () => this.showAddAchievementModal());
            fab.appendChild(achievementBtn);
            
            // Add location button
            const locationBtn = document.createElement('button');
            locationBtn.className = 'fab-item';
            locationBtn.id = 'addLocationFab';
            locationBtn.innerHTML = '<i class="fas fa-map-marker-alt"></i>';
            locationBtn.title = 'Add Location';
            locationBtn.addEventListener('click', () => this.showAddLocationModal());
            fab.appendChild(locationBtn);
        }
    }
    
    // Data loading methods
    async loadUserProfile() {
        try {
            const { data: user, error } = await supabase
                .from('users')
                .select('*')
                .eq('id', this.uid)
                .single();
            
            if (error) throw error;
            
            this.currentUser = user;
            this.updateUI();
            
        } catch (error) {
            this.showError('Portfolio Not Found', 'This portfolio does not exist or has been removed.');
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
                console.error('Showcase data error:', error);
            }
            
            this.showcaseData = data || {};
            
            // Update settings from showcase data
            if (data) {
                this.settings.allowComments = data.allow_comments !== false;
                this.settings.allowRatings = data.allow_ratings !== false;
                this.settings.showContactInfo = data.show_contact_info !== false;
            }
        } catch (error) {
            console.error('Load showcase data error:', error);
        }
    }
    
    async loadShowcaseItems() {
        try {
            this.showLoadingState();
            
            const { data: items, error } = await supabase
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
                .eq('user_id', this.uid)
                .eq('is_active', true)
                .order('created_at', { ascending: false });
            
            if (error) throw error;
            
            this.items = items || [];
            this.renderItems();
            
        } catch (error) {
            console.error('Load items error:', error);
            this.items = [];
            this.renderItems();
        } finally {
            this.hideLoadingState();
        }
    }
    
    async loadRatings() {
        try {
            const { data: ratings, error } = await supabase
                .from('showcase_ratings')
                .select('*')
                .eq('user_id', this.uid)
                .eq('is_active', true);
            
            if (error) throw error;
            
            this.updateRatingUI(ratings || []);
            
        } catch (error) {
            console.error('Load ratings error:', error);
        }
    }
    
    async loadUserRating() {
        try {
            const { data: rating, error } = await supabase
                .from('showcase_ratings')
                .select('*')
                .eq('user_id', this.uid)
                .eq('client_id', this.clientId)
                .eq('is_active', true)
                .maybeSingle();
            
            if (error) throw error;
            
            this.userRating = rating;
            
            if (rating) {
                this.selectedRating = rating.rating;
                this.updateRatingStarsUI(rating.rating);
                this.disableRatingForm();
            }
            
        } catch (error) {
            console.error('Load user rating error:', error);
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
            
            if (error) throw error;
            
            this.achievements = achievements || [];
            
        } catch (error) {
            console.error('Load achievements error:', error);
            this.achievements = [];
        }
    }
    
    async loadLocations() {
        try {
            const { data: locations, error } = await supabase
                .from('user_locations')
                .select('*')
                .eq('user_id', this.uid)
                .eq('is_active', true);
            
            if (error) throw error;
            
            this.officeLocations = locations || [];
            
            // Get user location for distance calculation
            this.getUserLocation();
            
        } catch (error) {
            console.error('Load locations error:', error);
            this.officeLocations = [];
        }
    }
    
    getUserLocation() {
        if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    this.userPosition = {
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    };
                    this.calculateDistances();
                },
                (error) => {
                    console.warn('Geolocation error:', error);
                }, { enableHighAccuracy: true, timeout: 10000 }
            );
        }
    }
    
    calculateDistances() {
        if (!this.userPosition) return;
        
        this.officeLocations = this.officeLocations.map(location => {
            if (location.latitude && location.longitude) {
                const distance = this.calculateDistance(
                    this.userPosition.lat,
                    this.userPosition.lng,
                    location.latitude,
                    location.longitude
                );
                return { ...location, distance: Math.round(distance * 10) / 10 };
            }
            return location;
        });
        
        // Sort by distance
        this.officeLocations.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
    }
    
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth's radius in km
        const dLat = this.deg2rad(lat2 - lat1);
        const dLon = this.deg2rad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }
    
    deg2rad(deg) {
        return deg * (Math.PI / 180);
    }
    
    async calculateHappyClients() {
        try {
            const { data: ratings, error } = await supabase
                .from('showcase_ratings')
                .select('client_id')
                .eq('user_id', this.uid)
                .gte('rating', 4)
                .eq('is_active', true);
            
            if (error) throw error;
            
            const uniqueClientIds = new Set(ratings?.map(r => r.client_id) || []);
            this.happyClients = uniqueClientIds.size;
            
        } catch (error) {
            console.error('Calculate happy clients error:', error);
        }
    }
    
    // UI Update methods
    updateUI() {
        try {
            // Update title and favicon
            const userName = this.currentUser?.full_name || this.currentUser?.username || 'Portfolio';
            document.title = `${userName}'s Portfolio - Vsbil`;
            
            const favicon = document.getElementById('dynamicFavicon');
            if (favicon && this.currentUser?.logo_url) {
                favicon.href = this.currentUser.logo_url;
            }
            
            // Update header
            const userLogo = document.getElementById('userLogo');
            const userNameEl = document.getElementById('userName');
            
            if (userLogo && this.currentUser?.logo_url) {
                userLogo.src = this.currentUser.logo_url;
            }
            
            if (userNameEl) {
                userNameEl.textContent = userName;
            }
            
            // Update profile section
            this.updateProfileSection();
            
            // Update primary color
            if (this.currentUser?.primary_color) {
                document.documentElement.style.setProperty('--primary-color', this.currentUser.primary_color);
                this.settings.primaryColor = this.currentUser.primary_color;
            }
            
            // Update view full profile button
            this.updateViewFullProfileButton();
            
        } catch (error) {
            console.error('Update UI error:', error);
        }
    }
    
    updateProfileSection() {
        try {
            // Update profile information
            const profileFullName = document.getElementById('profileFullName');
            const profileAvatar = document.getElementById('profileAvatar');
            const profileTitle = document.getElementById('profileTitle');
            const profileBio = document.getElementById('profileBio');
            const statProjects = document.getElementById('statProjects');
            const statExperience = document.getElementById('statExperience');
            const statClients = document.getElementById('statClients');
            const statAchievements = document.getElementById('statAchievements');
            const skillsGrid = document.getElementById('skillsGrid');
            
            if (profileFullName) {
                profileFullName.textContent = this.currentUser?.full_name || this.currentUser?.username || 'User';
            }
            
            if (profileAvatar && this.currentUser?.logo_url) {
                profileAvatar.src = this.currentUser.logo_url;
            }
            
            if (profileTitle) {
                profileTitle.textContent = this.currentUser?.title || 'Professional Portfolio';
            }
            
            if (profileBio) {
                profileBio.textContent = this.currentUser?.bio || this.showcaseData?.bio || 'No bio available';
            }
            
            // Update stats
            if (statProjects) {
                statProjects.textContent = this.items.length || '0';
            }
            
            if (statExperience) {
                const experienceYears = this.currentUser?.experience_years || this.showcaseData?.experience_years || 0;
                statExperience.textContent = experienceYears;
            }
            
            if (statClients) {
                statClients.textContent = this.happyClients || '0';
            }
            
            if (statAchievements) {
                statAchievements.textContent = this.achievements.length || '0';
            }
            
            // Update skills
            if (skillsGrid) {
                let skills = [];
                if (this.currentUser?.skills) {
                    try {
                        skills = typeof this.currentUser.skills === 'string' ?
                            JSON.parse(this.currentUser.skills) :
                            this.currentUser.skills;
                    } catch (e) {
                        skills = Array.isArray(this.currentUser.skills) ? this.currentUser.skills : [];
                    }
                }
                
                if (skills.length > 0) {
                    skillsGrid.innerHTML = skills.slice(0, 10).map(skill =>
                        `<span class="skill-tag">${this.escapeHtml(skill)}</span>`
                    ).join('');
                    document.getElementById('skillsSection').classList.remove('hidden');
                } else {
                    document.getElementById('skillsSection').classList.add('hidden');
                }
            }
            
        } catch (error) {
            console.error('Update profile section error:', error);
        }
    }
    
    updateViewFullProfileButton() {
        const viewFullProfileBtn = document.getElementById('viewFullProfileBtn');
        if (viewFullProfileBtn) {
            viewFullProfileBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showAboutPopup();
            });
        }
    }
    
    updateRatingUI(ratings) {
        try {
            if (!ratings || ratings.length === 0) return;
            
            const total = ratings.reduce((sum, rating) => sum + rating.rating, 0);
            const average = total / ratings.length;
            const roundedAverage = Math.round(average * 10) / 10;
            
            const ratingValue = document.getElementById('ratingValue');
            const ratingCount = document.getElementById('ratingCount');
            const ratingStars = document.getElementById('ratingStars');
            
            if (ratingValue) ratingValue.textContent = roundedAverage.toFixed(1);
            if (ratingCount) ratingCount.textContent = `(${ratings.length} reviews)`;
            
            if (ratingStars) {
                ratingStars.innerHTML = '';
                
                for (let i = 1; i <= 5; i++) {
                    const star = document.createElement('i');
                    star.className = 'fas fa-star rating-star';
                    
                    if (i <= Math.floor(roundedAverage)) {
                        star.style.color = '#ffb400';
                    } else if (i === Math.ceil(roundedAverage) && roundedAverage % 1 >= 0.5) {
                        star.style.color = '#ffb400';
                        star.classList.add('fas', 'fa-star-half-alt');
                    } else {
                        star.style.color = '#e2e8f0';
                    }
                    
                    ratingStars.appendChild(star);
                }
            }
            
        } catch (error) {
            console.error('Update rating UI error:', error);
        }
    }
    
    // Render methods
    renderItems() {
        const feedView = document.getElementById('feedView');
        const galleryView = document.getElementById('galleryView');
        const emptyState = document.getElementById('emptyState');
        
        if (!feedView || !galleryView || !emptyState) return;
        
        if (!this.items.length) {
            feedView.innerHTML = '';
            galleryView.innerHTML = '';
            emptyState.classList.remove('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');
        
        // Render feed view
        feedView.innerHTML = this.items.map(item => this.createPost(item)).join('');
        
        // Render gallery view
        galleryView.innerHTML = this.items.map(item => this.createGalleryItem(item)).join('');
        
        // Add event listeners and load additional data
        this.items.forEach(async (item) => {
            await Promise.all([
                this.loadComments(item.id),
                this.loadLikes(item.id)
            ]);
        });
        
        // Setup post interactions
        setTimeout(() => {
            this.items.forEach(item => {
                // Feed media click
                const feedMedia = document.querySelector(`[data-item-id="${item.id}"] .post-media`);
                if (feedMedia) {
                    feedMedia.addEventListener('click', () => this.showPreview(item));
                }
                
                // Gallery item click
                const galleryItem = document.querySelector(`[data-gallery-id="${item.id}"]`);
                if (galleryItem) {
                    galleryItem.addEventListener('click', () => this.showPreview(item));
                }
            });
            
            this.initLikeButtons();
            this.initCommentButtons();
            
            if (this.isPortfolioOwner) {
                this.addOwnerControlsToPosts();
            }
            
            // Setup share buttons
            this.setupPostShareButtons();
            
        }, 100);
    }
    
    createPost(item) {
        const timeAgo = this.getTimeAgo(new Date(item.created_at));
        const userName = this.currentUser?.full_name || this.currentUser?.username || 'User';
        const userLogo = this.currentUser?.logo_url || 'default-logo.png';
        const details = item.showcase_item_details?.[0] || {};
        
        return `
            <div class="post-card" data-item-id="${item.id}">
                <div class="post-header">
                    <img src="${userLogo}" class="post-avatar" alt="${userName}">
                    <div class="post-user-info">
                        <div class="post-user-name">${userName}</div>
                        <div class="post-time">
                            <i class="far fa-clock"></i>
                            <span>${timeAgo}</span>
                        </div>
                    </div>
                </div>
                
                <div class="post-content">
                    ${item.caption ? `<div class="post-caption">${this.escapeHtml(item.caption)}</div>` : ''}
                    
                    ${details.role || details.technologies || details.results ? `
                        <div class="project-details">
                            ${details.role ? `<div class="project-detail"><span class="detail-label">Role:</span>${this.escapeHtml(details.role)}</div>` : ''}
                            ${details.technologies ? `<div class="project-detail"><span class="detail-label">Technologies:</span>${this.escapeHtml(details.technologies)}</div>` : ''}
                            ${details.results ? `<div class="project-detail"><span class="detail-label">Results:</span>${this.escapeHtml(details.results)}</div>` : ''}
                        </div>
                    ` : ''}
                    
                    <div class="post-media" data-item-id="${item.id}">
                        ${item.media_type === 'image' 
                            ? `<img src="${item.media_url}" alt="${item.caption || 'Portfolio item'}" loading="lazy">`
                            : `<video src="${item.media_url}" controls playsinline loading="lazy"></video>`}
                    </div>
                    
                    <div class="post-stats">
                        <span class="stat-item-count" data-item-id="${item.id}">
                            <i class="fas fa-thumbs-up"></i>
                            <span id="like-count-${item.id}">0</span> likes
                        </span>
                        <span class="stat-item-count" data-item-id="${item.id}">
                            <i class="far fa-comment"></i>
                            <span id="comment-count-${item.id}">0</span> comments
                        </span>
                        <span class="stat-item-count share-post-btn" data-item-id="${item.id}">
                            <i class="fas fa-share"></i> Share
                        </span>
                    </div>
                    
                    <div class="post-actions">
                        <button class="post-action-btn like-btn" data-item-id="${item.id}" id="like-btn-${item.id}">
                            <i class="far fa-thumbs-up"></i>
                            <span>Like</span>
                        </button>
                        <button class="post-action-btn comment-btn" data-item-id="${item.id}">
                            <i class="far fa-comment"></i>
                            <span>Comment</span>
                        </button>
                        <button class="post-action-btn share-post-btn" data-item-id="${item.id}">
                            <i class="fas fa-share"></i>
                            <span>Share</span>
                        </button>
                    </div>
                    
                    <div class="contact-actions" style="display: ${this.settings.showContactInfo ? 'flex' : 'none'}">
                        <a href="#" class="contact-btn call" data-phone="${this.currentUser?.phone || ''}">
                            <i class="fas fa-phone"></i>
                            <span>Call</span>
                        </a>
                        <a href="#" target="_blank" class="contact-btn whatsapp" data-phone="${this.currentUser?.phone || ''}">
                            <i class="fab fa-whatsapp"></i>
                            <span>WhatsApp</span>
                        </a>
                    </div>
                    
                    ${this.settings.allowComments ? `
                    <div class="comments-section" id="comments-${item.id}">
                        <div class="comments-header">Comments</div>
                        <div class="comments-list" id="comments-list-${item.id}"></div>
                        <div class="comment-input-container">
                            <input type="text" class="comment-input" id="comment-name-${item.id}" 
                                   placeholder="Your name (optional)" 
                                   value="${this.customerName || ''}"
                                   ${(this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') ? 'readonly' : ''}>
                            <textarea class="comment-input" id="comment-input-${item.id}" placeholder="Write a comment..." rows="1"></textarea>
                            <button class="comment-submit" data-item-id="${item.id}">Post</button>
                        </div>
                    </div>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    createGalleryItem(item) {
        const date = new Date(item.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
        
        return `
            <div class="gallery-item" data-gallery-id="${item.id}">
                <div class="gallery-media">
                    ${item.media_type === 'image' 
                        ? `<img src="${item.media_url}" alt="${item.caption || 'Portfolio item'}" loading="lazy">`
                        : `<video src="${item.media_url}" muted playsinline></video>`}
                    <div class="gallery-overlay">
                        ${item.caption ? `<div class="gallery-caption">${this.escapeHtml(item.caption)}</div>` : ''}
                        <div class="gallery-date">${date}</div>
                    </div>
                </div>
            </div>
        `;
    }
    
    addOwnerControlsToPosts() {
        document.querySelectorAll('.post-card').forEach(post => {
            const itemId = post.dataset.itemId;
            
            if (!post.querySelector('.owner-controls')) {
                const controlsDiv = document.createElement('div');
                controlsDiv.className = 'owner-controls';
                controlsDiv.innerHTML = `
                    <button class="owner-control-btn edit" data-item-id="${itemId}">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                    <button class="owner-control-btn delete" data-item-id="${itemId}">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                `;
                
                post.appendChild(controlsDiv);
                
                controlsDiv.querySelector('.edit').addEventListener('click', (e) => {
                    e.preventDefault();
                    const item = this.items.find(i => i.id === itemId);
                    if (item) {
                        this.showEditItemModal(item);
                    }
                });
                
                controlsDiv.querySelector('.delete').addEventListener('click', (e) => {
                    e.preventDefault();
                    if (confirm('Are you sure you want to delete this project?')) {
                        this.deleteItem(itemId);
                    }
                });
            }
        });
    }
    
    // Comment system
    initCommentSystem() {
        // Comment submission
        document.addEventListener('click', async (e) => {
            if (e.target.classList.contains('comment-submit') && !e.target.classList.contains('reply-submit')) {
                e.preventDefault();
                const itemId = e.target.dataset.itemId;
                const nameInput = document.getElementById(`comment-name-${itemId}`);
                const commentInput = document.getElementById(`comment-input-${itemId}`);
                
                let name = nameInput?.value.trim() || 'Anonymous';
                
                if (this.isPortfolioOwner) {
                    name = `👑 ${this.currentUser?.full_name || 'Creator'}`;
                    if (nameInput) nameInput.value = name;
                }
                else if (this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') {
                    name = this.customerName || 'Client';
                    if (nameInput) nameInput.value = name;
                }
                
                const comment = commentInput?.value.trim();
                
                if (comment) {
                    await this.submitComment(itemId, name, comment, this.isPortfolioOwner);
                    commentInput.value = '';
                }
            }
            
            // Reply functionality
            if (e.target.classList.contains('reply-btn') || e.target.closest('.reply-btn')) {
                e.preventDefault();
                const btn = e.target.classList.contains('reply-btn') ? e.target : e.target.closest('.reply-btn');
                const commentId = btn.dataset.commentId;
                const itemId = btn.dataset.itemId;
                
                const mainContainer = document.getElementById(`main-comment-container-${itemId}`);
                if (mainContainer) {
                    mainContainer.classList.add('reply-mode');
                }
                
                const replyForm = document.getElementById(`reply-form-${commentId}`);
                if (replyForm) {
                    document.querySelectorAll('.reply-form.active').forEach(form => {
                        if (form.id !== `reply-form-${commentId}`) {
                            form.classList.remove('active');
                        }
                    });
                    
                    replyForm.classList.toggle('active');
                    
                    const replyInput = document.getElementById(`reply-input-${commentId}`);
                    if (replyInput) {
                        replyInput.focus();
                    }
                }
            }
            
            // Cancel reply
            if (e.target.classList.contains('cancel-reply')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                const itemId = e.target.dataset.itemId;
                
                const mainContainer = document.getElementById(`main-comment-container-${itemId}`);
                if (mainContainer) {
                    mainContainer.classList.remove('reply-mode');
                }
                
                const replyForm = document.getElementById(`reply-form-${commentId}`);
                if (replyForm) {
                    replyForm.classList.remove('active');
                }
            }
            
            // Submit reply
            if (e.target.classList.contains('reply-submit')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                const itemId = e.target.dataset.itemId;
                const nameInput = document.getElementById(`reply-name-${commentId}`);
                const replyInput = document.getElementById(`reply-input-${commentId}`);
                
                let name = nameInput?.value.trim() || 'Anonymous';
                
                if (this.isPortfolioOwner) {
                    name = `👑 ${this.currentUser?.full_name || 'Creator'}`;
                    if (nameInput) nameInput.value = name;
                }
                else if (this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') {
                    name = this.customerName || 'Client';
                    if (nameInput) nameInput.value = name;
                }
                
                const reply = replyInput?.value.trim();
                
                if (reply) {
                    await this.submitReply(itemId, commentId, name, reply, this.isPortfolioOwner);
                    replyInput.value = '';
                    
                    const mainContainer = document.getElementById(`main-comment-container-${itemId}`);
                    if (mainContainer) {
                        mainContainer.classList.remove('reply-mode');
                    }
                    
                    const replyForm = document.getElementById(`reply-form-${commentId}`);
                    if (replyForm) {
                        replyForm.classList.remove('active');
                    }
                }
            }
            
            // Edit comment
            if (e.target.classList.contains('edit-comment-btn') || e.target.closest('.edit-comment-btn')) {
                e.preventDefault();
                const btn = e.target.classList.contains('edit-comment-btn') ? e.target : e.target.closest('.edit-comment-btn');
                const commentId = btn.dataset.commentId;
                const type = btn.dataset.type || 'comment';
                await this.showEditForm(commentId, type);
            }
            
            // Save edit
            if (e.target.classList.contains('save-edit-btn')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                const type = e.target.dataset.type;
                const editInput = document.getElementById(`edit-input-${commentId}`);
                
                if (editInput && editInput.value.trim()) {
                    await this.saveEditedComment(commentId, type, editInput.value.trim());
                }
            }
            
            // Cancel edit
            if (e.target.classList.contains('cancel-edit-btn')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                this.hideEditForm(commentId);
            }
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.target.classList.contains('comment-text-input') && e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const itemId = e.target.id.replace('comment-input-', '');
                const submitBtn = document.querySelector(`[data-item-id="${itemId}"].comment-submit`);
                if (submitBtn) {
                    submitBtn.click();
                }
            }
            
            if (e.target.id && e.target.id.startsWith('reply-input-') && e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const commentId = e.target.id.replace('reply-input-', '');
                const submitBtn = document.querySelector(`[data-comment-id="${commentId}"].reply-submit`);
                if (submitBtn) {
                    submitBtn.click();
                }
            }
        });
    }
    
    async loadComments(itemId) {
        try {
            const { data: comments, error } = await supabase
                .from('showcase_comments')
                .select(`
                    *,
                    showcase_comment_replies (
                        *
                    )
                `)
                .eq('item_id', itemId)
                .eq('is_active', true)
                .order('created_at', { ascending: true });
                
            if (error) throw error;
            
            this.activeComments[itemId] = comments || [];
            this.renderComments(itemId);
            
            const totalComments = this.countTotalComments(itemId);
            const commentCountElement = document.getElementById(`comment-count-${itemId}`);
            if (commentCountElement) {
                commentCountElement.textContent = totalComments;
            }
            
        } catch (error) {
            console.warn('Error loading comments:', error);
        }
    }
    
    countTotalComments(itemId) {
        const comments = this.activeComments[itemId] || [];
        let total = comments.length;
        
        comments.forEach(comment => {
            total += (comment.showcase_comment_replies || []).length;
        });
        
        return total;
    }
    
    renderComments(itemId) {
        const commentsList = document.getElementById(`comments-list-${itemId}`);
        if (!commentsList) return;
        
        const comments = this.activeComments[itemId] || [];
        
        if (comments.length === 0) {
            commentsList.innerHTML = '<div class="no-comments">No comments yet. Be the first to comment!</div>';
            return;
        }
        
        commentsList.innerHTML = comments.map(comment => this.createCommentHTML(comment, itemId)).join('');
    }
    
    createCommentHTML(comment, itemId) {
        const timeAgo = this.getTimeAgo(new Date(comment.created_at));
        const replies = comment.showcase_comment_replies || [];
        const canEdit = comment.client_id === this.clientId;
        const isCreator = comment.client_name?.includes('👑');
        const isInvoiceClient = comment.client_id?.startsWith('invoice_');
        
        return `
            <div class="comment-item" data-comment-id="${comment.id}">
                <div class="comment-header">
                    <div class="comment-avatar">${comment.client_name?.charAt(0)?.toUpperCase() || 'A'}</div>
                    <div>
                        <div class="comment-author">
                            ${this.escapeHtml(comment.client_name || 'Anonymous')}
                            ${isCreator ? '<span class="creator-badge"><i class="fas fa-crown"></i> Creator</span>' : ''}
                            ${isInvoiceClient ? '<span class="invoice-client-badge"><i class="fas fa-file-invoice"></i> Client</span>' : ''}
                        </div>
                        <div class="comment-time">${timeAgo}</div>
                    </div>
                </div>
                <div class="comment-text" id="comment-text-${comment.id}">
                    ${this.escapeHtml(comment.comment)}
                </div>
                ${this.settings.allowComments ? `
                <div class="comment-actions">
                    <span class="comment-action reply-btn" data-comment-id="${comment.id}" data-item-id="${itemId}">
                        <i class="fas fa-reply"></i>
                        Reply
                    </span>
                    ${canEdit ? `
                        <span class="comment-action edit-comment-btn" data-comment-id="${comment.id}" data-type="comment">
                            <i class="fas fa-edit"></i>
                            Edit
                        </span>
                    ` : ''}
                </div>
                ` : ''}
                
                ${replies.map(reply => this.createReplyHTML(reply, itemId)).join('')}
                
                ${this.settings.allowComments ? `
                <div class="reply-form" id="reply-form-${comment.id}">
                    <div class="comment-input-container">
                        <input type="text" class="comment-input" id="reply-name-${comment.id}" 
                               placeholder="Your name (optional)" 
                               value="${this.customerName || ''}"
                               ${(this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') ? 'readonly' : ''}>
                        <input type="text" class="comment-input" id="reply-input-${comment.id}" 
                               placeholder="Write a reply...">
                        <div style="display: flex; gap: 8px; margin-top: 8px;">
                            <button class="comment-submit reply-submit" data-comment-id="${comment.id}" data-item-id="${itemId}">Reply</button>
                            <button class="cancel-reply" data-comment-id="${comment.id}" data-item-id="${itemId}">Cancel</button>
                        </div>
                    </div>
                </div>
                ` : ''}
                
                <div class="edit-form" id="edit-form-${comment.id}" style="display: none;">
                    <textarea id="edit-input-${comment.id}" rows="3">${this.escapeHtml(comment.comment)}</textarea>
                    <div class="edit-form-actions">
                        <button class="save-edit-btn" data-comment-id="${comment.id}" data-type="comment">Save</button>
                        <button class="cancel-edit-btn" data-comment-id="${comment.id}">Cancel</button>
                    </div>
                </div>
            </div>
        `;
    }
    
    createReplyHTML(reply, itemId) {
        const timeAgo = this.getTimeAgo(new Date(reply.created_at));
        const canEdit = reply.client_id === this.clientId;
        const isCreator = reply.client_name?.includes('👑');
        const isInvoiceClient = reply.client_id?.startsWith('invoice_');
        
        return `
            <div class="comment-item reply-item">
                <div class="comment-header">
                    <div class="comment-avatar small">${reply.client_name?.charAt(0)?.toUpperCase() || 'A'}</div>
                    <div>
                        <div class="comment-author">
                            ${this.escapeHtml(reply.client_name || 'Anonymous')}
                            ${isCreator ? '<span class="creator-badge"><i class="fas fa-crown"></i> Creator</span>' : ''}
                            ${isInvoiceClient ? '<span class="invoice-client-badge"><i class="fas fa-file-invoice"></i> Client</span>' : ''}
                        </div>
                        <div class="comment-time">${timeAgo}</div>
                    </div>
                </div>
                <div class="comment-text" id="reply-text-${reply.id}">
                    ${this.escapeHtml(reply.comment)}
                </div>
                ${canEdit ? `
                    <div class="comment-actions">
                        <span class="comment-action edit-comment-btn" data-comment-id="${reply.id}" data-type="reply">
                            <i class="fas fa-edit"></i>
                            Edit
                        </span>
                    </div>
                    
                    <div class="edit-form" id="edit-form-${reply.id}" style="display: none;">
                        <textarea id="edit-input-${reply.id}" rows="2">${this.escapeHtml(reply.comment)}</textarea>
                        <div class="edit-form-actions">
                            <button class="save-edit-btn" data-comment-id="${reply.id}" data-type="reply">Save</button>
                            <button class="cancel-edit-btn" data-comment-id="${reply.id}">Cancel</button>
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }
    
    showEditForm(commentId, type) {
        document.querySelectorAll('.edit-form').forEach(form => {
            form.style.display = 'none';
        });
        
        const editForm = document.getElementById(`edit-form-${commentId}`);
        if (editForm) {
            editForm.style.display = 'block';
            
            const textarea = document.getElementById(`edit-input-${commentId}`);
            if (textarea) {
                textarea.focus();
                textarea.select();
            }
        }
    }
    
    hideEditForm(commentId) {
        const editForm = document.getElementById(`edit-form-${commentId}`);
        if (editForm) {
            editForm.style.display = 'none';
        }
    }
    
    async submitComment(itemId, clientName, comment, isCreator = false) {
        try {
            const { data: existingComment, error: checkError } = await supabase
                .from('showcase_comments')
                .select('id')
                .eq('item_id', itemId)
                .eq('client_id', this.clientId)
                .maybeSingle();
                
            let data;
            if (existingComment && !checkError) {
                const { data: updated, error } = await supabase
                    .from('showcase_comments')
                    .update({
                        client_name: clientName,
                        comment: comment,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', existingComment.id)
                    .select()
                    .single();
                    
                if (error) throw error;
                data = updated;
                this.showToast('Comment updated!', 'success');
            } else {
                const { data: created, error } = await supabase
                    .from('showcase_comments')
                    .insert([{
                        item_id: itemId,
                        client_id: this.clientId,
                        client_name: clientName,
                        comment: comment,
                        is_active: true
                    }])
                    .select()
                    .single();
                    
                if (error) throw error;
                data = created;
                this.showToast('Comment posted!', 'success');
            }
            
            await this.loadComments(itemId);
            
            const totalComments = this.countTotalComments(itemId);
            const commentCountElement = document.getElementById(`comment-count-${itemId}`);
            if (commentCountElement) {
                commentCountElement.textContent = totalComments;
            }
            
        } catch (error) {
            console.error('Error submitting comment:', error);
            this.showToast('Failed to post comment', 'error');
        }
    }
    
    async submitReply(itemId, commentId, clientName, reply, isCreator = false) {
        try {
            const { data, error } = await supabase
                .from('showcase_comment_replies')
                .insert([{
                    comment_id: commentId,
                    client_id: this.clientId,
                    client_name: clientName,
                    comment: reply,
                    is_active: true
                }])
                .select()
                .single();
                
            if (error) throw error;
            
            await this.loadComments(itemId);
            
            const totalComments = this.countTotalComments(itemId);
            const commentCountElement = document.getElementById(`comment-count-${itemId}`);
            if (commentCountElement) {
                commentCountElement.textContent = totalComments;
            }
            
            this.showToast('Reply posted!', 'success');
            
        } catch (error) {
            console.error('Error submitting reply:', error);
            this.showToast('Failed to post reply', 'error');
        }
    }
    
    async saveEditedComment(commentId, type, newText) {
        try {
            if (type === 'comment') {
                const { error } = await supabase
                    .from('showcase_comments')
                    .update({ 
                        comment: newText,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', commentId)
                    .eq('client_id', this.clientId);
                    
                if (error) throw error;
                
                const commentText = document.getElementById(`comment-text-${commentId}`);
                if (commentText) {
                    commentText.textContent = newText;
                }
                
            } else if (type === 'reply') {
                const { error } = await supabase
                    .from('showcase_comment_replies')
                    .update({ 
                        comment: newText,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', commentId)
                    .eq('client_id', this.clientId);
                    
                if (error) throw error;
                
                const replyText = document.getElementById(`reply-text-${commentId}`);
                if (replyText) {
                    replyText.textContent = newText;
                }
            }
            
            this.hideEditForm(commentId);
            this.showToast('Comment updated', 'success');
            
        } catch (error) {
            console.error('Error saving edited comment:', error);
            this.showToast('Failed to update comment', 'error');
        }
    }
    
    // Like system
    async loadLikes(itemId) {
        try {
            const { data: likes, error } = await supabase
                .from('showcase_likes')
                .select('*')
                .eq('item_id', itemId)
                .eq('is_active', true);
            
            if (error) throw error;
            
            const likeCount = likes?.length || 0;
            
            const likeCountElement = document.getElementById(`like-count-${itemId}`);
            if (likeCountElement) {
                likeCountElement.textContent = likeCount;
            }
            
            this.userLikes.set(itemId, likes || []);
            
            const userHasLiked = likes?.some(like => like.client_id === this.clientId) || false;
            
            const likeBtn = document.getElementById(`like-btn-${itemId}`);
            if (likeBtn) {
                this.updateLikeButtonState(likeBtn, userHasLiked);
            }
            
        } catch (error) {
            console.error('Load likes error:', error);
        }
    }
    
    updateLikeButtonState(button, isLiked) {
        if (isLiked) {
            button.innerHTML = '<i class="fas fa-thumbs-up"></i><span>Liked</span>';
            button.classList.add('active');
        } else {
            button.innerHTML = '<i class="far fa-thumbs-up"></i><span>Like</span>';
            button.classList.remove('active');
        }
    }
    
    initLikeButtons() {
        document.querySelectorAll('.like-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                const itemId = e.currentTarget.dataset.itemId;
                await this.handleLike(itemId);
            });
        });
    }
    
    async handleLike(itemId) {
        try {
            const currentLikes = this.userLikes.get(itemId) || [];
            const existingLike = currentLikes.find(like => like.client_id === this.clientId);
            
            if (existingLike) {
                this.showToast('You can only like once per item', 'info');
                return;
            }
            
            const { data: newLike, error } = await supabase
                .from('showcase_likes')
                .insert([{
                    item_id: itemId,
                    client_id: this.clientId,
                    client_name: this.customerName || (this.isPortfolioOwner ? '👑 Creator' : 'Guest'),
                    is_active: true
                }])
                .select()
                .single();
            
            if (error) {
                if (error.code === '23505') {
                    this.showToast('You already liked this item', 'info');
                    return;
                }
                throw error;
            }
            
            this.userLikes.set(itemId, [...currentLikes, newLike]);
            
            this.updateLikeCount(itemId, 1);
            this.updateLikeButton(itemId, true);
            this.showToast('Liked!', 'success');
            
        } catch (error) {
            this.showToast('Failed to process like', 'error');
        }
    }
    
    updateLikeButton(itemId, isLiked) {
        const likeBtn = document.getElementById(`like-btn-${itemId}`);
        if (likeBtn) {
            this.updateLikeButtonState(likeBtn, isLiked);
        }
    }
    
    async updateLikeCount(itemId, change) {
        try {
            const { count, error } = await supabase
                .from('showcase_likes')
                .select('*', { count: 'exact', head: true })
                .eq('item_id', itemId)
                .eq('is_active', true);
            
            if (error) {
                const currentLikes = this.userLikes.get(itemId) || [];
                const likeCountElement = document.getElementById(`like-count-${itemId}`);
                if (likeCountElement) {
                    likeCountElement.textContent = currentLikes.length;
                }
                return;
            }
            
            const newCount = count || 0;
            const likeCountElement = document.getElementById(`like-count-${itemId}`);
            if (likeCountElement) {
                likeCountElement.textContent = newCount;
            }
            
        } catch (error) {
            console.error('Update like count error:', error);
        }
    }
    
    // Preview modal
    showPreview(item) {
        this.previewItem = item;
        
        const previewModal = document.getElementById('previewModal');
        const previewMedia = document.getElementById('previewMedia');
        const previewCaption = document.getElementById('previewCaption');
        
        if (!previewModal || !previewMedia) return;
        
        previewMedia.innerHTML = '';
        
        if (item.media_type === 'image') {
            const img = document.createElement('img');
            img.src = item.media_url;
            img.alt = item.caption || 'Portfolio item';
            img.className = 'preview-media';
            previewMedia.appendChild(img);
        } else {
            const video = document.createElement('video');
            video.src = item.media_url;
            video.controls = true;
            video.playsInline = true;
            video.className = 'preview-media';
            previewMedia.appendChild(video);
        }
        
        if (previewCaption && item.caption) {
            previewCaption.textContent = item.caption;
        }
        
        previewModal.classList.add('active');
    }
    
    // Rating system
    updateRatingStarsUI(rating) {
        const stars = document.querySelectorAll('#ratingStarsInput .rating-star-input');
        stars.forEach((star, index) => {
            if (index < rating) {
                star.classList.add('active');
                star.style.color = '#ffb400';
            } else {
                star.classList.remove('active');
                star.style.color = '#e2e8f0';
            }
        });
    }
    
    disableRatingForm() {
        const stars = document.querySelectorAll('#ratingStarsInput .rating-star-input');
        const ratingComment = document.getElementById('ratingComment');
        const raterName = document.getElementById('raterName');
        const submitRating = document.getElementById('submitRating');
        
        if (this.userRating) {
            stars.forEach(star => {
                star.style.pointerEvents = 'none';
                star.style.opacity = '0.7';
            });
            
            if (ratingComment) {
                ratingComment.readOnly = true;
                ratingComment.style.backgroundColor = 'var(--bg-secondary)';
            }
            
            if (raterName) {
                raterName.readOnly = true;
                raterName.style.backgroundColor = 'var(--bg-secondary)';
            }
            
            if (submitRating) {
                submitRating.disabled = true;
                submitRating.textContent = 'Already Rated';
                submitRating.style.backgroundColor = 'var(--secondary-color)';
            }
        }
    }
    
    async submitRating() {
        try {
            const rating = this.selectedRating;
            const comment = document.getElementById('ratingComment')?.value.trim();
            let name = document.getElementById('raterName')?.value.trim() || 'Anonymous';
            
            if (rating === 0) {
                this.showToast('Please select a rating', 'error');
                return;
            }
            
            if (!this.settings.allowRatings) {
                this.showToast('Ratings are currently disabled', 'error');
                return;
            }
            
            if (this.isPortfolioOwner) {
                name = `👑 ${this.currentUser?.full_name || 'Creator'}`;
            }
            
            if (this.userRating) {
                this.showToast('You have already submitted your rating', 'info');
                return;
            }
            
            const { error } = await supabase
                .from('showcase_ratings')
                .insert([{
                    user_id: this.uid,
                    client_id: this.clientId,
                    client_name: name,
                    rating: rating,
                    comment: comment || null,
                    is_active: true
                }]);
            
            if (error) {
                if (error.code === '23505') {
                    this.showToast('You have already rated this portfolio', 'info');
                    return;
                }
                throw error;
            }
            
            this.showToast('Thank you for your rating!', 'success');
            
            await this.calculateHappyClients();
            await this.loadRatings();
            await this.loadUserRating();
            
            document.getElementById('ratingModal').classList.remove('active');
            
            this.selectedRating = 0;
            document.getElementById('ratingComment').value = '';
            
        } catch (error) {
            this.showToast('Failed to submit rating', 'error');
        }
    }
    
    // Settings Modal
    showSettingsModal(activeTab = 'general') {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'settingsModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content settings-modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Portfolio Settings</h3>
                    <button class="modal-close" id="closeSettings">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="settings-tabs">
                        <button class="settings-tab ${activeTab === 'general' ? 'active' : ''}" data-tab="general">
                            <i class="fas fa-cog"></i> General
                        </button>
                        <button class="settings-tab ${activeTab === 'profile' ? 'active' : ''}" data-tab="profile">
                            <i class="fas fa-user"></i> Profile
                        </button>
                        <button class="settings-tab ${activeTab === 'privacy' ? 'active' : ''}" data-tab="privacy">
                            <i class="fas fa-shield-alt"></i> Privacy
                        </button>
                        <button class="settings-tab ${activeTab === 'appearance' ? 'active' : ''}" data-tab="appearance">
                            <i class="fas fa-palette"></i> Appearance
                        </button>
                        ${this.isPortfolioOwner ? `
                        <button class="settings-tab ${activeTab === 'content' ? 'active' : ''}" data-tab="content">
                            <i class="fas fa-briefcase"></i> Content
                        </button>
                        ` : ''}
                    </div>
                    
                    <div class="settings-panel ${activeTab === 'general' ? 'active' : ''}" data-panel="general">
                        <div class="form-group">
                            <label class="form-label">Portfolio URL</label>
                            <div style="display: flex; gap: 8px;">
                                <input type="text" class="form-input" id="portfolioUrl" value="${window.location.origin}/showcase.html?uid=${this.uid}" readonly>
                                <button class="btn btn-secondary" id="copyPortfolioUrl">
                                    <i class="fas fa-copy"></i>
                                </button>
                            </div>
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Default View</label>
                            <select class="form-input" id="defaultView">
                                <option value="feed" ${this.settings.viewPreference === 'feed' ? 'selected' : ''}>Feed View</option>
                                <option value="grid" ${this.settings.viewPreference === 'grid' ? 'selected' : ''}>Grid View</option>
                            </select>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Enable Portfolio</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Show your portfolio to visitors</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="enablePortfolio" ${this.showcaseData?.is_active !== false ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Enable Comments</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Allow visitors to comment on posts</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="enableComments" ${this.settings.allowComments ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Enable Ratings</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Allow visitors to rate your portfolio</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="enableRatings" ${this.settings.allowRatings ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Dark Mode</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Enable dark theme</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="darkMode" ${this.settings.darkMode ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    </div>
                    
                    <div class="settings-panel ${activeTab === 'profile' ? 'active' : ''}" data-panel="profile">
                        <div class="form-group">
                            <label class="form-label">Full Name</label>
                            <input type="text" class="form-input" id="profileName" value="${this.currentUser?.full_name || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Professional Title</label>
                            <input type="text" class="form-input" id="profileTitle" value="${this.currentUser?.title || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Bio</label>
                            <textarea class="form-input form-textarea" id="profileBio" rows="4">${this.currentUser?.bio || ''}</textarea>
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Profile Photo URL</label>
                            <input type="url" class="form-input" id="profilePhoto" value="${this.currentUser?.logo_url || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Phone Number</label>
                            <input type="tel" class="form-input" id="profilePhone" value="${this.currentUser?.phone || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Email Address</label>
                            <input type="email" class="form-input" id="profileEmail" value="${this.currentUser?.email || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Website</label>
                            <input type="url" class="form-input" id="profileWebsite" value="${this.currentUser?.website || ''}">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Years of Experience</label>
                            <input type="number" class="form-input" id="experienceYears" value="${this.currentUser?.experience_years || 1}" min="1">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Skills (comma separated)</label>
                            <textarea class="form-input form-textarea" id="portfolioSkills" rows="3">${this.formatSkillsForInput()}</textarea>
                        </div>
                    </div>
                    
                    <div class="settings-panel ${activeTab === 'privacy' ? 'active' : ''}" data-panel="privacy">
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Show Contact Information</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Display your contact details to visitors</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="showContactInfo" ${this.settings.showContactInfo ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Show Email to Public</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Make your email address visible</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="showEmail" ${this.showcaseData?.show_email !== false ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="toggle-group">
                            <div class="toggle-label">
                                <span>Show Phone to Public</span>
                                <small style="display: block; color: var(--text-tertiary); font-size: 12px;">Make your phone number visible</small>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="showPhone" ${this.showcaseData?.show_phone !== false ? 'checked' : ''}>
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Portfolio Visibility</label>
                            <select class="form-input" id="portfolioVisibility">
                                <option value="public" ${this.showcaseData?.visibility === 'public' ? 'selected' : ''}>Public - Anyone can view</option>
                                <option value="link" ${this.showcaseData?.visibility === 'link' ? 'selected' : ''}>Link Only - Only people with the link</option>
                                <option value="private" ${this.showcaseData?.visibility === 'private' ? 'selected' : ''}>Private - Only you can view</option>
                            </select>
                        </div>
                    </div>
                    
                    <div class="settings-panel ${activeTab === 'appearance' ? 'active' : ''}" data-panel="appearance">
                        <div class="form-group">
                            <label class="form-label">Primary Color</label>
                            <input type="color" class="form-input" id="primaryColor" value="${this.settings.primaryColor}" style="height: 48px; padding: 4px;">
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Font Family</label>
                            <select class="form-input" id="fontFamily">
                                <option value="Inter" selected>Inter</option>
                                <option value="Roboto">Roboto</option>
                                <option value="Open Sans">Open Sans</option>
                                <option value="Montserrat">Montserrat</option>
                                <option value="Poppins">Poppins</option>
                            </select>
                        </div>
                        
                        <div class="form-group">
                            <label class="form-label">Border Radius</label>
                            <select class="form-input" id="borderRadius">
                                <option value="sm">Small</option>
                                <option value="md" selected>Medium</option>
                                <option value="lg">Large</option>
                                <option value="xl">Extra Large</option>
                            </select>
                        </div>
                    </div>
                    
                    ${this.isPortfolioOwner ? `
                    <div class="settings-panel ${activeTab === 'content' ? 'active' : ''}" data-panel="content">
                        <div class="setting-actions">
                            <button class="action-btn-full" id="manageAchievementsBtn">
                                <i class="fas fa-trophy"></i> Manage Achievements
                            </button>
                            <button class="action-btn-full" id="manageLocationsBtn">
                                <i class="fas fa-map-marker-alt"></i> Manage Locations
                            </button>
                            <button class="action-btn-full" id="manageProjectsBtn">
                                <i class="fas fa-images"></i> Manage Projects
                            </button>
                            <button class="action-btn-full" id="manageRatingsBtn">
                                <i class="fas fa-star"></i> Manage Ratings
                            </button>
                        </div>
                    </div>
                    ` : ''}
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" id="cancelSettings">Cancel</button>
                    <button class="btn btn-primary" id="saveSettings">Save Changes</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeSettings').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelSettings').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveSettings').addEventListener('click', () => this.saveSettings(modal));
        modal.querySelector('#copyPortfolioUrl').addEventListener('click', () => this.copyToClipboard(modal.querySelector('#portfolioUrl').value));
        
        // Owner-only buttons
        if (this.isPortfolioOwner) {
            modal.querySelector('#manageAchievementsBtn').addEventListener('click', () => {
                modal.remove();
                this.showAchievementManagement();
            });
            
            modal.querySelector('#manageLocationsBtn').addEventListener('click', () => {
                modal.remove();
                this.showLocationManagement();
            });
            
            modal.querySelector('#manageProjectsBtn').addEventListener('click', () => {
                modal.remove();
                this.showProjectManagement();
            });
            
            modal.querySelector('#manageRatingsBtn').addEventListener('click', () => {
                modal.remove();
                this.showRatingManagement();
            });
        }
        
        // Tab switching
        modal.querySelectorAll('.settings-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const tabId = tab.dataset.tab;
                modal.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
                modal.querySelectorAll('.settings-panel').forEach(p => p.classList.remove('active'));
                tab.classList.add('active');
                modal.querySelector(`[data-panel="${tabId}"]`).classList.add('active');
            });
        });
        
        // Dark mode toggle
        const darkModeToggle = modal.querySelector('#darkMode');
        if (darkModeToggle) {
            darkModeToggle.addEventListener('change', () => {
                this.settings.darkMode = darkModeToggle.checked;
                this.applyTheme();
            });
        }
    }
    
    formatSkillsForInput() {
        let skills = [];
        if (this.currentUser?.skills) {
            try {
                skills = typeof this.currentUser.skills === 'string' ?
                    JSON.parse(this.currentUser.skills) :
                    this.currentUser.skills;
            } catch (e) {
                skills = Array.isArray(this.currentUser.skills) ? this.currentUser.skills : [];
            }
        }
        return skills.join(', ');
    }
    
    async saveSettings(modal) {
        try {
            // Gather settings from all tabs
            const settings = {
                // General
                viewPreference: modal.querySelector('#defaultView').value,
                darkMode: modal.querySelector('#darkMode').checked,
                allowComments: modal.querySelector('#enableComments').checked,
                allowRatings: modal.querySelector('#enableRatings').checked,
                showContactInfo: modal.querySelector('#showContactInfo')?.checked ?? true,
                primaryColor: modal.querySelector('#primaryColor')?.value || '#007bff',
                
                // Profile
                full_name: modal.querySelector('#profileName')?.value.trim() || this.currentUser?.full_name,
                title: modal.querySelector('#profileTitle')?.value.trim() || this.currentUser?.title,
                bio: modal.querySelector('#profileBio')?.value.trim() || this.currentUser?.bio,
                logo_url: modal.querySelector('#profilePhoto')?.value.trim() || this.currentUser?.logo_url,
                phone: modal.querySelector('#profilePhone')?.value.trim() || this.currentUser?.phone,
                email: modal.querySelector('#profileEmail')?.value.trim() || this.currentUser?.email,
                website: modal.querySelector('#profileWebsite')?.value.trim() || this.currentUser?.website,
                experience_years: parseInt(modal.querySelector('#experienceYears')?.value) || 1,
                skills: modal.querySelector('#portfolioSkills')?.value.split(',').map(s => s.trim()).filter(s => s) || []
            };
            
            // Update user data
            const { error: userError } = await supabase
                .from('users')
                .update({
                    full_name: settings.full_name,
                    title: settings.title,
                    bio: settings.bio,
                    logo_url: settings.logo_url,
                    phone: settings.phone,
                    email: settings.email,
                    website: settings.website,
                    primary_color: settings.primaryColor,
                    skills: settings.skills,
                    experience_years: settings.experience_years,
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.uid);
            
            if (userError) throw userError;
            
            // Update showcase data
            const showcaseUpdate = {
                user_id: this.uid,
                is_active: modal.querySelector('#enablePortfolio').checked,
                allow_comments: settings.allowComments,
                allow_ratings: settings.allowRatings,
                show_contact_info: settings.showContactInfo,
                show_email: modal.querySelector('#showEmail')?.checked ?? true,
                show_phone: modal.querySelector('#showPhone')?.checked ?? true,
                visibility: modal.querySelector('#portfolioVisibility')?.value || 'public',
                updated_at: new Date().toISOString()
            };
            
            if (this.showcaseData.id) {
                const { error: showcaseError } = await supabase
                    .from('showcase_data')
                    .update(showcaseUpdate)
                    .eq('id', this.showcaseData.id);
                
                if (showcaseError) throw showcaseError;
            } else {
                const { error: showcaseError } = await supabase
                    .from('showcase_data')
                    .insert([showcaseUpdate]);
                
                if (showcaseError) throw showcaseError;
            }
            
            // Update local data
            Object.assign(this.currentUser, {
                full_name: settings.full_name,
                title: settings.title,
                bio: settings.bio,
                logo_url: settings.logo_url,
                phone: settings.phone,
                email: settings.email,
                website: settings.website,
                primary_color: settings.primaryColor,
                skills: settings.skills,
                experience_years: settings.experience_years
            });
            
            this.showcaseData = {
                ...this.showcaseData,
                ...showcaseUpdate
            };
            
            // Update settings
            this.settings = {
                ...this.settings,
                viewPreference: settings.viewPreference,
                darkMode: settings.darkMode,
                allowComments: settings.allowComments,
                allowRatings: settings.allowRatings,
                showContactInfo: settings.showContactInfo,
                primaryColor: settings.primaryColor
            };
            
            // Save settings to localStorage
            this.saveSettings();
            
            // Update UI
            this.updateUI();
            this.applyViewPreference();
            this.applyTheme();
            modal.remove();
            this.showToast('Settings saved successfully!', 'success');
            
        } catch (error) {
            console.error('Save settings error:', error);
            this.showToast('Failed to save settings', 'error');
        }
    }
    
    // Item Management
    showAddItemModal() {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'addItemModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Add New Project</h3>
                    <button class="modal-close" id="closeAddItem">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="upload-area" id="uploadArea" style="border: 2px dashed var(--border-color); border-radius: var(--radius-md); padding: 40px; text-align: center; cursor: pointer; margin-bottom: 20px;">
                        <i class="fas fa-cloud-upload-alt" style="font-size: 48px; color: var(--text-tertiary); margin-bottom: 16px;"></i>
                        <p style="color: var(--text-secondary); margin-bottom: 8px;">Click to upload or drag and drop</p>
                        <p style="color: var(--text-tertiary); font-size: 14px;">Images or videos up to 10MB</p>
                        <input type="file" id="mediaUpload" accept="image/*,video/*" style="display: none;">
                    </div>
                    
                    <div id="uploadPreview" style="display: none; margin-bottom: 20px;"></div>
                    
                    <div class="form-group">
                        <label class="form-label">Project Title</label>
                        <input type="text" class="form-input" id="itemCaption" placeholder="Enter project title...">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Your Role</label>
                        <input type="text" class="form-input" id="itemRole" placeholder="e.g., Lead Designer, Developer">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Technologies/Methods</label>
                        <input type="text" class="form-input" id="itemTech" placeholder="e.g., React, Photoshop, 3D Modeling">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Results/Outcome</label>
                        <textarea class="form-input form-textarea" id="itemResults" rows="3" placeholder="Describe the results achieved..."></textarea>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" id="cancelAddItem">Cancel</button>
                    <button class="btn btn-primary" id="saveItem" disabled>Upload Project</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Upload handling
        const uploadArea = modal.querySelector('#uploadArea');
        const fileInput = modal.querySelector('#mediaUpload');
        const preview = modal.querySelector('#uploadPreview');
        const saveBtn = modal.querySelector('#saveItem');
        
        uploadArea.addEventListener('click', () => fileInput.click());
        
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.style.borderColor = 'var(--primary-color)';
            uploadArea.style.background = 'rgba(37, 99, 235, 0.05)';
        });
        
        uploadArea.addEventListener('dragleave', () => {
            uploadArea.style.borderColor = 'var(--border-color)';
            uploadArea.style.background = 'none';
        });
        
        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.style.borderColor = 'var(--border-color)';
            uploadArea.style.background = 'none';
            
            if (e.dataTransfer.files.length) {
                fileInput.files = e.dataTransfer.files;
                handleFileSelect(e.dataTransfer.files[0]);
            }
        });
        
        fileInput.addEventListener('change', (e) => {
            if (e.target.files.length) {
                handleFileSelect(e.target.files[0]);
            }
        });
        
        const handleFileSelect = (file) => {
            if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
                this.showToast('Please select an image or video file', 'error');
                return;
            }
            
            if (file.size > 10 * 1024 * 1024) {
                this.showToast('File size must be less than 10MB', 'error');
                return;
            }
            
            preview.style.display = 'block';
            
            if (file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    preview.innerHTML = `<img src="${e.target.result}" alt="Preview" style="width: 100%; border-radius: var(--radius-md);">`;
                };
                reader.readAsDataURL(file);
            } else {
                preview.innerHTML = `
                    <video controls style="width: 100%; border-radius: var(--radius-md);">
                        <source src="${URL.createObjectURL(file)}" type="${file.type}">
                    </video>
                `;
            }
            
            saveBtn.disabled = false;
        };
        
        // Event listeners
        modal.querySelector('#closeAddItem').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelAddItem').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveItem').addEventListener('click', () => this.saveNewItem(modal));
    }
    
    async saveNewItem(modal) {
        try {
            const fileInput = modal.querySelector('#mediaUpload');
            if (!fileInput.files.length) {
                this.showToast('Please select a file to upload', 'error');
                return;
            }
            
            const file = fileInput.files[0];
            const caption = modal.querySelector('#itemCaption').value.trim();
            const role = modal.querySelector('#itemRole').value.trim();
            const technologies = modal.querySelector('#itemTech').value.trim();
            const results = modal.querySelector('#itemResults').value.trim();
            
            const saveBtn = modal.querySelector('#saveItem');
            const originalText = saveBtn.innerHTML;
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading...';
            
            // Upload file
            const fileExt = file.name.split('.').pop().toLowerCase();
            const timestamp = Date.now();
            const randomString = Math.random().toString(36).substring(2, 15);
            const fileName = `${this.uid}/${timestamp}_${randomString}.${fileExt}`;
            const filePath = `showcase/${fileName}`;
            
            const { error: uploadError } = await supabase.storage
                .from('media')
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: false
                });
            
            if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
            
            const { data: urlData } = supabase.storage
                .from('media')
                .getPublicUrl(filePath);
            
            if (!urlData?.publicUrl) throw new Error('Failed to get public URL');
            
            const mediaType = file.type.startsWith('image/') ? 'image' : 'video';
            
            // Save to database
            const { data: insertData, error: dbError } = await supabase
                .from('showcase_items')
                .insert([{
                    user_id: this.uid,
                    media_url: urlData.publicUrl,
                    media_type: mediaType,
                    caption: caption || null,
                    sort_order: this.items.length,
                    is_active: true
                }])
                .select()
                .single();
            
            if (dbError) throw new Error(`Database error: ${dbError.message}`);
            
            // Save details if provided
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
            
            modal.remove();
            await this.loadShowcaseItems();
            this.showToast('Project added successfully!', 'success');
            
        } catch (error) {
            this.showToast(`Upload failed: ${error.message}`, 'error');
            modal.querySelector('#saveItem').disabled = false;
            modal.querySelector('#saveItem').innerHTML = 'Upload Project';
        }
    }
    
    showEditItemModal(item) {
        this.closeCurrentModal();
        
        const details = item.showcase_item_details?.[0] || {};
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'editItemModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Edit Project</h3>
                    <button class="modal-close" id="closeEditItem">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div id="itemPreview" style="margin-bottom: 20px;">
                        ${item.media_type === 'image' 
                            ? `<img src="${item.media_url}" alt="Preview" style="width: 100%; border-radius: var(--radius-md);">`
                            : `<video src="${item.media_url}" controls style="width: 100%; border-radius: var(--radius-md);"></video>`}
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Project Title</label>
                        <input type="text" class="form-input" id="editItemCaption" value="${item.caption || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Your Role</label>
                        <input type="text" class="form-input" id="editItemRole" value="${details.role || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Technologies/Methods</label>
                        <input type="text" class="form-input" id="editItemTech" value="${details.technologies || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Results/Outcome</label>
                        <textarea class="form-input form-textarea" id="editItemResults" rows="3">${details.results || ''}</textarea>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-danger" id="deleteItem" style="margin-right: auto;">Delete</button>
                    <button class="btn btn-secondary" id="cancelEditItem">Cancel</button>
                    <button class="btn btn-primary" id="saveEditItem">Save Changes</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeEditItem').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelEditItem').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveEditItem').addEventListener('click', () => this.updateItem(item.id, modal));
        modal.querySelector('#deleteItem').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete this project? This action cannot be undone.')) {
                this.deleteItem(item.id);
                modal.remove();
            }
        });
    }
    
    async updateItem(itemId, modal) {
        try {
            const caption = modal.querySelector('#editItemCaption').value.trim();
            const role = modal.querySelector('#editItemRole').value.trim();
            const technologies = modal.querySelector('#editItemTech').value.trim();
            const results = modal.querySelector('#editItemResults').value.trim();
            
            // Update item
            const { error: itemError } = await supabase
                .from('showcase_items')
                .update({
                    caption: caption || null,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
            
            if (itemError) throw itemError;
            
            // Update or create details
            const { data: existingDetails } = await supabase
                .from('showcase_item_details')
                .select('id')
                .eq('item_id', itemId)
                .maybeSingle();
            
            if (existingDetails) {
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
            
            modal.remove();
            await this.loadShowcaseItems();
            this.showToast('Project updated successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to update project', 'error');
        }
    }
    
    async deleteItem(itemId) {
        try {
            const { error } = await supabase
                .from('showcase_items')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            this.items = this.items.filter(item => item.id !== itemId);
            this.renderItems();
            this.showToast('Project deleted successfully', 'success');
            
        } catch (error) {
            this.showToast('Failed to delete project', 'error');
        }
    }
    
    // Achievement Management
    async showAchievementManagement() {
        try {
            await this.loadAchievements();
            
            this.closeCurrentModal();
            
            const modal = document.createElement('div');
            modal.className = 'modal-overlay active';
            modal.id = 'achievementManagementModal';
            this.currentModal = modal;
            
            modal.innerHTML = `
                <div class="modal-content">
                    <div class="modal-header">
                        <h3 class="modal-title">Manage Achievements</h3>
                        <button class="modal-close" id="closeAchievementManagement">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                    <div class="modal-body">
                        <div class="achievements-list" style="max-height: 400px; overflow-y: auto;">
                            ${this.achievements.length > 0 ? this.achievements.map(achievement => `
                                <div class="achievement-item" data-id="${achievement.id}">
                                    <div class="achievement-icon">
                                        <i class="fas fa-trophy"></i>
                                    </div>
                                    <div class="achievement-content">
                                        <h4>${this.escapeHtml(achievement.title)}</h4>
                                        ${achievement.description ? `<p>${this.escapeHtml(achievement.description)}</p>` : ''}
                                        <small>${new Date(achievement.achievement_date).toLocaleDateString()} • ${achievement.type}</small>
                                    </div>
                                    <div class="achievement-actions">
                                        <button class="btn-icon edit-achievement" data-id="${achievement.id}">
                                            <i class="fas fa-edit"></i>
                                        </button>
                                        <button class="btn-icon delete-achievement" data-id="${achievement.id}">
                                            <i class="fas fa-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            `).join('') : `
                                <div class="empty-state">
                                    <i class="fas fa-trophy"></i>
                                    <p>No achievements yet</p>
                                </div>
                            `}
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-secondary" id="cancelAchievementManagement">Close</button>
                        <button class="btn btn-primary" id="addAchievement">
                            <i class="fas fa-plus"></i> Add Achievement
                        </button>
                    </div>
                </div>
            `;
            
            document.body.appendChild(modal);
            
            // Event listeners
            modal.querySelector('#closeAchievementManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelAchievementManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#addAchievement').addEventListener('click', () => {
                modal.remove();
                this.showAddAchievementModal();
            });
            
            // Edit/delete buttons
            modal.querySelectorAll('.edit-achievement').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const achievementId = e.currentTarget.dataset.id;
                    const achievement = this.achievements.find(a => a.id === achievementId);
                    if (achievement) {
                        modal.remove();
                        this.showEditAchievementModal(achievement);
                    }
                });
            });
            
            modal.querySelectorAll('.delete-achievement').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const achievementId = e.currentTarget.dataset.id;
                    if (confirm('Are you sure you want to delete this achievement?')) {
                        this.deleteAchievement(achievementId);
                        modal.remove();
                    }
                });
            });
            
        } catch (error) {
            console.error('Error showing achievement management:', error);
            this.showToast('Failed to load achievements', 'error');
        }
    }
    
    showAddAchievementModal() {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'addAchievementModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Add Achievement</h3>
                    <button class="modal-close" id="closeAddAchievement">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="form-group">
                        <label class="form-label">Title</label>
                        <input type="text" class="form-input" id="achievementTitle" placeholder="e.g., Best Designer Award 2024">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Description</label>
                        <textarea class="form-input form-textarea" id="achievementDescription" rows="3" placeholder="Describe the achievement..."></textarea>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Date</label>
                        <input type="date" class="form-input" id="achievementDate" value="${new Date().toISOString().split('T')[0]}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Type</label>
                        <select class="form-input" id="achievementType">
                            <option value="award">Award</option>
                            <option value="certification">Certification</option>
                            <option value="publication">Publication</option>
                            <option value="speaking">Speaking Engagement</option>
                            <option value="other">Other</option>
                        </select>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" id="cancelAddAchievement">Cancel</button>
                    <button class="btn btn-primary" id="saveAchievement">Save Achievement</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeAddAchievement').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelAddAchievement').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveAchievement').addEventListener('click', () => this.saveAchievement(modal));
    }
    
    showEditAchievementModal(achievement) {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'editAchievementModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Edit Achievement</h3>
                    <button class="modal-close" id="closeEditAchievement">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="form-group">
                        <label class="form-label">Title</label>
                        <input type="text" class="form-input" id="editAchievementTitle" value="${achievement.title}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Description</label>
                        <textarea class="form-input form-textarea" id="editAchievementDescription" rows="3">${achievement.description || ''}</textarea>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Date</label>
                        <input type="date" class="form-input" id="editAchievementDate" value="${new Date(achievement.achievement_date).toISOString().split('T')[0]}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Type</label>
                        <select class="form-input" id="editAchievementType">
                            <option value="award" ${achievement.type === 'award' ? 'selected' : ''}>Award</option>
                            <option value="certification" ${achievement.type === 'certification' ? 'selected' : ''}>Certification</option>
                            <option value="publication" ${achievement.type === 'publication' ? 'selected' : ''}>Publication</option>
                            <option value="speaking" ${achievement.type === 'speaking' ? 'selected' : ''}>Speaking Engagement</option>
                            <option value="other" ${achievement.type === 'other' ? 'selected' : ''}>Other</option>
                        </select>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-danger" id="deleteAchievement" style="margin-right: auto;">Delete</button>
                    <button class="btn btn-secondary" id="cancelEditAchievement">Cancel</button>
                    <button class="btn btn-primary" id="saveEditAchievement">Save Changes</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeEditAchievement').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelEditAchievement').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveEditAchievement').addEventListener('click', () => this.updateAchievement(achievement.id, modal));
        modal.querySelector('#deleteAchievement').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete this achievement?')) {
                this.deleteAchievement(achievement.id);
                modal.remove();
            }
        });
    }
    
    async saveAchievement(modal) {
        try {
            const title = modal.querySelector('#achievementTitle').value.trim();
            const description = modal.querySelector('#achievementDescription').value.trim();
            const date = modal.querySelector('#achievementDate').value;
            const type = modal.querySelector('#achievementType').value;
            
            if (!title) {
                this.showToast('Please enter a title', 'error');
                return;
            }
            
            const { error } = await supabase
                .from('user_achievements')
                .insert([{
                    user_id: this.uid,
                    title: title,
                    description: description || null,
                    achievement_date: date,
                    type: type,
                    is_active: true
                }]);
            
            if (error) throw error;
            
            modal.remove();
            await this.loadAchievements();
            this.updateProfileSection();
            this.showToast('Achievement added successfully!', 'success');
            
        } catch (error) {
            console.error('Error saving achievement:', error);
            this.showToast('Failed to save achievement', 'error');
        }
    }
    
    async updateAchievement(achievementId, modal) {
        try {
            const title = modal.querySelector('#editAchievementTitle').value.trim();
            const description = modal.querySelector('#editAchievementDescription').value.trim();
            const date = modal.querySelector('#editAchievementDate').value;
            const type = modal.querySelector('#editAchievementType').value;
            
            if (!title) {
                this.showToast('Please enter a title', 'error');
                return;
            }
            
            const { error } = await supabase
                .from('user_achievements')
                .update({
                    title: title,
                    description: description || null,
                    achievement_date: date,
                    type: type,
                    updated_at: new Date().toISOString()
                })
                .eq('id', achievementId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            modal.remove();
            await this.loadAchievements();
            this.updateProfileSection();
            this.showToast('Achievement updated successfully!', 'success');
            
        } catch (error) {
            console.error('Error updating achievement:', error);
            this.showToast('Failed to update achievement', 'error');
        }
    }
    
    async deleteAchievement(achievementId) {
        try {
            const { error } = await supabase
                .from('user_achievements')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', achievementId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            this.achievements = this.achievements.filter(a => a.id !== achievementId);
            this.updateProfileSection();
            this.showToast('Achievement deleted successfully', 'success');
            
        } catch (error) {
            console.error('Error deleting achievement:', error);
            this.showToast('Failed to delete achievement', 'error');
        }
    }
    
    // Location Management
    async showLocationManagement() {
        try {
            await this.loadLocations();
            
            this.closeCurrentModal();
            
            const modal = document.createElement('div');
            modal.className = 'modal-overlay active';
            modal.id = 'locationManagementModal';
            this.currentModal = modal;
            
            modal.innerHTML = `
                <div class="modal-content">
                    <div class="modal-header">
                        <h3 class="modal-title">Manage Locations</h3>
                        <button class="modal-close" id="closeLocationManagement">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                    <div class="modal-body">
                        <div class="locations-list" style="max-height: 400px; overflow-y: auto;">
                            ${this.officeLocations.length > 0 ? this.officeLocations.map(location => `
                                <div class="location-item" data-id="${location.id}">
                                    <div class="location-icon">
                                        <i class="fas fa-map-marker-alt"></i>
                                    </div>
                                    <div class="location-content">
                                        <h4>${this.escapeHtml(location.name)}</h4>
                                        <p>${this.escapeHtml(location.address)}</p>
                                        ${location.hours ? `<small><i class="far fa-clock"></i> ${this.escapeHtml(location.hours)}</small>` : ''}
                                        ${location.distance ? `<small><i class="fas fa-map-pin"></i> ${location.distance}km away</small>` : ''}
                                    </div>
                                    <div class="location-actions">
                                        <button class="btn-icon edit-location" data-id="${location.id}">
                                            <i class="fas fa-edit"></i>
                                        </button>
                                        <button class="btn-icon delete-location" data-id="${location.id}">
                                            <i class="fas fa-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            `).join('') : `
                                <div class="empty-state">
                                    <i class="fas fa-map-marker-alt"></i>
                                    <p>No locations yet</p>
                                </div>
                            `}
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-secondary" id="cancelLocationManagement">Close</button>
                        <button class="btn btn-primary" id="addLocation">
                            <i class="fas fa-plus"></i> Add Location
                        </button>
                    </div>
                </div>
            `;
            
            document.body.appendChild(modal);
            
            // Event listeners
            modal.querySelector('#closeLocationManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelLocationManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#addLocation').addEventListener('click', () => {
                modal.remove();
                this.showAddLocationModal();
            });
            
            // Edit/delete buttons
            modal.querySelectorAll('.edit-location').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const locationId = e.currentTarget.dataset.id;
                    const location = this.officeLocations.find(l => l.id === locationId);
                    if (location) {
                        modal.remove();
                        this.showEditLocationModal(location);
                    }
                });
            });
            
            modal.querySelectorAll('.delete-location').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const locationId = e.currentTarget.dataset.id;
                    if (confirm('Are you sure you want to delete this location?')) {
                        this.deleteLocation(locationId);
                        modal.remove();
                    }
                });
            });
            
        } catch (error) {
            console.error('Error showing location management:', error);
            this.showToast('Failed to load locations', 'error');
        }
    }
    
    showAddLocationModal() {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'addLocationModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Add Location</h3>
                    <button class="modal-close" id="closeAddLocation">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="form-group">
                        <label class="form-label">Location Name</label>
                        <input type="text" class="form-input" id="locationName" placeholder="e.g., Main Office, Studio">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Address</label>
                        <textarea class="form-input form-textarea" id="locationAddress" rows="3" placeholder="Full address..."></textarea>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Business Hours</label>
                        <input type="text" class="form-input" id="locationHours" placeholder="e.g., Mon-Fri 9am-5pm">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Phone</label>
                        <input type="tel" class="form-input" id="locationPhone" placeholder="Phone number">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Email</label>
                        <input type="email" class="form-input" id="locationEmail" placeholder="Email address">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Coordinates (optional)</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" class="form-input" id="locationLat" placeholder="Latitude">
                            <input type="text" class="form-input" id="locationLng" placeholder="Longitude">
                        </div>
                        <small style="color: var(--text-tertiary); font-size: 12px;">For distance calculation</small>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" id="cancelAddLocation">Cancel</button>
                    <button class="btn btn-primary" id="saveLocation">Save Location</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeAddLocation').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelAddLocation').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveLocation').addEventListener('click', () => this.saveLocation(modal));
    }
    
    showEditLocationModal(location) {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'editLocationModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Edit Location</h3>
                    <button class="modal-close" id="closeEditLocation">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="form-group">
                        <label class="form-label">Location Name</label>
                        <input type="text" class="form-input" id="editLocationName" value="${location.name}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Address</label>
                        <textarea class="form-input form-textarea" id="editLocationAddress" rows="3">${location.address}</textarea>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Business Hours</label>
                        <input type="text" class="form-input" id="editLocationHours" value="${location.hours || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Phone</label>
                        <input type="tel" class="form-input" id="editLocationPhone" value="${location.phone || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Email</label>
                        <input type="email" class="form-input" id="editLocationEmail" value="${location.email || ''}">
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Coordinates (optional)</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" class="form-input" id="editLocationLat" value="${location.latitude || ''}" placeholder="Latitude">
                            <input type="text" class="form-input" id="editLocationLng" value="${location.longitude || ''}" placeholder="Longitude">
                        </div>
                        <small style="color: var(--text-tertiary); font-size: 12px;">For distance calculation</small>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-danger" id="deleteLocation" style="margin-right: auto;">Delete</button>
                    <button class="btn btn-secondary" id="cancelEditLocation">Cancel</button>
                    <button class="btn btn-primary" id="saveEditLocation">Save Changes</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeEditLocation').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelEditLocation').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveEditLocation').addEventListener('click', () => this.updateLocation(location.id, modal));
        modal.querySelector('#deleteLocation').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete this location?')) {
                this.deleteLocation(location.id);
                modal.remove();
            }
        });
    }
    
    async saveLocation(modal) {
        try {
            const name = modal.querySelector('#locationName').value.trim();
            const address = modal.querySelector('#locationAddress').value.trim();
            const hours = modal.querySelector('#locationHours').value.trim();
            const phone = modal.querySelector('#locationPhone').value.trim();
            const email = modal.querySelector('#locationEmail').value.trim();
            const lat = modal.querySelector('#locationLat').value.trim();
            const lng = modal.querySelector('#locationLng').value.trim();
            
            if (!name || !address) {
                this.showToast('Please fill in required fields', 'error');
                return;
            }
            
            const locationData = {
                user_id: this.uid,
                name: name,
                address: address,
                hours: hours || null,
                phone: phone || null,
                email: email || null,
                is_active: true
            };
            
            if (lat && lng) {
                locationData.latitude = parseFloat(lat);
                locationData.longitude = parseFloat(lng);
            }
            
            const { error } = await supabase
                .from('user_locations')
                .insert([locationData]);
            
            if (error) throw error;
            
            modal.remove();
            await this.loadLocations();
            this.showToast('Location added successfully!', 'success');
            
        } catch (error) {
            console.error('Error saving location:', error);
            this.showToast('Failed to save location', 'error');
        }
    }
    
    async updateLocation(locationId, modal) {
        try {
            const name = modal.querySelector('#editLocationName').value.trim();
            const address = modal.querySelector('#editLocationAddress').value.trim();
            const hours = modal.querySelector('#editLocationHours').value.trim();
            const phone = modal.querySelector('#editLocationPhone').value.trim();
            const email = modal.querySelector('#editLocationEmail').value.trim();
            const lat = modal.querySelector('#editLocationLat').value.trim();
            const lng = modal.querySelector('#editLocationLng').value.trim();
            
            if (!name || !address) {
                this.showToast('Please fill in required fields', 'error');
                return;
            }
            
            const locationData = {
                name: name,
                address: address,
                hours: hours || null,
                phone: phone || null,
                email: email || null,
                updated_at: new Date().toISOString()
            };
            
            if (lat && lng) {
                locationData.latitude = parseFloat(lat);
                locationData.longitude = parseFloat(lng);
            } else {
                locationData.latitude = null;
                locationData.longitude = null;
            }
            
            const { error } = await supabase
                .from('user_locations')
                .update(locationData)
                .eq('id', locationId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            modal.remove();
            await this.loadLocations();
            this.showToast('Location updated successfully!', 'success');
            
        } catch (error) {
            console.error('Error updating location:', error);
            this.showToast('Failed to update location', 'error');
        }
    }
    
    async deleteLocation(locationId) {
        try {
            const { error } = await supabase
                .from('user_locations')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', locationId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            this.officeLocations = this.officeLocations.filter(l => l.id !== locationId);
            this.showToast('Location deleted successfully', 'success');
            
        } catch (error) {
            console.error('Error deleting location:', error);
            this.showToast('Failed to delete location', 'error');
        }
    }
    
    // Rating Management
    async showRatingManagement() {
        try {
            await this.loadRatings();
            
            this.closeCurrentModal();
            
            const modal = document.createElement('div');
            modal.className = 'modal-overlay active';
            modal.id = 'ratingManagementModal';
            this.currentModal = modal;
            
            modal.innerHTML = `
                <div class="modal-content">
                    <div class="modal-header">
                        <h3 class="modal-title">Manage Ratings</h3>
                        <button class="modal-close" id="closeRatingManagement">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                    <div class="modal-body">
                        <div class="ratings-list" style="max-height: 400px; overflow-y: auto;">
                            ${this.ratings && this.ratings.length > 0 ? this.ratings.map(rating => `
                                <div class="rating-item" data-id="${rating.id}">
                                    <div class="rating-header">
                                        <div class="client-avatar">${rating.client_name?.charAt(0) || 'C'}</div>
                                        <div class="client-info">
                                            <h4>${this.escapeHtml(rating.client_name || 'Anonymous')}</h4>
                                            <span class="date">${this.getTimeAgo(new Date(rating.created_at))}</span>
                                        </div>
                                        <div class="rating-stars">
                                            ${this.getRatingStarsHTML(rating.rating)}
                                        </div>
                                    </div>
                                    ${rating.comment ? `<p class="rating-comment">${this.escapeHtml(rating.comment)}</p>` : ''}
                                    <div class="rating-actions">
                                        <button class="btn-icon delete-rating" data-id="${rating.id}">
                                            <i class="fas fa-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            `).join('') : `
                                <div class="empty-state">
                                    <i class="fas fa-star"></i>
                                    <p>No ratings yet</p>
                                </div>
                            `}
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-secondary" id="cancelRatingManagement">Close</button>
                    </div>
                </div>
            `;
            
            document.body.appendChild(modal);
            
            // Event listeners
            modal.querySelector('#closeRatingManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelRatingManagement').addEventListener('click', () => modal.remove());
            
            // Delete rating buttons
            modal.querySelectorAll('.delete-rating').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const ratingId = e.currentTarget.dataset.id;
                    if (confirm('Are you sure you want to delete this rating?')) {
                        this.deleteRating(ratingId);
                        modal.remove();
                    }
                });
            });
            
        } catch (error) {
            console.error('Error showing rating management:', error);
            this.showToast('Failed to load ratings', 'error');
        }
    }
    
    async deleteRating(ratingId) {
        try {
            const { error } = await supabase
                .from('showcase_ratings')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', ratingId)
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            await this.loadRatings();
            await this.calculateHappyClients();
            this.updateProfileSection();
            this.showToast('Rating deleted successfully', 'success');
            
        } catch (error) {
            console.error('Error deleting rating:', error);
            this.showToast('Failed to delete rating', 'error');
        }
    }
    
    // Project Management
    async showProjectManagement() {
        await this.loadShowcaseItems();
        
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'projectManagementModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Manage Projects</h3>
                    <button class="modal-close" id="closeProjectManagement">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="projects-list" style="max-height: 400px; overflow-y: auto;">
                        ${this.items.length > 0 ? this.items.map(item => `
                            <div class="project-item" data-id="${item.id}">
                                <div class="project-preview">
                                    ${item.media_type === 'image' 
                                        ? `<img src="${item.media_url}" alt="Preview">`
                                        : `<video src="${item.media_url}"></video>`}
                                </div>
                                <div class="project-info">
                                    <h4>${item.caption || 'Untitled Project'}</h4>
                                    <p>${new Date(item.created_at).toLocaleDateString()}</p>
                                </div>
                                <div class="project-actions">
                                    <button class="btn-icon edit-project" data-id="${item.id}">
                                        <i class="fas fa-edit"></i>
                                    </button>
                                    <button class="btn-icon delete-project" data-id="${item.id}">
                                        <i class="fas fa-trash"></i>
                                    </button>
                                </div>
                            </div>
                        `).join('') : `
                            <div class="empty-state">
                                <i class="fas fa-images"></i>
                                <p>No projects yet</p>
                            </div>
                        `}
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" id="cancelProjectManagement">Close</button>
                    <button class="btn btn-primary" id="addProject">
                        <i class="fas fa-plus"></i> Add Project
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Event listeners
        modal.querySelector('#closeProjectManagement').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelProjectManagement').addEventListener('click', () => modal.remove());
        modal.querySelector('#addProject').addEventListener('click', () => {
            modal.remove();
            this.showAddItemModal();
        });
        
        // Edit/delete buttons
        modal.querySelectorAll('.edit-project').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const itemId = e.currentTarget.dataset.id;
                const item = this.items.find(i => i.id === itemId);
                if (item) {
                    modal.remove();
                    this.showEditItemModal(item);
                }
            });
        });
        
        modal.querySelectorAll('.delete-project').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const itemId = e.currentTarget.dataset.id;
                if (confirm('Are you sure you want to delete this project?')) {
                    this.deleteItem(itemId);
                    modal.remove();
                }
            });
        });
    }
    
    // Setup methods
    setupEventListeners() {
        // Rating modal
        document.getElementById('submitRating')?.addEventListener('click', () => {
            this.submitRating();
        });
        
        document.getElementById('cancelRating')?.addEventListener('click', () => {
            document.getElementById('ratingModal').classList.remove('active');
            this.selectedRating = 0;
            this.updateRatingStarsUI(0);
            document.getElementById('ratingComment').value = '';
        });
        
        document.getElementById('closeRating')?.addEventListener('click', () => {
            document.getElementById('ratingModal').classList.remove('active');
        });
        
        // Rating stars
        document.querySelectorAll('#ratingStarsInput .rating-star-input').forEach(star => {
            star.addEventListener('click', (e) => {
                if (!this.userRating) {
                    this.selectedRating = parseInt(e.target.dataset.value);
                    this.updateRatingStarsUI(this.selectedRating);
                }
            });
        });
        
        // Preview modal
        document.getElementById('closePreview')?.addEventListener('click', () => {
            document.getElementById('previewModal').classList.remove('active');
        });
        
        // Floating action buttons
        document.getElementById('addItemBtn')?.addEventListener('click', () => {
            this.showAddItemModal();
        });
        
        document.getElementById('settingsBtn')?.addEventListener('click', () => {
            this.showSettingsModal();
        });
        
        document.getElementById('ratingTrigger')?.addEventListener('click', () => {
            if (this.settings.allowRatings) {
                document.getElementById('ratingModal').classList.add('active');
            } else {
                this.showToast('Ratings are currently disabled', 'info');
            }
        });
        
        // View toggle buttons
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const view = e.target.dataset.view;
                
                // Update active button
                document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                
                // Update view
                if (view === 'grid') {
                    document.getElementById('galleryView').classList.remove('hidden');
                    document.getElementById('feedView').classList.add('hidden');
                    this.settings.viewPreference = 'grid';
                } else {
                    document.getElementById('galleryView').classList.add('hidden');
                    document.getElementById('feedView').classList.remove('hidden');
                    this.settings.viewPreference = 'feed';
                }
                
                // Save preference
                this.saveSettings();
            });
        });
        
        // Copy link button
        document.getElementById('copyLinkBtn')?.addEventListener('click', () => {
            this.copyPortfolioLink();
        });
        
        // About button
        const aboutBtn = document.getElementById('viewFullProfileBtn');
        if (aboutBtn) {
            aboutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showAboutPopup();
            });
        }
        
        // Contact buttons
        this.setupContactButtons();
    }
    
    setupAutoRatingModal() {
        if (this.settings.allowRatings) {
            setTimeout(() => {
                if (!this.userRating && Math.random() < 0.3) {
                    setTimeout(() => {
                        const ratingModal = document.getElementById('ratingModal');
                        if (ratingModal) {
                            ratingModal.classList.add('active');
                        }
                    }, 20000);
                }
            }, 5000);
        }
    }
    
    setupContactButtons() {
        const callBtn = document.getElementById('callBtn');
        const whatsappBtn = document.getElementById('whatsappBtn');
        const contactBtn = document.getElementById('contactBtn'); // Add this button in your HTML
        
        // Call button setup
        if (callBtn && this.currentUser?.phone && this.settings.showContactInfo) {
            const formattedPhone = this.formatPhoneForCall(this.currentUser.phone);
            callBtn.href = `tel:${formattedPhone}`;
            callBtn.addEventListener('click', (e) => {
                if (!this.currentUser?.phone) {
                    e.preventDefault();
                    this.showToast('Phone number not available', 'error');
                }
            });
        } else if (callBtn) {
            callBtn.style.display = 'none';
        }
        
        // WhatsApp button setup
        if (whatsappBtn && this.currentUser?.phone && this.settings.showContactInfo) {
            const whatsappNumber = this.formatPhoneForWhatsApp(this.currentUser.phone);
            whatsappBtn.href = `https://wa.me/${whatsappNumber}`;
            whatsappBtn.target = '_blank';
            whatsappBtn.addEventListener('click', (e) => {
                if (!this.currentUser?.phone) {
                    e.preventDefault();
                    this.showToast('WhatsApp number not available', 'error');
                }
            });
        } else if (whatsappBtn) {
            whatsappBtn.style.display = 'none';
        }
        
        // Contact button setup (shows modal with options)
        if (contactBtn) {
            contactBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showContactOptions();
            });
            
            // Hide contact button if contact info is disabled
            if (!this.settings.showContactInfo) {
                contactBtn.style.display = 'none';
            }
        }
        
        // Setup post contact buttons
        setTimeout(() => {
            document.querySelectorAll('.contact-btn.call').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const phone = e.currentTarget.dataset.phone;
                    if (phone && this.settings.showContactInfo) {
                        window.location.href = `tel:${this.formatPhoneForCall(phone)}`;
                    } else {
                        this.showToast('Phone number not available', 'error');
                    }
                });
            });
            
            document.querySelectorAll('.contact-btn.whatsapp').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const phone = e.currentTarget.dataset.phone;
                    if (phone && this.settings.showContactInfo) {
                        const whatsappNumber = this.formatPhoneForWhatsApp(phone);
                        const message = `Hi ${this.currentUser?.full_name}, I saw your project on your portfolio and I'm interested!`;
                        const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
                        window.open(whatsappUrl, '_blank');
                    } else {
                        this.showToast('WhatsApp number not available', 'error');
                    }
                });
            });
        }, 1000);
    }
    
    // Add this method to ShowcaseClientView class
    showContactOptions() {
        const phone = this.currentUser?.phone;
        const email = this.currentUser?.email;
        
        if (!phone && !email) {
            this.showToast('No contact information available', 'info');
            return;
        }
        
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'contactModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3 class="modal-title">Contact Options</h3>
                <button class="modal-close" id="closeContact">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="modal-body">
                <div class="contact-options" style="display: flex; flex-direction: column; gap: 12px;">
                    ${phone ? `
                    <a href="tel:${this.formatPhoneForCall(phone)}" class="contact-option" 
                       style="display: flex; align-items: center; gap: 12px; padding: 16px; 
                              background: var(--bg-secondary); border-radius: var(--radius-md);
                              text-decoration: none; color: var(--text-primary);">
                        <i class="fas fa-phone" style="font-size: 20px; color: var(--primary-color);"></i>
                        <div style="flex: 1;">
                            <div style="font-weight: 600; margin-bottom: 4px;">Call</div>
                            <div style="font-size: 14px; color: var(--text-secondary);">${phone}</div>
                        </div>
                        <i class="fas fa-chevron-right" style="color: var(--text-tertiary);"></i>
                    </a>
                    ` : ''}
                    
                    ${phone ? `
                    <a href="https://wa.me/${this.formatPhoneForWhatsApp(phone)}" target="_blank" class="contact-option"
                       style="display: flex; align-items: center; gap: 12px; padding: 16px; 
                              background: var(--bg-secondary); border-radius: var(--radius-md);
                              text-decoration: none; color: var(--text-primary);">
                        <i class="fab fa-whatsapp" style="font-size: 20px; color: #25D366;"></i>
                        <div style="flex: 1;">
                            <div style="font-weight: 600; margin-bottom: 4px;">WhatsApp</div>
                            <div style="font-size: 14px; color: var(--text-secondary);">Chat now</div>
                        </div>
                        <i class="fas fa-chevron-right" style="color: var(--text-tertiary);"></i>
                    </a>
                    ` : ''}
                    
                    ${email ? `
                    <a href="mailto:${email}" class="contact-option"
                       style="display: flex; align-items: center; gap: 12px; padding: 16px; 
                              background: var(--bg-secondary); border-radius: var(--radius-md);
                              text-decoration: none; color: var(--text-primary);">
                        <i class="fas fa-envelope" style="font-size: 20px; color: var(--primary-color);"></i>
                        <div style="flex: 1;">
                            <div style="font-weight: 600; margin-bottom: 4px;">Email</div>
                            <div style="font-size: 14px; color: var(--text-secondary);">${email}</div>
                        </div>
                        <i class="fas fa-chevron-right" style="color: var(--text-tertiary);"></i>
                    </a>
                    ` : ''}
                </div>
            </div>
        </div>
    `;
        
        document.body.appendChild(modal);
        
        // Close button event
        modal.querySelector('#closeContact').addEventListener('click', () => {
            modal.remove();
        });
        
        // Close on overlay click
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
        
        // Close on Escape key
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                modal.remove();
                document.removeEventListener('keydown', handleEscape);
            }
        };
        document.addEventListener('keydown', handleEscape);
    }
    /*setupContactButtons() {
        const callBtn = document.getElementById('callBtn');
        const whatsappBtn = document.getElementById('whatsappBtn');
        
        if (callBtn && this.currentUser?.phone && this.settings.showContactInfo) {
            const formattedPhone = this.formatPhoneForCall(this.currentUser.phone);
            callBtn.href = `tel:${formattedPhone}`;
            callBtn.addEventListener('click', (e) => {
                if (!this.currentUser?.phone) {
                    e.preventDefault();
                    this.showToast('Phone number not available', 'error');
                }
            });
        } else if (callBtn) {
            callBtn.style.display = 'none';
        }
        
        if (whatsappBtn && this.currentUser?.phone && this.settings.showContactInfo) {
            const whatsappNumber = this.formatPhoneForWhatsApp(this.currentUser.phone);
            whatsappBtn.href = `https://wa.me/${whatsappNumber}`;
            whatsappBtn.target = '_blank';
            whatsappBtn.addEventListener('click', (e) => {
                if (!this.currentUser?.phone) {
                    e.preventDefault();
                    this.showToast('WhatsApp number not available', 'error');
                }
            });
        } else if (whatsappBtn) {
            whatsappBtn.style.display = 'none';
        }
        
        // Setup post contact buttons
        setTimeout(() => {
            document.querySelectorAll('.contact-btn.call').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const phone = e.currentTarget.dataset.phone;
                    if (phone && this.settings.showContactInfo) {
                        window.location.href = `tel:${this.formatPhoneForCall(phone)}`;
                    } else {
                        this.showToast('Phone number not available', 'error');
                    }
                });
            });
            
            document.querySelectorAll('.contact-btn.whatsapp').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const phone = e.currentTarget.dataset.phone;
                    if (phone && this.settings.showContactInfo) {
                        const whatsappNumber = this.formatPhoneForWhatsApp(phone);
                        const message = `Hi ${this.currentUser?.full_name}, I saw your project on your portfolio and I'm interested!`;
                        const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
                        window.open(whatsappUrl, '_blank');
                    } else {
                        this.showToast('WhatsApp number not available', 'error');
                    }
                });
            });
        }, 1000);
    }*/
    
    setupSharing() {
        // Share portfolio button
        document.getElementById('sharePortfolioBtn')?.addEventListener('click', () => {
            this.sharePortfolio();
        });
        
        // Share post buttons
        this.setupPostShareButtons();
    }
    
    setupPostShareButtons() {
        setTimeout(() => {
            document.querySelectorAll('.share-post-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const itemId = btn.dataset.itemId;
                    const item = this.items.find(i => i.id === itemId);
                    
                    if (item) {
                        this.sharePost(item);
                    }
                });
            });
        }, 1000);
    }
    
    sharePortfolio() {
        const shareUrl = `${window.location.origin}/showcase.html?uid=${this.uid}`;
        const message = `Check out ${this.currentUser?.full_name}'s professional portfolio on Vsbil!`;
        
        this.showShareOptions(shareUrl, message, 'portfolio');
    }
    
    sharePost(item) {
        const shareUrl = `${window.location.origin}/showcase.html?uid=${this.uid}&itemId=${item.id}`;
        const message = `Check out this project from ${this.currentUser?.full_name}'s portfolio: ${item.caption || 'Amazing work!'}`;
        
        this.showShareOptions(shareUrl, message, 'post');
    }
    
    showShareOptions(url, message, type = 'portfolio') {
        this.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'shareModal';
        this.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 400px;">
                <div class="modal-header">
                    <h3 class="modal-title">Share ${type === 'portfolio' ? 'Portfolio' : 'Project'}</h3>
                    <button class="modal-close" id="closeShare">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px;">
                        <button class="action-btn whatsapp-share" data-url="${url}" data-message="${encodeURIComponent(message)}">
                            <i class="fab fa-whatsapp" style="color: #25D366;"></i>
                            <span>WhatsApp</span>
                        </button>
                        <button class="action-btn facebook-share" data-url="${url}" data-message="${encodeURIComponent(message)}">
                            <i class="fab fa-facebook" style="color: #1877F2;"></i>
                            <span>Facebook</span>
                        </button>
                        <button class="action-btn copy-link" data-url="${url}">
                            <i class="fas fa-link"></i>
                            <span>Copy Link</span>
                        </button>
                        <button class="action-btn twitter-share" data-url="${url}" data-message="${encodeURIComponent(message)}">
                            <i class="fab fa-twitter" style="color: #1DA1F2;"></i>
                            <span>Twitter</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        modal.querySelector('#closeShare').addEventListener('click', () => modal.remove());
        
        // Share options
        modal.querySelector('.whatsapp-share').addEventListener('click', () => {
            this.shareViaWhatsApp(url, message);
            modal.remove();
        });
        
        modal.querySelector('.facebook-share').addEventListener('click', () => {
            this.shareViaFacebook(url, message);
            modal.remove();
        });
        
        modal.querySelector('.twitter-share').addEventListener('click', () => {
            this.shareViaTwitter(url, message);
            modal.remove();
        });
        
        modal.querySelector('.copy-link').addEventListener('click', () => {
            this.copyToClipboard(url);
            modal.remove();
            this.showToast('Link copied to clipboard!', 'success');
        });
    }
    
    shareViaWhatsApp(url, message) {
        const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message + '\n\n' + url)}`;
        window.open(whatsappUrl, '_blank');
    }
    
    shareViaFacebook(url, message) {
        const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(message)}`;
        window.open(facebookUrl, '_blank', 'width=600,height=400');
    }
    
    shareViaTwitter(url, message) {
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodeURIComponent(url)}`;
        window.open(twitterUrl, '_blank');
    }
    
    copyToClipboard(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
    }
    
    copyPortfolioLink() {
        const portfolioUrl = `${window.location.origin}/showcase.html?uid=${this.uid}`;
        this.copyToClipboard(portfolioUrl);
        this.showToast('Portfolio link copied!', 'success');
    }
    
    prefillCustomerName() {
        if (!this.customerName) return;
        
        const raterNameInput = document.getElementById('raterName');
        if (raterNameInput) {
            raterNameInput.value = this.customerName;
            
            if (this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') {
                raterNameInput.readOnly = true;
            }
        }
    }
    
    autoPreviewItem() {
        if (!this.itemId) return;
        
        const item = this.items.find(i => i.id === this.itemId);
        if (item) {
            setTimeout(() => {
                this.showPreview(item);
            }, 500);
        }
    }
    
    closeCurrentModal() {
        if (this.currentModal) {
            this.currentModal.remove();
            this.currentModal = null;
        }
    }
    
    // About Popup
    showAboutPopup() {
        if (!this.aboutPopup) {
            this.aboutPopup = new AboutPopup(this);
        }
        this.aboutPopup.show();
    }
    
    // Utility methods
    getTimeAgo(date) {
        const seconds = Math.floor((new Date() - date) / 1000);
        
        let interval = Math.floor(seconds / 31536000);
        if (interval >= 1) return interval + "y ago";
        
        interval = Math.floor(seconds / 2592000);
        if (interval >= 1) return interval + "mo ago";
        
        interval = Math.floor(seconds / 86400);
        if (interval >= 1) return interval + "d ago";
        
        interval = Math.floor(seconds / 3600);
        if (interval >= 1) return interval + "h ago";
        
        interval = Math.floor(seconds / 60);
        if (interval >= 1) return interval + "m ago";
        
        return "Just now";
    }
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    formatPhoneForCall(phone) {
        if (!phone) return '';
        
        let cleanPhone = phone.replace(/\D/g, '');
        
        if (cleanPhone.startsWith('0')) {
            cleanPhone = '233' + cleanPhone.substring(1);
        }
        
        if (!cleanPhone.startsWith('+')) {
            cleanPhone = '+' + cleanPhone;
        }
        
        return cleanPhone;
    }
    
    formatPhoneForWhatsApp(phone) {
        if (!phone) return '';
        
        let cleanPhone = phone.replace(/\D/g, '');
        
        if (cleanPhone.startsWith('0')) {
            cleanPhone = '233' + cleanPhone.substring(1);
        }
        
        if (cleanPhone.startsWith('+233')) {
            cleanPhone = cleanPhone.substring(1);
        }
        
        if (!cleanPhone.startsWith('233') && cleanPhone.length === 9) {
            cleanPhone = '233' + cleanPhone;
        }
        
        return cleanPhone;
    }
    
    getRatingStarsHTML(rating) {
        const fullStars = Math.floor(rating);
        const hasHalfStar = rating % 1 >= 0.5;
        let stars = '';
        
        for (let i = 1; i <= 5; i++) {
            if (i <= fullStars) {
                stars += '<i class="fas fa-star"></i>';
            } else if (i === fullStars + 1 && hasHalfStar) {
                stars += '<i class="fas fa-star-half-alt"></i>';
            } else {
                stars += '<i class="far fa-star"></i>';
            }
        }
        
        return stars;
    }
    
    calculateAverageRating() {
        const ratings = this.ratings || [];
        if (ratings.length === 0) return 0;
        const total = ratings.reduce((sum, rating) => sum + rating.rating, 0);
        return (total / ratings.length).toFixed(1);
    }
    
    // UI State Management
    showLoadingState() {
        const loadingState = document.getElementById('loadingState');
        const emptyState = document.getElementById('emptyState');
        if (loadingState) loadingState.classList.remove('hidden');
        if (emptyState) emptyState.classList.add('hidden');
    }
    
    hideLoadingState() {
        const loadingState = document.getElementById('loadingState');
        if (loadingState) loadingState.classList.add('hidden');
    }
    
    showError(title, message) {
        const container = document.querySelector('.portfolio-main');
        if (!container) return;
        
        container.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">
                    <i class="fas fa-exclamation-triangle"></i>
                </div>
                <h2 class="empty-title">${this.escapeHtml(title)}</h2>
                <p class="empty-description">${this.escapeHtml(message)}</p>
                <button onclick="window.location.href='./'" class="btn btn-primary mt-4">Go Home</button>
            </div>
        `;
    }
    
    showErrorState() {
        const emptyState = document.getElementById('emptyState');
        if (!emptyState) return;
        
        emptyState.innerHTML = `
            <div class="empty-icon">
                <i class="fas fa-exclamation-circle"></i>
            </div>
            <h2 class="empty-title">Error Loading Portfolio</h2>
            <p class="empty-description">Failed to load portfolio. Please try again.</p>
            <button onclick="window.location.reload()" class="btn btn-primary mt-4">Retry</button>
        `;
        emptyState.classList.remove('hidden');
        document.getElementById('loadingState').classList.add('hidden');
    }
    
    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : type === 'warning' ? 'exclamation-triangle' : 'info-circle'}"></i>
            <span>${message}</span>
        `;
        
        if (!document.getElementById('toast-styles')) {
            const style = document.createElement('style');
            style.id = 'toast-styles';
            style.textContent = `
                .toast {
                    position: fixed;
                    top: 24px;
                    right: 24px;
                    padding: 12px 20px;
                    border-radius: 8px;
                    color: white;
                    font-weight: 500;
                    z-index: 2001;
                    transform: translateX(150%);
                    transition: transform 0.3s ease;
                    box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
                    max-width: 300px;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                
                .toast.show {
                    transform: translateX(0);
                }
                
                .toast-success {
                    background: var(--accent-color);
                }
                
                .toast-error {
                    background: var(--danger-color);
                }
                
                .toast-info {
                    background: var(--info-color);
                }
                
                .toast-warning {
                    background: var(--warning-color);
                    color: var(--text-primary);
                }
                
                @keyframes slideIn {
                    from { transform: translateX(100%); opacity: 0; }
                    to { transform: translateX(0); opacity: 1; }
                }
                
                @keyframes slideOut {
                    from { transform: translateX(0); opacity: 1; }
                    to { transform: translateX(100%); opacity: 0; }
                }
            `;
            document.head.appendChild(style);
        }
        
        document.body.appendChild(toast);
        
        setTimeout(() => toast.classList.add('show'), 10);
        
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                if (toast.parentNode) {
                    document.body.removeChild(toast);
                }
            }, 300);
        }, 3000);
    }
}

// About Popup Class
class AboutPopup {
    constructor(showcase) {
        this.showcase = showcase;
        this.popup = null;
        this.init();
    }
    
    async init() {
        await this.loadData();
        this.createPopup();
    }
    
    async loadData() {
        await this.showcase.loadAchievements();
        await this.showcase.loadLocations();
        await this.showcase.loadRatings();
        await this.showcase.calculateHappyClients();
        
        // Update UI
        this.updateRatingUI();
        // Update profile section
        this.updateProfileSection();
        await this.loadInvoiceCount()
    }
    
    createPopup() {
        const popup = document.createElement('div');
        popup.className = 'about-popup-overlay';
        popup.id = 'aboutPopup';
        
        popup.innerHTML = `
            <div class="about-popup">
                <div class="popup-header">
                    <div class="header-left">
                        <button class="about-back-btn">
                            <i class="fas fa-arrow-left"></i>
                        </button>
                        <h2>${this.showcase.currentUser?.full_name || 'Profile'}</h2>
                    </div>
                    <button class="about-close-btn">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                
                <div class="popup-content">
                    <div class="about-profile-section">
                        <div class="about-profile-header">
                            <img src="${this.showcase.currentUser?.logo_url || 'default-logo.png'}" alt="Profile" class="about-profile-image">
                            <div class="about-profile-info">
                                <h3>${this.showcase.currentUser?.full_name || 'User'}</h3>
                                <p class="about-title">${this.showcase.currentUser?.title || 'Professional'}</p>
                                <div class="about-stats">
                                    <div class="about-stat">
                                        <span class="about-value">${this.showcase.currentUser?.experience_years || 0}+</span>
                                        <span class="about-label">Years</span>
                                    </div>
                                    <div class="about-stat">
                                        <span class="about-value">${this.showcase.happyClients || 0}</span>
                                        <span class="about-label">Clients</span>
                                    </div>
                                    <div class="about-stat">
                                        <span class="about-value">${this.showcase.achievements.length}</span>
                                        <span class="about-label">Achievements</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        
                        <div class="about-profile-bio">
                            <h4>About</h4>
                            <p>${this.showcase.currentUser?.bio || 'No bio available'}</p>
                        </div>
                        
                        <div class="about-profile-skills">
                            <h4>Skills</h4>
                            <div class="about-skills-list">
                                ${this.getSkillsHTML()}
                            </div>
                        </div>
                    </div>
                    
                    <!-- Achievements Section -->
                    ${this.showcase.achievements.length > 0 ? `
                    <div class="about-achievements-section">
                        <div class="about-section-header">
                            <h4><i class="fas fa-trophy"></i> Achievements & Awards</h4>
                        </div>
                        <div class="about-achievements-grid">
                            ${this.showcase.achievements.slice(0, 6).map(achievement => `
                                <div class="about-achievement-card">
                                    <div class="about-achievement-icon">
                                        <i class="fas fa-award"></i>
                                    </div>
                                    <div class="about-achievement-content">
                                        <h5>${this.showcase.escapeHtml(achievement.title)}</h5>
                                        <p class="about-achievement-date">${new Date(achievement.achievement_date).toLocaleDateString()}</p>
                                        ${achievement.description ? `<p class="about-achievement-description">${this.showcase.escapeHtml(achievement.description)}</p>` : ''}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    ` : ''}
                    
                    <div class="about-ratings-section">
                        <div class="about-section-header">
                            <h4><i class="fas fa-star"></i> Client Ratings</h4>
                            <div class="about-average-rating">
                                <span class="about-value">${this.showcase.calculateAverageRating()}</span>
                                <div class="about-stars">
                                    ${this.showcase.getRatingStarsHTML(this.showcase.calculateAverageRating())}
                                </div>
                                <span class="about-count">(${this.showcase.ratings?.length || 0} reviews)</span>
                            </div>
                        </div>
                        
                        ${!this.showcase.userRating && this.showcase.settings.allowRatings ? `
                        <div class="about-rating-form">
                            <h5>Rate ${this.showcase.currentUser?.full_name?.split(' ')[0] || 'this professional'}</h5>
                            <div class="about-rating-stars-input">
                                ${[1,2,3,4,5].map(i => `
                                    <i class="far fa-star about-rating-star" data-value="${i}"></i>
                                `).join('')}
                            </div>
                            <input type="text" class="about-rater-name" 
                                   placeholder="Your name" 
                                   value="${this.showcase.customerName || ''}"
                                   ${this.showcase.invoiceId ? 'readonly' : ''}>
                            <textarea class="about-rating-comment" placeholder="Share your experience..."></textarea>
                            <div class="about-rating-actions">
                                <button class="btn-secondary about-cancel-rating">Cancel</button>
                                <button class="btn-primary about-submit-rating">Submit Rating</button>
                            </div>
                        </div>
                        ` : this.showcase.userRating ? `
                        <div class="about-user-rating">
                            <h5>Your Rating</h5>
                            <div class="about-rating-display">
                                <div class="about-stars">
                                    ${this.showcase.getRatingStarsHTML(this.showcase.userRating.rating)}
                                </div>
                                ${this.showcase.userRating.comment ? `
                                <p class="about-rating-comment-display">${this.showcase.userRating.comment}</p>
                                ` : ''}
                            </div>
                        </div>
                        ` : ''}
                    </div>
                    
                    <!-- Locations Section -->
                    ${this.showcase.officeLocations.length > 0 ? `
                    <div class="about-locations-section">
                        <div class="about-section-header">
                            <h4><i class="fas fa-map-marker-alt"></i> Office Locations</h4>
                            <span class="about-count">${this.showcase.officeLocations.length} locations</span>
                        </div>
                        
                        <div class="about-locations-list">
                            ${this.showcase.officeLocations.map(location => `
                                <div class="about-location-card">
                                    <div class="about-location-header">
                                        <div class="about-location-icon">
                                            <i class="fas fa-map-pin"></i>
                                        </div>
                                        <div class="about-location-info">
                                            <h5>${this.showcase.escapeHtml(location.name)}</h5>
                                            <p class="about-location-address">${this.showcase.escapeHtml(location.address)}</p>
                                            ${location.hours ? `
                                            <p class="about-location-hours"><i class="far fa-clock"></i> ${this.showcase.escapeHtml(location.hours)}</p>
                                            ` : ''}
                                        </div>
                                        ${location.distance ? `
                                        <div class="about-location-distance">
                                            <span class="about-distance">${location.distance}km</span>
                                            <span class="about-label">from you</span>
                                        </div>
                                        ` : ''}
                                    </div>
                                    ${location.phone || location.email ? `
                                    <div class="about-location-contact">
                                        ${location.phone ? `
                                        <a href="tel:${location.phone}" class="about-contact-link">
                                            <i class="fas fa-phone"></i> ${location.phone}
                                        </a>
                                        ` : ''}
                                        ${location.email ? `
                                        <a href="mailto:${location.email}" class="about-contact-link">
                                            <i class="fas fa-envelope"></i> ${location.email}
                                        </a>
                                        ` : ''}
                                    </div>
                                    ` : ''}
                                    ${location.latitude && location.longitude ? `
                                    <div class="about-location-actions">
                                        <button class="btn-secondary about-get-directions" 
                                                data-lat="${location.latitude}" 
                                                data-lng="${location.longitude}">
                                            <i class="fas fa-directions"></i> Get Directions
                                        </button>
                                    </div>
                                    ` : ''}
                                </div>
                            `).join('')}
                        </div>
                        
                        ${!this.showcase.userPosition ? `
                        <div class="about-location-notice">
                            <i class="fas fa-info-circle"></i>
                            <span>Enable location services to see distances</span>
                        </div>
                        ` : ''}
                    </div>
                    ` : ''}
                </div>
                
                <div class="about-popup-footer">
                    <button class="about-btn-full about-contact-btn" id="aboutContactBtn">
                        <i class="fas fa-envelope"></i> Contact
                    </button>
                    <button class="about-btn-full about-share-btn" id="aboutShareBtn">
                        <i class="fas fa-share-alt"></i> Share Profile
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(popup);
        this.popup = popup;
        this.setupEventListeners();
        this.addPopupStyles();
    }
    
    getSkillsHTML() {
        let skills = [];
        if (this.showcase.currentUser?.skills) {
            try {
                skills = typeof this.showcase.currentUser.skills === 'string' ?
                    JSON.parse(this.showcase.currentUser.skills) :
                    this.showcase.currentUser.skills;
            } catch (e) {
                skills = Array.isArray(this.showcase.currentUser.skills) ? this.showcase.currentUser.skills : [];
            }
        }
        
        if (skills.length === 0) {
            return '<p class="about-no-skills">No skills listed</p>';
        }
        
        return skills.map(skill => `<span class="about-skill-tag">${this.showcase.escapeHtml(skill)}</span>`).join('');
    }
    
    addPopupStyles() {
        const style = document.createElement('style');
        style.textContent = `
            .about-popup-overlay {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(255,255,255,.8);
                backdrop-filter: blur(8px);
                z-index: 10000;
                display: none;
                animation: fadeIn 0.3s ease;
            }
            
            .about-popup-overlay.active {
                display: flex;
                align-items: center;
                justify-content: center;
            }
            
            .about-popup {
                background: var(--card-bg);
                border-radius: 20px;
                width: 95%;
                max-width: 800px;
                max-height: 90vh;
                overflow: hidden;
                display: flex;
                flex-direction: column;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
                animation: slideUp 0.4s ease;
            }
            
            .popup-header {
                background: linear-gradient(135deg, var(--primary-color), var(--primary-color-dark));
                color: white;
                padding: 20px;
                display: flex;
                justify-content: space-between;
                align-items: center;
            }
            
            .header-left {
                display: flex;
                align-items: center;
                gap: 15px;
            }
            
            .about-back-btn, .about-close-btn {
                background: rgba(255, 255, 255, 0.2);
                border: none;
                color: white;
                width: 40px;
                height: 40px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: all 0.3s ease;
            }
            
            .about-back-btn:hover, .about-close-btn:hover {
                background: rgba(255, 255, 255, 0.3);
                transform: scale(1.1);
            }
            
            .popup-header h2 {
                margin: 0;
                font-size: 24px;
                font-weight: 600;
            }
            
            .popup-content {
                flex: 1;
                overflow-y: auto;
                padding: 30px;
            }
            
            .about-profile-section {
                margin-bottom: 40px;
            }
            
            .about-profile-header {
                display: flex;
                align-items: center;
                gap: 25px;
                margin-bottom: 25px;
            }
            
            .about-profile-image {
                width: 120px;
                height: 120px;
                border-radius: 50%;
                object-fit: cover;
                border: 4px solid var(--primary-color);
            }
            
            .about-profile-info h3 {
                margin: 0 0 8px 0;
                font-size: 28px;
                color: var(--text-primary);
            }
            
            .about-profile-info .about-title {
                margin: 0 0 20px 0;
                color: var(--text-secondary);
                font-size: 16px;
            }
            
            .about-stats {
                display: flex;
                gap: 30px;
            }
            
            .about-stat {
                text-align: center;
            }
            
            .about-stat .about-value {
                display: block;
                font-size: 28px;
                font-weight: 700;
                color: var(--primary-color);
            }
            
            .about-stat .about-label {
                display: block;
                font-size: 14px;
                color: var(--text-secondary);
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
            
            .about-profile-bio, .about-profile-skills {
                margin-bottom: 25px;
            }
            
            .about-profile-bio h4, .about-profile-skills h4 {
                margin: 0 0 15px 0;
                color: var(--text-primary);
                font-size: 20px;
            }
            
            .about-profile-bio p {
                color: var(--text-secondary);
                line-height: 1.6;
                margin: 0;
            }
            
            .about-skills-list {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
            }
            
            .about-skill-tag {
                background: var(--primary-color);
                color: white;
                padding: 8px 16px;
                border-radius: 20px;
                font-size: 14px;
                font-weight: 500;
            }
            
            .about-no-skills {
                color: var(--text-light);
                font-style: italic;
            }
            
            .about-achievements-section, .about-ratings-section, .about-locations-section {
                margin-bottom: 40px;
                padding-top: 20px;
                border-top: 2px solid var(--border-color);
            }
            
            .about-section-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 25px;
            }
            
            .about-section-header h4 {
                margin: 0;
                color: var(--text-primary);
                font-size: 20px;
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .about-average-rating {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .about-average-rating .about-value {
                font-size: 32px;
                font-weight: 700;
                color: var(--text-primary);
            }
            
            .about-average-rating .about-stars {
                display: flex;
                gap: 2px;
            }
            
            .about-average-rating .about-stars i {
                color: #ffb400;
                font-size: 20px;
            }
            
            .about-average-rating .about-count {
                color: var(--text-secondary);
                font-size: 14px;
            }
            
            .about-rating-form {
                background: var(--bg-secondary);
                border-radius: 12px;
                padding: 25px;
                margin-bottom: 25px;
            }
            
            .about-rating-form h5 {
                margin: 0 0 20px 0;
                color: var(--text-primary);
            }
            
            .about-rating-stars-input {
                display: flex;
                gap: 10px;
                margin-bottom: 20px;
            }
            
            .about-rating-stars-input .about-rating-star {
                font-size: 28px;
                color: #ddd;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            
            .about-rating-stars-input .about-rating-star:hover,
            .about-rating-stars-input .about-rating-star.active {
                color: #ffb400;
                transform: scale(1.2);
            }
            
            .about-rater-name, .about-rating-comment {
                width: 100%;
                padding: 12px 16px;
                border: 1px solid var(--border-color);
                border-radius: 8px;
                font-size: 14px;
                margin-bottom: 15px;
                background: var(--card-bg);
                color: var(--text-primary);
            }
            
            .about-rating-actions {
                display: flex;
                gap: 10px;
                justify-content: flex-end;
            }
            
            .about-user-rating, .about-recent-ratings {
                background: var(--bg-secondary);
                border-radius: 12px;
                padding: 25px;
                margin-bottom: 25px;
            }
            
            .about-user-rating h5 {
                margin: 0 0 15px 0;
                color: var(--text-primary);
            }
            
            .about-rating-display .about-stars {
                display: flex;
                gap: 2px;
                margin-bottom: 10px;
            }
            
            .about-rating-display .about-stars i {
                color: #ffb400;
                font-size: 16px;
            }
            
            .about-rating-comment-display {
                color: var(--text-secondary);
                font-style: italic;
                margin: 0;
            }
            
            .about-locations-list {
                display: flex;
                flex-direction: column;
                gap: 20px;
                margin-bottom: 20px;
            }
            
            .about-location-card {
                background: var(--bg-secondary);
                border-radius: 12px;
                padding: 20px;
            }
            
            .about-location-header {
                display: flex;
                align-items: center;
                gap: 15px;
                margin-bottom: 15px;
            }
            
            .about-location-icon {
                background: var(--primary-color);
                color: white;
                width: 50px;
                height: 50px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 20px;
                flex-shrink: 0;
            }
            
            .about-location-info {
                flex: 1;
            }
            
            .about-location-info h5 {
                margin: 0 0 8px 0;
                color: var(--text-primary);
            }
            
            .about-location-info .about-location-address {
                color: var(--text-secondary);
                margin: 0 0 5px 0;
            }
            
            .about-location-info .about-location-hours {
                color: var(--text-secondary);
                margin: 0;
                font-size: 14px;
                display: flex;
                align-items: center;
                gap: 5px;
            }
            
            .about-location-distance {
                text-align: right;
            }
            
            .about-location-distance .about-distance {
                display: block;
                font-size: 24px;
                font-weight: 700;
                color: var(--primary-color);
            }
            
            .about-location-distance .about-label {
                display: block;
                font-size: 12px;
                color: var(--text-secondary);
                text-transform: uppercase;
            }
            
            .about-location-contact {
                display: flex;
                flex-direction: column;
                gap: 10px;
                margin-bottom: 15px;
            }
            
            .about-contact-link {
                color: var(--text-primary);
                text-decoration: none;
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 8px 12px;
                background: var(--card-bg);
                border-radius: 8px;
                transition: all 0.2s ease;
            }
            
            .about-contact-link:hover {
                background: var(--primary-color);
                color: white;
            }
            
            .about-location-actions {
                display: flex;
                gap: 10px;
            }
            
            .about-location-notice {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 12px;
                background: var(--bg-secondary);
                border-radius: 8px;
                color: var(--text-secondary);
                font-size: 14px;
            }
            
            .about-location-notice i {
                color: var(--primary-color);
            }
            
            .about-achievements-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
                gap: 20px;
            }
            
            .about-achievement-card {
                background: var(--bg-secondary);
                border-radius: 12px;
                padding: 20px;
                display: flex;
                gap: 15px;
                align-items: flex-start;
                transition: transform 0.3s ease;
            }
            
            .about-achievement-card:hover {
                transform: translateY(-5px);
            }
            
            .about-achievement-icon {
                background: var(--primary-color);
                color: white;
                width: 50px;
                height: 50px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 20px;
                flex-shrink: 0;
            }
            
            .about-achievement-content h5 {
                margin: 0 0 5px 0;
                color: var(--text-primary);
            }
            
            .about-achievement-content .about-achievement-date {
                color: var(--text-secondary);
                font-size: 12px;
                margin-bottom: 8px;
            }
            
            .about-achievement-content .about-achievement-description {
                color: var(--text-secondary);
                font-size: 14px;
                line-height: 1.5;
                margin: 0;
            }
            
            .about-popup-footer {
                padding: 20px;
                border-top: 1px solid var(--border-color);
                display: flex;
                gap: 15px;
            }
            
            .about-btn-full {
                flex: 1;
                padding: 15px;
                border: none;
                border-radius: 10px;
                font-weight: 600;
                font-size: 16px;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 10px;
                transition: all 0.3s ease;
            }
            
            .about-contact-btn {
                background: var(--primary-color);
                color: white;
            }
            
            .about-share-btn {
                background: var(--secondary-color);
                color: white;
            }
            
            .about-btn-full:hover {
                transform: translateY(-2px);
                box-shadow: 0 5px 15px rgba(0, 0, 0, 0.2);
            }
            
            @keyframes fadeIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            
            @keyframes slideUp {
                from {
                    transform: translateY(50px);
                    opacity: 0;
                }
                to {
                    transform: translateY(0);
                    opacity: 1;
                }
            }
            
            @media (max-width: 768px) {
                .about-popup {
                    width: 100%;
                    height: 100vh;
                    max-height: 100vh;
                    border-radius: 0;
                }
                
                .about-profile-header {
                    flex-direction: column;
                    text-align: center;
                }
                
                .about-stats {
                    justify-content: center;
                }
                
                .about-section-header {
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 10px;
                }
                
                .about-average-rating {
                    align-self: flex-start;
                }
                
                .about-popup-footer {
                    flex-direction: column;
                }
                
                .about-achievements-grid {
                    grid-template-columns: 1fr;
                }
            }
        `;
        document.head.appendChild(style);
    }
    
    setupEventListeners() {
        if (!this.popup) return;
        
        // Close buttons
        this.popup.querySelector('.about-close-btn').addEventListener('click', () => {
            this.hide();
        });
        
        this.popup.querySelector('.about-back-btn').addEventListener('click', () => {
            this.hide();
        });
        
        // Overlay close
        this.popup.addEventListener('click', (e) => {
            if (e.target === this.popup) {
                this.hide();
            }
        });
        
        // Rating stars
        const stars = this.popup.querySelectorAll('.about-rating-star');
        stars.forEach(star => {
            star.addEventListener('click', (e) => {
                const value = parseInt(e.target.dataset.value);
                
                stars.forEach(s => {
                    const starValue = parseInt(s.dataset.value);
                    if (starValue <= value) {
                        s.classList.add('active');
                        s.classList.remove('far');
                        s.classList.add('fas');
                    } else {
                        s.classList.remove('active');
                        s.classList.remove('fas');
                        s.classList.add('far');
                    }
                });
                
                this.currentRating = value;
            });
        });
        
        // Cancel rating
        const cancelRatingBtn = this.popup.querySelector('.about-cancel-rating');
        if (cancelRatingBtn) {
            cancelRatingBtn.addEventListener('click', () => {
                this.resetRatingForm();
            });
        }
        
        // Submit rating
        const submitRatingBtn = this.popup.querySelector('.about-submit-rating');
        if (submitRatingBtn) {
            submitRatingBtn.addEventListener('click', async () => {
                await this.submitRating();
            });
        }
        
        // Contact button
        const contactBtn = this.popup.querySelector('#aboutContactBtn');
        if (contactBtn) {
            contactBtn.addEventListener('click', () => {
                this.showcase.showContactOptions();
                this.hide();
            });
        }
        
        // Share button
        const shareBtn = this.popup.querySelector('#aboutShareBtn');
        if (shareBtn) {
            shareBtn.addEventListener('click', () => {
                this.showcase.sharePortfolio();
                this.hide();
            });
        }
        
        // Get directions buttons
        this.popup.querySelectorAll('.about-get-directions').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const lat = e.currentTarget.dataset.lat;
                const lng = e.currentTarget.dataset.lng;
                if (lat && lng) {
                    window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
                }
            });
        });
        
        // Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.popup.classList.contains('active')) {
                this.hide();
            }
        });
    }
    
    resetRatingForm() {
        const stars = this.popup.querySelectorAll('.about-rating-star');
        stars.forEach(star => {
            star.classList.remove('active');
            star.classList.remove('fas');
            star.classList.add('far');
        });
        
        const raterName = this.popup.querySelector('.about-rater-name');
        const ratingComment = this.popup.querySelector('.about-rating-comment');
        if (raterName) raterName.value = '';
        if (ratingComment) ratingComment.value = '';
        this.currentRating = 0;
    }
    
    async submitRating() {
        try {
            if (this.currentRating === 0) {
                this.showcase.showToast('Please select a rating', 'error');
                return;
            }
            
            const raterName = this.popup.querySelector('.about-rater-name');
            const ratingComment = this.popup.querySelector('.about-rating-comment');
            const name = raterName?.value.trim() || 'Anonymous';
            const comment = ratingComment?.value.trim();
            
            const { error } = await supabase
                .from('showcase_ratings')
                .insert([{
                    user_id: this.showcase.uid,
                    client_id: this.showcase.clientId,
                    client_name: name,
                    rating: this.currentRating,
                    comment: comment || null,
                    is_active: true
                }]);
            
            if (error) {
                if (error.code === '23505') {
                    this.showcase.showToast('You have already rated this portfolio', 'info');
                    return;
                }
                throw error;
            }
            
            this.showcase.showToast('Thank you for your rating!', 'success');
            this.resetRatingForm();
            
            // Reload ratings
            await this.showcase.loadRatings();
            await this.showcase.calculateHappyClients();
            
            // Update UI
            this.updateRatingUI();
            
        } catch (error) {
            console.error('Error submitting rating:', error);
            this.showcase.showToast('Failed to submit rating', 'error');
        }
    }
    
    updateRatingUI() {
        const averageRating = this.popup.querySelector('.about-average-rating .about-value');
        const ratingStars = this.popup.querySelector('.about-average-rating .about-stars');
        const ratingCount = this.popup.querySelector('.about-count');
        
        if (averageRating) {
            averageRating.textContent = this.showcase.calculateAverageRating();
        }
        
        if (ratingStars) {
            ratingStars.innerHTML = this.showcase.getRatingStarsHTML(this.showcase.calculateAverageRating());
        }
        
        if (ratingCount) {
            ratingCount.textContent = `(${this.showcase.ratings?.length || 0} reviews)`;
        }
        
        // Hide rating form and show user's rating
        const ratingForm = this.popup.querySelector('.about-rating-form');
        if (ratingForm) {
            ratingForm.style.display = 'none';
            
            const userRatingSection = this.popup.querySelector('.about-user-rating');
            if (!userRatingSection) {
                const newSection = document.createElement('div');
                newSection.className = 'about-user-rating';
                newSection.innerHTML = `
                    <h5>Your Rating</h5>
                    <div class="about-rating-display">
                        <div class="about-stars">
                            ${this.showcase.getRatingStarsHTML(this.currentRating)}
                        </div>
                        ${this.popup.querySelector('.about-rating-comment')?.value ? `
                        <p class="about-rating-comment-display">${this.showcase.escapeHtml(this.popup.querySelector('.about-rating-comment').value)}</p>
                        ` : ''}
                    </div>
                `;
                ratingForm.parentNode.insertBefore(newSection, ratingForm.nextSibling);
            }
        }
    }
    
    showContactOptions() {
        const phone = this.showcase.currentUser?.phone;
        const email = this.showcase.currentUser?.email;
        const whatsapp = this.showcase.currentUser?.phone;
        
        if (!phone && !email && !whatsapp) {
            this.showcase.showToast('No contact information available', 'info');
            return;
        }
        
        this.showcase.closeCurrentModal();
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay active';
        modal.id = 'contactModal';
        this.showcase.currentModal = modal;
        
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">Contact Options</h3>
                    <button class="modal-close" id="closeContact">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="contact-options">
                        ${phone ? `
                        <a href="tel:${this.showcase.formatPhoneForCall(phone)}" class="contact-option phone">
                            <i class="fas fa-phone"></i>
                            <div>
                                <span class="option-label">Call</span>
                                <span class="option-value">${phone}</span>
                            </div>
                        </a>
                        ` : ''}
                        ${whatsapp ? `
                        <a href="https://wa.me/${this.showcase.formatPhoneForWhatsApp(whatsapp)}" class="contact-option whatsapp" target="_blank">
                            <i class="fab fa-whatsapp"></i>
                            <div>
                                <span class="option-label">WhatsApp</span>
                                <span class="option-value">Chat now</span>
                            </div>
                        </a>
                        ` : ''}
                        ${email ? `
                        <a href="mailto:${email}" class="contact-option email">
                            <i class="fas fa-envelope"></i>
                            <div>
                                <span class="option-label">Email</span>
                                <span class="option-value">${email}</span>
                            </div>
                        </a>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        modal.querySelector('#closeContact').addEventListener('click', () => {
            modal.remove();
        });
        
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }
    
    show() {
        if (this.popup) {
            this.popup.classList.add('active');
            document.body.style.overflow = 'hidden';
        }
    }
    
    hide() {
        if (this.popup) {
            this.popup.classList.remove('active');
            document.body.style.overflow = '';
        }
    }
}

// Initialize the showcase
document.addEventListener('DOMContentLoaded', () => {
    try {
        window.showcaseClient = new ShowcaseClientView();
    } catch (error) {
        console.error('Failed to initialize showcase:', error);
        document.body.innerHTML = `
            <div style="padding: 2rem; text-align: center;">
                <h2>Error</h2>
                <p>Failed to load portfolio. Please try again.</p>
                <button onclick="window.location.reload()" class="btn btn-primary">Retry</button>
            </div>
        `;
    }
});