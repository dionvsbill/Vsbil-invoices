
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
        this.ratings = [];
        
        // Achievements and locations
        this.achievements = [];
        this.officeLocations = [];
        this.userPosition = null;
        
        // Subscriptions for real-time updates
        this.subscriptions = {};
        
        this.customerName = this.getCustomerName();
        this.customerPhone = this.getCustomerPhone();
        this.clientId = this.getClientId();
        this.isPortfolioOwner = false;
        
        this.currentModal = null;
        this.settingsModal = null;
        this.aboutPopup = null;
        
        // Premium About Me Popup instance
        this.aboutPopup = null;
        
        // Settings
        this.settings = {
            viewPreference: localStorage.getItem('portfolio_view_preference') || 'feed',
            darkMode: null,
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
            
            // Initialize counters with loading state
            this.initializeCounters();
            
            // Load settings
            this.loadSettings();
            
            // Set up theme
            this.setupTheme();
            
            await this.checkPortfolioOwner();
            
            // Load all data in parallel for better performance
            await this.loadAllData();
            
            this.setupEventListeners();
            this.initCommentSystem();
            this.prefillCustomerName();
            this.setupContactButtons();
            this.setupSharing();
            
            // Apply view preference
            this.applyViewPreference();
            
            // Setup real-time updates
            this.setupRealtimeUpdates();
            
            // Add CSS to prevent input zooming on mobile and fix comment UI
            this.addPreventZoomCSS();
            
            if (this.itemId) {
                await this.autoPreviewItem();
            }
            
            if (this.isPortfolioOwner) {
                this.addOwnerControls();
            }
            
            // Auto-show rating modal after delay
            this.setupAutoRatingModal();
            
            // Remove loading state from counters
            this.removeLoadingState();
            
            // Hide main loading state
            this.hideLoadingState();
            
        } catch (error) {
            console.error('Initialization error:', error);
            this.showErrorState();
        }
    }
    
    // Add CSS to prevent input zooming and fix comment UI
    addPreventZoomCSS() {
        const style = document.createElement('style');
        style.textContent = `
            @media screen and (max-width: 768px) {
                input, textarea, select {
                    font-size: 16px !important;
                }
            }
            
            /* Add smooth transitions */
            .comments-section {
                transition: all 0.3s ease;
                max-height: 0;
                overflow: hidden;
                opacity: 0;
                margin-top: 1rem;
                padding: 0 1rem;
            }
            
            .comments-section.active {
                max-height: 1000px;
                opacity: 1;
                padding: 1rem;
                background: #f8f9fa;
                border-radius: 8px;
                margin: 1rem;
            }
            
            /* Comment input container */
            .comment-input-container {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                align-items: center;
                margin-top: 12px;
                padding: 8px;
                background: white;
                border-radius: 8px;
                border: 1px solid #ddd;
            }
            
            .comment-input {
                flex: 1;
                min-width: 120px;
                padding: 8px 12px;
                border: 1px solid #ddd;
                border-radius: 4px;
                font-size: 14px;
            }
            
            .comment-text-input {
                flex: 2;
                min-width: 200px;
            }
            
            .comment-submit {
                padding: 8px 16px;
                background: var(--primary-color);
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 14px;
                white-space: nowrap;
            }
            
            .comment-submit:hover {
                opacity: 0.9;
            }
            
            /* Hide main comment input when replying */
            .reply-mode .comment-text-input {
                display: none !important;
            }
            
            .reply-mode .comment-submit {
                display: none !important;
            }
            
            .reply-mode {
                position: relative;
            }
            
            .reply-mode::after {
                content: "Replying to comment...";
                position: absolute;
                top: -20px;
                left: 0;
                font-size: 12px;
                color: var(--primary-color);
                font-weight: 500;
            }
            
            /* Edit form styles */
            .edit-form {
                margin-top: 8px;
                padding: 12px;
                background: #f8f9fa;
                border-radius: 6px;
                border: 1px solid #e9ecef;
            }
            
            .edit-form textarea {
                width: 100%;
                padding: 8px;
                border: 1px solid #ddd;
                border-radius: 4px;
                resize: vertical;
                font-family: inherit;
                font-size: 14px;
                min-height: 60px;
            }
            
            .edit-form-actions {
                display: flex;
                gap: 8px;
                margin-top: 8px;
                justify-content: flex-end;
            }
            
            .edit-form-actions button {
                padding: 6px 16px;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 13px;
                font-weight: 500;
                transition: all 0.2s;
            }
            
            .save-edit-btn {
                background: var(--primary-color);
                color: white;
            }
            
            .save-edit-btn:hover {
                background: var(--primary-color-dark);
            }
            
            .cancel-edit-btn {
                background: #6c757d;
                color: white;
            }
            
            .cancel-edit-btn:hover {
                background: #5a6268;
            }
            
            /* Comment actions styling */
            .comment-actions {
                display: flex;
                gap: 12px;
                margin-top: 8px;
                font-size: 13px;
            }
            
            .comment-action {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                color: var(--primary-color);
                cursor: pointer;
                padding: 4px 8px;
                border-radius: 4px;
                transition: background 0.2s;
            }
            
            .comment-action:hover {
                background: rgba(0, 134, 202, 0.1);
            }
            
            .comment-action i {
                font-size: 12px;
            }
            
            /* Reply form styling */
            .reply-form {
                margin-top: 12px;
                padding: 12px;
                background: #f8f9fa;
                border-radius: 6px;
                display: none;
            }
            
            .reply-form.active {
                display: block;
            }
            
            /* Like button styling */
            .post-action-btn.liked {
                color: var(--primary-color) !important;
            }
            
            .post-action-btn.liked i {
                color: var(--primary-color) !important;
            }
            
            /* Creator badge */
            .creator-badge {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                background: var(--primary-color);
                color: white;
                padding: 2px 8px;
                border-radius: 12px;
                font-size: 11px;
                margin-left: 6px;
                vertical-align: middle;
            }
            
            .creator-badge i {
                font-size: 10px;
            }
            
            /* Invoice client badge */
            .invoice-client-badge {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                background: #28a745;
                color: white;
                padding: 2px 8px;
                border-radius: 12px;
                font-size: 11px;
                margin-left: 6px;
                vertical-align: middle;
            }
            
            .invoice-client-badge i {
                font-size: 10px;
            }
            
            /* Disabled name input */
            .comment-input[disabled],
            .comment-input[readonly] {
                background-color: #f8f9fa;
                border-color: #dee2e6;
                color: #6c757d;
                cursor: not-allowed;
            }
            
            /* Post contact actions */
            .post-contact-actions {
                display: flex;
                gap: 10px;
                padding: 10px 16px;
                border-top: 1px solid #eee;
                margin-top: 10px;
            }
            
            .contact-action {
                flex: 1;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                padding: 8px 12px;
                border: 1px solid #ddd;
                border-radius: 6px;
                background: white;
                color: #333;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s;
            }
            
            .contact-action:hover {
                transform: translateY(-1px);
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
            }
            
            .contact-action.call-action {
                border-color: #007bff;
                color: #007bff;
            }
            
            .contact-action.whatsapp-action {
                border-color: #25D366;
                color: #25D366;
            }
            
            .contact-action i {
                font-size: 14px;
            }
            
            /* Rating stars active state */
            .rating-star-input.active i {
                color: #ffb400 !important;
            }
            
            /* Disabled rating form */
            .rating-star-input[disabled] {
                cursor: not-allowed;
                opacity: 0.7;
            }
            
            textarea[readonly] {
                background-color: #f8f9fa;
                cursor: not-allowed;
            }
            
            button[disabled] {
                opacity: 0.7;
                cursor: not-allowed;
            }
            
            /* Counter loading animation */
            .counter-loading {
                color: var(--text-tertiary) !important;
                animation: pulse 1.5s infinite;
            }
            
            @keyframes pulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.5; }
            }
            
            /* Toast notifications */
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
            
            /* Premium About Popup Styles */
            .premium-about-popup {
                display: none;
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 10000;
            }
            
            .premium-about-popup.active {
                display: block;
            }
            
            .premium-popup-overlay {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.85);
                backdrop-filter: blur(10px);
                animation: fadeIn 0.3s ease;
            }
            
            .premium-popup-container {
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                width: 95%;
                max-width: 1400px;
                height: 90vh;
                background: white;
                border-radius: 24px;
                overflow: hidden;
                box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5);
                display: flex;
                flex-direction: column;
                animation: slideUp 0.4s ease;
            }
            
            .popup-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 20px 30px;
                background: linear-gradient(135deg, var(--primary-color), #0056b3);
                color: white;
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            }
            
            .header-left {
                display: flex;
                align-items: center;
                gap: 20px;
            }
            
            .back-to-history {
                background: rgba(255, 255, 255, 0.1);
                border: none;
                color: white;
                width: 40px;
                height: 40px;
                border-radius: 50%;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.3s ease;
            }
            
            .back-to-history:hover {
                background: rgba(255, 255, 255, 0.2);
                transform: scale(1.1);
            }
            
            .user-fullname {
                margin: 0;
                font-size: 24px;
                font-weight: 600;
            }
            
            .close-popup {
                background: rgba(255, 255, 255, 0.1);
                border: none;
                color: white;
                width: 40px;
                height: 40px;
                border-radius: 50%;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 20px;
                transition: all 0.3s ease;
            }
            
            .close-popup:hover {
                background: rgba(255, 255, 255, 0.2);
                transform: rotate(90deg);
            }
            
            .popup-main-content {
                display: flex;
                flex: 1;
                overflow: hidden;
            }
            
            .popup-left-panel {
                flex: 1;
                overflow-y: auto;
                padding: 30px;
                border-right: 1px solid #eee;
                background: #f8f9fa;
            }
            
            .popup-right-panel {
                flex: 1;
                overflow-y: auto;
                padding: 30px;
                background: white;
            }
            
            .user-profile-card {
                background: white;
                border-radius: 16px;
                padding: 25px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
                margin-bottom: 30px;
            }
            
            .profile-header {
                display: flex;
                align-items: center;
                gap: 20px;
                margin-bottom: 20px;
            }
            
            .profile-avatar-container {
                position: relative;
            }
            
            .profile-avatar {
                width: 100px;
                height: 100px;
                border-radius: 50%;
                object-fit: cover;
                border: 4px solid var(--primary-color);
            }
            
            .online-status {
                position: absolute;
                bottom: 5px;
                right: 5px;
                width: 20px;
                height: 20px;
                background: #28a745;
                border: 3px solid white;
                border-radius: 50%;
            }
            
            .profile-info h2 {
                margin: 0 0 5px 0;
                font-size: 24px;
                color: #333;
            }
            
            .user-title {
                margin: 0 0 10px 0;
                color: #666;
                font-size: 16px;
            }
            
            .user-badges {
                display: flex;
                gap: 10px;
            }
            
            .badge {
                padding: 4px 12px;
                border-radius: 20px;
                font-size: 12px;
                font-weight: 500;
                display: flex;
                align-items: center;
                gap: 4px;
            }
            
            .badge.verified {
                background: rgba(40, 167, 69, 0.1);
                color: #28a745;
            }
            
            .badge.pro {
                background: rgba(255, 193, 7, 0.1);
                color: #ffc107;
            }
            
            .profile-stats {
                display: flex;
                justify-content: space-around;
                margin: 25px 0;
                padding: 20px;
                background: linear-gradient(135deg, #f8f9fa, #e9ecef);
                border-radius: 12px;
            }
            
            .stat-item {
                text-align: center;
            }
            
            .stat-value {
                font-size: 32px;
                font-weight: 700;
                color: var(--primary-color);
                line-height: 1;
            }
            
            .stat-label {
                font-size: 12px;
                color: #666;
                margin-top: 5px;
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
            
            .profile-bio h3 {
                color: #333;
                margin-bottom: 10px;
                font-size: 18px;
            }
            
            .profile-bio p {
                color: #666;
                line-height: 1.6;
                margin: 0;
            }
            
            .section-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 20px;
                padding-bottom: 10px;
                border-bottom: 2px solid var(--primary-color);
            }
            
            .section-header h3 {
                margin: 0;
                color: #333;
                font-size: 18px;
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .achievements-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
                gap: 20px;
                margin-top: 20px;
            }
            
            .achievement-card {
                background: white;
                border-radius: 12px;
                padding: 20px;
                box-shadow: 0 5px 15px rgba(0, 0, 0, 0.05);
                display: flex;
                gap: 15px;
                align-items: flex-start;
                transition: transform 0.3s ease;
            }
            
            .achievement-card:hover {
                transform: translateY(-5px);
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
            }
            
            .achievement-icon {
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
            
            .achievement-content h4 {
                margin: 0 0 5px 0;
                color: #333;
                font-size: 16px;
            }
            
            .achievement-date {
                color: #666;
                font-size: 12px;
                margin-bottom: 8px;
            }
            
            .achievement-desc {
                color: #666;
                font-size: 14px;
                line-height: 1.5;
                margin: 0;
            }
            
            .empty-achievements {
                text-align: center;
                padding: 40px;
                color: #999;
            }
            
            .empty-achievements i {
                font-size: 48px;
                margin-bottom: 15px;
                opacity: 0.5;
            }
            
            .skills-tags {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                margin-top: 15px;
            }
            
            .skill-tag-premium {
                background: linear-gradient(135deg, var(--primary-color), #0056b3);
                color: white;
                padding: 8px 16px;
                border-radius: 20px;
                font-size: 14px;
                font-weight: 500;
            }
            
            .no-skills {
                color: #999;
                text-align: center;
                padding: 20px;
            }
            
            .average-rating {
                background: linear-gradient(135deg, #ffb400, #ff8c00);
                color: white;
                padding: 8px 16px;
                border-radius: 20px;
                font-weight: 600;
                display: flex;
                align-items: center;
                gap: 5px;
            }
            
            .rating-count {
                font-size: 12px;
                opacity: 0.9;
            }
            
            .client-rating-form {
                background: #f8f9fa;
                border-radius: 16px;
                padding: 25px;
                margin: 20px 0;
            }
            
            .client-rating-form h4 {
                margin: 0 0 20px 0;
                color: #333;
            }
            
            .rating-stars-large {
                display: flex;
                gap: 10px;
                margin-bottom: 20px;
            }
            
            .rating-star-large {
                font-size: 32px;
                color: #ddd;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            
            .rating-star-large:hover,
            .rating-star-large.active {
                color: #ffb400;
                transform: scale(1.2);
            }
            
            .rating-inputs {
                display: flex;
                flex-direction: column;
                gap: 15px;
                margin-bottom: 20px;
            }
            
            .rating-input {
                padding: 12px 16px;
                border: 1px solid #ddd;
                border-radius: 8px;
                font-size: 14px;
            }
            
            .rating-textarea {
                padding: 12px 16px;
                border: 1px solid #ddd;
                border-radius: 8px;
                font-size: 14px;
                min-height: 100px;
                resize: vertical;
                font-family: inherit;
            }
            
            .rating-actions {
                display: flex;
                gap: 10px;
                justify-content: flex-end;
            }
            
            .btn-primary {
                background: linear-gradient(135deg, var(--primary-color), #0056b3);
                color: white;
                border: none;
                padding: 12px 24px;
                border-radius: 8px;
                font-weight: 600;
                cursor: pointer;
                display: flex;
                align-items: center;
                gap: 8px;
                transition: all 0.3s ease;
            }
            
            .btn-primary:hover {
                transform: translateY(-2px);
                box-shadow: 0 5px 15px rgba(0, 123, 255, 0.4);
            }
            
            .btn-secondary {
                background: #6c757d;
                color: white;
                border: none;
                padding: 12px 24px;
                border-radius: 8px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.3s ease;
            }
            
            .btn-secondary:hover {
                background: #5a6268;
                transform: translateY(-2px);
            }
            
            .existing-rating {
                margin-top: 20px;
                padding-top: 20px;
                border-top: 1px solid #eee;
            }
            
            .user-rating-display {
                background: white;
                border-radius: 12px;
                padding: 15px;
                margin-top: 10px;
            }
            
            .user-rating-stars {
                display: flex;
                gap: 5px;
                margin-bottom: 10px;
            }
            
            .user-rating-comment {
                color: #666;
                font-size: 14px;
                line-height: 1.5;
                margin-bottom: 15px;
            }
            
            .btn-edit-rating {
                background: #6c757d;
                color: white;
                border: none;
                padding: 8px 16px;
                border-radius: 6px;
                font-size: 14px;
                cursor: pointer;
                display: flex;
                align-items: center;
                gap: 5px;
                transition: all 0.3s ease;
            }
            
            .btn-edit-rating:hover {
                background: #5a6268;
            }
            
            .recent-ratings {
                margin-top: 30px;
            }
            
            .recent-ratings h4 {
                color: #333;
                margin-bottom: 20px;
            }
            
            .ratings-list {
                display: flex;
                flex-direction: column;
                gap: 20px;
            }
            
            .rating-card {
                background: white;
                border-radius: 12px;
                padding: 20px;
                box-shadow: 0 5px 15px rgba(0, 0, 0, 0.05);
            }
            
            .rating-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 10px;
            }
            
            .rating-client {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .client-avatar {
                width: 40px;
                height: 40px;
                background: linear-gradient(135deg, var(--primary-color), #0056b3);
                color: white;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: 600;
            }
            
            .client-info h5 {
                margin: 0 0 5px 0;
                color: #333;
            }
            
            .rating-date {
                color: #999;
                font-size: 12px;
            }
            
            .rating-stars-small {
                display: flex;
                gap: 2px;
            }
            
            .rating-stars-small i {
                color: #ffb400;
                font-size: 14px;
            }
            
            .rating-comment {
                color: #666;
                font-size: 14px;
                line-height: 1.6;
                margin: 0;
            }
            
            .empty-ratings {
                text-align: center;
                padding: 40px;
                color: #999;
            }
            
            .empty-ratings i {
                font-size: 48px;
                margin-bottom: 15px;
                opacity: 0.5;
            }
            
            .location-count {
                background: #28a745;
                color: white;
                padding: 4px 12px;
                border-radius: 20px;
                font-size: 12px;
                font-weight: 500;
            }
            
            .locations-container {
                display: flex;
                flex-direction: column;
                gap: 20px;
                margin-top: 20px;
            }
            
            .live-directory {
                background: #f8f9fa;
                border-radius: 16px;
                padding: 25px;
            }
            
            .directory-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 20px;
            }
            
            .directory-header h5 {
                margin: 0;
                color: #333;
                font-size: 16px;
                display: flex;
                align-items: center;
                gap: 8px;
            }
            
            .location-badge {
                background: #17a2b8;
                color: white;
                padding: 4px 12px;
                border-radius: 20px;
                font-size: 12px;
                display: flex;
                align-items: center;
                gap: 5px;
            }
            
            .location-badge.error {
                background: #dc3545;
            }
            
            .locations-list {
                display: flex;
                flex-direction: column;
                gap: 15px;
            }
            
            .location-card {
                background: white;
                border-radius: 12px;
                padding: 20px;
                box-shadow: 0 5px 15px rgba(0, 0, 0, 0.05);
            }
            
            .location-header {
                display: flex;
                align-items: center;
                gap: 15px;
                margin-bottom: 15px;
            }
            
            .location-marker {
                background: var(--primary-color);
                color: white;
                width: 40px;
                height: 40px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 18px;
            }
            
            .location-info h5 {
                margin: 0 0 5px 0;
                color: #333;
            }
            
            .location-address {
                color: #666;
                font-size: 14px;
                margin: 0;
                display: flex;
                align-items: center;
                gap: 5px;
            }
            
            .location-distance {
                margin-left: auto;
                text-align: right;
            }
            
            .distance-value {
                display: block;
                font-size: 18px;
                font-weight: 600;
                color: var(--primary-color);
            }
            
            .distance-label {
                display: block;
                font-size: 11px;
                color: #999;
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
            
            .location-hours {
                display: flex;
                align-items: center;
                gap: 8px;
                color: #666;
                font-size: 14px;
                margin-bottom: 10px;
                padding: 8px 12px;
                background: #f8f9fa;
                border-radius: 6px;
            }
            
            .location-contact {
                display: flex;
                flex-direction: column;
                gap: 8px;
                margin-bottom: 15px;
            }
            
            .contact-link {
                color: #333;
                text-decoration: none;
                font-size: 14px;
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                border-radius: 6px;
                background: #f8f9fa;
                transition: all 0.2s ease;
            }
            
            .contact-link:hover {
                background: #e9ecef;
                color: var(--primary-color);
            }
            
            .location-actions {
                display: flex;
                gap: 10px;
            }
            
            .btn-location-action {
                flex: 1;
                padding: 10px;
                border: 1px solid #ddd;
                border-radius: 8px;
                background: white;
                color: #333;
                font-size: 14px;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                transition: all 0.3s ease;
            }
            
            .btn-location-action:hover {
                background: var(--primary-color);
                color: white;
                border-color: var(--primary-color);
                transform: translateY(-2px);
            }
            
            .map-container {
                height: 300px;
                background: #f8f9fa;
                border-radius: 16px;
                overflow: hidden;
            }
            
            .office-map {
                width: 100%;
                height: 100%;
                position: relative;
            }
            
            .map-placeholder {
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                color: #999;
                background: #e9ecef;
            }
            
            .map-placeholder i {
                font-size: 64px;
                margin-bottom: 15px;
                opacity: 0.5;
            }
            
            .map-placeholder p {
                font-size: 18px;
                font-weight: 500;
            }
            
            .map-visualization {
                width: 100%;
                height: 100%;
                position: relative;
                background: #e9ecef;
            }
            
            .map-grid {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background-image: 
                    linear-gradient(rgba(0,0,0,0.1) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(0,0,0,0.1) 1px, transparent 1px);
                background-size: 20px 20px;
            }
            
            .map-point {
                position: absolute;
                width: 30px;
                height: 30px;
                background: var(--primary-color);
                color: white;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                transform: translate(-50%, -50%);
                cursor: pointer;
                transition: all 0.3s ease;
                z-index: 2;
            }
            
            .map-point:hover {
                transform: translate(-50%, -50%) scale(1.2);
                box-shadow: 0 0 20px rgba(0, 123, 255, 0.5);
            }
            
            .map-point.user-location {
                background: #28a745;
            }
            
            .map-tooltip {
                position: absolute;
                top: -40px;
                left: 50%;
                transform: translateX(-50%);
                background: rgba(0, 0, 0, 0.8);
                color: white;
                padding: 5px 10px;
                border-radius: 4px;
                font-size: 12px;
                white-space: nowrap;
                opacity: 0;
                transition: opacity 0.3s ease;
                pointer-events: none;
            }
            
            .map-point:hover .map-tooltip {
                opacity: 1;
            }
            
            .empty-locations {
                text-align: center;
                padding: 40px;
                color: #999;
            }
            
            .empty-locations i {
                font-size: 48px;
                margin-bottom: 15px;
                opacity: 0.5;
            }
            
            .popup-action-bar {
                display: flex;
                padding: 20px 30px;
                background: #f8f9fa;
                border-top: 1px solid #eee;
                gap: 15px;
            }
            
            .action-btn {
                flex: 1;
                padding: 15px;
                border: none;
                border-radius: 12px;
                font-weight: 600;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 10px;
                font-size: 16px;
                transition: all 0.3s ease;
            }
            
            .contact-btn {
                background: linear-gradient(135deg, #28a745, #218838);
                color: white;
            }
            
            .portfolio-btn {
                background: linear-gradient(135deg, #6c757d, #5a6268);
                color: white;
            }
            
            .share-btn {
                background: linear-gradient(135deg, #17a2b8, #138496);
                color: white;
            }
            
            .action-btn:hover {
                transform: translateY(-3px);
                box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
            }
            
            @keyframes fadeIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            
            @keyframes slideUp {
                from {
                    transform: translate(-50%, -40%);
                    opacity: 0;
                }
                to {
                    transform: translate(-50%, -50%);
                    opacity: 1;
                }
            }
            
            @keyframes slideIn {
                from { transform: translateX(100%); opacity: 0; }
                to { transform: translateX(0); opacity: 1; }
            }
            
            @keyframes slideOut {
                from { transform: translateX(0); opacity: 1; }
                to { transform: translateX(100%); opacity: 0; }
            }
            
            @media (max-width: 1024px) {
                .popup-main-content {
                    flex-direction: column;
                }
                
                .popup-left-panel,
                .popup-right-panel {
                    max-height: 50vh;
                }
                
                .achievements-grid {
                    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
                }
            }
            
            @media (max-width: 768px) {
                .premium-popup-container {
                    width: 100%;
                    height: 100vh;
                    border-radius: 0;
                }
                
                .popup-header {
                    padding: 15px 20px;
                }
                
                .user-fullname {
                    font-size: 20px;
                }
                
                .profile-stats {
                    flex-direction: column;
                    gap: 15px;
                }
                
                .achievements-grid {
                    grid-template-columns: 1fr;
                }
                
                .rating-actions {
                    flex-direction: column;
                }
                
                .action-btn {
                    font-size: 14px;
                    padding: 12px;
                }
                
                .fb-post .post-user-avatar {
                    width: 40px !important;
                    height: 40px !important;
                }
            }
            
            /* Facebook-style post styling */
            .fb-post {
                background: white;
                border-radius: 8px;
                box-shadow: 0 1px 2px rgba(0,0,0,0.1);
                margin-bottom: 20px;
                overflow: hidden;
            }
            
            .post-header {
                display: flex;
                align-items: center;
                padding: 16px;
            }
            
            .post-user-avatar {
                width: 48px;
                height: 48px;
                border-radius: 50%;
                object-fit: cover;
                margin-right: 12px;
            }
            
            .post-user-info {
                flex: 1;
            }
            
            .post-user-name {
                font-weight: 600;
                color: #333;
                margin-bottom: 4px;
            }
            
            .post-time {
                font-size: 13px;
                color: #666;
                display: flex;
                align-items: center;
                gap: 4px;
            }
            
            .post-caption {
                padding: 0 16px 12px;
                color: #333;
                font-size: 15px;
            }
            
            .post-media {
                width: 100%;
                max-height: 600px;
                overflow: hidden;
                cursor: pointer;
            }
            
            .post-media img,
            .post-media video {
                width: 100%;
                height: auto;
                object-fit: cover;
            }
            
            .project-details {
                padding: 12px 16px;
                background: #f8f9fa;
                border-top: 1px solid #eee;
                border-bottom: 1px solid #eee;
            }
            
            .project-detail {
                margin-bottom: 8px;
                font-size: 14px;
                color: #333;
            }
            
            .detail-label {
                font-weight: 600;
                margin-right: 8px;
                color: #555;
            }
            
            .post-stats {
                display: flex;
                gap: 20px;
                padding: 12px 16px;
                border-bottom: 1px solid #eee;
                color: #666;
                font-size: 14px;
            }
            
            .post-actions {
                display: flex;
                gap: 8px;
                padding: 8px 16px;
            }
            
            .post-action-btn {
                flex: 1;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                padding: 10px;
                background: none;
                border: none;
                border-radius: 4px;
                color: #666;
                font-size: 14px;
                font-weight: 500;
                cursor: pointer;
                transition: background 0.2s;
            }
            
            .post-action-btn:hover {
                background: #f0f2f5;
            }
            
            .post-action-btn.like.active {
                color: var(--primary-color);
            }
            
            .post-action-btn.like.active i {
                color: var(--primary-color);
            }
            
            .comments-section {
                max-height: 0;
                overflow: hidden;
                transition: max-height 0.3s ease;
            }
            
            .comments-section.active {
                max-height: 1000px;
                padding: 16px;
                background: #f8f9fa;
                border-top: 1px solid #eee;
            }
            
            .comments-title {
                font-weight: 600;
                color: #333;
                margin-bottom: 12px;
            }
            
            .comments-list {
                margin-bottom: 16px;
            }
            
            .comment-item {
                margin-bottom: 12px;
            }
            
            .reply-item {
                margin-left: 40px;
                border-left: 2px solid #ddd;
                padding-left: 12px;
            }
            
            .comment-header {
                display: flex;
                gap: 8px;
                margin-bottom: 4px;
            }
            
            .comment-avatar {
                width: 32px;
                height: 32px;
                border-radius: 50%;
                background: var(--primary-color);
                color: white;
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: 600;
                font-size: 14px;
            }
            
            .comment-avatar.small {
                width: 24px;
                height: 24px;
                font-size: 12px;
            }
            
            .comment-author {
                font-weight: 500;
                color: #333;
                font-size: 14px;
                display: flex;
                align-items: center;
                gap: 6px;
            }
            
            .comment-time {
                font-size: 11px;
                color: #666;
            }
            
            .comment-text {
                color: #333;
                font-size: 14px;
                margin-left: 40px;
            }
            
            .no-comments {
                text-align: center;
                color: #999;
                padding: 20px;
            }
            
            .owner-controls {
                display: flex;
                gap: 10px;
                padding: 10px 16px;
                border-top: 1px solid #eee;
                background: #f8f9fa;
            }
            
            .owner-control-btn {
                flex: 1;
                padding: 8px 12px;
                border: none;
                border-radius: 6px;
                font-size: 14px;
                font-weight: 500;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                transition: all 0.2s;
            }
            
            .owner-control-btn.edit {
                background: #ffc107;
                color: #212529;
            }
            
            .owner-control-btn.edit:hover {
                background: #e0a800;
            }
            
            .owner-control-btn.delete {
                background: #dc3545;
                color: white;
            }
            
            .owner-control-btn.delete:hover {
                background: #c82333;
            }
        `;
        document.head.appendChild(style);
        
        // Also update viewport meta tag to prevent zooming
        const metaViewport = document.querySelector('meta[name="viewport"]');
        if (metaViewport) {
            metaViewport.setAttribute('content', 
                metaViewport.getAttribute('content') + ', maximum-scale=1.0');
        }
    }
    
    // Initialize counters with loading state
    initializeCounters() {
        const counters = ['statProjects', 'statExperience', 'statClients', 'statAchievements'];
        counters.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = '...';
                el.classList.add('counter-loading');
            }
        });
    }
    
    // Remove loading state from counters
    removeLoadingState() {
        const counters = ['statProjects', 'statExperience', 'statClients', 'statAchievements'];
        counters.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.classList.remove('counter-loading');
            }
        });
    }
    
    // Load all data in parallel
    async loadAllData() {
        try {
            // Load all data in parallel
            await Promise.all([
                this.loadUserProfile(),
                this.loadShowcaseData(),
                this.loadShowcaseItems(),
                this.loadRatings(),
                this.loadUserRating(),
                this.loadAchievements(),
                this.loadLocations()
            ]);
            
            // Calculate happy clients after loading ratings
            await this.calculateHappyClients();
            
            // Update all UI components
            this.updateUI();
            this.updateProfileSection();
            
        } catch (error) {
            console.error('Error loading all data:', error);
            throw error;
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
        const key = `portfolio_settings_${this.uid || 'guest'}`;
        const savedSettings = localStorage.getItem(key) || localStorage.getItem('portfolio_settings');
        if (savedSettings) {
            try {
                this.settings = { ...this.settings, ...JSON.parse(savedSettings) };
                localStorage.setItem(key, JSON.stringify(this.settings));
            } catch (e) {
                console.warn('Failed to load portfolio preferences');
            }
        }
    }
    
    saveSettings() {
        const key = `portfolio_settings_${this.uid || 'guest'}`;
        localStorage.setItem(key, JSON.stringify(this.settings));
        localStorage.setItem(`portfolio_view_preference_${this.uid || 'guest'}`, this.settings.viewPreference);
        localStorage.setItem(`portfolio_dark_mode_${this.uid || 'guest'}`, String(this.settings.darkMode));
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
            
            // Calculate years of experience automatically
            await this.calculateYearsOfExperience();
            
        } catch (error) {
            this.showError('Portfolio Not Found', 'This portfolio does not exist or has been removed.');
        }
    }
    
    // Calculate the portfolio experience counter from the user's chosen baseline.
    async calculateYearsOfExperience() {
        try {
            const user = this.currentUser || {};
            let startDate = user.experience_start_date ? new Date(user.experience_start_date) : null;
            if (!startDate || Number.isNaN(startDate.getTime())) {
                const baselineYears = Math.max(0, Number(user.experience_years) || 0);
                startDate = new Date();
                startDate.setFullYear(startDate.getFullYear() - baselineYears);
            }

            const now = new Date();
            let experienceYears = now.getFullYear() - startDate.getFullYear();
            const anniversaryPassed = now.getMonth() > startDate.getMonth() ||
                (now.getMonth() === startDate.getMonth() && now.getDate() >= startDate.getDate());
            if (!anniversaryPassed) experienceYears--;
            experienceYears = Math.max(0, experienceYears);

            this.currentUser.experience_years = experienceYears;
            const counter = document.getElementById('statExperience');
            if (counter) counter.textContent = String(experienceYears);
            return experienceYears;
        } catch (error) {
            console.error('Error calculating years of experience:', error);
            return Number(this.currentUser?.experience_years) || 0;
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
            
            this.updateProjectsCounter();
            
            this.renderItems();
            
        } catch (error) {
            console.error('Load items error:', error);
            this.items = [];
            this.updateProjectsCounter();
            this.renderItems();
        }
    }
    
    updateProjectsCounter() {
        const statProjects = document.getElementById('statProjects');
        if (statProjects) {
            statProjects.textContent = this.items.length || '0';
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
            
            this.ratings = ratings || [];
            this.updateRatingUI(ratings || []);
            
        } catch (error) {
            console.error('Load ratings error:', error);
            this.ratings = [];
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
            this.updateAchievementsCounter();
            
        } catch (error) {
            console.error('Load achievements error:', error);
            this.achievements = [];
            this.updateAchievementsCounter();
        }
    }
    
    updateAchievementsCounter() {
        const statAchievements = document.getElementById('statAchievements');
        if (statAchievements) {
            statAchievements.textContent = this.achievements.length || '0';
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
                    this.showGeolocationError();
                }, { enableHighAccuracy: true, timeout: 10000 }
            );
        }
    }
    
    showGeolocationError() {
        const statusElement = document.getElementById('userLocationStatus');
        if (statusElement) {
            statusElement.innerHTML = '<i class="fas fa-exclamation-circle"></i> Location access denied';
            statusElement.classList.add('error');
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
        
        this.officeLocations.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
        
        if (this.aboutPopup) {
            this.aboutPopup.updateLocationDistances();
        }
    }
    
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371;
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
            
            this.updateHappyClientsCounter();
            
        } catch (error) {
            console.error('Calculate happy clients error:', error);
            this.happyClients = 0;
            this.updateHappyClientsCounter();
        }
    }
    
    updateHappyClientsCounter() {
        const statClients = document.getElementById('statClients');
        if (statClients) {
            statClients.textContent = this.happyClients || '0';
        }
    }
    
    // Setup real-time updates
    setupRealtimeUpdates() {
        if (!this.uid) return;
        
        this.subscriptions.items = supabase
            .channel('showcase-items-changes')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'showcase_items',
                filter: `user_id=eq.${this.uid}`
            }, async (payload) => {
                await this.loadShowcaseItems();
            })
            .subscribe();
        
        this.subscriptions.ratings = supabase
            .channel('showcase-ratings-changes')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'showcase_ratings',
                filter: `user_id=eq.${this.uid}`
            }, async (payload) => {
                await this.calculateHappyClients();
                await this.loadRatings();
            })
            .subscribe();
        
        this.subscriptions.achievements = supabase
            .channel('user-achievements-changes')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'user_achievements',
                filter: `user_id=eq.${this.uid}`
            }, async (payload) => {
                await this.loadAchievements();
            })
            .subscribe();
    }
    
    cleanup() {
        if (this.subscriptions) {
            Object.values(this.subscriptions).forEach(sub => {
                if (sub && sub.unsubscribe) {
                    sub.unsubscribe();
                }
            });
        }
    }
    
    updateUI() {
        try {
            const userName = this.currentUser?.full_name || this.currentUser?.username || 'Portfolio';
            document.title = `${userName}'s Portfolio - Vsbil`;
            
            const favicon = document.getElementById('dynamicFavicon');
            if (favicon && this.currentUser?.logo_url) {
                favicon.href = this.currentUser.logo_url;
            }
            
            const userLogo = document.getElementById('userLogo');
            const userNameEl = document.getElementById('userName');
            
            if (userLogo && this.currentUser?.logo_url) {
                userLogo.src = this.currentUser.logo_url;
            }
            
            if (userNameEl) {
                userNameEl.textContent = userName;
            }
            
            if (this.currentUser?.primary_color) {
                document.documentElement.style.setProperty('--primary-color', this.currentUser.primary_color);
                this.settings.primaryColor = this.currentUser.primary_color;
            }
            
            this.updateViewFullProfileButton();
            
        } catch (error) {
            console.error('Update UI error:', error);
        }
    }
    
    updateProfileSection() {
        try {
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
            
            if (statProjects) {
                statProjects.textContent = this.items.length || '0';
            }
            
            if (statExperience) {
                const experienceYears = this.currentUser?.experience_years ?? this.showcaseData?.experience_years ?? 0;
                statExperience.textContent = experienceYears;
            }
            
            if (statClients) {
                statClients.textContent = this.happyClients || '0';
            }
            
            if (statAchievements) {
                statAchievements.textContent = this.achievements.length || '0';
            }
            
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
        
        feedView.innerHTML = this.items.map(item => this.createPost(item)).join('');
        
        galleryView.innerHTML = this.items.map(item => this.createGalleryItem(item)).join('');
        
        this.items.forEach(async (item) => {
            await Promise.all([
                this.loadComments(item.id),
                this.loadLikes(item.id)
            ]);
        });
        
        setTimeout(() => {
            this.items.forEach(item => {
                const feedMedia = document.querySelector(`[data-item-id="${item.id}"] .post-media`);
                if (feedMedia) {
                    feedMedia.addEventListener('click', () => this.showPreview(item));
                }
                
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
            
            this.setupPostShareButtons();
            
            this.addContactButtonsToPosts();
            
        }, 100);
    }
    
    createPost(item) {
        const timeAgo = this.getTimeAgo(new Date(item.created_at));
        const userName = this.currentUser?.full_name || this.currentUser?.username || 'User';
        const userLogo = this.currentUser?.logo_url || 'default-logo.png';
        const details = item.showcase_item_details?.[0] || {};
        const date = new Date(item.created_at).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric'
        });
        
        return `
            <div class="fb-post" data-item-id="${item.id}">
                <div class="post-header">
                    <img src="${userLogo}" class="post-user-avatar" alt="${userName}">
                    <div class="post-user-info">
                        <div class="post-user-name">${userName}</div>
                        <div class="post-time">
                            <i class="far fa-clock"></i>
                            <span>${timeAgo} • ${date}</span>
                        </div>
                    </div>
                </div>
                
                ${item.caption ? `<div class="post-caption">${this.escapeHtml(item.caption)}</div>` : ''}
                
                <div class="project-details">
                    ${details.role ? `<div class="project-detail"><span class="detail-label">Role:</span>${this.escapeHtml(details.role)}</div>` : ''}
                    ${details.technologies ? `<div class="project-detail"><span class="detail-label">Method:</span>${this.escapeHtml(details.technologies)}</div>` : ''}
                    ${details.results ? `<div class="project-detail"><span class="detail-label">Results:</span>${this.escapeHtml(details.results)}</div>` : ''}
                </div>
                
                <div class="post-media">
                    ${item.media_type === 'image' 
                        ? `<img src="${item.media_url}" alt="${item.caption || 'Portfolio item'}">`
                        : `<video src="${item.media_url}" controls playsinline></video>`}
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
                    <button class="post-action-btn like" data-item-id="${item.id}" id="like-btn-${item.id}">
                        <i class="far fa-thumbs-up"></i>
                        <span>Like</span>
                    </button>
                    <button class="post-action-btn comment" data-item-id="${item.id}">
                        <i class="far fa-comment"></i>
                        <span>Comment</span>
                    </button>
                    <button class="post-action-btn share" data-item-id="${item.id}">
                        <i class="fas fa-share"></i>
                        <span>Share</span>
                    </button>
                </div>
                
                <div class="post-contact-actions" style="display: ${this.settings.showContactInfo ? 'flex' : 'none'}">
                    <button class="contact-action call-action" data-phone="${this.currentUser?.phone || ''}">
                        <i class="fas fa-phone"></i>
                        <span>Call</span>
                    </button>
                    <button class="contact-action whatsapp-action" data-phone="${this.currentUser?.phone || ''}">
                        <i class="fab fa-whatsapp"></i>
                        <span>WhatsApp</span>
                    </button>
                </div>
                
                ${this.settings.allowComments ? `
                <div class="comments-section" id="comments-${item.id}">
                    <div class="comments-title">Comments</div>
                    <div class="comments-list" id="comments-list-${item.id}"></div>
                    <div class="comment-input-container" id="main-comment-container-${item.id}">
                        <input type="text" class="comment-input" id="comment-name-${item.id}" 
                               placeholder="Your name (optional)" 
                               value="${this.customerName || ''}"
                               ${(this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') ? 'readonly' : ''}>
                        <input type="text" class="comment-input comment-text-input" 
                               id="comment-input-${item.id}" placeholder="Write a comment...">
                        <button class="comment-submit" data-item-id="${item.id}">Post</button>
                    </div>
                </div>
                ` : ''}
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
        document.querySelectorAll('.fb-post').forEach(post => {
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
    
    addContactButtonsToPosts() {
        setTimeout(() => {
            document.querySelectorAll('.call-action').forEach(btn => {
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
            
            document.querySelectorAll('.whatsapp-action').forEach(btn => {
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
    
    initCommentSystem() {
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
            
            if (e.target.classList.contains('edit-comment-btn') || e.target.closest('.edit-comment-btn')) {
                e.preventDefault();
                const btn = e.target.classList.contains('edit-comment-btn') ? e.target : e.target.closest('.edit-comment-btn');
                const commentId = btn.dataset.commentId;
                const type = btn.dataset.type || 'comment';
                await this.showEditForm(commentId, type);
            }
            
            if (e.target.classList.contains('save-edit-btn')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                const type = e.target.dataset.type;
                const editInput = document.getElementById(`edit-input-${commentId}`);
                
                if (editInput && editInput.value.trim()) {
                    await this.saveEditedComment(commentId, type, editInput.value.trim());
                }
            }
            
            if (e.target.classList.contains('cancel-edit-btn')) {
                e.preventDefault();
                const commentId = e.target.dataset.commentId;
                this.hideEditForm(commentId);
            }
        });
        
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
    
    initCommentButtons() {
        document.querySelectorAll('.post-action-btn.comment').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const itemId = e.currentTarget.dataset.itemId;
                const commentsSection = document.getElementById(`comments-${itemId}`);
                commentsSection.classList.toggle('active');
                
                const commentInput = document.getElementById(`comment-input-${itemId}`);
                if (commentInput) {
                    commentInput.focus();
                }
            });
        });
        
        document.querySelectorAll('.stat-item-count[data-item-id]').forEach(btn => {
            if (btn.querySelector('.fa-comment')) {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const itemId = e.currentTarget.dataset.itemId;
                    const commentsSection = document.getElementById(`comments-${itemId}`);
                    commentsSection.classList.toggle('active');
                    
                    const commentInput = document.getElementById(`comment-input-${itemId}`);
                    if (commentInput) {
                        commentInput.focus();
                    }
                });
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
                
                ${replies.map(reply => this.createReplyHTML(reply, itemId)).join('')}
                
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
                            <button class="cancel-reply" data-comment-id="${comment.id}" data-item-id="${itemId}" 
                                    style="background: #6c757d; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer;">
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
                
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
            button.classList.add('liked');
            button.disabled = true;
            button.title = "You can only like once";
        } else {
            button.innerHTML = '<i class="far fa-thumbs-up"></i><span>Like</span>';
            button.classList.remove('liked');
            button.disabled = false;
        }
    }
    
    initLikeButtons() {
        document.querySelectorAll('.post-action-btn.like').forEach(btn => {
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
        
        const newUrl = new URL(window.location);
        newUrl.searchParams.set('itemId', item.id);
        window.history.replaceState({}, '', newUrl);
    }
    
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
                            <label class="form-label">Starting Years of Experience</label>
                            <input type="number" class="form-input" id="experienceYears" value="${this.currentUser?.experience_years ?? 0}" min="0" max="50" step="1" inputmode="numeric">
                            <small class="form-hint">Set your current experience. The portfolio will count forward from this baseline automatically.</small>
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
        
        modal.querySelector('#closeSettings').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelSettings').addEventListener('click', () => modal.remove());
        modal.querySelector('#saveSettings').addEventListener('click', () => this.saveSettings(modal));
        modal.querySelector('#copyPortfolioUrl').addEventListener('click', () => this.copyToClipboard(modal.querySelector('#portfolioUrl').value));
        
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
        
        modal.querySelectorAll('.settings-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const tabId = tab.dataset.tab;
                modal.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
                modal.querySelectorAll('.settings-panel').forEach(p => p.classList.remove('active'));
                tab.classList.add('active');
                modal.querySelector(`[data-panel="${tabId}"]`).classList.add('active');
            });
        });
        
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
            const settings = {
                viewPreference: modal.querySelector('#defaultView').value,
                darkMode: modal.querySelector('#darkMode').checked,
                allowComments: modal.querySelector('#enableComments').checked,
                allowRatings: modal.querySelector('#enableRatings').checked,
                showContactInfo: modal.querySelector('#showContactInfo')?.checked ?? true,
                primaryColor: modal.querySelector('#primaryColor')?.value || '#007bff',
                
                full_name: modal.querySelector('#profileName')?.value.trim() || this.currentUser?.full_name,
                title: modal.querySelector('#profileTitle')?.value.trim() || this.currentUser?.title,
                bio: modal.querySelector('#profileBio')?.value.trim() || this.currentUser?.bio,
                logo_url: modal.querySelector('#profilePhoto')?.value.trim() || this.currentUser?.logo_url,
                phone: modal.querySelector('#profilePhone')?.value.trim() || this.currentUser?.phone,
                email: modal.querySelector('#profileEmail')?.value.trim() || this.currentUser?.email,
                website: modal.querySelector('#profileWebsite')?.value.trim() || this.currentUser?.website,
                experience_years: Math.max(0, Math.min(50, parseInt(modal.querySelector('#experienceYears')?.value, 10) || 0)),
                skills: modal.querySelector('#portfolioSkills')?.value.split(',').map(s => s.trim()).filter(s => s) || []
            };
            const experienceStartDate = new Date();
            experienceStartDate.setFullYear(experienceStartDate.getFullYear() - settings.experience_years);
            experienceStartDate.setHours(12, 0, 0, 0);
            settings.experience_start_date = experienceStartDate.toISOString();
            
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
                    experience_start_date: settings.experience_start_date,
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.uid);
            
            if (userError) throw userError;
            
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
                experience_years: settings.experience_years,
                experience_start_date: settings.experience_start_date
            });
            
            this.showcaseData = {
                ...this.showcaseData,
                ...showcaseUpdate
            };
            
            this.settings = {
                ...this.settings,
                viewPreference: settings.viewPreference,
                darkMode: settings.darkMode,
                allowComments: settings.allowComments,
                allowRatings: settings.allowRatings,
                showContactInfo: settings.showContactInfo,
                primaryColor: settings.primaryColor
            };
            
            this.saveSettings();
            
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
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading...';
            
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
            
            const { error: itemError } = await supabase
                .from('showcase_items')
                .update({
                    caption: caption || null,
                    updated_at: new Date().toISOString()
                })
                .eq('id', itemId);
            
            if (itemError) throw itemError;
            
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
            this.updateProjectsCounter();
            this.renderItems();
            this.showToast('Project deleted successfully', 'success');
            
        } catch (error) {
            this.showToast('Failed to delete project', 'error');
        }
    }
    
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
            
            modal.querySelector('#closeAchievementManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelAchievementManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#addAchievement').addEventListener('click', () => {
                modal.remove();
                this.showAddAchievementModal();
            });
            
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
            this.updateAchievementsCounter();
            this.updateProfileSection();
            this.showToast('Achievement deleted successfully', 'success');
            
        } catch (error) {
            console.error('Error deleting achievement:', error);
            this.showToast('Failed to delete achievement', 'error');
        }
    }
    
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
            
            modal.querySelector('#closeLocationManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelLocationManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#addLocation').addEventListener('click', () => {
                modal.remove();
                this.showAddLocationModal();
            });
            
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
            
            modal.querySelector('#closeRatingManagement').addEventListener('click', () => modal.remove());
            modal.querySelector('#cancelRatingManagement').addEventListener('click', () => modal.remove());
            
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
        
        modal.querySelector('#closeProjectManagement').addEventListener('click', () => modal.remove());
        modal.querySelector('#cancelProjectManagement').addEventListener('click', () => modal.remove());
        modal.querySelector('#addProject').addEventListener('click', () => {
            modal.remove();
            this.showAddItemModal();
        });
        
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
    
    setupEventListeners() {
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
        
        document.querySelectorAll('#ratingStarsInput .rating-star-input').forEach(star => {
            star.addEventListener('click', (e) => {
                if (!this.userRating) {
                    this.selectedRating = parseInt(e.target.dataset.value);
                    this.updateRatingStarsUI(this.selectedRating);
                }
            });
        });
        
        document.getElementById('closePreview')?.addEventListener('click', () => {
            document.getElementById('previewModal').classList.remove('active');
            const newUrl = new URL(window.location);
            newUrl.searchParams.delete('itemId');
            window.history.replaceState({}, '', newUrl);
        });
        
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
        
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const view = e.target.dataset.view;
                
                document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                
                if (view === 'grid') {
                    document.getElementById('galleryView').classList.remove('hidden');
                    document.getElementById('feedView').classList.add('hidden');
                    this.settings.viewPreference = 'grid';
                } else {
                    document.getElementById('galleryView').classList.add('hidden');
                    document.getElementById('feedView').classList.remove('hidden');
                    this.settings.viewPreference = 'feed';
                }
                
                this.saveSettings();
            });
        });
        
        document.getElementById('copyLinkBtn')?.addEventListener('click', () => {
            this.copyPortfolioLink();
        });
        
        const aboutBtn = document.getElementById('viewFullProfileBtn');
        if (aboutBtn) {
            aboutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showAboutPopup();
            });
        }
        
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
        const contactBtn = document.getElementById('contactBtn');
        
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
        
        if (contactBtn) {
            contactBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showContactOptions();
            });
            
            if (!this.settings.showContactInfo) {
                contactBtn.style.display = 'none';
            }
        }
        
        setTimeout(() => {
            this.addContactButtonsToPosts();
        }, 1000);
    }
    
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
        
        modal.querySelector('#closeContact').addEventListener('click', () => {
            modal.remove();
        });
        
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
        
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                modal.remove();
                document.removeEventListener('keydown', handleEscape);
            }
        };
        document.addEventListener('keydown', handleEscape);
    }
    
    setupSharing() {
        document.getElementById('sharePortfolioBtn')?.addEventListener('click', () => {
            this.sharePortfolio();
        });
        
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
            
            document.querySelectorAll('.post-action-btn.share').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const post = e.target.closest('.fb-post');
                    if (post) {
                        const itemId = post.dataset.itemId;
                        const item = this.items.find(i => i.id === itemId);
                        if (item) {
                            this.sharePost(item);
                        }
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
        
        setTimeout(() => {
            document.querySelectorAll('.comment-input[placeholder*="name"]').forEach(input => {
                if (!input.value && this.customerName) {
                    input.value = this.customerName;
                    
                    if (this.invoiceId || localStorage.getItem('showcase_invoice_access') === 'true') {
                        input.readOnly = true;
                        input.title = "Name cannot be changed (from invoice)";
                    }
                }
            });
        }, 1000);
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
    
    showAboutPopup() {
        if (!this.aboutPopup) {
            this.aboutPopup = new PremiumAboutMePopup(this);
        }
        this.aboutPopup.show();
    }
    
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
        if (this.ratings.length === 0) return 0;
        const total = this.ratings.reduce((sum, rating) => sum + rating.rating, 0);
        return (total / this.ratings.length).toFixed(1);
    }
    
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

// Premium About Me Popup Class (from old version)
class PremiumAboutMePopup {
    constructor(showcase) {
        this.showcase = showcase;
        this.userData = showcase.currentUser;
        this.ratings = [];
        this.achievements = showcase.achievements || [];
        this.officeLocations = showcase.officeLocations || [];
        this.userPosition = showcase.userPosition;
        this.currentRating = 0;
        this.popup = null;
        this.init();
    }

    async init() {
        await this.loadUserData();
        await this.loadRatings();
        this.createPopup();
        this.setupEventListeners();
    }

    async loadUserData() {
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
                .eq('id', this.showcase.uid)
                .single();

            if (error) throw error;
            this.userData = { ...this.userData, ...user };
            
        } catch (error) {
            console.error('Error loading user data:', error);
        }
    }

    async loadRatings() {
        try {
            const { data: ratings, error } = await supabase
                .from('showcase_ratings')
                .select('*')
                .eq('user_id', this.showcase.uid)
                .eq('is_active', true)
                .order('created_at', { ascending: false });

            if (error) throw error;
            this.ratings = ratings || [];

        } catch (error) {
            console.error('Error loading ratings:', error);
        }
    }

    createPopup() {
        const popup = document.createElement('div');
        popup.className = 'premium-about-popup';
        popup.id = 'premiumAboutPopup';
        
        popup.innerHTML = `
            <div class="premium-popup-overlay"></div>
            <div class="premium-popup-container">
                <div class="popup-header">
                    <div class="header-left">
                        <button class="back-to-history" id="backToHistory">
                            <i class="fas fa-arrow-left"></i>
                        </button>
                        <h1 class="user-fullname">${this.escapeHtml(this.userData?.full_name || 'User')}</h1>
                    </div>
                    <button class="close-popup" id="closeAboutPopup">
                        <i class="fas fa-times"></i>
                    </button>
                </div>

                <div class="popup-main-content">
                    <div class="popup-left-panel">
                        <div class="user-profile-card">
                            <div class="profile-header">
                                <div class="profile-avatar-container">
                                    <img src="${this.userData?.logo_url || 'default-avatar.png'}" 
                                         alt="${this.userData?.full_name}" 
                                         class="profile-avatar">
                                    <div class="online-status"></div>
                                </div>
                                <div class="profile-info">
                                    <h2>${this.escapeHtml(this.userData?.full_name || 'User')}</h2>
                                    <p class="user-title">${this.escapeHtml(this.userData?.title || 'Professional')}</p>
                                    <div class="user-badges">
                                        <span class="badge verified">
                                            <i class="fas fa-check-circle"></i> Verified
                                        </span>
                                        <span class="badge pro">
                                            <i class="fas fa-crown"></i> Pro
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div class="profile-stats">
                                <div class="stat-item">
                                    <div class="stat-value">${this.userData?.experience_years || 0}+</div>
                                    <div class="stat-label">Years Experience</div>
                                </div>
                                <div class="stat-item">
                                    <div class="stat-value">${this.showcase.happyClients || 0}</div>
                                    <div class="stat-label">Happy Clients</div>
                                </div>
                                <div class="stat-item">
                                    <div class="stat-value">${this.achievements.length || 0}</div>
                                    <div class="stat-label">Achievements</div>
                                </div>
                            </div>

                            <div class="profile-bio">
                                <h3>About</h3>
                                <p>${this.escapeHtml(this.userData?.bio || 'No bio available')}</p>
                            </div>
                        </div>

                        <div class="achievements-section">
                            <div class="section-header">
                                <h3><i class="fas fa-trophy"></i> Achievements & Awards</h3>
                            </div>
                            <div class="achievements-grid">
                                ${this.renderAchievements()}
                            </div>
                        </div>

                        <div class="skills-section">
                            <div class="section-header">
                                <h3><i class="fas fa-star"></i> Core Skills</h3>
                            </div>
                            <div class="skills-tags">
                                ${this.renderSkills()}
                            </div>
                        </div>
                    </div>

                    <div class="popup-right-panel">
                        <div class="rating-section">
                            <div class="section-header">
                                <h3><i class="fas fa-star"></i> Client Ratings</h3>
                                <span class="average-rating">
                                    ${this.calculateAverageRating()}
                                    <i class="fas fa-star"></i>
                                    <span class="rating-count">(${this.ratings.length} reviews)</span>
                                </span>
                            </div>

                            <div class="client-rating-form">
                                <h4>Rate ${this.userData?.full_name?.split(' ')[0] || 'this professional'}</h4>
                                <div class="rating-stars-large" id="aboutRatingStars">
                                    ${Array(5).fill().map((_, i) => `
                                        <i class="far fa-star rating-star-large" data-value="${i + 1}"></i>
                                    `).join('')}
                                </div>
                                
                                <div class="rating-inputs">
                                    <input type="text" 
                                           id="ratingClientName" 
                                           class="rating-input"
                                           placeholder="Your name"
                                           value="${this.showcase.customerName || ''}"
                                           ${this.showcase.invoiceId ? 'readonly' : ''}>
                                    
                                    <textarea id="ratingClientComment" 
                                              class="rating-textarea"
                                              placeholder="Share your experience..."></textarea>
                                </div>

                                <div class="rating-actions">
                                    <button class="btn-secondary" id="cancelRating">Cancel</button>
                                    <button class="btn-primary" id="submitClientRating">
                                        <i class="fas fa-paper-plane"></i> Submit Rating
                                    </button>
                                </div>

                                ${this.showcase.userRating ? `
                                <div class="existing-rating">
                                    <h5>Your Rating</h5>
                                    <div class="user-rating-display">
                                        <div class="user-rating-stars">
                                            ${Array(5).fill().map((_, i) => `
                                                <i class="${i < this.showcase.userRating.rating ? 'fas' : 'far'} fa-star"></i>
                                            `).join('')}
                                        </div>
                                        <p class="user-rating-comment">${this.escapeHtml(this.showcase.userRating.comment || '')}</p>
                                        <button class="btn-edit-rating" id="editRatingBtn">
                                            <i class="fas fa-edit"></i> Edit Rating
                                        </button>
                                    </div>
                                </div>
                                ` : ''}
                            </div>

                            <div class="recent-ratings">
                                <h4>Recent Client Feedback</h4>
                                <div class="ratings-list">
                                    ${this.renderRecentRatings()}
                                </div>
                            </div>
                        </div>

                        <div class="locations-section">
                            <div class="section-header">
                                <h3><i class="fas fa-map-marker-alt"></i> Office Locations</h3>
                                <span class="location-count">${this.officeLocations.length} locations</span>
                            </div>

                            <div class="locations-container">
                                <div class="live-directory">
                                    <div class="directory-header">
                                        <h5><i class="fas fa-location-arrow"></i> Live Directory</h5>
                                        <span class="location-badge" id="userLocationStatus">
                                            <i class="fas fa-sync-alt"></i> Detecting your location...
                                        </span>
                                    </div>

                                    <div class="locations-list">
                                        ${this.renderOfficeLocations()}
                                    </div>
                                </div>

                                <div class="map-container">
                                    <div id="officeMap" class="office-map">
                                        <div class="map-placeholder">
                                            <i class="fas fa-map"></i>
                                            <p>Interactive Map</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="popup-action-bar">
                    <button class="action-btn contact-btn" id="contactUserBtn">
                        <i class="fas fa-envelope"></i> Contact
                    </button>
                    <button class="action-btn portfolio-btn" id="viewFullPortfolio">
                        <i class="fas fa-external-link-alt"></i> View Full Portfolio
                    </button>
                    <button class="action-btn share-btn" id="shareProfileBtn">
                        <i class="fas fa-share-alt"></i> Share Profile
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(popup);
        this.popup = popup;
        this.initializeMap();
    }

    renderAchievements() {
        if (!this.achievements.length) {
            return `
                <div class="empty-achievements">
                    <i class="fas fa-award"></i>
                    <p>No achievements to display yet</p>
                </div>
            `;
        }

        return this.achievements.slice(0, 6).map(achievement => `
            <div class="achievement-card">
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
            </div>
        `).join('');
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

    renderSkills() {
        let skills = [];
        if (this.userData?.skills) {
            try {
                skills = typeof this.userData.skills === 'string' 
                    ? JSON.parse(this.userData.skills)
                    : this.userData.skills;
            } catch (e) {
                skills = Array.isArray(this.userData.skills) ? this.userData.skills : [];
            }
        }

        if (skills.length === 0) {
            return '<p class="no-skills">No skills listed</p>';
        }

        return skills.slice(0, 12).map(skill => `
            <span class="skill-tag-premium">${this.escapeHtml(skill)}</span>
        `).join('');
    }

    calculateAverageRating() {
        if (!this.ratings.length) return '0.0';
        const total = this.ratings.reduce((sum, rating) => sum + rating.rating, 0);
        return (total / this.ratings.length).toFixed(1);
    }

    renderRecentRatings() {
        if (!this.ratings.length) {
            return `
                <div class="empty-ratings">
                    <i class="fas fa-comment-alt"></i>
                    <p>No ratings yet. Be the first to review!</p>
                </div>
            `;
        }

        return this.ratings.slice(0, 3).map(rating => `
            <div class="rating-card">
                <div class="rating-header">
                    <div class="rating-client">
                        <div class="client-avatar">${rating.client_name?.charAt(0)?.toUpperCase() || 'C'}</div>
                        <div class="client-info">
                            <h5>${this.escapeHtml(rating.client_name || 'Anonymous')}</h5>
                            <span class="rating-date">
                                ${new Date(rating.created_at).toLocaleDateString('en-US', { 
                                    month: 'short', 
                                    day: 'numeric' 
                                })}
                            </span>
                        </div>
                    </div>
                    <div class="rating-stars-small">
                        ${Array(5).fill().map((_, i) => `
                            <i class="${i < rating.rating ? 'fas' : 'far'} fa-star"></i>
                        `).join('')}
                    </div>
                </div>
                ${rating.comment ? `
                    <p class="rating-comment">${this.escapeHtml(rating.comment)}</p>
                ` : ''}
            </div>
        `).join('');
    }

    renderOfficeLocations() {
        if (!this.officeLocations.length) {
            return `
                <div class="empty-locations">
                    <i class="fas fa-map-marker-alt"></i>
                    <p>No office locations added</p>
                </div>
            `;
        }

        return this.officeLocations.map((location, index) => `
            <div class="location-card" data-location-id="${location.id}">
                <div class="location-header">
                    <div class="location-marker">
                        <i class="fas fa-map-pin"></i>
                    </div>
                    <div class="location-info">
                        <h5>${this.escapeHtml(location.name || 'Office')}</h5>
                        <p class="location-address">
                            <i class="fas fa-map-marker-alt"></i>
                            ${this.escapeHtml(location.address || 'Address not specified')}
                        </p>
                    </div>
                    ${location.distance ? `
                        <div class="location-distance">
                            <span class="distance-value">${location.distance.toFixed(1)}km</span>
                            <span class="distance-label">from you</span>
                        </div>
                    ` : ''}
                </div>
                
                ${location.hours ? `
                    <div class="location-hours">
                        <i class="far fa-clock"></i>
                        <span>${this.escapeHtml(location.hours)}</span>
                    </div>
                ` : ''}
                
                ${location.phone || location.email ? `
                    <div class="location-contact">
                        ${location.phone ? `
                            <a href="tel:${location.phone}" class="contact-link">
                                <i class="fas fa-phone"></i> ${location.phone}
                            </a>
                        ` : ''}
                        ${location.email ? `
                            <a href="mailto:${location.email}" class="contact-link">
                                <i class="fas fa-envelope"></i> ${location.email}
                            </a>
                        ` : ''}
                    </div>
                ` : ''}
                
                <div class="location-actions">
                    <button class="btn-location-action get-directions" 
                            data-lat="${location.latitude}" 
                            data-lng="${location.longitude}">
                        <i class="fas fa-directions"></i> Get Directions
                    </button>
                    <button class="btn-location-action view-on-map">
                        <i class="fas fa-map"></i> View on Map
                    </button>
                </div>
            </div>
        `).join('');
    }

    updateLocationDistances() {
        this.officeLocations = this.showcase.officeLocations;
        this.userPosition = this.showcase.userPosition;
        
        if (this.popup) {
            const locationsList = this.popup.querySelector('.locations-list');
            if (locationsList) {
                locationsList.innerHTML = this.renderOfficeLocations();
            }
            
            const statusElement = this.popup.querySelector('#userLocationStatus');
            if (statusElement && this.userPosition) {
                statusElement.innerHTML = '<i class="fas fa-check-circle"></i> Location detected';
                statusElement.classList.remove('error');
            }
        }
    }

    initializeMap() {
        const mapElement = this.popup?.querySelector('#officeMap');
        if (!mapElement || !this.officeLocations.length) return;

        mapElement.innerHTML = `
            <div class="map-visualization">
                <div class="map-points">
                    ${this.officeLocations.map((location, index) => `
                        <div class="map-point" style="left: ${20 + (index * 15)}%; top: ${30 + (index * 10)}%;">
                            <i class="fas fa-map-marker-alt"></i>
                            <div class="map-tooltip">${location.name || 'Office'}</div>
                        </div>
                    `).join('')}
                    ${this.userPosition ? `
                        <div class="map-point user-location" style="left: 50%; top: 50%;">
                            <i class="fas fa-location-arrow"></i>
                            <div class="map-tooltip">Your Location</div>
                        </div>
                    ` : ''}
                </div>
                <div class="map-grid"></div>
            </div>
        `;
    }

    setupEventListeners() {
        if (!this.popup) return;

        this.popup.querySelector('#closeAboutPopup')?.addEventListener('click', () => {
            this.hide();
        });

        this.popup.querySelector('#backToHistory')?.addEventListener('click', () => {
            window.history.back();
        });

        this.popup.querySelectorAll('#aboutRatingStars .rating-star-large').forEach(star => {
            star.addEventListener('click', (e) => {
                if (!this.showcase.userRating) {
                    const value = parseInt(e.target.dataset.value);
                    this.updateRatingStars(value);
                }
            });
            
            star.addEventListener('mouseover', (e) => {
                if (!this.showcase.userRating) {
                    const value = parseInt(e.target.dataset.value);
                    this.hoverRatingStars(value);
                }
            });
            
            star.addEventListener('mouseout', () => {
                if (!this.showcase.userRating) {
                    this.resetRatingStars();
                }
            });
        });

        this.popup.querySelector('#submitClientRating')?.addEventListener('click', () => {
            this.submitClientRating();
        });

        this.popup.querySelector('#cancelRating')?.addEventListener('click', () => {
            this.resetRatingForm();
        });

        this.popup.querySelector('#editRatingBtn')?.addEventListener('click', () => {
            this.enableRatingEdit();
        });

        this.popup.querySelectorAll('.get-directions').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const lat = e.currentTarget.dataset.lat;
                const lng = e.currentTarget.dataset.lng;
                this.openDirections(lat, lng);
            });
        });

        this.popup.querySelector('#contactUserBtn')?.addEventListener('click', () => {
            this.showcase.showContactOptions();
            this.hide();
        });

        this.popup.querySelector('#shareProfileBtn')?.addEventListener('click', () => {
            this.showcase.sharePortfolio();
            this.hide();
        });

        this.popup.querySelector('#viewFullPortfolio')?.addEventListener('click', () => {
            this.hide();
        });

        this.popup.querySelector('.premium-popup-overlay')?.addEventListener('click', () => {
            this.hide();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.popup && this.popup.classList.contains('active')) {
                this.hide();
            }
        });
    }

    updateRatingStars(rating) {
        const stars = this.popup.querySelectorAll('#aboutRatingStars .rating-star-large');
        stars.forEach((star, index) => {
            if (index < rating) {
                star.classList.remove('far');
                star.classList.add('fas', 'active');
            } else {
                star.classList.remove('fas', 'active');
                star.classList.add('far');
            }
        });
        this.currentRating = rating;
    }

    hoverRatingStars(rating) {
        const stars = this.popup.querySelectorAll('#aboutRatingStars .rating-star-large');
        stars.forEach((star, index) => {
            if (index < rating) {
                star.style.transform = 'scale(1.2)';
                star.style.color = '#ffb400';
            }
        });
    }

    resetRatingStars() {
        const stars = this.popup.querySelectorAll('#aboutRatingStars .rating-star-large');
        stars.forEach((star, index) => {
            star.style.transform = '';
            if (index >= (this.currentRating || 0)) {
                star.style.color = '';
            }
        });
    }

    resetRatingForm() {
        this.currentRating = 0;
        this.resetRatingStars();
        const ratingComment = this.popup.querySelector('#ratingClientComment');
        if (ratingComment) ratingComment.value = '';
        
        const stars = this.popup.querySelectorAll('#aboutRatingStars .rating-star-large');
        stars.forEach(star => {
            star.classList.remove('fas', 'active');
            star.classList.add('far');
        });
    }

    enableRatingEdit() {
        if (!this.showcase.userRating) return;

        this.currentRating = this.showcase.userRating.rating;
        this.updateRatingStars(this.currentRating);
        
        const raterName = this.popup.querySelector('#ratingClientName');
        if (raterName) raterName.value = this.showcase.userRating.client_name || '';
        
        const ratingComment = this.popup.querySelector('#ratingClientComment');
        if (ratingComment) ratingComment.value = this.showcase.userRating.comment || '';
        
        this.showcase.showToast('You can now edit your rating', 'info');
    }

    async submitClientRating() {
        try {
            const rating = this.currentRating;
            const name = this.popup.querySelector('#ratingClientName').value.trim() || 'Anonymous';
            const comment = this.popup.querySelector('#ratingClientComment').value.trim();

            if (!rating) {
                this.showcase.showToast('Please select a rating', 'error');
                return;
            }

            if (this.showcase.userRating) {
                const { error } = await supabase
                    .from('showcase_ratings')
                    .update({
                        rating: rating,
                        comment: comment || null,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', this.showcase.userRating.id);

                if (error) throw error;
                
                this.showcase.showToast('Rating updated successfully!', 'success');
            } else {
                const { error } = await supabase
                    .from('showcase_ratings')
                    .insert([{
                        user_id: this.showcase.uid,
                        client_id: this.showcase.clientId,
                        client_name: name,
                        rating: rating,
                        comment: comment || null,
                        is_active: true
                    }]);

                if (error) {
                    if (error.code === '23505') {
                        this.showcase.showToast('You have already rated this professional', 'info');
                        return;
                    }
                    throw error;
                }

                this.showcase.showToast('Thank you for your rating!', 'success');
            }

            await this.loadRatings();
            await this.showcase.loadRatings();
            await this.showcase.calculateHappyClients();
            
            this.updateRatingUI();
            this.resetRatingForm();

        } catch (error) {
            console.error('Error submitting rating:', error);
            this.showcase.showToast('Failed to submit rating', 'error');
        }
    }

    updateRatingUI() {
        const averageRating = this.popup.querySelector('.average-rating');
        if (averageRating) {
            averageRating.innerHTML = `
                ${this.calculateAverageRating()}
                <i class="fas fa-star"></i>
                <span class="rating-count">(${this.ratings.length} reviews)</span>
            `;
        }

        const ratingsList = this.popup.querySelector('.ratings-list');
        if (ratingsList) {
            ratingsList.innerHTML = this.renderRecentRatings();
        }
    }

    openDirections(lat, lng) {
        if (lat && lng) {
            const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
            window.open(url, '_blank');
        } else {
            this.showcase.showToast('Location coordinates not available', 'error');
        }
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

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize the showcase
document.addEventListener('DOMContentLoaded', () => {
    try {
        window.showcaseClient = new ShowcaseClientView();
        
        window.addEventListener('beforeunload', () => {
            if (window.showcaseClient) {
                window.showcaseClient.cleanup();
            }
        });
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