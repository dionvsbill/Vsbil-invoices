import { supabase } from './supabase.js';

class VsbilIssuesApp {
    constructor() {
        this.params = new URLSearchParams(window.location.search);
        this.activeUser = JSON.parse(localStorage.getItem('activeUser'));
        this.uid = this.params.get('uid') || this.activeUser?.id;
        
        this.currentUser = null;
        this.userProfile = null;
        this.issues = {
            myIssues: [],
            allIssues: []
        };
        this.selectedIssue = null;
        this.currentTab = 'my-issues';
        this.selectedPriority = 'medium';
        this.isAdmin = false;
        
        this.init();
    }
    
    async init() {
        try {
            if (document.readyState === 'loading') {
                await new Promise(resolve => {
                    document.addEventListener('DOMContentLoaded', resolve);
                });
            }
            
            if (!await this.checkAuth()) {
                return;
            }
            
            await this.loadUserProfile();
            
            if (!this.currentUser) {
                return;
            }
            
            // Check if user is admin
            this.isAdmin = this.currentUser.role === 'admin' || 
                         this.currentUser.is_admin === true;
            
            this.setupUI();
            this.setupEventListeners();
            
            // Load initial data
            await this.loadIssues();
            
            // Update UI with user data
            this.updateUIWithUserData();
            
        } catch (error) {
            console.error('Issues app initialization error:', error);
            this.showError('Initialization Error', 'Failed to load issues system.');
        }
    }
    
    async checkAuth() {
        try {
            this.activeUser = JSON.parse(localStorage.getItem('activeUser'));
            this.uid = this.params.get('uid') || this.activeUser?.id;
            
            if (!this.activeUser || !this.uid) {
                this.showLoginRedirect();
                return false;
            }
            
            return true;
            
        } catch (error) {
            console.error('Auth check error:', error);
            this.showLoginRedirect();
            return false;
        }
    }
    
    showLoginRedirect() {
        window.location.href = './login.html';
    }
    
    async loadUserProfile() {
        if (!this.uid) {
            this.showUserNotFound();
            return;
        }
        
        try {
            const { data: user, error } = await supabase
                .from('users')
                .select('*')
                .or(`id.eq.${this.uid},auth_user_id.eq.${this.uid}`)
                .maybeSingle();
            
            if (error || !user) {
                this.showUserNotFound();
                return;
            }
            
            if (user.is_deleted) {
                this.showUserNotFound();
                return;
            }
            
            this.currentUser = user;
            
            // Apply user branding
            this.applyUserBranding(user);
            
            if (user.is_banned) {
                this.restrictBannedUser();
            }
            
        } catch (error) {
            console.error('Error loading user profile:', error);
            this.showUserNotFound();
        }
    }
    
