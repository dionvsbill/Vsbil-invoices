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
        this.userProfile = null;
        this.userSettings = null;
        this.invoiceData = null;
        this.editMode = null;
        this.originalColors = {};
        this.quillInstances = {};
        this.meterPreference = true;
        this.selectedInvoice = null;
        this.invoices = [];
        this.showcaseItems = [];
        
        // Stats
        
        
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
        
        // Showcase properties
        this.showcaseData = {};
        this.achievements = [];
        this.officeLocations = [];
        
        // Maps
        this.mapInstances = {};
        this.mapMarkers = {};
        this.googleMapsLoaded = false;
        this.mapboxLoaded = false;
        
        // Settings with defaults
        this.userSettings = this.loadFromLocalStorage('user_settings', {
            theme: 'light',
            currency: 'USD',
            taxRate: 0,
            paymentTerms: 'Net 30',
            notifications: true,
            autoSave: true,
            language: 'en',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            dateFormat: 'MM/DD/YYYY',
            mapProvider: 'google',
            mapApiKey: '',
            defaultLocation: null,
            invoicesView: 'list'
        });
        
        // Add iOS installation prompt tracking
        this.iosInstallPromptShown = this.loadFromLocalStorage('iosInstallPromptShown', false);
        this.fullNamePromptShown = this.loadFromLocalStorage('fullNamePromptShown', false);
        
        this.init();
    }
    
    loadFromLocalStorage(key, defaultValue) {
        try {
            const saved = localStorage.getItem(`${key}_${this.uid}`);
            return saved ? JSON.parse(saved) : defaultValue;
        } catch (e) {
            return defaultValue;
        }
    }
    
    saveToLocalStorage(key, value) {
        try {
            localStorage.setItem(`${key}_${this.uid}`, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    }

    async checkPremiumStatus() {
        try {
            const { data: subscription } = await supabase
                .from('user_subscriptions')
                .select('*')
                .eq('user_id', this.uid)
                .eq('status', 'active')
                .single();
            
            this.isPremium = !!subscription;
            this.premiumFeatures = subscription?.features || [];
            
            // Apply premium features
            this.applyPremiumFeatures();
            
        } catch (error) {
            this.isPremium = false;
            this.premiumFeatures = [];
        }
    }
    
    applyPremiumFeatures() {
        // Enable AI support for premium users
        if (this.isPremium) {
            // Show premium chat features
            if (window.supportChat) {
                window.supportChat.aiEnabled = true;
                window.supportChat.premiumFeatures = true;
            }
            
            // Update UI to show premium status
            const chatHeader = document.querySelector('.chat-header h3');
            if (chatHeader && this.isPremium) {
                chatHeader.innerHTML += ' <span class="premium-badge">Premium</span>';
            }
        }
    }
    
    showExportOptions() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
        <div class="modal-content export-modal">
            <div class="modal-header">
                <h3>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    Export Options
                </h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="export-options">
                    <button class="export-option" onclick="app.exportProfileData()">
                        <div class="export-icon">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                                <circle cx="12" cy="7" r="4"/>
                            </svg>
                        </div>
                        <div class="export-text">
                            <h4>Export Profile</h4>
                            <p>Export your profile information, achievements, and locations</p>
                        </div>
                    </button>
                    
                    <button class="export-option" onclick="app.exportAllData()">
                        <div class="export-icon">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                                <polyline points="14 2 14 8 20 8"/>
                                <line x1="16" y1="13" x2="8" y2="13"/>
                                <line x1="16" y1="17" x2="8" y2="17"/>
                                <polyline points="10 9 9 9 8 9"/>
                            </svg>
                        </div>
                        <div class="export-text">
                            <h4>Export All Data</h4>
                            <p>Export everything including invoices, portfolio items, and settings</p>
                        </div>
                    </button>
                    
                    <button class="export-option" onclick="app.exportInvoices()">
                        <div class="export-icon">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M8 17l4 4 4-4"/>
                                <path d="M12 12v9"/>
                                <path d="M20.88 18.09A5 5 0 0018 9h-1.26A8 8 0 103 16.29"/>
                            </svg>
                        </div>
                        <div class="export-text">
                            <h4>Export Invoices</h4>
                            <p>Export all invoices as CSV or PDF</p>
                        </div>
                    </button>
                    
                    <button class="export-option" onclick="app.backupToCloud()">
                        <div class="export-icon">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z"/>
                            </svg>
                        </div>
                        <div class="export-text">
                            <h4>Cloud Backup</h4>
                            <p>Create a secure backup in the cloud</p>
                        </div>
                    </button>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="this.closest('.modal-overlay').remove()">
                    Close
                </button>
            </div>
        </div>
    `;
        
        document.body.appendChild(modal);
    }
    
    openHelpGuide() {
        window.location.href = `./help.html?uid=${this.uid}`;
    }
    
    
    injectMissingIcons() {
    const existingSprite = document.querySelector('#icon-sprite');
    if (existingSprite) return;
    
    const sprite = document.createElement('div');
    sprite.id = 'icon-sprite';
    sprite.style.display = 'none';
    sprite.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg">
        <!-- Moon icon for dark mode -->
        <symbol id="moon-icon" viewBox="0 0 24 24">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
        </symbol>
        
        <!-- Sun icon for light mode -->
        <symbol id="sun-icon" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
        </symbol>
        
        <!-- Reports icon -->
        <symbol id="reports-icon" viewBox="0 0 24 24">
            <path d="M3 3v18h18"></path>
            <path d="M18.7 8l-5.1 5.2-2.8-2.7L7 14.3"></path>
        </symbol>
        
        <!-- Support icon -->
        <symbol id="support-icon" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="18" r="0.5"></circle>
            <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"></path>
        </symbol>
        
        <!-- Export icon -->
        <symbol id="export-icon" viewBox="0 0 24 24">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
        </symbol>
        
        <!-- Help icon -->
        <symbol id="help-icon" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"></path>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </symbol>
        
        <!-- Grid icon -->
        <symbol id="grid-icon" viewBox="0 0 24 24">
            <rect x="3" y="3" width="7" height="7" rx="1"/>
            <rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/>
            <rect x="14" y="14" width="7" height="7" rx="1"/>
        </symbol>
        
        <!-- List icon -->
        <symbol id="list-icon" viewBox="0 0 24 24">
            <line x1="8" y1="6" x2="21" y2="6"/>
            <line x1="8" y1="12" x2="21" y2="12"/>
            <line x1="8" y1="18" x2="21" y2="18"/>
            <line x1="3" y1="6" x2="3.01" y2="6"/>
            <line x1="3" y1="12" x2="3.01" y2="12"/>
            <line x1="3" y1="18" x2="3.01" y2="18"/>
        </symbol>
        
        <!-- Verified icon (TikTok style) -->
        <symbol id="verified-icon" viewBox="0 0 24 24">
            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" stroke-linecap="round" stroke-linejoin="round"/>
        </symbol>
    </svg>
    `;
    
    document.body.appendChild(sprite);
}
    // Add this method to inject missing SVG icons
    /*injectMissingIcons() {
        const existingSprite = document.querySelector('#icon-sprite');
        if (existingSprite) return;
        
        const sprite = document.createElement('div');
        sprite.id = 'icon-sprite';
        sprite.style.display = 'none';
        sprite.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg">
            <!-- Moon icon for dark mode -->
            <symbol id="moon-icon" viewBox="0 0 24 24">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
            </symbol>
            
            <!-- Sun icon for light mode -->
            <symbol id="sun-icon" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="5"></circle>
                <line x1="12" y1="1" x2="12" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="23"></line>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                <line x1="1" y1="12" x2="3" y2="12"></line>
                <line x1="21" y1="12" x2="23" y2="12"></line>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
            </symbol>
            
            <!-- Reports icon -->
            <symbol id="reports-icon" viewBox="0 0 24 24">
                <path d="M3 3v18h18"></path>
                <path d="M18.7 8l-5.1 5.2-2.8-2.7L7 14.3"></path>
            </symbol>
            
            <!-- Support icon -->
            <symbol id="support-icon" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10"></circle>
                <circle cx="12" cy="18" r="0.5"></circle>
                <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"></path>
            </symbol>
            
            <!-- Export icon -->
            <symbol id="export-icon" viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
            </symbol>
            
            <!-- Help icon -->
            <symbol id="help-icon" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"></path>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </symbol>
            
            <!-- Grid icon -->
            <symbol id="grid-icon" viewBox="0 0 24 24">
                <rect x="3" y="3" width="7" height="7" rx="1"/>
                <rect x="14" y="3" width="7" height="7" rx="1"/>
                <rect x="3" y="14" width="7" height="7" rx="1"/>
                <rect x="14" y="14" width="7" height="7" rx="1"/>
            </symbol>
            
            <!-- List icon -->
            <symbol id="list-icon" viewBox="0 0 24 24">
                <line x1="8" y1="6" x2="21" y2="6"/>
                <line x1="8" y1="12" x2="21" y2="12"/>
                <line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/>
                <line x1="3" y1="12" x2="3.01" y2="12"/>
                <line x1="3" y1="18" x2="3.01" y2="18"/>
            </symbol>
        </svg>
    `;
        
        document.body.appendChild(sprite);
    }*/
    
    async exportInvoices() {
        try {
            const { data: invoices, error } = await supabase
                .from('invoices')
                .select('*, invoice_items(*)')
                .eq('user_id', this.uid);
            
            if (error) throw error;
            
            // Format as CSV
            let csvContent = "Invoice ID,Date,Customer,Address,Subtotal,Discount,Workmanship,Total\n";
            
            invoices.forEach(invoice => {
                csvContent += `"${invoice.id}","${invoice.date}","${invoice.customer_name || ''}","${invoice.customer_address || ''}",${invoice.subtotal || 0},${invoice.discount || 0},${invoice.workmanship || 0},${invoice.total || 0}\n`;
            });
            
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `invoices-${this.currentUser.username}-${Date.now()}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            URL.revokeObjectURL(url);
            
            this.showToast('Invoices exported as CSV successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to export invoices', 'error');
        }
    }
    
    async backupToCloud() {
        try {
            this.showToast('Creating cloud backup...', 'info');
            
            // Get all user data
            const backupData = {
                user: this.currentUser,
                profile: this.userProfile,
                settings: this.userSettings,
                stats: this.stats,
                achievements: this.achievements,
                locations: this.officeLocations,
                exportDate: new Date().toISOString()
            };
            
            const { error } = await supabase
                .from('user_backups')
                .insert([{
                    user_id: this.uid,
                    backup_data: backupData,
                    backup_type: 'manual',
                    created_at: new Date().toISOString()
                }]);
            
            if (error) throw error;
            
            this.showToast('Cloud backup created successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to create cloud backup', 'error');
        }
    }
    
    async init() {
        try {
            // First, check if we have an auth user but no activeUser
            const authUser = JSON.parse(localStorage.getItem('vsbil-auth-user'));
            const activeUser = JSON.parse(localStorage.getItem('activeUser'));
            
            if (authUser && !activeUser) {
                localStorage.setItem('activeUser', JSON.stringify(authUser));
            }
            
            if (document.readyState === 'loading') {
                await new Promise(resolve => {
                    document.addEventListener('DOMContentLoaded', resolve);
                });
            }
            
            this.setupNetworkListeners();
            
            if (!await this.checkAuth()) {
                return;
            }
            
            if (this.invoiceIdParam) {
                await this.loadInvoiceData();
            }
            
            await this.loadUserProfile();
            
            if (!this.currentUser) {
                return;
            }
            
            // Check if full name prompt is needed
            this.checkFullNamePrompt();
            
            this.loadUserPreferences();
            await this.loadUserSettings();
            
            this.setupUI();
            
            this.setupEventListeners();
            this.setupShowcaseEventListeners();
            this.setupShowcaseEditListeners();
            this.setupSettingsEventListeners();
            this.setupNavigationListeners();
            
            await Promise.all([
                this.loadStats(),
                this.loadShowcaseItems(),
                this.loadShowcaseData(),
                this.loadAchievements(),
                this.loadOfficeLocations(),
                this.renderInvoices(),
                this.renderAboutMe(),
                this.renderSettings(),
                this.renderLocations()
            ]);
            
            this.setupServiceWorker();
            await this.checkForMigration();
            
            this.isInitialized = true;
            
            this.checkProverBadge();
            
            // Setup iOS installation prompt
            this.setupIOSInstallPrompt();
            
            // Add grid view styles
            this.addGridViewStyles();
            
        } catch (error) {
            console.error('Initialization error:', error);
            this.showError('Initialization Error', 'Failed to initialize the application. Please refresh the page.');
        }
    }
    
    addGridViewStyles() {
        const style = document.createElement('style');
        style.textContent = `
            /* Grid view styles for conversations */
            .conversations.grid-view {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
                gap: 16px;
                padding: 16px;
            }
            
            .conversations.grid-view .conversation-item {
                display: flex;
                flex-direction: column;
                height: auto;
                padding: 16px;
                border-radius: 12px;
                background: white;
                box-shadow: 0 2px 8px rgba(0,0,0,0.1);
                transition: transform 0.2s, box-shadow 0.2s;
            }
            
            .conversations.grid-view .conversation-item:hover {
                transform: translateY(-2px);
                box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            }
            
            .conversations.grid-view .conversation-avatar {
                width: 60px;
                height: 60px;
                font-size: 24px;
                margin-bottom: 12px;
            }
            
            .conversations.grid-view .conversation-details {
                flex: 1;
            }
            
            .conversations.grid-view .conversation-name {
                font-size: 18px;
                font-weight: 600;
                margin-bottom: 4px;
            }
            
            .conversations.grid-view .conversation-preview {
                font-size: 14px;
                color: #666;
                margin-bottom: 8px;
                line-height: 1.4;
            }
            
            .conversations.grid-view .conversation-meta {
                display: flex;
                flex-direction: column;
                align-items: flex-start;
                margin-top: 8px;
                padding-top: 8px;
                border-top: 1px solid #eee;
            }
            
            .conversations.grid-view .conversation-amount {
                font-size: 16px;
                font-weight: 700;
                color: var(--primary-color);
                margin-bottom: 4px;
            }
            
            .conversations.grid-view .conversation-date {
                font-size: 12px;
                color: #999;
                margin-bottom: 8px;
            }
            
            .conversations.grid-view .conversation-actions {
                display: flex;
                gap: 8px;
                margin-top: 8px;
                justify-content: flex-end;
                width: 100%;
            }
            
            /* List view styles */
            .conversations.list-view {
                display: block;
            }
            
            .conversations.list-view .conversation-item {
                display: flex;
                align-items: center;
                padding: 12px 16px;
                border-bottom: 1px solid #eee;
                background: white;
            }
            
            .conversations.list-view .conversation-item:last-child {
                border-bottom: none;
            }
            
            .conversations.list-view .conversation-avatar {
                width: 40px;
                height: 40px;
                font-size: 16px;
                margin-right: 12px;
            }
            
            .conversations.list-view .conversation-details {
                flex: 1;
            }
            
            .conversations.list-view .conversation-name {
                font-size: 16px;
                font-weight: 500;
            }
            
            .conversations.list-view .conversation-preview {
                font-size: 13px;
                color: #666;
            }
            
            .conversations.list-view .conversation-meta {
                display: flex;
                align-items: center;
                gap: 16px;
            }
            
            .conversations.list-view .conversation-amount {
                font-size: 14px;
                font-weight: 600;
                min-width: 100px;
                text-align: right;
            }
            
            .conversations.list-view .conversation-date {
                font-size: 12px;
                color: #999;
                min-width: 70px;
            }
            
            .conversations.list-view .conversation-actions {
                display: flex;
                gap: 8px;
            }
            
            /* Dark mode support */
            [data-theme="dark"] .conversations.grid-view .conversation-item,
            [data-theme="dark"] .conversations.list-view .conversation-item {
                background: #2d2d2d;
                border-color: #444;
            }
            
            [data-theme="dark"] .conversations.grid-view .conversation-preview,
            [data-theme="dark"] .conversations.list-view .conversation-preview {
                color: #aaa;
            }
            
            [data-theme="dark"] .conversations.grid-view .conversation-meta {
                border-color: #444;
            }
            
            [data-theme="dark"] .conversations.list-view .conversation-item {
                border-color: #444;
            }
        `;
        document.head.appendChild(style);
    }
    
    checkFullNamePrompt() {
        if (this.fullNamePromptShown) return;
        
        const fullName = this.currentUser?.full_name || '';
        const wordCount = fullName.trim().split(/\s+/).length;
        
        if (wordCount === 1 || wordCount === 2) {
            setTimeout(() => {
                this.showFullNamePrompt();
            }, 1000);
        }
    }
    
    showFullNamePrompt() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'fullNamePromptModal';
        modal.innerHTML = `
            <div class="modal-content fullname-prompt-modal" style="max-width: 450px;">
                <div class="modal-header">
                    <div class="modal-icon" style="background: var(--primary-color); color: white; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                            <circle cx="12" cy="7" r="4"/>
                        </svg>
                    </div>
                    <h3 style="flex: 1; margin-left: 12px;">Complete Your Profile</h3>
                    <button class="modal-close" onclick="document.getElementById('fullNamePromptModal').remove()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <div class="modal-body" style="padding: 24px;">
                    <p style="margin-bottom: 20px; color: var(--text-light);">Please enter your full company name or your full name (this will be displayed on invoices and your profile):</p>
                    
                    <div class="form-group" style="margin-bottom: 20px;">
                        <label for="fullNamePromptInput" style="display: block; margin-bottom: 8px; font-weight: 500;">Full Name / Company Name</label>
                        <input type="text" id="fullNamePromptInput" class="form-control" style="width: 100%; padding: 12px; border: 2px solid var(--border-color); border-radius: 8px; font-size: 16px;" placeholder="e.g., John Smith or ABC Company Ltd" value="${this.escapeHtml(this.currentUser?.full_name || '')}">
                        <small style="display: block; margin-top: 8px; color: #666;">This will be used as your business name on all invoices and communications.</small>
                    </div>
                </div>
                <div class="modal-footer" style="display: flex; gap: 12px; justify-content: flex-end; padding: 16px 24px; border-top: 1px solid var(--border-color);">
                    <button class="btn-secondary" onclick="document.getElementById('fullNamePromptModal').remove()">
                        Later
                    </button>
                    <button class="btn-primary" id="saveFullNameBtn">
                        Save & Continue
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Add styles for the modal
        const style = document.createElement('style');
        style.textContent = `
            .fullname-prompt-modal {
                animation: slideUp 0.3s ease;
            }
            
            .fullname-prompt-modal .form-control:focus {
                border-color: var(--primary-color);
                outline: none;
                box-shadow: 0 0 0 3px rgba(var(--primary-r), var(--primary-g), var(--primary-b), 0.2);
            }
            
            @keyframes slideUp {
                from {
                    transform: translateY(30px);
                    opacity: 0;
                }
                to {
                    transform: translateY(0);
                    opacity: 1;
                }
            }
        `;
        document.head.appendChild(style);
        
        const saveBtn = document.getElementById('saveFullNameBtn');
        const input = document.getElementById('fullNamePromptInput');
        
        if (saveBtn && input) {
            saveBtn.addEventListener('click', async () => {
                const newFullName = input.value.trim();
                
                if (!newFullName) {
                    this.showToast('Please enter your full name or company name', 'warning');
                    return;
                }
                
                const wordCount = newFullName.split(/\s+/).length;
                if (wordCount < 3) {
                    if (!confirm('This name seems short. Are you sure you want to use this as your full business name?')) {
                        return;
                    }
                }
                
                try {
                    const { error } = await supabase
                        .from('users')
                        .update({
                            full_name: newFullName,
                            updated_at: new Date().toISOString()
                        })
                        .eq('id', this.uid);
                    
                    if (error) throw error;
                    
                    this.currentUser.full_name = newFullName;
                    this.fullNamePromptShown = true;
                    this.saveToLocalStorage('fullNamePromptShown', true);
                    
                    document.getElementById('fullNamePromptModal').remove();
                    style.remove();
                    
                    this.showToast('Profile updated successfully!', 'success');
                    
                    // Update UI elements
                    this.updateProfileElements(this.currentUser);
                    
                } catch (error) {
                    this.showToast('Failed to update profile. Please try again.', 'error');
                }
            });
            
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    saveBtn.click();
                }
            });
        }
        
        // Close modal when clicking outside
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
                style.remove();
            }
        });
    }
    
    setupIOSInstallPrompt() {
        if (this.iosInstallPromptShown) return;
        
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
        const isStandalone = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
        
        if (isIOS && !isStandalone) {
            setTimeout(() => {
                this.showIOSInstallPrompt();
            }, 5000);
        }
    }
    
    showIOSInstallPrompt() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'iosInstallPromptModal';
        // This prompt is appended directly to <body>; give the wrapper its own
        // viewport overlay so it cannot participate in normal document flow.
        modal.style.cssText = 'position:fixed!important;inset:0!important;width:100vw;height:100dvh;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:16px;padding-top:max(16px,env(safe-area-inset-top));padding-bottom:max(16px,env(safe-area-inset-bottom));box-sizing:border-box;background:rgba(15,23,42,.66);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);overflow-y:auto;overscroll-behavior:contain;';
        modal.innerHTML = `
            <div class="modal-content ios-install-modal" style="width:min(400px,100%);max-width:400px;max-height:calc(100dvh - 32px);margin:auto;overflow:hidden;">
                <div class="modal-header">
                    <div class="modal-icon" style="background: var(--primary-color); color: white; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="2" y="3" width="20" height="18" rx="2" ry="2"/>
                            <line x1="8" y1="21" x2="16" y2="21"/>
                            <line x1="12" y1="17" x2="12" y2="21"/>
                        </svg>
                    </div>
                    <h3 style="flex: 1; margin-left: 12px;">Install on iPhone</h3>
                    <button class="modal-close" onclick="document.getElementById('iosInstallPromptModal').remove()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <div class="modal-body" style="padding: 24px;">
                    <p style="margin-bottom: 20px; font-weight: 500;">Install this app on your iPhone for quick access:</p>
                    
                    <div style="background: #f8f9fa; border-radius: 12px; padding: 16px; margin-bottom: 20px;">
                        <div style="display: flex; align-items: center; margin-bottom: 16px;">
                            <div style="background: #fff; width: 40px; height: 40px; border-radius: 8px; display: flex; align-items: center; justify-content: center; margin-right: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2">
                                    <path d="M4 7h16M4 12h16M4 17h16"/>
                                </svg>
                            </div>
                            <div>
                                <strong>Step 1:</strong> Tap the Share button
                                <div style="font-size: 12px; color: #666;">at the bottom of your screen</div>
                            </div>
                        </div>
                        
                        <div style="display: flex; align-items: center; margin-bottom: 16px;">
                            <div style="background: #fff; width: 40px; height: 40px; border-radius: 8px; display: flex; align-items: center; justify-content: center; margin-right: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2">
                                    <rect x="4" y="4" width="16" height="16" rx="2"/>
                                    <line x1="9" y1="12" x2="15" y2="12"/>
                                    <line x1="12" y1="9" x2="12" y2="15"/>
                                </svg>
                            </div>
                            <div>
                                <strong>Step 2:</strong> Scroll down and tap
                                <div style="font-weight: 600; color: var(--primary-color);">"Add to Home Screen"</div>
                            </div>
                        </div>
                        
                        <div style="display: flex; align-items: center;">
                            <div style="background: #fff; width: 40px; height: 40px; border-radius: 8px; display: flex; align-items: center; justify-content: center; margin-right: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="M12 8v8M8 12h8"/>
                                </svg>
                            </div>
                            <div>
                                <strong>Step 3:</strong> Tap "Add" in the top right
                            </div>
                        </div>
                    </div>
                    
                    <p style="font-size: 14px; color: #666; margin-bottom: 0;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align: middle; margin-right: 4px;">
                            <circle cx="12" cy="12" r="10"/>
                            <line x1="12" y1="16" x2="12" y2="12"/>
                            <line x1="12" y1="8" x2="12.01" y2="8"/>
                        </svg>
                        This will add Vsbil Invoice to your home screen for one-tap access.
                    </p>
                </div>
                <div class="modal-footer" style="display: flex; gap: 12px; justify-content: flex-end; padding: 16px 24px; border-top: 1px solid var(--border-color);">
                    <button class="btn-secondary" onclick="document.getElementById('iosInstallPromptModal').remove(); app.saveToLocalStorage('iosInstallPromptShown', true);">
                        Don't Show Again
                    </button>
                    <button class="btn-primary" onclick="document.getElementById('iosInstallPromptModal').remove()">
                        Got It
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Add styles for the modal
        const style = document.createElement('style');
        style.textContent = `
            .ios-install-modal {
                animation: slideUp 0.3s ease;
            }
            
            .ios-install-modal .modal-body {
                background: linear-gradient(135deg, #fff, #fafafa);
            }
            
            [data-theme="dark"] .ios-install-modal .modal-body {
                background: linear-gradient(135deg, #2d2d2d, #252525);
            }
            
            [data-theme="dark"] .ios-install-modal div[style*="background: #f8f9fa"] {
                background: #333 !important;
            }
            
            [data-theme="dark"] .ios-install-modal div[style*="background: #fff"] {
                background: #444 !important;
            }
        `;
        document.head.appendChild(style);
        
        // Close modal when clicking outside
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
                style.remove();
                this.iosInstallPromptShown = true;
                this.saveToLocalStorage('iosInstallPromptShown', true);
            }
        });
    }
    
    async checkAuth() {
        try {
            // RLS requirement: only a live Supabase Auth identity can resolve a private invoice profile.
            // A cached localStorage profile or URL uid is not proof of identity.
            const { data: { user }, error: authError } = await supabase.auth.getUser();
            if (authError || !user) {
                this.showLoginRedirect();
                return false;
            }

            const { data: profile, error: profileError } = await supabase
                .from('users')
                .select('*')
                .eq('auth_user_id', user.id)
                .maybeSingle();

            if (profileError || !profile || profile.is_deleted || profile.is_banned || profile.status === 'banned') {
                console.error('Unable to resolve Auth-linked invoice profile:', profileError);
                this.showLoginRedirect();
                return false;
            }

            if (this.adminPreviewUserId) {
                const adminStatus = await aiSupport.adminStatus().catch(() => null);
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
                if (!localStorage.getItem('adminPreviewContext')) {
                    localStorage.setItem('adminPreviewContext', JSON.stringify({
                        originalActiveUser: localStorage.getItem('activeUser')
                    }));
                }
                localStorage.setItem('activeUser', JSON.stringify(target));
                this.activeUser = target;
                this.currentUser = target;
                this.uid = target.id;
                document.body.classList.add('admin-preview-mode');
                this.showAdminPreviewBanner(target, profile);
                return true;
            }

            this.activeUser = profile;
            this.currentUser = profile;
            this.uid = profile.id;
            localStorage.setItem('activeUser', JSON.stringify(profile));
            return true;
        } catch (error) {
            console.error('Supabase Auth verification failed:', error);
            this.showLoginRedirect();
            return false;
        }
    }

        showAdminPreviewBanner(target, adminProfile) {
            if (document.getElementById('adminPreviewBanner')) return;
            const banner = document.createElement('div');
            banner.id = 'adminPreviewBanner';
            banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;padding:10px 14px;background:#172b3a;color:#fff;font:600 13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.2)';
            const label = document.createElement('span');
            label.textContent = 'Read-only admin preview: ' + (target.full_name || target.username || 'User') + ' · Signed in as ' + (adminProfile.full_name || adminProfile.username || 'Admin');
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
                    button.innerText, button.getAttribute('aria-label'),
                    button.getAttribute('title'), button.getAttribute('onclick')
                ].filter(Boolean).join(' ').toLowerCase();
                if (/new invoice|create|save|delete|remove|update|upload|send|share|add item|edit|submit|restore|verify|ban|reset|toggle|approve|resolve/.test(labelText)) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    this.showToast('Read-only preview: this action is disabled.', 'warning');
                }
            }, true);
        }

        showLoginRedirect() {
        try {
            const existingOverlay = document.querySelector('.login-redirect');
            if (existingOverlay) existingOverlay.remove();
            
            const overlay = document.createElement('div');
            overlay.className = 'login-redirect';
            overlay.innerHTML = `
                <div class="spinner"></div>
                <h2>Session Expired</h2>
                <p>Your session has expired or you need to log in.</p>
                <p>Redirecting to login page...</p>
            `;
            
            document.body.innerHTML = '';
            document.body.appendChild(overlay);
            
            setTimeout(() => {
                window.location.href = './login.html';
            }, 2000);
        } catch (error) {
            window.location.href = './login.html';
        }
    }
    
    async createUserFromAuth() {
        try {
            const { authService } = await import('./auth-service.js');
            const authUser = authService.getCurrentUser();
            
            if (!authUser) {
                throw new Error('No authenticated user found in auth service');
            }
            
            const { data: existingUser } = await supabase
                .from('users')
                .select('*')
                .eq('auth_user_id', authUser.id)
                .maybeSingle();
            
            if (existingUser) {
                return existingUser;
            }
            
            let username = authUser.username;
            if (!username) {
                if (authUser.email) {
                    const base = authUser.email.split('@')[0].replace(/[^a-z0-9]/gi, '');
                    const random = Math.floor(100 + Math.random() * 900);
                    username = `${base}${random}`.toLowerCase();
                } else {
                    username = `user_${Date.now().toString().slice(-6)}`;
                }
            }
            
            const userData = {
                auth_user_id: authUser.id,
                email: authUser.email || '',
                full_name: authUser.full_name || authUser.email?.split('@')[0] || 'New User',
                phone: authUser.phone || '',
                username: username,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                is_legacy: false
            };
            
            const { data: newUser, error } = await supabase
                .from('users')
                .insert([userData])
                .select()
                .single();
            
            if (error) throw error;
            
            return newUser;
            
        } catch (error) {
            throw error;
        }
    }
    
    generateUsername(email) {
        if (!email) return `user_${Date.now().toString().slice(-6)}`;
        
        const base = email.split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .substring(0, 15);
        
        const random = Math.floor(100 + Math.random() * 900);
        return base ? `${base}${random}` : `user_${random}`;
    }
    
    async updateUserAuthId(userId, authUserId) {
        try {
            const { error } = await supabase
                .from('users')
                .update({
                    auth_user_id: authUserId,
                    updated_at: new Date().toISOString()
                })
                .eq('id', userId);
            
            if (error) {
                throw error;
            }
        } catch (error) {
            throw error;
        }
    }
    
    async checkForMigration() {
        try {
            if (this.currentUser && !this.currentUser.auth_user_id && !this.currentUser.must_change_password) {
                setTimeout(() => {
                    this.showMigrationModal();
                }, 3000);
            }
        } catch (error) {}
    }
    
    async loadUserSettings() {
        try {
            const { data, error } = await supabase
                .from('user_settings')
                .select('settings')
                .eq('user_id', this.uid)
                .single();
            
            if (data && data.settings) {
                this.userSettings = { ...this.userSettings, ...data.settings };
            } else if (error && error.code !== 'PGRST116') {}
            
            this.applyTheme(this.userSettings.theme);
            this.applyCurrency(this.userSettings.currency);
            
        } catch (error) {}
    }
    
    async saveUserSettings() {
        try {
            this.saveToLocalStorage('user_settings', this.userSettings);
            
            const { error } = await supabase
                .from('user_settings')
                .upsert({
                    user_id: this.uid,
                    settings: this.userSettings,
                    updated_at: new Date().toISOString()
                });
            
            if (error) throw error;
            
            return true;
            
        } catch (error) {
            return false;
        }
    }
    
    applyTheme(theme) {
        const html = document.documentElement;
        html.setAttribute('data-theme', theme);
        document.body.className = `theme-${theme}`;
    }
    
    applyCurrency(currency) {}
    
    async loadShowcaseData() {
        try {
            const { data, error } = await supabase
                .from('showcase_data')
                .select('*')
                .eq('user_id', this.uid)
                .single();
            
            if (error && error.code !== 'PGRST116') {}
            
            this.showcaseData = data || {};
            
        } catch (error) {}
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
                return;
            }
            
            this.achievements = achievements || [];
            
        } catch (error) {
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
                return;
            }
            
            this.officeLocations = locations || [];
            
        } catch (error) {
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
            this.meterPreference = true;
        }
    }
    
    saveMeterPreference(enabled) {
        try {
            this.meterPreference = enabled;
            this.saveToLocalStorage('meter_preference', enabled);
            
            const message = enabled ?
                'Meter square calculation enabled. Price will be multiplied by meter value.' :
                'Meter square calculation disabled. Price will not be multiplied.';
            this.showToast(message, 'info');
        } catch (error) {}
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
                this.showError('Invoice Not Found', 'This invoice may have been deleted or does not exist.');
                return;
            }
            
            if (!data) {
                this.showError('Invoice Not Found', 'This invoice may have been deleted or does not exist.');
                return;
            }
            
            this.invoiceData = data;
            
            const { data: items, error: itemsError } = await supabase
                .from('invoice_items')
                .select('*')
                .eq('invoice_id', this.invoiceIdParam);
            
            if (itemsError) {}
            
            this.invoiceData.items = items || [];
            
        } catch (error) {}
    }
    
    async loadUserProfile() {
        if (!this.uid) {
            this.showUserNotFound();
            return;
        }
        
        try {
            let user;
            
            // First try to get user by auth_user_id
            if (this.activeUser?.auth_user_id) {
                const { data: authUser, error } = await supabase
                    .from('users')
                    .select(`
                    *,
                    user_profiles (
                        awards,
                        certifications,
                        education,
                        portfolio_url,
                        website,
                        social_links,
                        bio,
                        profile_picture,
                        company_name,
                        company_logo
                    )
                `)
                    .eq('auth_user_id', this.activeUser.auth_user_id)
                    .maybeSingle();
                
                if (!error && authUser) {
                    user = authUser;
                }
            }
            
            // If not found, try by id
            if (!user) {
                const { data: idUser, error: idError } = await supabase
                    .from('users')
                    .select(`
                    *,
                    user_profiles (
                        awards,
                        certifications,
                        education,
                        portfolio_url,
                        website,
                        social_links,
                        bio,
                        profile_picture,
                        company_name,
                        company_logo
                    )
                `)
                    .eq('id', this.uid)
                    .maybeSingle();
                
                if (!idError && idUser) {
                    user = idUser;
                }
            }
            
            // If still not found, check if we have an activeUser from localStorage
            if (!user && this.activeUser) {
                user = this.activeUser;
                
                // Try to create a profile in the database if missing
                if (this.activeUser.auth_user_id && !this.activeUser.id) {
                    const profileData = {
                        auth_user_id: this.activeUser.auth_user_id,
                        email: this.activeUser.email || '',
                        full_name: this.activeUser.full_name || this.activeUser.user_metadata?.full_name || 'User',
                        username: this.activeUser.username || this.activeUser.user_metadata?.username || `user_${Date.now().toString().slice(-6)}`,
                        phone: this.activeUser.phone || '',
                        is_verified: this.activeUser.email_confirmed || false,
                        is_banned: false,
                        is_deleted: false,
                        is_legacy: false,
                        must_change_password: false,
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    };
                    
                    const { data: newUser, error: createError } = await supabase
                        .from('users')
                        .insert([profileData])
                        .select()
                        .single();
                    
                    if (!createError && newUser) {
                        user = newUser;
                        this.uid = newUser.id;
                        this.activeUser = newUser;
                        localStorage.setItem('activeUser', JSON.stringify(newUser));
                    }
                }
            }
            
            if (!user) {
                this.showUserNotFound();
                return;
            }
            
            if (user.is_deleted) {
                this.showUserNotFound();
                return;
            }
            
            this.currentUser = user;
            this.userProfile = user.user_profiles?.[0] || {};
            this.isBanned = user.is_banned || false;
            
            this.injectDynamicAssets(user);
            this.applyUserBranding(user);
            this.setupUserInterface(user);
            
            if (this.isBanned) {
                this.restrictBannedUser();
            }
            
        } catch (error) {
            console.error('Load user profile error:', error);
            this.showUserNotFound();
        }
    }
    
    async ensureUserProfileExists(authUser) {
        try {
            // Check if user exists in database
            const { data: existingUser } = await supabase
                .from('users')
                .select('*')
                .eq('auth_user_id', authUser.id)
                .maybeSingle();
            
            if (existingUser) {
                return existingUser;
            }
            
            // Create new user profile
            const userData = {
                auth_user_id: authUser.id,
                email: authUser.email || '',
                full_name: authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'New User',
                username: authUser.user_metadata?.username || this.generateUsername(authUser.email),
                phone: authUser.user_metadata?.phone || '',
                logo_url: authUser.user_metadata?.avatar_url || this.generateAvatar(authUser.user_metadata?.full_name || 'User'),
                is_verified: authUser.email_confirmed || false,
                is_banned: false,
                is_deleted: false,
                is_legacy: false,
                must_change_password: false,
                failed_login_attempts: 0,
                name_change_count: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            };
            
            const { data: newUser, error } = await supabase
                .from('users')
                .insert([userData])
                .select()
                .single();
            
            if (error) {
                console.error('Failed to create user profile:', error);
                return userData; // Return the data we would have saved
            }
            
            return newUser;
            
        } catch (error) {
            console.error('Error ensuring user profile:', error);
            return null;
        }
    }
    
    showMigrationModal() {
        const migrationDeclined = this.loadFromLocalStorage('migration_declined', false);
        if (migrationDeclined) return;
        
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content migration-modal">
                <div class="modal-header">
                    <div class="modal-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/>
                        </svg>
                    </div>
                    <h3>Account Upgrade Available</h3>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <div class="modal-body">
                    <p>Upgrade your account for enhanced security and features:</p>
                    <ul class="migration-features">
                        <li>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                            </svg>
                            <span>Enhanced security with 2FA</span>
                        </li>
                        <li>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                            </svg>
                            <span>Better sync across devices</span>
                        </li>
                        <li>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M13 10V3L4 14h7v7l9-11h-7z"/>
                            </svg>
                            <span>Premium features unlocked</span>
                        </li>
                        <li>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                            </svg>
                            <span>Earn the Prover badge</span>
                        </li>
                    </ul>
                    <div class="prover-badge-preview">
                        <div class="prover-badge">
                            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                            </svg>
                            <span>Prover</span>
                        </div>
                        <p>Earn this badge by upgrading your account!</p>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" onclick="this.closest('.modal-overlay').remove(); app.saveToLocalStorage('migration_declined', true);">
                        Maybe Later
                    </button>
                    <button class="btn-primary" onclick="window.location.href='./migrate-account.html'">
                        Upgrade Now
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        const style = document.createElement('style');
        style.textContent = `
            .migration-modal {
                max-width: 500px;
                animation: slideUp 0.3s ease;
            }
            
            .migration-features {
                margin: 20px 0;
                padding: 0;
                list-style: none;
            }
            
            .migration-features li {
                display: flex;
                align-items: center;
                gap: 12px;
                margin-bottom: 12px;
                padding: 8px;
                background: #f8f9fa;
                border-radius: 8px;
            }
            
            .prover-badge-preview {
                text-align: center;
                margin: 25px 0;
                padding: 20px;
                background: linear-gradient(135deg, #f8f9fa, #e9ecef);
                border-radius: 12px;
                border: 2px dashed #dee2e6;
            }
            
            .prover-badge {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                background: linear-gradient(135deg, #ffb400, #ff8c00);
                color: white;
                padding: 12px 24px;
                border-radius: 25px;
                font-weight: 600;
                font-size: 18px;
                margin-bottom: 10px;
                box-shadow: 0 4px 15px rgba(255, 180, 0, 0.3);
            }
            
            @keyframes slideUp {
                from {
                    transform: translateY(30px);
                    opacity: 0;
                }
                to {
                    transform: translateY(0);
                    opacity: 1;
                }
            }
        `;
        document.head.appendChild(style);
        
        setTimeout(() => {
            if (document.body.contains(modal)) {
                modal.remove();
                style.remove();
            }
        }, 30000);
        
        modal.querySelector('.modal-close').addEventListener('click', () => {
            modal.remove();
            style.remove();
        });
        
        modal.querySelector('.modal-overlay').addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
                style.remove();
            }
        });
    }
    
    checkProverBadge() {
        const qualifies = (this.stats.totalInvoices >= 50) ||
            (this.stats.totalRevenue >= 10000) ||
            (this.achievements.length >= 5) ||
            (this.currentUser?.auth_user_id && !this.currentUser.is_legacy);
        
        if (qualifies && !this.currentUser?.has_prover_badge) {
            setTimeout(() => {
                this.showProverBadgeNotification();
            }, 5000);
        }
    }
    
    showProverBadgeNotification() {
        // First inject the styles
        const style = document.createElement('style');
        style.textContent = `
            .prover-notification {
                position: fixed;
                top: 20px;
                right: 20px;
                background: linear-gradient(135deg, #ffb400, #ff8c00);
                color: white;
                border-radius: 12px;
                box-shadow: 0 10px 30px rgba(255, 140, 0, 0.3);
                z-index: 10002;
                animation: slideInRight 0.5s ease;
                overflow: hidden;
                max-width: 400px;
                border: none;
            }
            
            .prover-notification .notification-content {
                padding: 20px;
                display: flex;
                align-items: center;
                gap: 15px;
            }
            
            .prover-notification .notification-icon {
                background: rgba(255, 255, 255, 0.2);
                width: 50px;
                height: 50px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }
            
            .prover-notification .notification-icon svg {
                width: 24px;
                height: 24px;
                stroke-width: 2;
            }
            
            .prover-notification .notification-text {
                flex: 1;
            }
            
            .prover-notification .notification-text h4 {
                margin: 0 0 5px 0;
                font-size: 18px;
                font-weight: 600;
            }
            
            .prover-notification .notification-text p {
                margin: 0;
                font-size: 14px;
                opacity: 0.9;
            }
            
            .prover-notification .notification-action {
                background: white;
                color: #ff8c00;
                border: none;
                padding: 8px 16px;
                border-radius: 6px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.3s ease;
                flex-shrink: 0;
            }
            
            .prover-notification .notification-action:hover {
                transform: translateY(-2px);
                box-shadow: 0 4px 12px rgba(255, 255, 255, 0.2);
            }
            
            .prover-notification .notification-close {
                background: rgba(255, 255, 255, 0.1);
                border: none;
                color: white;
                width: 30px;
                height: 30px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: background 0.3s;
                margin-left: 10px;
                flex-shrink: 0;
            }
            
            .prover-notification .notification-close:hover {
                background: rgba(255, 255, 255, 0.2);
            }
            
            .prover-notification .notification-close svg {
                width: 16px;
                height: 16px;
            }
            
            @keyframes slideInRight {
                from {
                    transform: translateX(100%);
                    opacity: 0;
                }
                to {
                    transform: translateX(0);
                    opacity: 1;
                }
            }
            
            @keyframes slideOutRight {
                from {
                    transform: translateX(0);
                    opacity: 1;
                }
                to {
                    transform: translateX(100%);
                    opacity: 0;
                }
            }
        `;
        
        // Add premium badge styles
        const premiumStyles = `
    .premium-badge {
        background: linear-gradient(135deg, #FFD700, #FFA500);
        color: #333;
        padding: 2px 8px;
        border-radius: 10px;
        font-size: 10px;
        font-weight: bold;
        margin-left: 8px;
        vertical-align: middle;
    }
    
    .premium-feature {
        border-left: 3px solid #FFD700;
        background: rgba(255, 215, 0, 0.1);
    }
`;
        
        document.head.appendChild(style);
        
        const notification = document.createElement('div');
        notification.className = 'floating-notification prover-notification modal';
        notification.innerHTML = `
            <div class="notification-content">
                <div class="notification-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                    </svg>
                </div>
                <div class="notification-text">
                    <h4>Prover Badge Unlocked!</h4>
                    <p>You've qualified for the Prover badge!</p>
                </div>
                <button class="notification-action" onclick="app.claimProverBadge()">
                    Claim
                </button>
                <button class="notification-close" onclick="this.closest('.floating-notification').remove()">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
        `;
        
        document.body.appendChild(notification);
        
        // Remove notification after 10 seconds
        setTimeout(() => {
            if (notification.parentNode) {
                notification.style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => {
                    if (notification.parentNode) {
                        notification.remove();
                        style.remove();
                    }
                }, 300);
            }
        }, 10000);
        
        // Add click handler for close button
        notification.querySelector('.notification-close').addEventListener('click', () => {
            notification.style.animation = 'slideOutRight 0.3s ease';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.remove();
                    style.remove();
                }
            }, 300);
        });
    }
    
    async claimProverBadge() {
        try {
            const { error } = await supabase
                .from('users')
                .update({
                    has_prover_badge: true,
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.uid);
            
            if (error) throw error;
            
            await supabase
                .from('user_achievements')
                .insert({
                    user_id: this.uid,
                    title: 'Prover Badge',
                    description: 'Awarded for excellent performance and account upgrade',
                    achievement_date: new Date().toISOString(),
                    icon: 'badge',
                    is_active: true
                });
            
            this.currentUser.has_prover_badge = true;
            
            const notification = document.querySelector('.prover-notification');
            if (notification) {
                notification.remove();
            }
            
            this.showToast('🎉 Prover badge claimed successfully!', 'success');
            
            await this.loadAchievements();
            
        } catch (error) {
            this.showToast('Failed to claim badge. Please try again.', 'error');
        }
    }
    
    setupUI() {
        try {
            this.setupNavigation();
            this.setupModals();
            this.setupInvoiceForm();
            attachInvoiceImport(this);
            this.setupEditors();
            this.setupStatsUI();
            this.setupShowcaseModal();
            
            this.applyTheme(this.userSettings.theme);
            
            // Apply saved view preference
            this.applyViewPreference();
            
        } catch (error) {
            console.error('Setup UI error:', error);
        }
    }
    
    applyViewPreference() {
        const conversations = document.getElementById('conversations');
        if (conversations) {
            conversations.classList.remove('grid-view', 'list-view');
            conversations.classList.add(this.userSettings.invoicesView === 'grid' ? 'grid-view' : 'list-view');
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
            
            // Close sidebar when clicking outside on mobile
            document.addEventListener('click', (e) => {
                if (window.innerWidth < 768 &&
                    !e.target.closest('.sidebar') &&
                    !e.target.closest('.menu-toggle')) {
                    document.getElementById('sidebar')?.classList.remove('open');
                }
            });
            
        } catch (error) {
            console.error('Setup navigation error:', error);
        }
    }
    
    setupNavigationListeners() {
        // Existing navigation setup
        const navLinks = {
            'dashboard-link': 'dashboard',
            'invoices-link': 'invoices',
            'showcase-link': 'showcase',
            'about-me-link': 'about-me',
            'settings-link': 'settings',
            'locations-link': 'locations',
            'reports-link': 'reports'
        };
        
        Object.entries(navLinks).forEach(([linkId, sectionId]) => {
            const link = document.getElementById(linkId);
            if (link) {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.navigateToSection(sectionId);
                });
            }
        });
        
        // Add reports and issues navigation
        const reportsLink = document.getElementById('reportsLink');
        const issuesLink = document.getElementById('issuesLink');
        
        if (reportsLink) {
            reportsLink.addEventListener('click', (e) => {
                e.preventDefault();
                const uid = this.uid || new URLSearchParams(window.location.search).get('uid');
                if (uid) {
                    window.location.href = `./reports.html?uid=${uid}`;
                }
            });
        }
        
        if (issuesLink) {
            issuesLink.addEventListener('click', (e) => {
                e.preventDefault();
                const uid = this.uid || new URLSearchParams(window.location.search).get('uid');
                if (uid) {
                    window.location.href = `./report.html?uid=${uid}`;
                }
            });
        }
        
        // Logout setup
        ['logOut', 'hlogOut'].forEach(id => {
            const button = document.getElementById(id);
            if (button) {
                button.addEventListener('click', async () => {
                    if (confirm('Are you sure you want to log out?')) {
                        try {
                            // Try modern auth logout
                            const { authService } = await import('./auth-service.js');
                            await authService.logout();
                        } catch (error) {
                            console.log('Auth service logout failed:', error);
                        }
                        
                        // Clear all storage
                        localStorage.clear();
                        sessionStorage.clear();
                        
                        // Redirect to login
                        window.location.href = './login.html';
                    }
                });
            }
        });
    }
    
    navigateToSection(sectionId) {
        document.querySelectorAll('.app-section').forEach(section => {
            section.style.display = 'none';
        });
        
        const targetSection = document.getElementById(`${sectionId}-content`);
        if (targetSection) {
            targetSection.style.display = 'block';
            
            switch (sectionId) {
                case 'about-me':
                    this.renderAboutMe();
                    break;
                case 'settings':
                    this.renderSettings();
                    break;
                case 'locations':
                    this.renderLocations();
                    break;
                case 'showcase':
                    this.renderShowcase();
                    break;
                case 'invoices':
                    this.renderInvoices();
                    break;
            }
            
            document.querySelectorAll('.nav-item').forEach(item => {
                item.classList.remove('active');
            });
            const activeLink = document.querySelector(`[data-section="${sectionId}"]`);
            if (activeLink) {
                activeLink.classList.add('active');
            }
            
            if (window.innerWidth < 768) {
                const sidebar = document.getElementById('sidebar');
                if (sidebar) {
                    sidebar.classList.remove('open');
                }
            }
        }
    }
    
    async renderAboutMe() {
        try {
            const container = document.getElementById('about-me-content');
            if (!container) return;
            
            const profile = this.userProfile;
            const user = this.currentUser;
            
            container.innerHTML = `
                <div class="about-me-container">
                    <div class="profile-header">
                        <div class="profile-image-container">
                            ${profile.profile_picture ? 
                                `<img src="${profile.profile_picture}" class="profile-image" alt="${user.full_name || user.username}">` :
                                `<div class="profile-image-placeholder">
                                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"></path>
                                        <circle cx="12" cy="7" r="4"></circle>
                                    </svg>
                                </div>`
                            }
                            <div class="profile-badges">
                                ${user?.has_prover_badge ? `
                                    <span class="badge prover-badge">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                                        </svg>
                                        Prover
                                    </span>
                                ` : ''}
                            </div>
                        </div>
                        
                        <div class="profile-info">
                            <h1>${user.full_name || user.username || 'User'}</h1>
                            <p class="profile-title">${profile.title || 'Business Professional'}</p>
                            <p class="profile-company">${profile.company_name || 'Freelancer'}</p>
                            
                            <div class="profile-stats">
                                <div class="profile-stat">
                                    <span class="stat-value">${this.stats.totalInvoices}</span>
                                    <span class="stat-label">Invoices</span>
                                </div>
                                <div class="profile-stat">
                                    <span class="stat-value">${this.formatCurrency(this.stats.totalRevenue)}</span>
                                    <span class="stat-label">Revenue</span>
                                </div>
                                <div class="profile-stat">
                                    <span class="stat-value">${this.achievements.length}</span>
                                    <span class="stat-label">Achievements</span>
                                </div>
                                <div class="profile-stat">
                                    <span class="stat-value">${this.officeLocations.length}</span>
                                    <span class="stat-label">Locations</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="profile-sections">
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"></path>
                                    <circle cx="12" cy="7" r="4"></circle>
                                </svg>
                                About
                            </h3>
                            <p class="profile-bio">${profile.bio || 'No bio available yet.'}</p>
                        </div>
                        
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M22 10v6M2 10l10-5 10 5-10 5z"/>
                                    <path d="M6 12v5c3 3 9 3 12 0v-5"/>
                                </svg>
                                Education & Certifications
                            </h3>
                            ${profile.education ? `<p><strong>Education:</strong> ${this.escapeHtml(profile.education)}</p>` : ''}
                            ${profile.certifications ? `<p><strong>Certifications:</strong> ${this.escapeHtml(profile.certifications)}</p>` : ''}
                            ${profile.awards ? `<p><strong>Awards:</strong> ${this.escapeHtml(profile.awards)}</p>` : ''}
                        </div>
                        
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                    <circle cx="12" cy="10" r="3"/>
                                </svg>
                                Contact Information
                            </h3>
                            <div class="contact-info">
                                ${user?.email ? `
                                    <div class="contact-item">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                                            <polyline points="22,6 12,13 2,6"/>
                                        </svg>
                                        <span>${this.escapeHtml(user.email)}</span>
                                    </div>
                                ` : ''}
                                
                                ${profile.phone ? `
                                    <div class="contact-item">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/>
                                        </svg>
                                        <span>${this.escapeHtml(profile.phone)}</span>
                                    </div>
                                ` : ''}
                                
                                ${profile.address ? `
                                    <div class="contact-item">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                            <circle cx="12" cy="10" r="3"/>
                                        </svg>
                                        <span>${this.escapeHtml(profile.address)}</span>
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                        
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/>
                                    <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/>
                                </svg>
                                Links
                            </h3>
                            <div class="profile-links">
                                ${profile.website ? `
                                    <a href="${this.escapeHtml(profile.website)}" target="_blank" class="profile-link">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <circle cx="12" cy="12" r="10"/>
                                            <line x1="2" y1="12" x2="22" y2="12"/>
                                            <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
                                        </svg>
                                        Website
                                    </a>
                                ` : ''}
                                
                                ${profile.portfolio_url ? `
                                    <a href="${this.escapeHtml(profile.portfolio_url)}" target="_blank" class="profile-link">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                                            <path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/>
                                        </svg>
                                        Portfolio
                                    </a>
                                ` : ''}
                                
                                ${profile.social_links ? `
                                    <a href="${this.escapeHtml(profile.social_links)}" target="_blank" class="profile-link">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M16 8a6 6 0 016 6v7h-4v-7a2 2 0 00-2-2 2 2 0 00-2 2v7h-4v-7a6 6 0 016-6z"/>
                                            <rect x="2" y="9" width="4" height="12"/>
                                            <circle cx="4" cy="4" r="2"/>
                                        </svg>
                                        LinkedIn
                                    </a>
                                ` : ''}
                            </div>
                        </div>
                        
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                                    <circle cx="12" cy="9" r="3"/>
                                </svg>
                                Locations
                            </h3>
                            <div class="locations-list-mini">
                                ${this.officeLocations.length > 0 ? 
                                    this.officeLocations.slice(0, 3).map(location => `
                                        <div class="location-item-mini">
                                            <div class="location-icon-mini">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                                    <circle cx="12" cy="10" r="3"/>
                                                </svg>
                                            </div>
                                            <div class="location-info-mini">
                                                <strong>${this.escapeHtml(location.name || 'Office')}</strong>
                                                <p>${this.escapeHtml(location.address || 'No address')}</p>
                                            </div>
                                        </div>
                                    `).join('') :
                                    '<p class="no-locations">No office locations added yet.</p>'
                                }
                                ${this.officeLocations.length > 3 ? `
                                    <div class="view-more-locations">
                                        <a href="#" onclick="app.navigateToSection('locations')">View all ${this.officeLocations.length} locations →</a>
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                        
                        <div class="profile-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M4 19.5A2.5 2.5 0 016.5 17H20"/>
                                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>
                                </svg>
                                Achievements
                            </h3>
                            <div class="achievements-list-mini">
                                ${this.achievements.length > 0 ? 
                                    this.achievements.slice(0, 3).map(achievement => `
                                        <div class="achievement-item-mini">
                                            <div class="achievement-icon-mini">
                                                ${this.getAchievementIconHTML(achievement.type)}
                                            </div>
                                            <div class="achievement-info-mini">
                                                <strong>${this.escapeHtml(achievement.title)}</strong>
                                                <p>${new Date(achievement.achievement_date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</p>
                                            </div>
                                        </div>
                                    `).join('') :
                                    '<p class="no-achievements">No achievements yet.</p>'
                                }
                                ${this.achievements.length > 3 ? `
                                    <div class="view-more-achievements">
                                        <a href="#" onclick="app.openAchievementsModal()">View all ${this.achievements.length} achievements →</a>
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    </div>
                    
                    <div class="profile-actions">
                        <button class="btn-primary" onclick="app.editProfile()">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>
                            </svg>
                            Edit Profile
                        </button>
                        <button class="btn-secondary" onclick="app.exportProfileData()">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                                <polyline points="7 10 12 15 17 10"/>
                                <line x1="12" y1="15" x2="12" y2="3"/>
                            </svg>
                            Export Profile
                        </button>
                        <button class="btn-secondary" onclick="app.manageAchievements()">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                            </svg>
                            Manage Achievements
                        </button>
                    </div>
                </div>
            `;
            
        } catch (error) {
            container.innerHTML = '<p class="error-message">Failed to load profile information.</p>';
        }
    }
    
    getAchievementIconHTML(type) {
        const icons = {
            award: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6-3 6 3v6l-6 3-6-3V9z"/><path d="M6 9l6 3v6"/><path d="M18 9l-6 3"/><path d="M12 12v6"/><path d="M9 6.5L12 8l3-1.5"/></svg>',
            certification: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>',
            education: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
            publication: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>',
            speaking: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>',
            client: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
            default: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>'
        };
        return icons[type] || icons.default;
    }
    
    manageAchievements() {
        this.openAchievementsModal();
    }
    
    async renderSettings() {
        try {
            const container = document.getElementById('settings-content');
            if (!container) return;
            
            const settings = this.userSettings;
            
            container.innerHTML = `
                <div class="settings-container">
                    <div class="settings-header">
                        <h1>
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="3"/>
                                <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/>
                            </svg>
                            Settings
                        </h1>
                        <p>Manage your application preferences</p>
                    </div>
                    
                    <div class="settings-sections">
                        <div class="settings-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/>
                                    <line x1="7" y1="7" x2="7.01" y2="7"/>
                                </svg>
                                Appearance
                            </h3>
                            
                            <div class="setting-item">
                                <label for="theme-select">Theme</label>
                                <select id="theme-select" class="setting-control">
                                    <option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Light Mode</option>
                                    <option value="dark" ${settings.theme === 'dark' ? 'selected' : ''}>Dark Mode</option>
                                    <option value="auto" ${settings.theme === 'auto' ? 'selected' : ''}>Auto (System)</option>
                                </select>
                            </div>
                            
                            <div class="setting-item">
                                <label for="language-select">Language</label>
                                <select id="language-select" class="setting-control">
                                    <option value="en" ${settings.language === 'en' ? 'selected' : ''}>English</option>
                                    <option value="es" ${settings.language === 'es' ? 'selected' : ''}>Spanish</option>
                                    <option value="fr" ${settings.language === 'fr' ? 'selected' : ''}>French</option>
                                </select>
                            </div>
                        </div>
                        
                        <div class="settings-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
                                    <polyline points="9 22 9 12 15 12 15 22"/>
                                </svg>
                                Business
                            </h3>
                            
                            <div class="setting-item">
                                <label for="currency-select">Currency</label>
                                <select id="currency-select" class="setting-control">
                                    <option value="USD" ${settings.currency === 'USD' ? 'selected' : ''}>US Dollar (USD)</option>
                                    <option value="EUR" ${settings.currency === 'EUR' ? 'selected' : ''}>Euro (EUR)</option>
                                    <option value="GBP" ${settings.currency === 'GBP' ? 'selected' : ''}>British Pound (GBP)</option>
                                    <option value="CAD" ${settings.currency === 'CAD' ? 'selected' : ''}>Canadian Dollar (CAD)</option>
                                </select>
                            </div>
                            
                            <div class="setting-item">
                                <label for="tax-rate">Tax Rate (%)</label>
                                <input type="number" id="tax-rate" class="setting-control" 
                                       value="${settings.taxRate}" min="0" max="100" step="0.01">
                            </div>
                            
                            <div class="setting-item">
                                <label for="payment-terms">Payment Terms</label>
                                <input type="text" id="payment-terms" class="setting-control" 
                                       value="${settings.paymentTerms}">
                            </div>
                            
                            <div class="setting-item">
                                <label for="date-format">Date Format</label>
                                <select id="date-format" class="setting-control">
                                    <option value="MM/DD/YYYY" ${settings.dateFormat === 'MM/DD/YYYY' ? 'selected' : ''}>MM/DD/YYYY</option>
                                    <option value="DD/MM/YYYY" ${settings.dateFormat === 'DD/MM/YYYY' ? 'selected' : ''}>DD/MM/YYYY</option>
                                    <option value="YYYY-MM-DD" ${settings.dateFormat === 'YYYY-MM-DD' ? 'selected' : ''}>YYYY-MM-DD</option>
                                </select>
                            </div>
                            
                            <div class="setting-item">
                                <label for="default-invoices-view">Default Invoices View</label>
                                <select id="default-invoices-view" class="setting-control">
                                    <option value="list" ${settings.invoicesView === 'list' ? 'selected' : ''}>List View</option>
                                    <option value="grid" ${settings.invoicesView === 'grid' ? 'selected' : ''}>Grid View</option>
                                </select>
                            </div>
                        </div>
                        
                        <div class="settings-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="12" cy="12" r="10"/>
                                    <line x1="12" y1="8" x2="12" y2="12"/>
                                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                                </svg>
                                Features
                            </h3>
                            
                            <div class="setting-item toggle-item">
                                <div class="toggle-label">
                                    <span>Meter Square Calculation</span>
                                    <span class="toggle-description">Enable to multiply price by meter value</span>
                                </div>
                                <label class="toggle-switch">
                                    <input type="checkbox" id="meter-toggle" ${this.meterPreference ? 'checked' : ''}>
                                    <span class="toggle-slider"></span>
                                </label>
                            </div>
                            
                            <div class="setting-item toggle-item">
                                <div class="toggle-label">
                                    <span>Auto-save Invoices</span>
                                    <span class="toggle-description">Automatically save invoice drafts</span>
                                </div>
                                <label class="toggle-switch">
                                    <input type="checkbox" id="autosave-toggle" ${settings.autoSave ? 'checked' : ''}>
                                    <span class="toggle-slider"></span>
                                </label>
                            </div>
                            
                            <div class="setting-item toggle-item">
                                <div class="toggle-label">
                                    <span>Notifications</span>
                                    <span class="toggle-description">Receive app notifications</span>
                                </div>
                                <label class="toggle-switch">
                                    <input type="checkbox" id="notifications-toggle" ${settings.notifications ? 'checked' : ''}>
                                    <span class="toggle-slider"></span>
                                </label>
                            </div>
                        </div>
                        
                        <div class="settings-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                                    <circle cx="12" cy="7" r="4"/>
                                </svg>
                                Maps & Locations
                            </h3>
                            
                            <div class="setting-item">
                                <label for="map-provider">Map Provider</label>
                                <select id="map-provider" class="setting-control">
                                    <option value="google" ${settings.mapProvider === 'google' ? 'selected' : ''}>Google Maps</option>
                                    <option value="mapbox" ${settings.mapProvider === 'mapbox' ? 'selected' : ''}>Mapbox</option>
                                    <option value="leaflet" ${settings.mapProvider === 'leaflet' ? 'selected' : ''}>OpenStreetMap (Leaflet)</option>
                                </select>
                            </div>
                            
                            <div class="setting-item">
                                <label for="map-api-key">Map API Key (Optional)</label>
                                <input type="password" id="map-api-key" class="setting-control" 
                                       value="${settings.mapApiKey || ''}" placeholder="Enter your API key">
                                <small class="setting-hint">Required for Google Maps and Mapbox</small>
                            </div>
                            
                            <div class="setting-item">
                                <label for="default-location">Default Location</label>
                                <select id="default-location" class="setting-control">
                                    <option value="">Select default location</option>
                                    ${this.officeLocations.map(loc => `
                                        <option value="${loc.id}" ${settings.defaultLocation === loc.id ? 'selected' : ''}>
                                            ${this.escapeHtml(loc.name)}
                                        </option>
                                    `).join('')}
                                </select>
                            </div>
                        </div>
                        
                        <div class="settings-section">
                            <h3>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                                    <circle cx="12" cy="7" r="4"/>
                                </svg>
                                Account
                            </h3>
                            
                            <div class="setting-item">
                                <label>Account ID</label>
                                <div class="account-id-display">${this.uid}</div>
                            </div>
                            
                            <div class="setting-item">
                                <label>Member Since</label>
                                <div>${this.formatDate(this.currentUser?.created_at)}</div>
                            </div>
                            
                            <div class="setting-item">
                                <label>Account Type</label>
                                <div>
                                    ${this.currentUser?.auth_user_id ? 'New Auth System' : 'Legacy Account'}
                                    ${this.currentUser?.has_prover_badge ? ' • Prover' : ''}
                                </div>
                            </div>
                            
                            <div class="account-actions">
                                <button class="btn-secondary" onclick="app.exportAllData()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                                        <polyline points="7 10 12 15 17 10"/>
                                        <line x1="12" y1="15" x2="12" y2="3"/>
                                    </svg>
                                    Export All Data
                                </button>
                                <button class="btn-danger" onclick="app.showDeleteAccountModal()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M3 6h18"/>
                                        <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                                        <line x1="10" y1="11" x2="10" y2="17"/>
                                        <line x1="14" y1="11" x2="14" y2="17"/>
                                    </svg>
                                    Delete Account
                                </button>
                            </div>
                        </div>
                    </div>
                    
                    <div class="settings-footer">
                        <button class="btn-secondary" onclick="app.resetSettings()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M23 4v6h-6"/>
                                <path d="M1 20v-6h6"/>
                                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
                            </svg>
                            Reset to Defaults
                        </button>
                        <button class="btn-primary" onclick="app.saveAllSettings()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/>
                                <polyline points="17 21 17 13 7 13 7 21"/>
                                <polyline points="7 3 7 8 15 8"/>
                            </svg>
                            Save All Changes
                        </button>
                    </div>
                </div>
            `;
            
        } catch (error) {
            container.innerHTML = '<p class="error-message">Failed to load settings.</p>';
        }
    }
    
    setupSettingsEventListeners() {
        document.addEventListener('change', (e) => {
            if (e.target.id === 'theme-select') {
                this.userSettings.theme = e.target.value;
                this.applyTheme(e.target.value);
                this.saveUserSettings();
            }
            
            if (e.target.id === 'currency-select') {
                this.userSettings.currency = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'meter-toggle') {
                this.meterPreference = e.target.checked;
                this.saveMeterPreference(e.target.checked);
            }
            
            if (e.target.id === 'autosave-toggle') {
                this.userSettings.autoSave = e.target.checked;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'notifications-toggle') {
                this.userSettings.notifications = e.target.checked;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'language-select') {
                this.userSettings.language = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'date-format') {
                this.userSettings.dateFormat = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'map-provider') {
                this.userSettings.mapProvider = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'default-location') {
                this.userSettings.defaultLocation = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'default-invoices-view') {
                this.userSettings.invoicesView = e.target.value;
                this.applyViewPreference();
                this.saveUserSettings();
            }
        });
        
        document.addEventListener('blur', (e) => {
            if (e.target.id === 'tax-rate') {
                this.userSettings.taxRate = parseFloat(e.target.value) || 0;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'payment-terms') {
                this.userSettings.paymentTerms = e.target.value;
                this.saveUserSettings();
            }
            
            if (e.target.id === 'map-api-key') {
                this.userSettings.mapApiKey = e.target.value;
                this.saveUserSettings();
            }
        }, true);
    }
    
    async saveAllSettings() {
        const themeSelect = document.getElementById('theme-select');
        const currencySelect = document.getElementById('currency-select');
        const taxRate = document.getElementById('tax-rate');
        const paymentTerms = document.getElementById('payment-terms');
        const meterToggle = document.getElementById('meter-toggle');
        const autosaveToggle = document.getElementById('autosave-toggle');
        const notificationsToggle = document.getElementById('notifications-toggle');
        const languageSelect = document.getElementById('language-select');
        const dateFormatSelect = document.getElementById('date-format');
        const mapProvider = document.getElementById('map-provider');
        const mapApiKey = document.getElementById('map-api-key');
        const defaultLocation = document.getElementById('default-location');
        const defaultInvoicesView = document.getElementById('default-invoices-view');
        
        if (themeSelect) this.userSettings.theme = themeSelect.value;
        if (currencySelect) this.userSettings.currency = currencySelect.value;
        if (taxRate) this.userSettings.taxRate = parseFloat(taxRate.value) || 0;
        if (paymentTerms) this.userSettings.paymentTerms = paymentTerms.value;
        if (meterToggle) this.meterPreference = meterToggle.checked;
        if (autosaveToggle) this.userSettings.autoSave = autosaveToggle.checked;
        if (notificationsToggle) this.userSettings.notifications = notificationsToggle.checked;
        if (languageSelect) this.userSettings.language = languageSelect.value;
        if (dateFormatSelect) this.userSettings.dateFormat = dateFormatSelect.value;
        if (mapProvider) this.userSettings.mapProvider = mapProvider.value;
        if (mapApiKey) this.userSettings.mapApiKey = mapApiKey.value;
        if (defaultLocation) this.userSettings.defaultLocation = defaultLocation.value;
        if (defaultInvoicesView) this.userSettings.invoicesView = defaultInvoicesView.value;
        
        this.saveMeterPreference(this.meterPreference);
        this.applyViewPreference();
        
        const success = await this.saveUserSettings();
        
        if (success) {
            this.showToast('All settings saved successfully!', 'success');
            this.applyTheme(this.userSettings.theme);
        }
    }
    
    resetSettings() {
        if (confirm('Reset all settings to defaults?')) {
            this.userSettings = {
                theme: 'light',
                currency: 'USD',
                taxRate: 0,
                paymentTerms: 'Net 30',
                notifications: true,
                autoSave: true,
                language: 'en',
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                dateFormat: 'MM/DD/YYYY',
                mapProvider: 'google',
                mapApiKey: '',
                defaultLocation: null,
                invoicesView: 'list'
            };
            
            this.meterPreference = true;
            
            this.saveUserSettings();
            this.renderSettings();
            this.applyViewPreference();
            
            this.showToast('Settings reset to defaults', 'info');
        }
    }
    
    async renderLocations() {
        try {
            const container = document.getElementById('locations-content');
            if (!container) return;
            
            if (this.officeLocations.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <div class="empty-icon">
                            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                <circle cx="12" cy="10" r="3"/>
                            </svg>
                        </div>
                        <h3>No Office Locations</h3>
                        <p>Add your first office location to display on maps and invoices</p>
                        <button class="btn-primary" onclick="app.openLocationEditor()">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <line x1="12" y1="5" x2="12" y2="19"/>
                                <line x1="5" y1="12" x2="19" y2="12"/>
                            </svg>
                            Add First Location
                        </button>
                    </div>
                `;
                return;
            }
            
            container.innerHTML = `
                <div class="locations-container">
                    <div class="locations-header">
                        <h1>
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                <circle cx="12" cy="10" r="3"/>
                            </svg>
                            Office Locations
                        </h1>
                        <button class="btn-primary" onclick="app.openLocationEditor()">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <line x1="12" y1="5" x2="12" y2="19"/>
                                <line x1="5" y1="12" x2="19" y2="12"/>
                            </svg>
                            Add Location
                        </button>
                    </div>
                    
                    <div class="locations-grid">
                        ${this.officeLocations.map((location, index) => `
                            <div class="location-card" data-location-id="${location.id}">
                                <div class="location-header">
                                    <div class="location-type-badge">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
                                            <polyline points="9 22 9 12 15 12 15 22"/>
                                        </svg>
                                        <span>${location.type || 'Office'}</span>
                                    </div>
                                    <div class="location-actions">
                                        <button class="icon-btn" onclick="app.editLocation('${location.id}')" title="Edit">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>
                                            </svg>
                                        </button>
                                        <button class="icon-btn" onclick="app.deleteLocation('${location.id}')" title="Delete">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <path d="M3 6h18"/>
                                                <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                                                <line x1="10" y1="11" x2="10" y2="17"/>
                                                <line x1="14" y1="11" x2="14" y2="17"/>
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                                
                                <div class="location-content">
                                    <h3>${this.escapeHtml(location.name)}</h3>
                                    
                                    <div class="location-details">
                                        <div class="detail-item">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                                <circle cx="12" cy="10" r="3"/>
                                            </svg>
                                            <span>${this.escapeHtml(location.address)}</span>
                                        </div>
                                        
                                        ${location.city ? `
                                            <div class="detail-item">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                                                    <line x1="3" y1="9" x2="21" y2="9"/>
                                                    <line x1="9" y1="21" x2="9" y2="9"/>
                                                </svg>
                                                <span>${this.escapeHtml(location.city)}</span>
                                            </div>
                                        ` : ''}
                                        
                                        ${location.country ? `
                                            <div class="detail-item">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <circle cx="12" cy="12" r="10"/>
                                                    <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
                                                </svg>
                                                <span>${this.escapeHtml(location.country)}</span>
                                            </div>
                                        ` : ''}
                                        
                                        ${location.phone ? `
                                            <div class="detail-item">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/>
                                                </svg>
                                                <a href="tel:${this.escapeHtml(location.phone)}">${this.escapeHtml(location.phone)}</a>
                                            </div>
                                        ` : ''}
                                        
                                        ${location.email ? `
                                            <div class="detail-item">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                                                    <polyline points="22,6 12,13 2,6"/>
                                                </svg>
                                                <a href="mailto:${this.escapeHtml(location.email)}">${this.escapeHtml(location.email)}</a>
                                            </div>
                                        ` : ''}
                                        
                                        ${location.latitude && location.longitude ? `
                                            <div class="detail-item">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                                                    <circle cx="12" cy="9" r="3"/>
                                                </svg>
                                                <span>${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}</span>
                                            </div>
                                        ` : ''}
                                    </div>
                                    
                                    ${location.description ? `
                                        <div class="location-description">
                                            <p>${this.escapeHtml(location.description)}</p>
                                        </div>
                                    ` : ''}
                                </div>
                                
                                <div class="location-map" id="map-container-${location.id}" style="height: 200px; border-radius: 0 0 8px 8px;"></div>
                                
                                <div class="location-footer">
                                    <button class="btn-small" onclick="app.setDefaultLocation('${location.id}')">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                                        </svg>
                                        Set as Default
                                    </button>
                                    <button class="btn-small" onclick="app.copyLocationDetails('${location.id}')">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                                            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                        </svg>
                                        Copy Details
                                    </button>
                                    <button class="btn-small" onclick="app.viewLocationOnMap('${location.id}')">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                                            <polyline points="15 3 21 3 21 9"/>
                                            <line x1="10" y1="14" x2="21" y2="3"/>
                                        </svg>
                                        View Large
                                    </button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
            
            this.initializeAllMaps();
            
        } catch (error) {
            container.innerHTML = '<p class="error-message">Failed to load locations.</p>';
        }
    }
    
    async initializeAllMaps() {
        if (!this.officeLocations || this.officeLocations.length === 0) return;
        
        for (const location of this.officeLocations) {
            await this.initializeMap(location.id, location);
        }
    }
    
    async initializeMap(locationId, locationData) {
        try {
            const container = document.getElementById(`map-container-${locationId}`);
            if (!container) return;
            
            const mapProvider = this.userSettings.mapProvider || 'google';
            const apiKey = this.userSettings.mapApiKey || '';
            
            if (mapProvider === 'google') {
                await this.loadGoogleMaps(apiKey);
                this.createGoogleMap(locationId, locationData, container);
            } else if (mapProvider === 'mapbox') {
                await this.loadMapbox(apiKey);
                this.createMapboxMap(locationId, locationData, container);
            } else {
                this.createLeafletMap(locationId, locationData, container);
            }
            
        } catch (error) {
            this.showStaticMap(locationId, locationData);
        }
    }
    
    async loadGoogleMaps(apiKey) {
        if (this.googleMapsLoaded) return;
        
        return new Promise((resolve, reject) => {
            if (typeof google !== 'undefined' && google.maps) {
                this.googleMapsLoaded = true;
                resolve();
                return;
            }
            
            if (!apiKey) {
                reject(new Error('Google Maps API key is required'));
                return;
            }
            
            const script = document.createElement('script');
            script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
            script.async = true;
            script.defer = true;
            
            script.onload = () => {
                this.googleMapsLoaded = true;
                resolve();
            };
            
            script.onerror = () => {
                reject(new Error('Failed to load Google Maps API'));
            };
            
            document.head.appendChild(script);
        });
    }
    
    createGoogleMap(locationId, locationData, container) {
        if (!google || !google.maps) {
            throw new Error('Google Maps not loaded');
        }
        
        const lat = locationData.latitude || 0;
        const lng = locationData.longitude || 0;
        
        if (lat === 0 && lng === 0) {
            this.geocodeAddress(locationData.address).then(coords => {
                if (coords) {
                    this.createGoogleMapWithCoords(locationId, locationData, container, coords.lat, coords.lng);
                } else {
                    this.showStaticMap(locationId, locationData);
                }
            }).catch(() => {
                this.showStaticMap(locationId, locationData);
            });
            return;
        }
        
        this.createGoogleMapWithCoords(locationId, locationData, container, lat, lng);
    }
    
    createGoogleMapWithCoords(locationId, locationData, container, lat, lng) {
        const mapOptions = {
            center: { lat: lat, lng: lng },
            zoom: 15,
            disableDefaultUI: false,
            zoomControl: true,
            mapTypeControl: true,
            scaleControl: true,
            streetViewControl: true,
            rotateControl: true,
            fullscreenControl: true,
            styles: [
            {
                featureType: "poi.business",
                stylers: [{ visibility: "off" }]
            },
            {
                featureType: "transit",
                elementType: "labels.icon",
                stylers: [{ visibility: "off" }]
            }]
        };
        
        const map = new google.maps.Map(container, mapOptions);
        
        const marker = new google.maps.Marker({
            position: { lat: lat, lng: lng },
            map: map,
            title: locationData.name,
            animation: google.maps.Animation.DROP,
            icon: {
                path: google.maps.SymbolPath.CIRCLE,
                scale: 10,
                fillColor: "#0086ca",
                fillOpacity: 1,
                strokeWeight: 2,
                strokeColor: "#ffffff"
            }
        });
        
        const infoWindow = new google.maps.InfoWindow({
            content: `
                <div style="padding: 10px; max-width: 250px;">
                    <h3 style="margin: 0 0 5px 0; color: #0086ca;">${this.escapeHtml(locationData.name)}</h3>
                    <p style="margin: 0 0 5px 0; font-size: 14px;">${this.escapeHtml(locationData.address)}</p>
                    ${locationData.phone ? `<p style="margin: 0 0 5px 0; font-size: 14px;">📞 ${this.escapeHtml(locationData.phone)}</p>` : ''}
                    <a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" 
                       target="_blank" 
                       style="display: inline-block; margin-top: 5px; padding: 5px 10px; background: #0086ca; color: white; text-decoration: none; border-radius: 3px; font-size: 12px;">
                        Get Directions
                    </a>
                </div>
            `
        });
        
        marker.addListener('click', () => {
            infoWindow.open(map, marker);
        });
        
        this.mapInstances[locationId] = map;
        this.mapMarkers[locationId] = marker;
    }
    
    async loadMapbox(apiKey) {
        if (this.mapboxLoaded) return;
        
        if (!apiKey) {
            throw new Error('Mapbox API key is required');
        }
        
        return new Promise((resolve, reject) => {
            const css = document.createElement('link');
            css.href = 'https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css';
            css.rel = 'stylesheet';
            document.head.appendChild(css);
            
            const script = document.createElement('script');
            script.src = 'https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.js';
            script.async = true;
            script.defer = true;
            
            script.onload = () => {
                mapboxgl.accessToken = apiKey;
                this.mapboxLoaded = true;
                resolve();
            };
            
            script.onerror = () => {
                reject(new Error('Failed to load Mapbox GL JS'));
            };
            
            document.head.appendChild(script);
        });
    }
    
    createMapboxMap(locationId, locationData, container) {
        if (!mapboxgl || !mapboxgl.accessToken) {
            throw new Error('Mapbox not loaded');
        }
        
        const lat = locationData.latitude || 0;
        const lng = locationData.longitude || 0;
        
        if (lat === 0 && lng === 0) {
            this.geocodeAddress(locationData.address).then(coords => {
                if (coords) {
                    this.createMapboxMapWithCoords(locationId, locationData, container, coords.lat, coords.lng);
                } else {
                    this.showStaticMap(locationId, locationData);
                }
            }).catch(() => {
                this.showStaticMap(locationId, locationData);
            });
            return;
        }
        
        this.createMapboxMapWithCoords(locationId, locationData, container, lat, lng);
    }
    
    createMapboxMapWithCoords(locationId, locationData, container, lat, lng) {
        try {
            const map = new mapboxgl.Map({
                container: container,
                style: 'mapbox://styles/mapbox/streets-v12',
                center: [lng, lat],
                zoom: 14,
                attributionControl: false
            });
            
            map.addControl(new mapboxgl.AttributionControl({
                compact: true
            }));
            
            map.addControl(new mapboxgl.NavigationControl());
            
            const marker = new mapboxgl.Marker({
                    color: '#0086ca',
                    draggable: false
                })
                .setLngLat([lng, lat])
                .setPopup(new mapboxgl.Popup({ offset: 25 })
                    .setHTML(`
                    <div style="padding: 10px; max-width: 250px;">
                        <h3 style="margin: 0 0 5px 0; color: #0086ca;">${this.escapeHtml(locationData.name)}</h3>
                        <p style="margin: 0 0 5px 0; font-size: 14px;">${this.escapeHtml(locationData.address)}</p>
                        ${locationData.phone ? `<p style="margin: 0 0 5px 0; font-size: 14px;">📞 ${this.escapeHtml(locationData.phone)}</p>` : ''}
                    </div>
                `))
                .addTo(map);
            
            this.mapInstances[locationId] = map;
            this.mapMarkers[locationId] = marker;
            
        } catch (error) {
            this.showStaticMap(locationId, locationData);
        }
    }
    
    createLeafletMap(locationId, locationData, container) {
        if (typeof L === 'undefined') {
            this.loadLeaflet().then(() => {
                this.createLeafletMap(locationId, locationData, container);
            }).catch(() => {
                this.showStaticMap(locationId, locationData);
            });
            return;
        }
        
        const lat = locationData.latitude || 0;
        const lng = locationData.longitude || 0;
        
        if (lat === 0 && lng === 0) {
            this.geocodeAddress(locationData.address).then(coords => {
                if (coords) {
                    this.createLeafletMapWithCoords(locationId, locationData, container, coords.lat, coords.lng);
                } else {
                    this.showStaticMap(locationId, locationData);
                }
            }).catch(() => {
                this.showStaticMap(locationId, locationData);
            });
            return;
        }
        
        this.createLeafletMapWithCoords(locationId, locationData, container, lat, lng);
    }
    
    async loadLeaflet() {
        return new Promise((resolve, reject) => {
            if (typeof L !== 'undefined') {
                resolve();
                return;
            }
            
            const css = document.createElement('link');
            css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
            css.rel = 'stylesheet';
            css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
            css.crossOrigin = '';
            document.head.appendChild(css);
            
            const script = document.createElement('script');
            script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
            script.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
            script.crossOrigin = '';
            script.async = true;
            script.defer = true;
            
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load Leaflet'));
            
            document.head.appendChild(script);
        });
    }
    
    createLeafletMapWithCoords(locationId, locationData, container, lat, lng) {
        try {
            const map = L.map(container).setView([lat, lng], 15);
            
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                maxZoom: 19
            }).addTo(map);
            
            const customIcon = L.divIcon({
                className: 'custom-marker',
                html: `<div style="background-color: #0086ca; width: 20px; height: 20px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>`,
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            });
            
            const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);
            
            const popupContent = `
                <div style="padding: 10px; max-width: 250px;">
                    <h3 style="margin: 0 0 5px 0; color: #0086ca;">${this.escapeHtml(locationData.name)}</h3>
                    <p style="margin: 0 0 5px 0; font-size: 14px;">${this.escapeHtml(locationData.address)}</p>
                    ${locationData.phone ? `<p style="margin: 0 0 5px 0; font-size: 14px;">📞 ${this.escapeHtml(locationData.phone)}</p>` : ''}
                </div>
            `;
            
            marker.bindPopup(popupContent);
            
            this.mapInstances[locationId] = map;
            this.mapMarkers[locationId] = marker;
            
        } catch (error) {
            this.showStaticMap(locationId, locationData);
        }
    }
    
    async geocodeAddress(address) {
        try {
            const mapProvider = this.userSettings.mapProvider || 'google';
            const apiKey = this.userSettings.mapApiKey || '';
            
            if (mapProvider === 'google' && apiKey) {
                const geocoder = new google.maps.Geocoder();
                return new Promise((resolve, reject) => {
                    geocoder.geocode({ address: address }, (results, status) => {
                        if (status === 'OK' && results[0]) {
                            const location = results[0].geometry.location;
                            resolve({ lat: location.lat(), lng: location.lng() });
                        } else {
                            reject(new Error('Geocoding failed'));
                        }
                    });
                });
            } else {
                const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`);
                const data = await response.json();
                
                if (data && data.length > 0) {
                    return {
                        lat: parseFloat(data[0].lat),
                        lng: parseFloat(data[0].lon)
                    };
                } else {
                    throw new Error('Geocoding failed');
                }
            }
        } catch (error) {
            return null;
        }
    }
    
    showStaticMap(locationId, locationData) {
        const container = document.getElementById(`map-container-${locationId}`);
        if (!container) return;
        
        const address = encodeURIComponent(locationData.address);
        const mapProvider = this.userSettings.mapProvider || 'google';
        
        let staticMapUrl = '';
        
        if (mapProvider === 'google' && this.userSettings.mapApiKey) {
            staticMapUrl = `https://maps.googleapis.com/maps/api/staticmap?center=${address}&zoom=14&size=400x200&scale=2&markers=color:blue%7C${address}&key=${this.userSettings.mapApiKey}`;
        } else if (mapProvider === 'mapbox' && this.userSettings.mapApiKey) {
            staticMapUrl = `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-s+0086ca(${address})/${address},14/400x200?access_token=${this.userSettings.mapApiKey}`;
        } else {
            staticMapUrl = `https://static-maps.yandex.ru/1.x/?lang=en_US&l=map&pt=${address},pm2blm&size=400,200&z=14`;
        }
        
        container.innerHTML = `
            <div class="static-map-container">
                <img src="${staticMapUrl}" alt="Map of ${this.escapeHtml(locationData.name)}" 
                     style="width: 100%; height: 100%; object-fit: cover; border-radius: 0 0 8px 8px;">
                <div class="map-overlay">
                    <p>${this.escapeHtml(locationData.address)}</p>
                    <button class="btn-small" onclick="app.viewLocationOnMap('${locationId}')">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                            <polyline points="15 3 21 3 21 9"/>
                            <line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                        Open in Maps
                    </button>
                </div>
            </div>
        `;
    }
    
    openLocationEditor(locationId = null) {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        
        const location = locationId ? this.officeLocations.find(loc => loc.id === locationId) : null;
        
        modal.innerHTML = `
            <div class="modal-content location-editor-modal">
                <div class="modal-header">
                    <h3>${locationId ? 'Edit Location' : 'Add New Location'}</h3>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <div class="modal-body">
                    <form id="locationForm" onsubmit="return false;">
                        <div class="form-group">
                            <label for="locationName">Location Name *</label>
                            <input type="text" id="locationName" class="form-control" 
                                   value="${location ? this.escapeHtml(location.name) : ''}" 
                                   placeholder="e.g., Main Office, Warehouse" required>
                        </div>
                        
                        <div class="form-group">
                            <label for="locationType">Location Type</label>
                            <select id="locationType" class="form-control">
                                <option value="office" ${location?.type === 'office' ? 'selected' : ''}>Office</option>
                                <option value="warehouse" ${location?.type === 'warehouse' ? 'selected' : ''}>Warehouse</option>
                                <option value="store" ${location?.type === 'store' ? 'selected' : ''}>Store</option>
                                <option value="factory" ${location?.type === 'factory' ? 'selected' : ''}>Factory</option>
                                <option value="headquarters" ${location?.type === 'headquarters' ? 'selected' : ''}>Headquarters</option>
                            </select>
                        </div>
                        
                        <div class="form-group">
                            <label for="locationAddress">Address *</label>
                            <textarea id="locationAddress" class="form-control" rows="3" 
                                      placeholder="Full street address" required>${location ? this.escapeHtml(location.address) : ''}</textarea>
                            <button type="button" class="btn-small" onclick="app.geocodeCurrentForm()" style="margin-top: 5px;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                                    <circle cx="12" cy="9" r="3"/>
                                </svg>
                                Get Coordinates
                            </button>
                        </div>
                        
                        <div class="form-row">
                            <div class="form-group half">
                                <label for="locationCity">City</label>
                                <input type="text" id="locationCity" class="form-control" 
                                       value="${location ? this.escapeHtml(location.city || '') : ''}" 
                                       placeholder="City">
                            </div>
                            <div class="form-group half">
                                <label for="locationCountry">Country</label>
                                <input type="text" id="locationCountry" class="form-control" 
                                       value="${location ? this.escapeHtml(location.country || '') : ''}" 
                                       placeholder="Country">
                            </div>
                        </div>
                        
                        <div class="form-row">
                            <div class="form-group half">
                                <label for="locationLat">Latitude</label>
                                <input type="number" id="locationLat" class="form-control" step="any"
                                       value="${location?.latitude || ''}" 
                                       placeholder="e.g., 40.7128">
                            </div>
                            <div class="form-group half">
                                <label for="locationLng">Longitude</label>
                                <input type="number" id="locationLng" class="form-control" step="any"
                                       value="${location?.longitude || ''}" 
                                       placeholder="e.g., -74.0060">
                            </div>
                        </div>
                        
                        <div class="form-row">
                            <div class="form-group half">
                                <label for="locationPhone">Phone</label>
                                <input type="tel" id="locationPhone" class="form-control" 
                                       value="${location ? this.escapeHtml(location.phone || '') : ''}" 
                                       placeholder="Phone number">
                            </div>
                            <div class="form-group half">
                                <label for="locationEmail">Email</label>
                                <input type="email" id="locationEmail" class="form-control" 
                                       value="${location ? this.escapeHtml(location.email || '') : ''}" 
                                       placeholder="Email address">
                            </div>
                        </div>
                        
                        <div class="form-group">
                            <label for="locationHours">Business Hours</label>
                            <input type="text" id="locationHours" class="form-control" 
                                   value="${location ? this.escapeHtml(location.hours || '') : ''}" 
                                   placeholder="e.g., Mon-Fri 9am-5pm">
                        </div>
                        
                        <div class="form-group">
                            <label for="locationDescription">Description</label>
                            <textarea id="locationDescription" class="form-control" rows="3" 
                                      placeholder="Additional information about this location">${location ? this.escapeHtml(location.description || '') : ''}</textarea>
                        </div>
                        
                        <div class="map-preview" id="locationMapPreview" style="height: 200px; margin: 20px 0; border-radius: 8px; overflow: hidden; background: #f5f5f5;">
                            <div class="map-placeholder" style="display: flex; align-items: center; justify-content: center; height: 100%; color: #666;">
                                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                                    <circle cx="12" cy="10" r="3"/>
                                </svg>
                                <span style="margin-left: 10px;">Map preview will appear here</span>
                            </div>
                        </div>
                    </form>
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" onclick="this.closest('.modal-overlay').remove()">
                        Cancel
                    </button>
                    <button class="btn-primary" onclick="app.saveLocation('${locationId || ''}')">
                        ${locationId ? 'Update Location' : 'Add Location'}
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        this.setupLocationFormListeners(locationId);
    }
    
    setupLocationFormListeners(locationId) {
        const form = document.getElementById('locationForm');
        if (!form) return;
        
        const addressInput = document.getElementById('locationAddress');
        const latInput = document.getElementById('locationLat');
        const lngInput = document.getElementById('locationLng');
        
        let debounceTimer;
        
        addressInput.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                this.updateMapPreview();
            }, 1000);
        });
        
        latInput.addEventListener('input', () => this.updateMapPreview());
        lngInput.addEventListener('input', () => this.updateMapPreview());
    }
    
    async geocodeCurrentForm() {
        const address = document.getElementById('locationAddress')?.value;
        if (!address) {
            this.showToast('Please enter an address first', 'warning');
            return;
        }
        
        try {
            const coords = await this.geocodeAddress(address);
            if (coords) {
                const latInput = document.getElementById('locationLat');
                const lngInput = document.getElementById('locationLng');
                
                if (latInput) latInput.value = coords.lat.toFixed(6);
                if (lngInput) lngInput.value = coords.lng.toFixed(6);
                
                this.updateMapPreview();
                this.showToast('Coordinates found successfully', 'success');
            } else {
                this.showToast('Could not find coordinates for this address', 'error');
            }
        } catch (error) {
            this.showToast('Failed to get coordinates', 'error');
        }
    }
    
    async updateMapPreview() {
        const latInput = document.getElementById('locationLat');
        const lngInput = document.getElementById('locationLng');
        const addressInput = document.getElementById('locationAddress');
        const preview = document.getElementById('locationMapPreview');
        
        if (!preview) return;
        
        let lat = parseFloat(latInput?.value);
        let lng = parseFloat(lngInput?.value);
        
        if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
            const address = addressInput?.value;
            if (!address) {
                preview.innerHTML = `
                    <div class="map-placeholder" style="display: flex; align-items: center; justify-content: center; height: 100%; color: #666;">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
                            <circle cx="12" cy="10" r="3"/>
                        </svg>
                        <span style="margin-left: 10px;">Enter address to see map preview</span>
                    </div>
                `;
                return;
            }
            
            try {
                const coords = await this.geocodeAddress(address);
                if (coords) {
                    lat = coords.lat;
                    lng = coords.lng;
                } else {
                    throw new Error('Could not geocode address');
                }
            } catch (error) {
                preview.innerHTML = `
                    <div class="map-placeholder" style="display: flex; align-items: center; justify-content: center; height: 100%; color: #666;">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                            <line x1="12" y1="8" x2="12" y2="12"/>
                            <line x1="12" y1="16" x2="12.01" y2="16"/>
                        </svg>
                        <span style="margin-left: 10px;">Could not find location</span>
                    </div>
                `;
                return;
            }
        }
        
        const mapProvider = this.userSettings.mapProvider || 'google';
        const apiKey = this.userSettings.mapApiKey || '';
        
        let staticMapUrl = '';
        
        if (mapProvider === 'google' && apiKey) {
            staticMapUrl = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=15&size=600x200&scale=2&markers=color:blue%7C${lat},${lng}&key=${apiKey}`;
        } else if (mapProvider === 'mapbox' && apiKey) {
            staticMapUrl = `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-s+0086ca(${lng},${lat})/${lng},${lat},15/600x200?access_token=${apiKey}`;
        } else {
            staticMapUrl = `https://static-maps.yandex.ru/1.x/?lang=en_US&l=map&pt=${lng},${lat},pm2blm&size=600,200&z=15`;
        }
        
        preview.innerHTML = `
            <img src="${staticMapUrl}" alt="Map Preview" 
                 style="width: 100%; height: 100%; object-fit: cover;">
            <div class="map-preview-overlay">
                <div class="coordinates">
                    <span>${lat.toFixed(6)}, ${lng.toFixed(6)}</span>
                </div>
            </div>
        `;
    }
    
    async saveLocation(locationId) {
        try {
            const name = document.getElementById('locationName')?.value;
            const address = document.getElementById('locationAddress')?.value;
            
            if (!name || !address) {
                this.showToast('Name and address are required', 'error');
                return;
            }
            
            const locationData = {
                user_id: this.uid,
                name: name,
                type: document.getElementById('locationType')?.value || 'office',
                address: address,
                city: document.getElementById('locationCity')?.value || null,
                country: document.getElementById('locationCountry')?.value || null,
                latitude: parseFloat(document.getElementById('locationLat')?.value) || null,
                longitude: parseFloat(document.getElementById('locationLng')?.value) || null,
                phone: document.getElementById('locationPhone')?.value || null,
                email: document.getElementById('locationEmail')?.value || null,
                hours: document.getElementById('locationHours')?.value || null,
                description: document.getElementById('locationDescription')?.value || null,
                is_active: true,
                updated_at: new Date().toISOString()
            };
            
            let result;
            
            if (locationId) {
                const { error } = await supabase
                    .from('user_locations')
                    .update(locationData)
                    .eq('id', locationId);
                
                if (error) throw error;
                result = 'updated';
            } else {
                locationData.created_at = new Date().toISOString();
                
                const { error } = await supabase
                    .from('user_locations')
                    .insert([locationData]);
                
                if (error) throw error;
                result = 'added';
            }
            
            document.querySelector('.modal-overlay')?.remove();
            
            await this.loadOfficeLocations();
            await this.renderLocations();
            
            this.showToast(`Location ${result} successfully!`, 'success');
            
        } catch (error) {
            this.showToast('Failed to save location', 'error');
        }
    }
    
    editLocation(locationId) {
        this.openLocationEditor(locationId);
    }
    
    async deleteLocation(locationId) {
        if (!confirm('Are you sure you want to delete this location? This action cannot be undone.')) {
            return;
        }
        
        try {
            const { error } = await supabase
                .from('user_locations')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', locationId);
            
            if (error) throw error;
            
            await this.loadOfficeLocations();
            await this.renderLocations();
            
            this.showToast('Location deleted successfully', 'success');
            
        } catch (error) {
            this.showToast('Failed to delete location', 'error');
        }
    }
    
    setDefaultLocation(locationId) {
        this.userSettings.defaultLocation = locationId;
        this.saveUserSettings();
        this.showToast('Default location set successfully', 'success');
    }
    
    copyLocationDetails(locationId) {
        const location = this.officeLocations.find(loc => loc.id === locationId);
        if (location) {
            const details = `
${location.name}
${location.address}
${location.city ? location.city + ', ' : ''}${location.country || ''}
${location.phone ? 'Phone: ' + location.phone : ''}
${location.email ? 'Email: ' + location.email : ''}
            `.trim();
            
            navigator.clipboard.writeText(details).then(() => {
                this.showToast('Location details copied to clipboard', 'success');
            });
        }
    }
    
    viewLocationOnMap(locationId) {
        const location = this.officeLocations.find(loc => loc.id === locationId);
        if (location) {
            const lat = location.latitude;
            const lng = location.longitude;
            const address = encodeURIComponent(location.address);
            
            let mapUrl = '';
            
            if (lat && lng) {
                mapUrl = `https://www.google.com/maps?q=${lat},${lng}`;
            } else {
                mapUrl = `https://www.google.com/maps/search/?api=1&query=${address}`;
            }
            
            window.open(mapUrl, '_blank');
        }
    }
    
    formatCurrency(amount) {
        const formatter = new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: this.userSettings.currency || 'USD',
            minimumFractionDigits: 2
        });
        
        return formatter.format(amount || 0);
    }
    
    formatDate(dateString) {
        if (!dateString) return 'N/A';
        
        const date = new Date(dateString);
        const format = this.userSettings.dateFormat || 'MM/DD/YYYY';
        
        const formatters = {
            'MM/DD/YYYY': () => `${(date.getMonth() + 1).toString().padStart(2, '0')}/${date.getDate().toString().padStart(2, '0')}/${date.getFullYear()}`,
            'DD/MM/YYYY': () => `${date.getDate().toString().padStart(2, '0')}/${(date.getMonth() + 1).toString().padStart(2, '0')}/${date.getFullYear()}`,
            'YYYY-MM-DD': () => `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`
        };
        
        return formatters[format] ? formatters[format]() : date.toLocaleDateString();
    }
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    showToast(message, type = 'info') {
        try {
            const existingToasts = document.querySelectorAll('.toast');
            existingToasts.forEach(toast => {
                if (toast.parentNode) {
                    toast.parentNode.removeChild(toast);
                }
            });
            
            const toast = document.createElement('div');
            toast.className = `toast toast-${type}`;
            
            let iconSvg = '';
            switch (type) {
                case 'success':
                    iconSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
                    break;
                case 'error':
                    iconSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
                    break;
                case 'warning':
                    iconSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
                    break;
                default:
                    iconSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
            }
            
            toast.innerHTML = `
                <div class="toast-icon">${iconSvg}</div>
                <div class="toast-message">${message}</div>
                <button class="toast-close">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            `;
            
            document.body.appendChild(toast);
            
            toast.querySelector('.toast-close').addEventListener('click', () => {
                toast.classList.remove('show');
                setTimeout(() => {
                    if (toast.parentNode) {
                        document.body.removeChild(toast);
                    }
                }, 300);
            });
            
            setTimeout(() => toast.classList.add('show'), 10);
            
            setTimeout(() => {
                if (toast.parentNode) {
                    toast.classList.remove('show');
                    setTimeout(() => {
                        if (toast.parentNode) {
                            document.body.removeChild(toast);
                        }
                    }, 300);
                }
            }, 5000);
        } catch (error) {}
    }
    
    injectDynamicAssets(user) {
        try {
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
                }]
            };
            
            const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
            const manifestURL = URL.createObjectURL(blob);
            
            const link = document.createElement('link');
            link.rel = 'manifest';
            link.href = manifestURL;
            document.head.appendChild(link);
            
            this.injectMetaTags(user);
            this.injectAppleTouchIcon(user.logo_url);
            
        } catch (error) {}
    }
    
    injectMetaTags(user) {
        try {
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
            
        } catch (error) {}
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
        } catch (error) {}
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
        } catch (error) {}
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
        } catch (error) {}
    }
    
    setupUserInterface(user) {
        try {
            const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
            favicon.rel = 'icon';
            favicon.id = 'dynamicFavicon';
            favicon.href = user.logo_url || 'assets/vsbil-logo.svg';
            document.head.appendChild(favicon);
            
            document.title = `${user.full_name || user.username || 'Vsbil'} — Vsbil Invoice`;
            
            this.showAuthStatus(user);
            this.updateProfileElements(user);
            this.updateLogoElements(user.logo_url);
            this.updateFooterElements(user);
            
        } catch (error) {}
    }
    
    showAuthStatus(user) {
        try {
            const existingStatus = document.querySelector('.auth-status');
            if (existingStatus) existingStatus.remove();
            
            const isLegacy = user.is_legacy || !user.auth_user_id;
            const status = document.createElement('span');
            status.className = `auth-status ${isLegacy ? 'legacy' : 'new'}`;
            status.title = isLegacy ? 'Using legacy authentication system' : 'Using new authentication system';
            status.innerHTML = isLegacy ?
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Legacy' :
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0110 0v4"></path></svg> New Auth';
            
            const profileName = document.getElementById('profileName');
            if (profileName) {
                profileName.appendChild(status);
            }
            
        } catch (error) {}
    }
    
    /*updateProfileElements(user) {
        try {
            const footerName = user.full_name || user.username || 'Vsbil';
            const truncated = footerName.length > 15 ? footerName.slice(0, 12) + '...' : footerName;
            
            const footerUsername = document.getElementById('footerUsername');
            if (footerUsername) footerUsername.textContent = footerName;
            
            const footerYear = document.getElementById('footerYear');
            if (footerYear) footerYear.textContent = new Date().getFullYear();
            
            const navUserName = document.getElementById('navUserName');
            if (navUserName) navUserName.textContent = "@" + (user.username || user.full_name?.split(' ')[0] || 'user');
            
            const navUserPhone = document.getElementById('navUserPhone');
            if (navUserPhone) navUserPhone.textContent = user.phone || 'No phone added';
            
            const profileName = document.getElementById('profileName');
            if (profileName) {
                profileName.innerHTML = `${user.full_name || user.username} ${
                    user.is_verified ? '<span class="verified-badge" title="Verified"><svg><use href="#verified-icon"></use></svg></span>' : ''
                }`;
            }
            
            const hprofileName = document.getElementById('hprofileName');
            if (hprofileName) hprofileName.textContent = truncated;
            
        } catch (error) {}
    }*/
    updateProfileElements(user) {
    try {
        const footerName = user.full_name || user.username || 'Vsbil';
        const truncated = footerName.length > 15 ? footerName.slice(0, 12) + '...' : footerName;
        
        const footerUsername = document.getElementById('footerUsername');
        if (footerUsername) footerUsername.textContent = footerName;
        
        const footerYear = document.getElementById('footerYear');
        if (footerYear) footerYear.textContent = new Date().getFullYear();
        
        const navUserName = document.getElementById('navUserName');
        if (navUserName) navUserName.textContent = "@" + (user.username || user.full_name?.split(' ')[0] || 'user');
        
        const navUserPhone = document.getElementById('navUserPhone');
        if (navUserPhone) navUserPhone.textContent = user.phone || 'No phone added';
        
        const profileName = document.getElementById('profileName');
        if (profileName) {
            profileName.innerHTML = `
                <div class="name-with-badge">
                    ${user.full_name || user.username}
                    ${user.is_verified ? `
                        <span class="verified-badge" title="Verified Account">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                <path d="M20 6L9 17l-5-5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                        </span>
                    ` : ''}
                </div>
            `;
        }
        
        const hprofileName = document.getElementById('hprofileName');
        if (hprofileName) hprofileName.textContent = truncated;
        
    } catch (error) {}
}
    
    updateLogoElements(logoUrl) {
        try {
            const profileLogo = document.getElementById('profileLogo');
            if (profileLogo) profileLogo.src = logoUrl || 'assets/vsbil-logo.svg';
            
            const hprofileLogo = document.getElementById('hprofileLogo');
            if (hprofileLogo) hprofileLogo.src = logoUrl || 'assets/vsbil-logo.svg';
            
            const headerLogo = document.querySelector('header img');
            if (headerLogo) headerLogo.src = logoUrl || 'assets/vsbil-logo.svg';
            
        } catch (error) {}
    }
    
    updateFooterElements(user) {
        try {
            const footerName = document.getElementById('footerName');
            if (footerName) {
                footerName.textContent = user.full_name || user.username || 'Vsbil';
            }
        } catch (error) {}
    }
    
    setupModals() {
        window.showModal = (id) => {
            const modal = document.getElementById(id);
            if (!modal) {
                console.error('Modal not found:', id);
                return false;
            }
            // Dialogs are promoted to body to escape stacking contexts and clipped parents.
            if (modal.parentElement !== document.body) document.body.appendChild(modal);
            document.querySelectorAll('.modal.show, .modal:not(.hidden)').forEach(other => {
                if (other !== modal) {
                    other.classList.remove('show');
                    other.classList.add('hidden');
                    other.style.removeProperty('display');
                }
            });
            modal.classList.remove('hidden');
            modal.classList.add('show');
            modal.style.setProperty('display', 'flex', 'important');
            modal.style.setProperty('position', 'fixed', 'important');
            modal.style.setProperty('inset', '0', 'important');
            modal.style.setProperty('z-index', '2147483000', 'important');
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            document.body.style.overflow = 'hidden';
            return true;
        };

        window.hideModal = (id) => {
            const modal = document.getElementById(id);
            if (!modal) return;
            modal.classList.remove('show');
            modal.classList.add('hidden');
            modal.style.removeProperty('display');
            modal.style.removeProperty('position');
            modal.style.removeProperty('inset');
            modal.style.removeProperty('z-index');
            modal.removeAttribute('aria-modal');
            if (!document.querySelector('.modal.show:not(.hidden)')) document.body.style.overflow = '';
        };
    }
    
    closeAllModals() {
        try {
            ['editProfileSection', 'letterheadEditor', 'termsEditorSection', 'colorForm', 'invoiceCreationChoice', 'invoiceFormSection',
                'showcaseUploadModal', 'manageShowcaseModal', 'editShowcaseModal', 'editProfileDataModal',
                'achievementsModal', 'officeLocationsModal', 'sharePortfolioModal'
            ]
            .forEach(id => window.hideModal(id));
        } catch (error) {}
    }
    
    invoiceDraftStorageKey() {
        return `vsbil_invoice_draft_${this.uid || this.currentUser?.auth_user_id || 'guest'}`;
    }

    captureInvoiceDraft() {
        const value = id => document.getElementById(id)?.value ?? '';
        return {
            version: 1,
            draft_key: 'active',
            saved_at: new Date().toISOString(),
            invoice_date: value('invoiceDate'),
            customer_name: value('customerName'),
            customer_address: value('customerAddress'),
            discount: value('discount'),
            discount_type: value('discountType') || 'percentage',
            workmanship: value('workmanship'),
            meter_preference: document.getElementById('msToggle')?.value === 'yes',
            edit_mode: this.editMode || null,
            items: this.collectInvoiceItems()
        };
    }

    persistInvoiceDraft(showMessage = false) {
        const draft = this.captureInvoiceDraft();
        const hasContent = !!(draft.customer_name.trim() || draft.customer_address.trim() ||
            draft.items.some(item => item.item?.trim()) ||
            Number(draft.workmanship) || Number(draft.discount));
        if (!hasContent) return null;
        try {
            localStorage.setItem(this.invoiceDraftStorageKey(), JSON.stringify(draft));
            this.latestInvoiceDraft = draft;
            this.updateResumeDraftButton();
            if (navigator.onLine) {
                clearTimeout(this.invoiceDraftCloudSyncTimer);
                this.invoiceDraftCloudSyncTimer = setTimeout(() => {
                    this.syncInvoiceDraft(draft).catch(error => {
                        console.warn('Invoice draft cloud sync deferred:', error);
                    });
                }, 1400);
            }
            if (showMessage) this.showToast('Unfinished invoice saved. You can resume it later.', 'success');
            return draft;
        } catch (error) {
            this.showToast('This device could not store the draft. Check available storage.', 'error');
            return null;
        }
    }

    async syncInvoiceDraft(draft = this.latestInvoiceDraft) {
        if (!draft || !navigator.onLine) return false;
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) return false;
        const payload = { ...draft, synced_at: new Date().toISOString() };
        const { error } = await supabase.from('invoice_drafts').upsert({
            user_id: user.id,
            draft_key: 'active',
            payload,
            updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,draft_key' });
        if (error) throw error;
        this.latestInvoiceDraft = payload;
        return true;
    }

    async loadInvoiceDraft() {
        let localDraft = null;
        try {
            localDraft = JSON.parse(localStorage.getItem(this.invoiceDraftStorageKey()) || 'null');
        } catch (_) {}
        let remoteDraft = null;
        if (navigator.onLine) {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    const { data, error } = await supabase.from('invoice_drafts')
                        .select('payload,updated_at').eq('user_id', user.id)
                        .eq('draft_key', 'active').maybeSingle();
                    if (!error && data?.payload) remoteDraft = {
                        ...data.payload,
                        saved_at: data.payload.saved_at || data.updated_at
                    };
                }
            } catch (error) {
                console.warn('Could not fetch cloud invoice draft:', error);
            }
        }
        const localTime = Date.parse(localDraft?.saved_at || 0) || 0;
        const remoteTime = Date.parse(remoteDraft?.saved_at || 0) || 0;
        const draft = remoteTime > localTime ? remoteDraft : localDraft;
        if (draft) {
            this.latestInvoiceDraft = draft;
            try { localStorage.setItem(this.invoiceDraftStorageKey(), JSON.stringify(draft)); } catch (_) {}
            // A locally newer draft may have been saved just before the app closed.
            // Push it to the cloud after the next authenticated startup.
            if (navigator.onLine && draft === localDraft) {
                this.syncInvoiceDraft(draft).catch(error => console.warn('Pending local draft sync will retry:', error));
            }
        }
        this.updateResumeDraftButton();
        return draft;
    }

    updateResumeDraftButton() {
        const button = document.getElementById('resumeInvoiceDraftBtn');
        const draft = this.latestInvoiceDraft;
        if (!button) return;
        button.hidden = !draft;
        button.style.display = draft ? 'block' : 'none';
        if (draft) {
            const customer = draft.customer_name?.trim();
            button.textContent = customer ? `Resume unfinished invoice for ${customer}` : 'Resume unfinished invoice';
        }
    }

    async resumeInvoiceDraft() {
        const draft = await this.loadInvoiceDraft();
        if (!draft) {
            this.showToast('No unfinished invoice was found on this device or in your cloud drafts.', 'info');
            return;
        }
        this.resetInvoiceForm();
        const set = (id, val) => {
            const field = document.getElementById(id);
            if (field) field.value = val ?? '';
        };
        set('invoiceDate', draft.invoice_date);
        set('customerName', draft.customer_name);
        set('customerAddress', draft.customer_address);
        set('discount', draft.discount ?? 0);
        set('discountType', draft.discount_type || 'percentage');
        set('workmanship', draft.workmanship ?? 0);
        this.meterPreference = !!draft.meter_preference;
        set('msToggle', this.meterPreference ? 'yes' : 'no');
        this.toggleMeterSquare(this.meterPreference);
        const rows = document.getElementById('itemRows');
        if (rows) rows.replaceChildren();
        (draft.items || []).forEach(item => this.addItemRow(item));
        if (!draft.items?.length) this.addItemRow();
        this.editMode = draft.edit_mode || null;
        this.updateAmounts();
        window.hideModal('invoiceCreationChoice');
        window.showModal('invoiceFormSection');
        this.showToast('Your unfinished invoice has been restored.', 'success');
    }

    setupInvoiceDrafts() {
        const form = document.getElementById('invoiceForm');
        const rows = document.getElementById('itemRows');
        if (!form || form.dataset.draftsReady === 'true') return;
        form.dataset.draftsReady = 'true';
        let timer;
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(() => this.persistInvoiceDraft(false), 450);
        };
        form.addEventListener('input', schedule);
        form.addEventListener('change', schedule);
        rows?.addEventListener('input', schedule);
        rows?.addEventListener('change', schedule);
        window.addEventListener('online', async () => {
            this.isOffline = false;
            try {
                const draft = this.latestInvoiceDraft || JSON.parse(localStorage.getItem(this.invoiceDraftStorageKey()) || 'null');
                if (draft && await this.syncInvoiceDraft(draft)) {
                    this.showToast('Connection restored. Your unfinished invoice is synced.', 'success');
                }
            } catch (error) {
                console.warn('Invoice draft sync will retry:', error);
            }
        });
        window.addEventListener('offline', () => { this.isOffline = true; });
        window.addEventListener('pagehide', () => this.persistInvoiceDraft(false));
        this.loadInvoiceDraft().catch(error => console.warn('Draft restore check failed:', error));
        document.getElementById('resumeInvoiceDraftBtn')?.addEventListener('click', () => {
            this.resumeInvoiceDraft().catch(error => this.showToast(error.message || 'Could not resume the draft.', 'error'));
        });
        document.getElementById('saveInvoiceDraftBtn')?.addEventListener('click', () => this.persistInvoiceDraft(true));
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
            
            if (msToggle) {
                msToggle.value = this.meterPreference ? 'yes' : 'no';
                this.toggleMeterSquare(this.meterPreference);
            }
            
            if (msToggle) {
                msToggle.addEventListener('change', (e) => {
                    const enabled = e.target.value === 'yes';
                    this.saveMeterPreference(enabled);
                    this.toggleMeterSquare(enabled);
                });
            }
            
            if (addItemBtn) {
                addItemBtn.addEventListener('click', () => this.addItemRow());
            }
            
            if (form) {
                form.addEventListener('submit', (e) => this.saveInvoice(e));
            }
            this.setupInvoiceDrafts();
            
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
            
            const today = new Date().toISOString().split('T')[0];
            const dateInput = document.getElementById('invoiceDate');
            if (dateInput) dateInput.value = today;
            
            this.addItemRow();
            this.updateAmounts();
            
        } catch (error) {}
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
            
            const inputs = row.querySelectorAll('input');
            inputs.forEach(input => {
                input.addEventListener('input', () => this.updateAmounts());
                input.addEventListener('change', () => this.updateAmounts());
            });
            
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
        } catch (error) {}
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
                document.querySelectorAll('.meter').forEach(input => {
                    if (input) input.value = 1;
                });
            }
            
            this.updateAmounts();
        } catch (error) {}
    }
    
    updateAmounts() {
        try {
            const itemRows = document.getElementById('itemRows');
            if (!itemRows) return;
            
            let subtotal = 0;
            let totalMeter = 0;
            const useMeter = this.meterPreference;
            let hasInvalidMeter = false;
            
            // Check if user has furniture setting
            const userHasFurniture = this.activeUser?.furniture === true ||
                this.currentUser?.furniture === true;
            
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
                    if (meter <= 0) {
                        hasInvalidMeter = true;
                        if (meterInput) {
                            meterInput.style.borderColor = 'red';
                        }
                    } else if (meterInput) {
                        meterInput.style.borderColor = '';
                        totalMeter += meter;
                    }
                    
                    // MODIFIED: Only multiply by meter if user doesn't have furniture
                    if (userHasFurniture) {
                        amount = qty * price; // Don't multiply by meter for furniture users
                    } else {
                        amount = qty * price * meter; // Multiply by meter for non-furniture users
                    }
                } else {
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
            
            const workmanshipInput = document.getElementById('workmanship');
            const discountInput = document.getElementById('discount');
            const discountTypeSelect = document.getElementById('discountType');
            
            const workmanship = workmanshipInput ? Math.max(0, parseFloat(workmanshipInput.value) || 0) : 0;
            const discountValue = discountInput ? Math.max(0, parseFloat(discountInput.value) || 0) : 0;
            const discountType = discountTypeSelect ? discountTypeSelect.value : 'percentage';
            
            const totalBeforeDiscount = subtotal + workmanship;
            
            let discountAmount = 0;
            if (discountType === 'percentage') {
                discountAmount = totalBeforeDiscount * (Math.min(discountValue, 100) / 100);
            } else {
                discountAmount = Math.min(discountValue, totalBeforeDiscount);
            }
            
            const finalTotal = Math.max(0, totalBeforeDiscount - discountAmount);
            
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
            
            const meterTotalRow = document.getElementById('meterTotalRow');
            const meterDisplay = document.getElementById('totalMeterDisplay');
            
            if (useMeter && meterTotalRow && meterDisplay) {
                meterTotalRow.style.display = '';
                meterDisplay.textContent = totalMeter.toFixed(2);
            } else if (meterTotalRow) {
                meterTotalRow.style.display = 'none';
            }
            
            const warningBanner = document.getElementById('meterWarning');
            if (warningBanner) {
                warningBanner.style.display = hasInvalidMeter ? 'block' : 'none';
            }
            
            this.currentSubtotal = subtotal;
            this.currentWorkmanship = workmanship;
            this.currentDiscount = discountValue;
            this.currentDiscountAmount = discountAmount;
            this.currentTotalBeforeDiscount = totalBeforeDiscount;
            this.currentTotal = finalTotal;
            this.currentTotalMeter = totalMeter;
            this.currentDiscountType = discountType;
            
        } catch (error) {
            this.showToast('Error calculating invoice totals. Please check your inputs.', 'error');
        }
    }
    
    async saveInvoice(e) {
        if (this.isAdminPreview) { e?.preventDefault?.(); this.showToast('Read-only admin preview: invoices cannot be changed.', 'warning'); return; }
        if (!e) return;
        
        e.preventDefault();
        if (this.invoiceSaveInProgress) return;
        this.invoiceSaveInProgress = true;
        const submitButton = document.querySelector('#invoiceForm button[type="submit"], #invoiceFormSection button[type="submit"]');
        const originalSubmitText = submitButton?.textContent || 'Save Invoice';
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = 'Saving...';
        }
        
        if (this.isOffline || !navigator.onLine) {
            try {
                this.persistInvoiceDraft(true);
            } catch (draftError) {
                console.error('Could not save offline invoice draft:', draftError);
                this.showToast(draftError.message || 'Could not save the invoice draft.', 'error');
            } finally {
                this.invoiceSaveInProgress = false;
                if (submitButton) { submitButton.disabled = false; submitButton.textContent = originalSubmitText; }
            }
            return;
        }
        
        try {
            // Re-check the real Auth session immediately before private invoice writes.
            const { data: { user: sessionUser }, error: sessionError } = await supabase.auth.getUser();
            if (sessionError || !sessionUser || sessionUser.id !== this.currentUser?.auth_user_id) {
                this.showToast('Your secure session has expired. Please sign in again.', 'error');
                setTimeout(() => { window.location.href = './login.html'; }, 900);
                return;
            }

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
                const { error } = await supabase
                    .from('invoices')
                    .update(invoiceData)
                    .eq('id', this.editMode);
                
                if (error) throw error;
                invoiceId = this.editMode;
                
                await supabase.from('invoice_items').delete().eq('invoice_id', invoiceId);
            } else {
                const { data, error } = await supabase
                    .from('invoices')
                    .insert([invoiceData])
                    .select()
                    .single();
                
                if (error) throw error;
                invoiceId = data.id;
            }
            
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
            try {
                localStorage.removeItem(this.invoiceDraftStorageKey());
                const { data: { user: draftOwner } } = await supabase.auth.getUser();
                if (draftOwner) await supabase.from('invoice_drafts').delete()
                    .eq('user_id', draftOwner.id).eq('draft_key', 'active');
                this.latestInvoiceDraft = null;
                this.updateResumeDraftButton();
            } catch (draftCleanupError) {
                console.warn('Saved invoice, but draft cleanup will retry later:', draftCleanupError);
            }
            window.hideModal('invoiceFormSection');
            this.editMode = null;
            
            await Promise.all([
                this.loadStats(),
                this.renderInvoices()
            ]);
            
            // Don't auto-select the first invoice
            if (invoiceId && this.invoices.length > 0) {
                // Don't auto-select, just update the list
                // User will need to click to select an invoice
            }
            
        } catch (error) {
            console.error('Invoice save failed:', error);
            const detail = error?.message || error?.details || error?.hint || 'Unknown database error';
            this.showToast('Invoice could not be saved: ' + detail, 'error');
        } finally {
            this.invoiceSaveInProgress = false;
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = originalSubmitText;
            }
        }
    }
    
    collectInvoiceItems() {
        try {
            const itemRows = document.getElementById('itemRows');
            if (!itemRows) return [];
            
            const useMeter = this.meterPreference;
            const userHasFurniture = this.activeUser?.furniture === true ||
                this.currentUser?.furniture === true;
            
            return Array.from(itemRows.children)
                .filter(row => {
                    const itemInput = row.querySelector('.item');
                    return itemInput && itemInput.value.trim();
                })
                .map(row => {
                    const qty = parseFloat(row.querySelector('.qty')?.value) || 0;
                    const price = parseFloat(row.querySelector('.price')?.value) || 0;
                    const meter = useMeter ? (parseFloat(row.querySelector('.meter')?.value) || 0) : 1;
                    // Keep saved item amounts consistent with updateAmounts() and the
                    // independent invoice checker for furniture accounts.
                    const amount = qty * price * (useMeter && !userHasFurniture ? meter : 1);
                    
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
            return [];
        }
    }
    
    setupEditors() {
        try {
            if (typeof Quill === 'undefined') {
                return;
            }
            
            this.setupQuillEditor('letterheadInput', '#saveLetterheadBtn', async (content) => {
                const sanitizedContent = this.sanitizeHTML(content);
                const { error } = await supabase
                    .from('users')
                    .update({ letterhead: sanitizedContent })
                    .eq('id', this.uid);
                
                if (error) throw error;
                this.showToast('Letterhead saved successfully!', 'success');
            });
            
            this.setupQuillEditor('termsEditor', '#saveTermsBtn', async (content) => {
                const sanitizedContent = this.sanitizeHTML(content);
                const { error } = await supabase
                    .from('users')
                    .update({ terms: sanitizedContent })
                    .eq('id', this.uid);
                
                if (error) throw error;
                this.showToast('Terms & Conditions saved!', 'success');
            });
            
        } catch (error) {}
    }
    
    setupQuillEditor(elementId, saveButtonId, saveCallback) {
        try {
            const editorElement = document.getElementById(elementId);
            if (!editorElement) return;
            
            const quill = new Quill(editorElement, {
                theme: 'snow',
                placeholder: elementId === 'letterheadInput' ?
                    'Enter your business details, contact information, and services offered...' : 'Enter your terms and conditions...',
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
                        this.showToast('Failed to save', 'error');
                    }
                });
            }
        } catch (error) {}
    }
    
    sanitizeHTML(html) {
        try {
            const div = document.createElement('div');
            div.innerHTML = html;
            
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
            return html;
        }
    }
    
    setupStatsUI() {
        try {
            document.querySelectorAll('.stat-card').forEach(card => {
                if (card) card.classList.add('loading');
            });
        } catch (error) {}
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
            this.setupModalEventListeners();
            
        } catch (error) {}
    }
    
    setupModalEventListeners() {
        try {
            // Invoice creation entry points are owned by attachInvoiceImport().
            // Keeping a second listener here caused the choice modal to race its own
            // open/close lifecycle during asynchronous dashboard initialization.
            
            this.setupButtonListener('showcaseBtn', () => {
                window.location.href = `./showcase.html?uid=${this.uid}`;
            });
            
            this.setupButtonListener('hshowcaseBtn', () => {
                window.location.href = `./showcase.html?uid=${this.uid}`;
            });
            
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
            
            this.setupButtonListener('toggleTermsEditorBtn', () => {
                this.openTermsEditor();
            });
            
            this.setupButtonListener('htoggleTermsEditorBtn', () => {
                this.openTermsEditor();
            });
            
            document.querySelectorAll('.cancel-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const modal = e.target.closest('.modal');
                    if (modal) {
                        window.hideModal(modal.id);
                    }
                });
            });
            
        } catch (error) {}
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
            const toggleViewBtn = document.getElementById('toggleView');
            const viewAllBtn = document.getElementById('viewAll');
            
            if (toggleViewBtn) {
                toggleViewBtn.addEventListener('click', () => {
                    const conversations = document.getElementById('conversations');
                    if (conversations) {
                        const isGridView = conversations.classList.contains('grid-view');
                        
                        if (isGridView) {
                            conversations.classList.remove('grid-view');
                            conversations.classList.add('list-view');
                            this.userSettings.invoicesView = 'list';
                        } else {
                            conversations.classList.remove('list-view');
                            conversations.classList.add('grid-view');
                            this.userSettings.invoicesView = 'grid';
                        }
                        
                        // Update toggle button icon
                        const icon = toggleViewBtn.querySelector('svg use');
                        if (icon) {
                            icon.setAttribute('href', isGridView ? '#list-icon' : '#grid-icon');
                        }
                        toggleViewBtn.title = isGridView ? 'Switch to grid view' : 'Switch to list view';
                        
                        this.saveUserSettings();
                        this.showToast(`Switched to ${isGridView ? 'list' : 'grid'} view`, 'info');
                    }
                });
            }
            
            if (viewAllBtn) {
                viewAllBtn.addEventListener('click', () => {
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
        } catch (error) {}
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
                
                const logoInput = document.getElementById('editLogoInput');
                if (logoInput) logoInput.value = '';
                
                if (usernameSuggestions) usernameSuggestions.innerHTML = '';
                
                this.selectedUsername = null;
                
                window.showModal('editProfileSection');
            };
            
            if (editProfileBtn) editProfileBtn.addEventListener('click', showEditor);
            if (heditProfileBtn) heditProfileBtn.addEventListener('click', showEditor);
            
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
        } catch (error) {}
    }
    
    async generateUsernameSuggestions(fullName) {
        try {
            const parts = fullName.toLowerCase().split(/\s+/).filter(p => p.length > 2);
            if (parts.length === 0) return [];
            
            const candidates = [];
            
            if (parts.length >= 2) {
                candidates.push(`${parts[0]}_${parts[1]}`);
                candidates.push(`${parts[0]}${parts[1]}`);
            }
            
            if (parts.length >= 3) {
                candidates.push(`${parts[0]}_${parts[2]}`);
            }
            
            candidates.push(`${parts[0]}${Math.floor(100 + Math.random() * 900)}`);
            candidates.push(`${parts[0]}_${Math.floor(100 + Math.random() * 900)}`);
            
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
                    
                    container.querySelectorAll('.username-suggestion').forEach(b => {
                        b.classList.remove('selected');
                    });
                    e.target.classList.add('selected');
                });
            });
        } catch (error) {}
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
            
            const logoInput = document.getElementById('editLogoInput');
            if (logoInput?.files?.length > 0) {
                const logoUrl = await this.uploadLogo(logoInput.files[0]);
                updates.logo_url = logoUrl;
            }
            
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
            
            setTimeout(() => window.location.reload(), 1000);
            
        } catch (error) {
            this.showToast('Failed to update profile', 'error');
        }
    }
    
    async uploadLogo(file) {
        try {
            if (!file.type.startsWith('image/')) {
                throw new Error('Please upload an image file');
            }
            
            if (file.size > 5 * 1024 * 1024) {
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
                        
                        if (this.activeUser) {
                            this.activeUser = { ...this.activeUser, ...colors };
                            localStorage.setItem('activeUser', JSON.stringify(this.activeUser));
                        }
                        
                        setTimeout(() => window.location.reload(), 1000);
                        
                    } catch (error) {
                        this.showToast('Failed to save colors', 'error');
                    }
                });
            }
            
            if (cancelColorsBtn) {
                cancelColorsBtn.addEventListener('click', () => {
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
        } catch (error) {}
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
        } catch (error) {}
    }
    
    async renderInvoices() {
        const conversationsList = document.getElementById('conversations');
        if (!conversationsList) {
            return;
        }
        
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
                .order('created_at', { ascending: false });
            
            if (error) {
                throw error;
            }
            
            this.invoices = invoices || [];
            
            // Apply the saved view preference
            conversationsList.classList.remove('grid-view', 'list-view');
            conversationsList.classList.add(this.userSettings.invoicesView === 'grid' ? 'grid-view' : 'list-view');
            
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
                </div>
            `;
                
                const createBtn = document.getElementById('createFirstInvoice');
                if (createBtn) {
                    createBtn.addEventListener('click', () => {
                        window.showModal('invoiceCreationChoice');
                    });
                }
                
                return;
            }
            
            conversationsList.innerHTML = '';
            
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
            
            this.setupInvoiceSearch();
            
            // Don't auto-select the first invoice anymore
            // Just leave the preview empty until user selects one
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
            
        } catch (error) {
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
            
            const addressPreview = invoice.customer_address ?
                (invoice.customer_address.length > 30 ?
                    invoice.customer_address.substring(0, 30) + '...' :
                    invoice.customer_address) :
                'No address';
            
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
            
            div.addEventListener('click', (e) => {
                if (e.target.closest('.conversation-actions')) return;
                this.selectInvoice(invoice);
            });
            
            const editBtn = div.querySelector('.edit-invoice-btn');
            if (editBtn) {
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.loadInvoiceForEdit(invoice);
                });
            }
            
            const shareBtn = div.querySelector('.share-invoice-btn');
            if (shareBtn) {
                shareBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.shareInvoice(invoice.id);
                });
            }
            
            const deleteBtn = div.querySelector('.delete-invoice-btn');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.deleteInvoice(invoice.id);
                });
            }
            
            return div;
        } catch (error) {
            return null;
        }
    }
    
    getAvatarColor(name) {
        try {
            const colors = [
                '#0086ca',
                '#10b981',
                '#f59e0b',
                '#ef4444',
                '#8b5cf6',
                '#ec4899',
                '#06b6d4',
                '#84cc16',
            ];
            
            let hash = 0;
            for (let i = 0; i < name.length; i++) {
                hash = name.charCodeAt(i) + ((hash << 5) - hash);
            }
            
            return colors[Math.abs(hash) % colors.length];
        } catch (error) {
            return '#0086ca';
        }
    }
    
    async selectInvoice(invoice) {
        try {
            document.querySelectorAll('.conversation-item').forEach(item => {
                item.classList.remove('active');
            });
            
            const selectedItem = document.querySelector(`[data-invoice-id="${invoice.id}"]`);
            if (selectedItem) {
                selectedItem.classList.add('active');
            }
            
            this.selectedInvoice = invoice;
            
            if (!invoice.items || invoice.items.length === 0) {
                const { data: items } = await supabase
                    .from('invoice_items')
                    .select('*')
                    .eq('invoice_id', invoice.id);
                invoice.items = items || [];
            }
            
            this.updateInvoicePreview(invoice);
        } catch (error) {}
    }
    
    updateInvoicePreview(invoice) {
        try {
            const previewAvatar = document.getElementById('previewAvatar');
            const previewCustomerName = document.getElementById('previewCustomerName');
            const previewInvoiceDate = document.getElementById('previewInvoiceDate');
            const previewContent = document.getElementById('previewContent');
            const mobilePreviewContent = document.getElementById('mobilePreviewContent');
            const previewFooter = document.getElementById('previewFooter');
            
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
            
            const previewHTML = this.generateInvoicePreviewHTML(invoice);
            
            if (previewContent) {
                previewContent.innerHTML = previewHTML;
            }
            
            if (mobilePreviewContent) {
                mobilePreviewContent.innerHTML = previewHTML;
            }
            
            if (previewFooter) {
                previewFooter.style.display = 'flex';
            }
            
            this.setupPreviewActions(invoice);
            
            if (window.innerWidth < 768) {
                if (typeof window.showMobilePreview === 'function') {
                    window.showMobilePreview();
                }
            }
        } catch (error) {}
    }
    
    generateInvoicePreviewHTML(invoice) {
        try {
            const showMeter = invoice.show_meter_square;
            const totalMeter = invoice.total_meter || 0;
            const logoUrl = this.currentUser?.logo_url || 'assets/vsbil-logo.svg';
            const userFullName = this.currentUser?.full_name || this.currentUser?.username || 'Vsbil';
            
            let discountText = '';
            if (invoice.discount > 0) {
                if (invoice.discount_type === 'percentage') {
                    discountText = `Discount (${invoice.discount}%):`;
                } else {
                    discountText = 'Discount:';
                }
            }
            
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
                            Address: ${invoice.customer_address ? `<p style="margin: 0.25rem 0;">${this.escapeHtml(invoice.customer_address)}</p>` : '<p style="margin: 0.25rem 0; color: var(--text-light);">No address provided</p>'}
                        </div>
                    </div>
                </div>
                
                <div class="preview-table-section" style="margin-bottom: 2rem;">
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: var(--primary-color);">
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
                                    <span>${discountText}</span>
                                    <span>- GHS ${(invoice.discount || 0).toFixed(2)}</span>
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
            return '<div class="error-preview">Error loading invoice preview</div>';
        }
    }
    
    setupPreviewActions(invoice) {
        try {
            const editPreviewBtn = document.getElementById('editPreview');
            const duplicatePreviewBtn = document.getElementById('duplicatePreview');
            const sharePreviewBtn = document.getElementById('sharePreview') || document.getElementById('shareInvoiceBtn');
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
        } catch (error) {}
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
        } catch (error) {}
    }
    
    async duplicateInvoice(invoice) {
        try {
            if (!confirm('Duplicate this invoice?')) return;
            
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
            
            const { data: createdInvoice, error } = await supabase
                .from('invoices')
                .insert([newInvoice])
                .select()
                .single();
            
            if (error) throw error;
            const invoiceId = createdInvoice.id;
            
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
            
            await this.renderInvoices();
            if (createdInvoice) {
                await this.selectInvoice(createdInvoice);
            }
            
        } catch (error) {
            this.showToast('Failed to duplicate invoice', 'error');
        }
    }
    
    async loadInvoiceForEdit(invoice) {
        try {
            this.editMode = invoice.id;
            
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
            
            const title = document.getElementById('invoiceFormTitle');
            if (title) title.textContent = 'Edit Invoice';
            
            const itemRows = document.getElementById('itemRows');
            if (itemRows) {
                itemRows.innerHTML = '';
                
                if (invoice.items && invoice.items.length > 0) {
                    invoice.items.forEach(item => this.addItemRow(item));
                } else {
                    this.addItemRow();
                }
            }
            
            this.updateAmounts();
            
            window.showModal('invoiceFormSection');
        } catch (error) {}
    }
    
    async deleteInvoice(invoiceId) {
        try {
            if (!confirm('Are you sure you want to delete this invoice? This action cannot be undone.')) return;
            
            const { error: itemsError } = await supabase.from('invoice_items').delete().eq('invoice_id', invoiceId);
            if (itemsError) throw itemsError;
            
            const { error: invoiceError } = await supabase.from('invoices').delete().eq('id', invoiceId);
            if (invoiceError) throw invoiceError;
            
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
            
            await Promise.all([
                this.loadStats(),
                this.renderInvoices()
            ]);
            
            this.showToast('Invoice deleted successfully', 'success');
            
        } catch (error) {
            this.showToast('Failed to delete invoice', 'error');
        }
    }
    
    shareInvoice(invoiceId) {
        try {
            const shareUrl = `./shared-invoice.html?id=${invoiceId}&uid=${this.uid}`;
            window.location.href = shareUrl;
            
        } catch (error) {
            this.showToast('Failed to share invoice', 'error');
        }
    }
    
    copyToClipboard(text) {
        try {
            navigator.clipboard.writeText(text)
                .then(() => this.showToast('Link copied to clipboard', 'success'))
                .catch(() => {
                    const textArea = document.createElement('textarea');
                    textArea.value = text;
                    document.body.appendChild(textArea);
                    textArea.select();
                    document.execCommand('copy');
                    document.body.removeChild(textArea);
                    this.showToast('Link copied to clipboard', 'success');
                });
        } catch (error) {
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
                        padding: 2px; 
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
            this.showToast('Failed to print invoice', 'error');
        }
    }
    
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
                throw error;
            }
            
            this.showcaseItems = items || [];
            this.renderShowcaseCarousel();
            this.updateShowcaseStats();
            
        } catch (error) {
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
            
            const manageBtn = document.getElementById('manageShowcaseBtn');
            if (manageBtn) {
                manageBtn.addEventListener('click', () => {
                    this.openManageShowcaseModal();
                });
            }
            
            const viewPortfolioBtn = document.getElementById('viewPortfolioBtn');
            if (viewPortfolioBtn) {
                viewPortfolioBtn.addEventListener('click', () => {
                    window.open(`./showcase-client.html?uid=${this.uid}`, '_blank');
                });
            }
            
            [document.getElementById('sharePortfolioBtn'), document.getElementById('hsharePortfolioBtn')]
                .filter(Boolean)
                .forEach(button => button.addEventListener('click', () => this.openSharePortfolioModal()));
            
            const saveBtn = document.getElementById('saveShowcaseBtn');
            if (saveBtn) {
                saveBtn.addEventListener('click', () => {
                    this.saveShowcaseItem();
                });
            }
            
        } catch (error) {}
    }
    
    setupShowcaseModal() {
        try {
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
                        <div class="modal-footer">
                            <button class="btn-secondary" onclick="hideModal('showcaseUploadModal')">Cancel</button>
                            <button id="saveShowcaseBtn" class="btn-primary">Upload to Portfolio</button>
                        </div>
                    </div>
                </div>
            `;
                document.body.insertAdjacentHTML('beforeend', modalHTML);
            }
            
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
            
        } catch (error) {}
    }
    
    setupShowcaseEditListeners() {
        try {
            document.addEventListener('click', (e) => {
                if (e.target.closest('.manage-btn.edit')) {
                    const itemId = e.target.closest('.manage-showcase-item').dataset.id;
                    this.editShowcaseItem(itemId);
                }
            });
            
            const updateBtn = document.getElementById('updateShowcaseBtn');
            if (updateBtn) {
                updateBtn.addEventListener('click', () => {
                    this.updateShowcaseItem();
                });
            }
            
            const editProfileDataBtn = document.getElementById('editProfileDataBtn');
            if (!editProfileDataBtn) {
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
            
            document.addEventListener('click', (e) => {
                if (e.target.id === 'editProfileDataBtn' || e.target.closest('#editProfileDataBtn')) {
                    this.openEditProfileDataModal();
                }
            });
            
            const updateProfileDataBtn = document.getElementById('updateProfileDataBtn');
            if (updateProfileDataBtn) {
                updateProfileDataBtn.addEventListener('click', () => {
                    this.updateProfileData();
                });
            }
            
            const manageAchievementsBtn = document.getElementById('manageAchievementsBtn');
            if (manageAchievementsBtn) {
                manageAchievementsBtn.addEventListener('click', () => {
                    this.openAchievementsModal();
                });
            }
            
            const manageLocationsBtn = document.getElementById('manageLocationsBtn');
            if (manageLocationsBtn) {
                manageLocationsBtn.addEventListener('click', () => {
                    this.openOfficeLocationsModal();
                });
            }

            const addAchievementBtn = document.getElementById('addAchievementBtn');
            addAchievementBtn?.addEventListener('click', () => {
                const form = document.getElementById('achievementCreateForm');
                form?.reset();
                const date = document.getElementById('newAchievementDate');
                if (date) date.value = new Date().toISOString().slice(0, 10);
                window.showModal('achievementCreateModal');
            });
            document.getElementById('achievementCreateForm')?.addEventListener('submit', event => {
                event.preventDefault();
                this.saveAchievement();
            });

            const addLocationBtn = document.getElementById('addLocationBtn');
            addLocationBtn?.addEventListener('click', () => {
                document.getElementById('locationCreateForm')?.reset();
                window.showModal('locationCreateModal');
            });
            document.getElementById('locationCreateForm')?.addEventListener('submit', event => {
                event.preventDefault();
                this.saveOfficeLocation();
            });
        } catch (error) {}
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
        
        const originalText = saveBtn.textContent;
        saveBtn.disabled = true;
        saveBtn.innerHTML = `
        <span class="spinner" style="width: 16px; height: 16px; margin-right: 8px;"></span>
        Uploading...
    `;
        
        try {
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
                throw new Error(`Upload failed: ${uploadError.message}`);
            }
            
            const { data: urlData } = supabase.storage
                .from('media')
                .getPublicUrl(filePath);
            
            if (!urlData?.publicUrl) {
                throw new Error('Failed to get public URL');
            }
            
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
                throw new Error(`Database error: ${dbError.message}`);
            }
            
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
            
            window.hideModal('showcaseUploadModal');
            mediaInput.value = '';
            document.getElementById('showcaseCaption').value = '';
            document.getElementById('showcaseRole').value = '';
            document.getElementById('showcaseTech').value = '';
            document.getElementById('showcaseResults').value = '';
            document.getElementById('showcasePreview').innerHTML = '';
            
            await this.loadShowcaseItems();
            await this.loadStats();
            
            this.showToast('Successfully added to portfolio!', 'success');
            
        } catch (error) {
            this.showToast(`Upload failed: ${error.message}`, 'error');
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = originalText;
        }
    }
    
    async openManageShowcaseModal() {
        try {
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
            this.showToast('Failed to load portfolio items', 'error');
        }
    }
    
    async editShowcaseItem(itemId) {
        try {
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
            
            document.getElementById('editShowcaseId').value = itemId;
            document.getElementById('editShowcaseCaption').value = item.caption || '';
            
            const preview = document.getElementById('editShowcasePreview');
            if (item.media_type === 'image') {
                preview.innerHTML = `<img src="${item.media_url}" alt="Preview" style="max-width: 100%; max-height: 200px; object-fit: contain;">`;
            } else {
                preview.innerHTML = `<video src="${item.media_url}" controls style="max-width: 100%; max-height: 200px;"></video>`;
            }
            
            const details = item.showcase_item_details?.[0] || {};
            document.getElementById('editShowcaseRole').value = details.role || '';
            document.getElementById('editShowcaseTech').value = details.technologies || '';
            document.getElementById('editShowcaseResults').value = details.results || '';
            
            window.showModal('editShowcaseModal');
            
        } catch (error) {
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
            
            const { error: itemError } = await supabase
                .from('showcase_items')
                .update({
                    caption: caption || null,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
            
            if (itemError) throw itemError;
            
            const { data: existingDetails, error: detailsCheckError } = await supabase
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
            
            window.hideModal('editShowcaseModal');
            
            await this.openManageShowcaseModal();
            
            this.showToast('Portfolio item updated successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to update portfolio item', 'error');
        }
    }
    
    async deleteShowcaseItem(itemId) {
        try {
            if (!confirm('Are you sure you want to delete this portfolio item? This action cannot be undone.')) {
                return;
            }
            
            const { error } = await supabase
                .from('showcase_items')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
            
            if (error) throw error;
            
            this.showToast('Portfolio item deleted successfully', 'success');
            
            await this.openManageShowcaseModal();
            await this.loadShowcaseItems();
            await this.loadStats();
            
        } catch (error) {
            this.showToast('Failed to delete portfolio item', 'error');
        }
    }
    
    async openEditProfileDataModal() {
        try {
            const { data: profileData, error } = await supabase
                .from('showcase_data')
                .select('*')
                .eq('user_id', this.uid)
                .single();
            
            if (error && error.code !== 'PGRST116') {}
            
            document.getElementById('editProfileBio').value = profileData?.bio || this.currentUser?.bio || '';
            document.getElementById('editProfileTitle').value = profileData?.title || this.currentUser?.title || '';
            
            let skills = [];
            if (profileData?.skills) {
                try {
                    skills = typeof profileData.skills === 'string' ?
                        JSON.parse(profileData.skills) :
                        profileData.skills;
                } catch (e) {
                    skills = Array.isArray(profileData.skills) ? profileData.skills : [];
                }
            } else if (this.currentUser?.skills) {
                try {
                    skills = typeof this.currentUser.skills === 'string' ?
                        JSON.parse(this.currentUser.skills) :
                        this.currentUser.skills;
                } catch (e) {
                    skills = [];
                }
            }
            
            document.getElementById('editProfileSkills').value = skills.join(', ');
            document.getElementById('editProfileExperience').value = profileData?.experience_years || this.currentUser?.experience_years || 0;
            document.getElementById('editProfileClients').value = profileData?.client_count || this.currentUser?.client_count || 0;
            
            window.showModal('editProfileDataModal');
            
        } catch (error) {
            this.showToast('Failed to load profile data', 'error');
        }
    }
    
    async updateProfileData() {
        try {
            const bio = document.getElementById('editProfileBio').value.trim();
            const title = document.getElementById('editProfileTitle').value.trim();
            const skillsText = document.getElementById('editProfileSkills').value.trim();
            const experience = Math.max(0, Math.min(50, parseInt(document.getElementById('editProfileExperience').value, 10) || 0));
            const clientCount = Math.max(0, parseInt(document.getElementById('editProfileClients').value, 10) || 0);
            const experienceStartDate = new Date();
            experienceStartDate.setFullYear(experienceStartDate.getFullYear() - experience);
            experienceStartDate.setHours(12, 0, 0, 0);
            const experience_start_date = experienceStartDate.toISOString();
            
            const skills = skillsText.split(',').map(skill => skill.trim()).filter(skill => skill.length > 0);
            
            const { data: existingData, error: checkError } = await supabase
                .from('showcase_data')
                .select('id')
                .eq('user_id', this.uid)
                .single();
            
            if (checkError && checkError.code !== 'PGRST116') {}
            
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
                const { error } = await supabase
                    .from('showcase_data')
                    .update(profileData)
                    .eq('id', existingData.id);
                
                if (error) throw error;
            } else {
                const { error } = await supabase
                    .from('showcase_data')
                    .insert([profileData]);
                
                if (error) throw error;
            }
            
            const { error: userError } = await supabase
                .from('users')
                .update({
                    bio: bio || null,
                    title: title || null,
                    skills: skills.length > 0 ? JSON.stringify(skills) : null,
                    experience_years: experience,
                    experience_start_date,
                    client_count: clientCount
                })
                .eq('id', this.uid);
            
            if (userError) throw userError;
            
            window.hideModal('editProfileDataModal');
            
            await this.loadUserProfile();
            
            this.showToast('Profile data updated successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to update profile data', 'error');
        }
    }
    
    async saveAchievement() {
        const title = document.getElementById('newAchievementTitle')?.value.trim() || '';
        const description = document.getElementById('newAchievementDescription')?.value.trim() || '';
        const type = document.getElementById('newAchievementType')?.value || 'achievement';
        const achievementDate = document.getElementById('newAchievementDate')?.value || '';
        if (!title || !achievementDate) {
            this.showToast('Enter an achievement title and date.', 'warning');
            return;
        }
        const saveButton = document.getElementById('saveAchievementBtn');
        if (saveButton) saveButton.disabled = true;
        try {
            const { error } = await supabase.from('user_achievements').insert({
                user_id: this.uid,
                title,
                description: description || null,
                type,
                achievement_date: achievementDate,
                is_active: true
            });
            if (error) throw error;
            window.hideModal('achievementCreateModal');
            this.showToast('Achievement added successfully.', 'success');
            await this.openAchievementsModal();
        } catch (error) {
            console.error('Could not save achievement:', error);
            this.showToast(error.message || 'Could not save this achievement.', 'error');
        } finally {
            if (saveButton) saveButton.disabled = false;
        }
    }

    async saveOfficeLocation() {
        const address = document.getElementById('newLocationAddress')?.value.trim() || '';
        if (!address) {
            this.showToast('Enter the office address.', 'warning');
            return;
        }
        const saveButton = document.getElementById('saveLocationBtn');
        if (saveButton) saveButton.disabled = true;
        try {
            const { error } = await supabase.from('user_locations').insert({
                user_id: this.uid,
                name: document.getElementById('newLocationName')?.value.trim() || 'Office',
                address,
                phone: document.getElementById('newLocationPhone')?.value.trim() || null,
                email: document.getElementById('newLocationEmail')?.value.trim() || null,
                hours: document.getElementById('newLocationHours')?.value.trim() || null,
                is_active: true,
                is_primary: false
            });
            if (error) throw error;
            window.hideModal('locationCreateModal');
            this.showToast('Office location added successfully.', 'success');
            await this.openOfficeLocationsModal();
        } catch (error) {
            console.error('Could not save office location:', error);
            this.showToast(error.message || 'Could not save this office location.', 'error');
        } finally {
            if (saveButton) saveButton.disabled = false;
        }
    }

    async openAchievementsModal() {
        try {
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
            this.showToast('Failed to load office locations', 'error');
        }
    }
    
    async openSharePortfolioModal() {
        try {
            const portfolioUrl = `${window.location.origin}/showcase-client.html?uid=${this.uid}`;
            const message = `Check out my portfolio on Vsbil: ${portfolioUrl}`;
            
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
                    .then(reg => {})
                    .catch(err => {});
            }
            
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
                                if (choice.outcome === 'accepted') {}
                                deferredPrompt = null;
                                installBtn.style.display = 'none';
                            });
                        }
                    });
                }
            });
        } catch (error) {}
    }
    
    restrictBannedUser() {
        try {
            const banner = document.createElement('div');
            banner.className = 'banned-banner';
            banner.innerHTML = `
            <div class="banned-content">
                <span>🚫 This account has been restricted.</span>
                <a href="./request-ban-lift.html" class="ban-lift-link">Request ban lift</a>
            </div>
        `;
            document.body.insertBefore(banner, document.body.firstChild);
            
            document.querySelectorAll('button[class*="btn-"], a[class*="btn-"]').forEach(el => {
                if (el && !el.classList.contains('ban-lift-link')) {
                    el.style.pointerEvents = 'none';
                    el.style.opacity = '0.5';
                }
            });
            
        } catch (error) {}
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
            document.body.innerHTML = `
            <div style="padding: 2rem; text-align: center;">
                <h2>Error</h2>
                <p>An unexpected error occurred. Please refresh the page.</p>
            </div>
        `;
        }
    }
    
    async exportProfileData() {
        try {
            const profileData = {
                user: this.currentUser,
                profile: this.userProfile,
                stats: this.stats,
                achievements: this.achievements,
                locations: this.officeLocations,
                showcase: this.showcaseItems,
                exportDate: new Date().toISOString()
            };
            
            const dataStr = JSON.stringify(profileData, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `profile-data-${this.currentUser.username}-${Date.now()}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            URL.revokeObjectURL(url);
            
            this.showToast('Profile data exported successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to export profile data', 'error');
        }
    }
    
    async exportAllData() {
        try {
            const { data: invoices, error: invoiceError } = await supabase
                .from('invoices')
                .select(`
                *,
                invoice_items(*)
            `)
                .eq('user_id', this.uid);
            
            if (invoiceError) throw invoiceError;
            
            const { data: showcaseItems, error: showcaseError } = await supabase
                .from('showcase_items')
                .select(`
                *,
                showcase_item_details(*)
            `)
                .eq('user_id', this.uid);
            
            if (showcaseError) throw showcaseError;
            
            const allData = {
                user: this.currentUser,
                profile: this.userProfile,
                settings: this.userSettings,
                stats: this.stats,
                achievements: this.achievements,
                locations: this.officeLocations,
                invoices: invoices || [],
                showcaseItems: showcaseItems || [],
                exportDate: new Date().toISOString(),
                exportVersion: '1.0'
            };
            
            const dataStr = JSON.stringify(allData, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `vsbil-backup-${this.currentUser.username}-${Date.now()}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            URL.revokeObjectURL(url);
            
            this.showToast('All data exported successfully!', 'success');
            
        } catch (error) {
            this.showToast('Failed to export data', 'error');
        }
    }
    
    showDeleteAccountModal() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
        <div class="modal-content delete-account-modal">
            <div class="modal-header">
                <div class="modal-icon danger">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="12" y1="8" x2="12" y2="12"/>
                        <line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                </div>
                <h3>Delete Account</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="modal-body">
                <p><strong>⚠️ Warning: This action is permanent and cannot be undone.</strong></p>
                
                <p>Deleting your account will:</p>
                <ul class="delete-consequences">
                    <li>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M3 6h18"/>
                            <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                            <line x1="10" y1="11" x2="10" y2="17"/>
                            <line x1="14" y1="11" x2="14" y2="17"/>
                        </svg>
                        <span>Permanently delete all your invoices</span>
                    </li>
                    <li>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                            <circle cx="8.5" cy="8.5" r="1.5"/>
                            <polyline points="21 15 16 10 5 21"/>
                        </svg>
                        <span>Remove all portfolio items</span>
                    </li>
                    <li>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                            <circle cx="12" cy="9" r="3"/>
                        </svg>
                        <span>Delete all your locations and settings</span>
                    </li>
                    <li>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                            <polyline points="15 3 21 3 21 9"/>
                            <line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                        <span>Revoke access to shared invoices</span>
                    </li>
                </ul>
                
                <div class="delete-confirmation">
                    <label>
                        <input type="checkbox" id="confirmDelete">
                        <span>I understand that this action is irreversible</span>
                    </label>
                    <div class="form-group" style="margin-top: 1rem;">
                        <label for="deleteReason">Reason for leaving (optional)</label>
                        <textarea id="deleteReason" rows="3" placeholder="Help us improve by telling us why you're leaving..."></textarea>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="this.closest('.modal-overlay').remove()">
                    Cancel
                </button>
                <button class="btn-danger" id="confirmDeleteBtn" disabled onclick="app.deleteAccount()">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                    </svg>
                    Delete My Account
                </button>
            </div>
        </div>
    `;
        
        document.body.appendChild(modal);
        
        const confirmCheckbox = document.getElementById('confirmDelete');
        const deleteBtn = document.getElementById('confirmDeleteBtn');
        
        if (confirmCheckbox && deleteBtn) {
            confirmCheckbox.addEventListener('change', () => {
                deleteBtn.disabled = !confirmCheckbox.checked;
            });
        }
    }
    
    async deleteAccount() {
        try {
            const reason = document.getElementById('deleteReason')?.value || '';
            
            const { error: userError } = await supabase
                .from('users')
                .update({
                    is_deleted: true,
                    deleted_at: new Date().toISOString(),
                    delete_reason: reason || null
                })
                .eq('id', this.uid);
            
            if (userError) throw userError;
            
            try {
                const { authService } = await import('./auth-service.js');
                await authService.logout();
            } catch (authError) {}
            
            localStorage.clear();
            sessionStorage.clear();
            
            document.body.innerHTML = `
            <div class="account-deleted">
                <div class="deleted-icon">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="M8 12l3 3 5-5"/>
                    </svg>
                </div>
                <h2>Account Deleted</h2>
                <p>Your account and all associated data have been permanently deleted.</p>
                <p>You will be redirected to the home page in a few seconds...</p>
            </div>
        `;
            
            setTimeout(() => {
                window.location.href = './index.html';
            }, 5000);
            
        } catch (error) {
            this.showToast('Failed to delete account. Please try again.', 'error');
            document.querySelector('.modal-overlay')?.remove();
        }
    }
    
    editProfile() {
        window.location.href = './edit-profile.html';
    }
    
    renderShowcase() {
        window.location.href = `./showcase.html?uid=${this.uid}`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new VsbilInvoiceApp();
    window.app = app;
    attachInvoiceImport(app);
});