    applyUserBranding(user) {
        try {
            // Set logo
            const logoUrl = user.logo_url || 'default-logo.png';
            const logos = document.querySelectorAll('.logo');
            logos.forEach(logo => {
                if (logo) logo.src = logoUrl;
            });
            
            const favicon = document.getElementById('dynamicFavicon');
            if (favicon) favicon.href = logoUrl;
            
            const footerLogo = document.getElementById('footerLogo');
            if (footerLogo) footerLogo.src = logoUrl;
            
            // Update back button URL
            const backButton = document.getElementById('backToDashboard');
            if (backButton) {
                backButton.href = `./user.html?uid=${this.uid}`;
            }
            
        } catch (error) {
            console.error('Error applying user branding:', error);
        }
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
        } catch (error) {
            console.error('Error restricting banned user:', error);
        }
    }
    
    setupUI() {
        try {
            // Apply saved filters if any
            this.loadSavedFilters();
            
        } catch (error) {
            console.error('Error setting up UI:', error);
        }
    }
    
    loadSavedFilters() {
        try {
            const savedFilters = JSON.parse(localStorage.getItem(`issue_filters_${this.uid}`));
            if (savedFilters) {
                this.selectedPriority = savedFilters.priority || 'medium';
            }
        } catch (error) {
            console.error('Error loading saved filters:', error);
        }
    }
    
    saveFilters() {
        try {
            const filters = {
                priority: this.selectedPriority
            };
            localStorage.setItem(`issue_filters_${this.uid}`, JSON.stringify(filters));
        } catch (error) {
            console.error('Error saving filters:', error);
        }
    }
    
    setupEventListeners() {
        // Handle Enter key in comment input
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.ctrlKey) {
                const activeElement = document.activeElement;
                if (activeElement && activeElement.id === 'new-comment') {
                    e.preventDefault();
                    this.addComment();
                }
            }
        });
        
        // Handle file input change
        const attachmentInput = document.getElementById('issue-attachment');
        if (attachmentInput) {
            attachmentInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file && file.size > 5 * 1024 * 1024) {
                    this.showNotification('File size must be less than 5MB', 'error');
                    e.target.value = '';
                }
            });
        }
        
        // Close modal on escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeModal();
            }
        });
    }
    
    async loadIssues() {
        try {
            // Load user's issues
            const { data: userIssues, error: userError } = await supabase
                .from('reported_issues')
                .select('*')
                .eq('reported_by', this.uid)
                .order('created_at', { ascending: false });
            
            if (userError) {
                // Table might not exist yet, create it via API call
                if (userError.code === '42P01') {
                    await this.ensureTablesExist();
                    // Retry after ensuring table exists
                    return this.loadIssues();
                }
                throw userError;
            }
            
            // Load all issues (for admin view)
            const { data: allIssues, error: allError } = await supabase
                .from('reported_issues')
                .select('*, users!reported_issues_reported_by_fkey(full_name, username, logo_url)')
                .order('created_at', { ascending: false });
            
            if (allError) throw allError;
            
            // Process issues to add comment count
            const processedMyIssues = (userIssues || []).map(issue => ({
                ...issue,
                comment_count: Array.isArray(issue.comments) ? issue.comments.length : 0
            }));
            
            const processedAllIssues = (allIssues || []).map(issue => ({
                ...issue,
                comment_count: Array.isArray(issue.comments) ? issue.comments.length : 0
            }));
            
            this.issues = {
                myIssues: processedMyIssues,
                allIssues: processedAllIssues
            };
            
            this.renderMyIssues();
            this.renderAllIssues();
            
        } catch (error) {
            console.error('Load issues error:', error);
            this.showNotification('Failed to load issues', 'error');
        }
    }
    
    async ensureTablesExist() {
        try {
            // Try to create table by attempting to insert a dummy record
            // This will trigger RLS but the table will be created
            const { error } = await supabase
                .from('reported_issues')
                .insert([{
                    title: 'System Initialization',
                    description: 'This is a system-generated issue to initialize the table.',
                    type: 'system',
                    priority: 'low',
                    status: 'closed',
                    reported_by: this.uid,
                    comments: []
                }]);
            
            // Even if there's an RLS error, the table should now exist
            console.log('Table initialization attempted');
            
        } catch (error) {
            console.error('Table initialization error:', error);
        }
    }
    
    renderMyIssues(issues = null) {
        const issuesList = document.getElementById('my-issues-list');
        if (!issuesList) return;
        
        const issuesToRender = issues || this.issues.myIssues;
        
        if (!issuesToRender || issuesToRender.length === 0) {
            issuesList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">
                        <i class="fas fa-inbox"></i>
                    </div>
                    <h3>No Issues Reported</h3>
                    <p>You haven't reported any issues yet.</p>
                    <button class="btn btn-primary" onclick="switchTab('report-issue')">
                        <i class="fas fa-plus"></i> Report First Issue
                    </button>
                </div>
            `;
            return;
        }
        
        issuesList.innerHTML = issuesToRender.map(issue => this.createIssueCard(issue, true)).join('');
        
        // Add click listeners
        issuesToRender.forEach((issue, index) => {
            const issueCard = issuesList.children[index];
            if (issueCard) {
                issueCard.addEventListener('click', (e) => {
                    if (!e.target.closest('.btn')) {
                        this.openIssueDetail(issue);
                    }
                });
            }
        });
    }
    
    renderAllIssues(issues = null) {
        const issuesList = document.getElementById('all-issues-list');
        if (!issuesList) return;
        
        const issuesToRender = issues || this.issues.allIssues;
        
        if (!issuesToRender || issuesToRender.length === 0) {
            issuesList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">
                        <i class="fas fa-inbox"></i>
                    </div>
                    <h3>No Issues Found</h3>
                    <p>There are no reported issues in the system.</p>
                    ${this.isAdmin ? `
                        <button class="btn btn-primary" onclick="switchTab('report-issue')">
                            <i class="fas fa-plus"></i> Report First Issue
                        </button>
                    ` : ''}
                </div>
            `;
            return;
        }
        
        issuesList.innerHTML = issuesToRender.map(issue => this.createIssueCard(issue, false)).join('');
        
        // Add click listeners
        issuesToRender.forEach((issue, index) => {
            const issueCard = issuesList.children[index];
            if (issueCard) {
                issueCard.addEventListener('click', (e) => {
                    if (!e.target.closest('.btn')) {
                        this.openIssueDetail(issue);
                    }
                });
            }
        });
    }
    
    createIssueCard(issue, isMyIssue = true) {
        const priority = issue.priority || 'medium';
        const priorityClass = `priority-${priority}`;
        const statusClass = issue.status || 'pending';
        const createdAt = new Date(issue.created_at);
        const updatedAt = new Date(issue.updated_at || issue.created_at);
        
        // Format dates
        const createdStr = createdAt.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
        
        const updatedStr = updatedAt.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric'
        });
        
        // Get reporter name
        let reporterName = 'Unknown User';
        if (isMyIssue) {
            reporterName = 'You';
        } else if (issue.users) {
            reporterName = issue.users.full_name || issue.users.username || 'Unknown User';
        } else if (issue.reported_by === this.uid) {
            reporterName = 'You';
        }
        
        // Get comment count
        const commentCount = issue.comment_count || 0;
        
        // Escape HTML to prevent XSS
        const title = this.escapeHtml(issue.title || 'Untitled Issue');
        const description = this.escapeHtml((issue.description || '').substring(0, 150));
        const shouldTruncate = (issue.description || '').length > 150;
        
        return `
            <div class="issue-card ${statusClass}" data-id="${issue.id}">
                <div class="issue-header">
                    <div>
                        <div class="issue-title">${title}</div>
                        <div class="issue-meta">
                            <span>
                                <i class="fas fa-user"></i>
                                ${reporterName}
                            </span>
                            <span>
                                <i class="fas fa-calendar"></i>
                                ${createdStr}
                            </span>
                            <span>
                                <i class="fas fa-comment"></i>
                                ${commentCount}
                            </span>
                            <span>
                                <i class="fas fa-sync-alt"></i>
                                ${updatedStr}
                            </span>
                        </div>
                    </div>
                    <div>
                        <span class="issue-priority ${priorityClass}">
                            ${priority.toUpperCase()}
                        </span>
                    </div>
                </div>
                <div class="issue-description">
                    ${description}${shouldTruncate ? '...' : ''}
                </div>
                <div class="issue-actions">
                    <span class="status-badge" style="background: ${this.getStatusColor(issue.status)}; color: white; padding: 4px 12px; border-radius: 20px; font-size: 0.85rem;">
                        ${this.getStatusText(issue.status)}
                    </span>
                    <button class="btn btn-small btn-secondary" onclick="event.stopPropagation(); window.issuesApp.openIssueDetail('${issue.id}')">
                        <i class="fas fa-eye"></i> View Details
                    </button>
                    ${(isMyIssue || this.isAdmin) ? `
                        <button class="btn btn-small btn-danger" onclick="event.stopPropagation(); window.issuesApp.deleteIssue('${issue.id}')">
                            <i class="fas fa-trash"></i> Delete
                        </button>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    getStatusColor(status) {
        switch(status) {
            case 'pending': return '#f59e0b';
            case 'in-progress': return '#0086ca';
            case 'resolved': return '#10b981';
            case 'closed': return '#6b7280';
            default: return '#6b7280';
        }
    }
    
    getStatusText(status) {
        switch(status) {
            case 'pending': return 'Pending';
            case 'in-progress': return 'In Progress';
            case 'resolved': return 'Resolved';
            case 'closed': return 'Closed';
            default: return 'Unknown';
        }
    }
    
    updateUIWithUserData() {
        // This will be called after user profile is loaded
        // We already apply branding in applyUserBranding
    }
    
    switchTab(tabName) {
        // Update tabs
        document.querySelectorAll('.tab').forEach(tab => {
            tab.classList.remove('active');
        });
        
        document.querySelectorAll('.tab').forEach(tab => {
            if (tab.textContent.includes(tabName.replace('-', ' '))) {
                tab.classList.add('active');
            }
        });
        
        // Hide all tab contents
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });
        
        // Show selected tab
        const tabContent = document.getElementById(`${tabName}-tab`);
        if (tabContent) {
            tabContent.classList.add('active');
        }
        
        this.currentTab = tabName;
        
        // Load issues if needed
        if ((tabName === 'my-issues' && this.issues.myIssues.length === 0) ||
            (tabName === 'all-issues' && this.issues.allIssues.length === 0)) {
            this.loadIssues();
        }
    }
    
    selectPriority(priority) {
        this.selectedPriority = priority;
        
        // Update UI
        document.querySelectorAll('.priority-badge').forEach(badge => {
            badge.classList.remove('selected');
        });
        
        const selectedBadge = document.querySelector(`.priority-badge.${priority}`);
        if (selectedBadge) {
            selectedBadge.classList.add('selected');
        }
        
        document.getElementById('issue-priority').value = priority;
        this.saveFilters();
    }
    
    async submitIssue() {
        try {
            const submitBtn = document.getElementById('submit-issue-btn');
            const originalText = submitBtn.innerHTML;
            
            // Show loading state
            submitBtn.innerHTML = '<div class="loading" style="width: 16px; height: 16px; display: inline-block; margin-right: 8px;"></div> Submitting...';
            submitBtn.disabled = true;
            
            const title = document.getElementById('issue-title').value.trim();
            const type = document.getElementById('issue-type').value;
            const priority = this.selectedPriority;
            const description = document.getElementById('issue-description').value.trim();
            const email = document.getElementById('issue-email').value.trim();
            
            // Validation
            if (!title || !type || !priority || !description) {
                this.showNotification('Please fill in all required fields', 'error');
                submitBtn.innerHTML = originalText;
                submitBtn.disabled = false;
                return;
            }
            
            if (title.length < 5) {
                this.showNotification('Title must be at least 5 characters', 'error');
                submitBtn.innerHTML = originalText;
                submitBtn.disabled = false;
                return;
            }
            
            if (description.length < 10) {
                this.showNotification('Description must be at least 10 characters', 'error');
                submitBtn.innerHTML = originalText;
                submitBtn.disabled = false;
                return;
            }
            
            // Prepare issue data
            const issueData = {
                title,
                type,
                priority,
                description,
                reported_by: this.uid,
                reported_email: email || this.currentUser?.email || null,
                status: 'pending',
                comments: []
            };
            
            // Handle attachment if present
            const attachmentInput = document.getElementById('issue-attachment');
            if (attachmentInput.files && attachmentInput.files[0]) {
                const file = attachmentInput.files[0];
                
                // Validate file size (5MB max)
                if (file.size > 5 * 1024 * 1024) {
                    this.showNotification('File size must be less than 5MB', 'error');
                    submitBtn.innerHTML = originalText;
                    submitBtn.disabled = false;
                    return;
                }
                
                // Validate file type
                const validExtensions = ['jpg', 'jpeg', 'png', 'pdf', 'doc', 'docx'];
                const fileExt = file.name.split('.').pop().toLowerCase();
                
                if (!validExtensions.includes(fileExt)) {
                    this.showNotification('Invalid file type. Allowed: JPG, PNG, PDF, DOC, DOCX', 'error');
                    submitBtn.innerHTML = originalText;
                    submitBtn.disabled = false;
                    return;
                }
                
                try {
                    // Upload file
                    const fileName = `${this.uid}/${Date.now()}.${fileExt}`;
                    const filePath = `issue-attachments/${fileName}`;
                    
                    const { error: uploadError } = await supabase.storage
                        .from('media')
                        .upload(filePath, file, {
                            cacheControl: '3600',
                            upsert: false
                        });
                    
                    if (uploadError) {
                        console.error('Upload error:', uploadError);
                        throw new Error('Failed to upload attachment');
                    }
                    
                    const { data: urlData } = supabase.storage
                        .from('media')
                        .getPublicUrl(filePath);
                    
                    issueData.attachment_url = urlData?.publicUrl || null;
                    issueData.attachment_name = file.name;
                    
                } catch (uploadError) {
                    console.error('Attachment upload failed:', uploadError);
                    this.showNotification('Issue submitted without attachment', 'warning');
                }
            }
            
            // Save to database
            const { data: newIssue, error } = await supabase
                .from('reported_issues')
                .insert([issueData])
                .select()
                .single();
            
            if (error) {
                if (error.code === '42P01') {
                    await this.ensureTablesExist();
                    // Try again
                    const { data: retryIssue, error: retryError } = await supabase
                        .from('reported_issues')
                        .insert([issueData])
                        .select()
                        .single();
                    
                    if (retryError) throw retryError;
                } else {
                    throw error;
                }
            }
            
            // Clear form
            document.getElementById('issue-title').value = '';
            document.getElementById('issue-type').value = '';
            document.getElementById('issue-description').value = '';
            document.getElementById('issue-email').value = '';
            document.getElementById('issue-attachment').value = '';
            this.selectPriority('medium');
            
            // Reset button
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
            
            // Show success message
            this.showNotification('Issue reported successfully!', 'success');
            
            // Switch to my issues tab
            this.switchTab('my-issues');
            
            // Reload issues
            await this.loadIssues();
            
        } catch (error) {
            console.error('Submit issue error:', error);
            const submitBtn = document.getElementById('submit-issue-btn');
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Issue';
            submitBtn.disabled = false;
            this.showNotification('Failed to report issue. Please try again.', 'error');
        }
    }
    
    async openIssueDetail(issueOrId) {
        try {
            let issue;
            
            if (typeof issueOrId === 'string') {
                // Load issue by ID
                const { data, error } = await supabase
                    .from('reported_issues')
                    .select('*, users!reported_issues_reported_by_fkey(full_name, username, logo_url, email)')
                    .eq('id', issueOrId)
                    .single();
                
                if (error) throw error;
                issue = data;
            } else {
                issue = issueOrId;
            }
            
            this.selectedIssue = issue;
            
            // Update modal content
            document.getElementById('modal-issue-title').textContent = issue.title || 'Issue Details';
            
            // Update meta info
            const reporterName = issue.users?.full_name || issue.users?.username || 'Unknown User';
            const createdAt = new Date(issue.created_at).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            const isOwner = issue.reported_by === this.uid;
            
            document.getElementById('modal-issue-meta').innerHTML = `
                <span><i class="fas fa-user"></i> ${reporterName}</span>
                <span><i class="fas fa-calendar"></i> ${createdAt}</span>
                <span><i class="fas fa-tag"></i> ${issue.type || 'Unknown'}</span>
                <span class="issue-priority priority-${issue.priority || 'medium'}">
                    ${(issue.priority || 'medium').toUpperCase()}
                </span>
                <span style="background: ${this.getStatusColor(issue.status)}; color: white; padding: 4px 12px; border-radius: 20px; font-size: 0.85rem;">
                    ${this.getStatusText(issue.status)}
                </span>
            `;
            
            // Update description
            const descriptionHtml = issue.description || 'No description provided.';
            const safeDescription = this.escapeHtml(descriptionHtml).replace(/\n/g, '<br>');
            
            document.getElementById('modal-issue-description').innerHTML = `
                <h3 style="margin-bottom: 1rem;">Description</h3>
                <div style="white-space: pre-line;">${safeDescription}</div>
                
                ${issue.attachment_url ? `
                    <div style="margin-top: 1rem;">
                        <h4>Attachment:</h4>
                        <a href="${issue.attachment_url}" target="_blank" class="btn btn-small btn-secondary">
                            <i class="fas fa-paperclip"></i> ${issue.attachment_name || 'Download Attachment'}
                        </a>
                    </div>
                ` : ''}
            `;
            
            // Update button based on ownership
            const updateBtn = document.getElementById('modal-update-btn');
            if ((isOwner || this.isAdmin) && issue.status !== 'closed') {
                updateBtn.style.display = 'inline-flex';
                updateBtn.innerHTML = `Update Status <i class="fas fa-arrow-right"></i>`;
                updateBtn.onclick = () => this.updateIssueStatus();
            } else {
                updateBtn.style.display = 'none';
            }
            
            // Load comments
            await this.loadComments();
            
            // Show modal
            document.getElementById('issue-detail-modal').classList.add('show');
            
            // Focus on comment input
            setTimeout(() => {
                const commentInput = document.getElementById('new-comment');
                if (commentInput) commentInput.focus();
            }, 100);
            
        } catch (error) {
            console.error('Open issue detail error:', error);
            this.showNotification('Failed to load issue details', 'error');
        }
    }
    
    async loadComments() {
        try {
            if (!this.selectedIssue) return;
            
            const comments = this.selectedIssue.comments || [];
            const commentsContainer = document.getElementById('issue-comments');
            if (!commentsContainer) return;
            
            if (comments.length === 0) {
                commentsContainer.innerHTML = `
                    <div style="text-align: center; padding: 2rem; color: var(--text-light);">
                        <i class="fas fa-comments" style="font-size: 2rem; margin-bottom: 1rem;"></i>
                        <p>No comments yet. Be the first to comment!</p>
                    </div>
                `;
                return;
            }
            
            // Sort comments by date (newest first)
            const sortedComments = [...comments].sort((a, b) => 
                new Date(b.created_at) - new Date(a.created_at)
            );
            
            commentsContainer.innerHTML = sortedComments.map(comment => {
                const commentDate = new Date(comment.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                
                const isCurrentUser = comment.user_id === this.uid;
                const userName = comment.user_info?.full_name || 
                               comment.user_info?.username || 
                               'Unknown User';
                const userlogo = comment.user_info?.logo_url;
                const safeComment = this.escapeHtml(comment.comment || '').replace(/\n/g, '<br>');
                
                return `
                    <div style="margin-bottom: 1.5rem; padding-bottom: 1.5rem; border-bottom: 1px solid var(--border-color);">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
                            <div style="display: flex; align-items: center; gap: 0.5rem;">
                                ${userlogo ? `
                                    <img src="${userlogo}" alt="${userName}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover;">
                                ` : `
                                    <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary-color); color: white; display: flex; align-items: center; justify-content: center; font-weight: bold;">
                                        ${userName.charAt(0).toUpperCase()}
                                    </div>
                                `}
                                <div>
                                    <strong>${userName}</strong>
                                    ${isCurrentUser ? '<span style="color: var(--primary-color); font-size: 0.8rem; margin-left: 0.5rem;">(You)</span>' : ''}
                                </div>
                            </div>
                            <div style="display: flex; align-items: center; gap: 0.5rem;">
                                <span style="color: var(--text-light); font-size: 0.9rem;">
                                    ${commentDate}
                                </span>
                                ${(isCurrentUser || this.isAdmin) ? `
                                    <button class="btn btn-small btn-danger" onclick="window.issuesApp.deleteComment('${comment.id}')" style="padding: 2px 6px; font-size: 0.7rem;">
                                        <i class="fas fa-trash"></i>
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                        <div style="white-space: pre-line; padding-left: 2.5rem;">${safeComment}</div>
                    </div>
                `;
            }).join('');
            
            // Scroll to top of comments (newest first)
            commentsContainer.scrollTop = 0;
            
        } catch (error) {
            console.error('Load comments error:', error);
            const commentsContainer = document.getElementById('issue-comments');
            commentsContainer.innerHTML = `
                <div style="text-align: center; padding: 1rem; color: var(--danger-color);">
                    <i class="fas fa-exclamation-circle"></i>
                    <p>Failed to load comments</p>
                </div>
            `;
        }
    }
    
    async addComment() {
    try {
        const commentInput = document.getElementById('new-comment');
        const comment = commentInput.value.trim();
        
        if (!comment) {
            this.showNotification('Please enter a comment', 'error');
            return;
        }
        
        if (!this.selectedIssue) {
            this.showNotification('No issue selected', 'error');
            return;
        }
        
        // Show loading state
        const addBtn = document.getElementById('add-comment-btn');
        const originalText = addBtn.innerHTML;
        addBtn.innerHTML = '<div class="loading" style="width: 16px; height: 16px; display: inline-block; margin-right: 8px;"></div> Adding...';
        addBtn.disabled = true;
        
        // First, check if we have user info
        const userInfo = {
            full_name: this.currentUser?.full_name,
            username: this.currentUser?.username,
            logo_url: this.currentUser?.logo_url
        };
        
        // Try to insert into the separate comments table
        const commentData = {
            issue_id: this.selectedIssue.id,
            user_id: this.uid,
            comment: comment,
            created_at: new Date().toISOString()
        };
        
        // First try direct insert
        const { data: newComment, error: insertError } = await supabase
            .from('issue_comments')
            .insert([commentData])
            .select()
            .single();
        
        if (insertError) {
            // If table doesn't exist, fallback to updating the comments array in reported_issues
            if (insertError.code === '42P01') {
                await this.addCommentFallback(comment, userInfo);
            } else {
                throw insertError;
            }
        } else {
            // Add user info to the comment for display
            newComment.user_info = userInfo;
            
            // Update the comments array in the main issue
            const currentComments = this.selectedIssue.comments || [];
            const updatedComments = [...currentComments, {
                ...newComment,
                user_info: userInfo
            }];
            
            // Update the issue to include this comment
            const { error: updateError } = await supabase
                .from('reported_issues')
                .update({
                    comments: updatedComments,
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.selectedIssue.id);
            
            if (updateError) throw updateError;
            
            this.selectedIssue.comments = updatedComments;
        }
        
        // Clear input
        commentInput.value = '';
        
        // Reset button
        addBtn.innerHTML = originalText;
        addBtn.disabled = false;
        
        // Reload comments
        await this.loadComments();
        
        // Show success message
        this.showNotification('Comment added successfully', 'success');
        
        // Focus back on comment input
        setTimeout(() => {
            if (commentInput) commentInput.focus();
        }, 100);
        
    } catch (error) {
        console.error('Add comment error:', error);
        const addBtn = document.getElementById('add-comment-btn');
        addBtn.innerHTML = '<i class="fas fa-comment"></i> Add Comment';
        addBtn.disabled = false;
        this.showNotification('Failed to add comment', 'error');
    }
}
    
    async addCommentFallback(comment) {
        // Fallback method if PostgreSQL function doesn't exist
        const currentComments = this.selectedIssue.comments || [];
        
        // Get current user info
        const { data: userData } = await supabase
            .from('users')
            .select('full_name, username, logo_url')
            .eq('id', this.uid)
            .single();
        
        const newComment = {
            id: crypto.randomUUID(),
            user_id: this.uid,
            user_info: userData || {
                full_name: this.currentUser?.full_name,
                username: this.currentUser?.username,
                logo_url: this.currentUser?.logo_url
            },
            comment: comment,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };
        
        const updatedComments = [...currentComments, newComment];
        
        // Update issue
        const { error } = await supabase
            .from('reported_issues')
            .update({
                comments: updatedComments,
                updated_at: new Date().toISOString()
            })
            .eq('id', this.selectedIssue.id);
        
        if (error) throw error;
        
        this.selectedIssue.comments = updatedComments;
    }
    
    async deleteComment(commentId) {
        try {
            if (!this.selectedIssue) return;
            
            if (!confirm('Are you sure you want to delete this comment?')) {
                return;
            }
            
            // Call PostgreSQL function to delete comment
            const { data: result, error } = await supabase.rpc('delete_issue_comment', {
                issue_id: this.selectedIssue.id,
                comment_id: commentId,
                user_id: this.uid
            });
            
            if (error) {
                // Fallback to manual deletion if function doesn't exist
                if (error.code === '42883') {
                    await this.deleteCommentFallback(commentId);
                } else {
                    throw error;
                }
            } else {
                // Update local issue comments
                this.selectedIssue.comments = result;
            }
            
            // Reload comments
            await this.loadComments();
            
            // Reload issues list to update comment count
            await this.loadIssues();
            
            this.showNotification('Comment deleted successfully', 'success');
            
        } catch (error) {
            console.error('Delete comment error:', error);
            this.showNotification('Failed to delete comment', 'error');
        }
    }
    
    async deleteCommentFallback(commentId) {
        // Fallback method if PostgreSQL function doesn't exist
        const currentComments = this.selectedIssue.comments || [];
        const updatedComments = currentComments.filter(comment => comment.id !== commentId);
        
        // Update issue
        const { error } = await supabase
            .from('reported_issues')
            .update({
                comments: updatedComments,
                updated_at: new Date().toISOString()
            })
            .eq('id', this.selectedIssue.id);
        
        if (error) throw error;
        
        this.selectedIssue.comments = updatedComments;
    }
    
    async updateIssueStatus() {
        try {
            if (!this.selectedIssue) return;
            
            const updateBtn = document.getElementById('modal-update-btn');
            const originalText = updateBtn.innerHTML;
            
            // Show loading
            updateBtn.innerHTML = '<div class="loading" style="width: 16px; height: 16px; display: inline-block; margin-right: 8px;"></div> Updating...';
            updateBtn.disabled = true;
            
            // Get current status and determine next status
            const currentStatus = this.selectedIssue.status;
            let nextStatus;
            let statusText = '';
            
            switch(currentStatus) {
                case 'pending':
                    nextStatus = 'in-progress';
                    statusText = 'In Progress';
                    break;
                case 'in-progress':
                    nextStatus = 'resolved';
                    statusText = 'Resolved';
                    break;
                case 'resolved':
                    nextStatus = 'closed';
                    statusText = 'Closed';
                    break;
                case 'closed':
                    nextStatus = 'pending';
                    statusText = 'Pending';
                    break;
                default:
                    nextStatus = 'pending';
                    statusText = 'Pending';
            }
            
            const { error } = await supabase
                .from('reported_issues')
                .update({
                    status: nextStatus,
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.selectedIssue.id);
            
            if (error) throw error;
            
            // Update local data
            this.selectedIssue.status = nextStatus;
            
            // Reset button
            updateBtn.innerHTML = originalText;
            updateBtn.disabled = false;
            
            // Show success message
            this.showNotification(`Issue status updated to ${statusText}`, 'success');
            
            // Close modal
            this.closeModal();
            
            // Reload issues
            await this.loadIssues();
            
        } catch (error) {
            console.error('Update issue status error:', error);
            const updateBtn = document.getElementById('modal-update-btn');
            updateBtn.innerHTML = 'Update Status <i class="fas fa-arrow-right"></i>';
            updateBtn.disabled = false;
            this.showNotification('Failed to update status', 'error');
        }
    }
    
    async deleteIssue(issueId) {
        try {
            if (!confirm('Are you sure you want to delete this issue? This action cannot be undone.')) {
                return;
            }
            
            const { error } = await supabase
                .from('reported_issues')
                .delete()
                .eq('id', issueId);
            
            if (error) throw error;
            
            // Remove from local data
            this.issues.myIssues = this.issues.myIssues.filter(issue => issue.id !== issueId);
            this.issues.allIssues = this.issues.allIssues.filter(issue => issue.id !== issueId);
            
            // Update UI
            this.renderMyIssues();
            this.renderAllIssues();
            
            // Close modal if this issue was open
            if (this.selectedIssue && this.selectedIssue.id === issueId) {
                this.closeModal();
            }
            
            this.showNotification('Issue deleted successfully', 'success');
            
        } catch (error) {
            console.error('Delete issue error:', error);
            this.showNotification('Failed to delete issue', 'error');
        }
    }
    
    filterIssues(status) {
        // Update filter buttons
        const filterButtons = document.querySelectorAll('#my-issues-tab .status-filter-btn');
        filterButtons.forEach(btn => {
            btn.classList.remove('active');
        });
        
        // Find and activate the clicked button
        filterButtons.forEach(btn => {
            if (btn.textContent.toLowerCase().includes(status)) {
                btn.classList.add('active');
            }
        });
        
        // Filter issues
        let filteredIssues = this.issues.myIssues;
        
        if (status !== 'all') {
            filteredIssues = this.issues.myIssues.filter(issue => issue.status === status);
        }
        
        this.renderMyIssues(filteredIssues);
    }
    
    filterAllIssues(status) {
        // Update filter buttons
        const filterButtons = document.querySelectorAll('#all-issues-tab .status-filter-btn');
        filterButtons.forEach(btn => {
            btn.classList.remove('active');
        });
        
        // Find and activate the clicked button
        filterButtons.forEach(btn => {
            if (btn.textContent.toLowerCase().includes(status)) {
                btn.classList.add('active');
            }
        });
        
        // Filter issues
        let filteredIssues = this.issues.allIssues;
        
        if (status !== 'all') {
            filteredIssues = this.issues.allIssues.filter(issue => issue.status === status);
        }
        
        this.renderAllIssues(filteredIssues);
    }
    
    closeModal() {
        document.getElementById('issue-detail-modal').classList.remove('show');
        this.selectedIssue = null;
        const commentInput = document.getElementById('new-comment');
        if (commentInput) commentInput.value = '';
    }
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    showNotification(message, type = 'info') {
        try {
            // Remove existing notifications
            const existingNotifications = document.querySelectorAll('.notification');
            existingNotifications.forEach(notification => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            });
            
            const notification = document.createElement('div');
            notification.className = `notification ${type}`;
            notification.innerHTML = `
                <i class="fas fa-${type === 'error' ? 'exclamation-circle' : type === 'success' ? 'check-circle' : 'info-circle'}"></i>
                <span>${message}</span>
                <button class="notification-close" onclick="this.parentElement.remove()">
                    <i class="fas fa-times"></i>
                </button>
            `;
            
            document.body.appendChild(notification);
            
            // Auto remove after 5 seconds
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.style.animation = 'slideOut 0.3s ease';
                    setTimeout(() => {
                        if (notification.parentNode) {
                            document.body.removeChild(notification);
                        }
                    }, 300);
                }
            }, 5000);
            
        } catch (error) {
            console.error('Error showing notification:', error);
            // Fallback to alert
            alert(message);
        }
    }
    
    showUserNotFound() {
        document.body.innerHTML = `
            <div style="padding: 40px; text-align: center; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                <h2 style="color: #333; margin-bottom: 20px;">User Not Found</h2>
                <p style="color: #666; margin-bottom: 30px;">This user may have been deleted or does not exist.</p>
                <button onclick="window.location.href='/login.html'" style="padding: 12px 30px; background: #0086ca; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
                    Go to Login
                </button>
            </div>
        `;
    }
    
    showError(title, message) {
        document.body.innerHTML = `
            <div style="padding: 40px; text-align: center; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                <h2 style="color: #ef4444; margin-bottom: 20px;">${this.escapeHtml(title)}</h2>
                <p style="color: #666; margin-bottom: 30px;">${this.escapeHtml(message)}</p>
                <button onclick="window.history.back()" style="padding: 12px 30px; background: #6b7280; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; margin-right: 10px;">
                    Go Back
                </button>
                <button onclick="window.location.reload()" style="padding: 12px 30px; background: #0086ca; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
                    Retry
                </button>
            </div>
        `;
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const app = new VsbilIssuesApp();
    window.issuesApp = app;
});

// Export for module usage
export { VsbilIssuesApp };