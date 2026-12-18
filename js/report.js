import { supabase } from './supabase.js';

class ReportsApp {
    constructor() {
        this.params = new URLSearchParams(window.location.search);
        this.activeUser = JSON.parse(localStorage.getItem('activeUser'));
        this.uid = this.params.get('uid') || this.activeUser?.id;
        
        this.currentUser = null;
        this.userProfile = null;
        this.reportsData = {
            invoices: [],
            summary: null,
            previousSummary: null,
            clients: {},
            monthlyData: [],
            trendData: {
                revenue: 0,
                invoices: 0,
                pending: 0,
                avgInvoice: 0
            }
        };
        this.charts = {};
        this.filters = {
            dateRange: 'week',
            reportType: 'overview',
            startDate: null,
            endDate: null,
            chartPeriod: '12'
        };
        
        this.init();
    }
    
    async init() {
        try {
            // Wait for DOM and Chart.js to load
            if (document.readyState === 'loading') {
                await new Promise(resolve => {
                    document.addEventListener('DOMContentLoaded', resolve);
                });
            }
            
            // Wait for Chart.js if it's loaded from CDN
            if (typeof Chart === 'undefined') {
                console.warn('Chart.js not loaded, charts will not work');
            }
            
            if (!await this.checkAuth()) {
                return;
            }
            
            await this.loadUserProfile();
            
            if (!this.currentUser) {
                return;
            }
            
            this.setupUI();
            this.setupEventListeners();
            
            // Load initial data
            await this.loadInitialData();
            
            // Initialize charts only if Chart.js is available
            if (typeof Chart !== 'undefined') {
                this.initializeCharts();
            } else {
                console.warn('Charts disabled: Chart.js not loaded');
            }
            
            // Update UI with loaded data
            this.updateSummaryCards();
            this.updateDataTables();
            
            // Calculate trends
            this.calculateTrends();
            
        } catch (error) {
            console.error('Reports initialization error:', error);
            this.showError('Initialization Error', 'Failed to initialize reports system.');
        }
    }
    
    async checkAuth() {
        try {
            // Try auth service first
            try {
                const { authService } = await import('./auth-service.js');
                const authResult = await authService.checkAuth();
                
                if (authResult.authenticated && authResult.user) {
                    this.activeUser = authResult.user;
                    this.uid = authResult.user.id;
                    this.currentUser = authResult.user;
                    
                    localStorage.setItem('activeUser', JSON.stringify(authResult.user));
                    return true;
                }
            } catch (authError) {
                console.log('Auth service error:', authError);
            }
            
            // Fallback to localStorage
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
            // Try different ID fields
            const { data: user, error } = await supabase
                .from('users')
                .select('*')
                .or(`id.eq.${this.uid},auth_user_id.eq.${this.uid},id.eq.${this.uid}`)
                .maybeSingle();
            
            if (error) {
                console.error('Supabase error loading user:', error);
                this.showUserNotFound();
                return;
            }
            
            if (!user || user.is_deleted) {
                this.showUserNotFound();
                return;
            }
            
            this.currentUser = user;
            this.userProfile = user;
            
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
            
            // Update back button URL
            const backButton = document.getElementById('backToDashboard');
            if (backButton) {
                backButton.href = `./user.html?uid=${this.uid}`;
            }
            
        } catch (error) {
            console.error('Error applying user branding:', error);
        }
    }
    
    setupUI() {
        try {
            // Set current date in footer
            const now = new Date();
            const formattedDate = now.toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });
            const currentDateElement = document.getElementById('currentDate');
            if (currentDateElement) {
                currentDateElement.textContent = formattedDate;
            }
            
            // Setup date range toggle
            this.setupDateRangeToggle();
            
            // Apply saved filters if any
            this.loadSavedFilters();
            
        } catch (error) {
            console.error('Error setting up UI:', error);
        }
    }
    
    setupDateRangeToggle() {
        const dateRangeSelect = document.getElementById('dateRange');
        const customDateRange = document.getElementById('customDateRange');
        
        if (dateRangeSelect && customDateRange) {
            dateRangeSelect.addEventListener('change', () => {
                if (dateRangeSelect.value === 'custom') {
                    customDateRange.style.display = 'block';
                    
                    // Set default dates (last 30 days)
                    const endDate = new Date();
                    const startDate = new Date();
                    startDate.setDate(startDate.getDate() - 30);
                    
                    document.getElementById('startDate').value = startDate.toISOString().split('T')[0];
                    document.getElementById('endDate').value = endDate.toISOString().split('T')[0];
                    
                    this.filters.startDate = startDate;
                    this.filters.endDate = endDate;
                } else {
                    customDateRange.style.display = 'none';
                    this.filters.startDate = null;
                    this.filters.endDate = null;
                }
                this.filters.dateRange = dateRangeSelect.value;
            });
        }
    }
    
    loadSavedFilters() {
        try {
            const savedFilters = localStorage.getItem(`report_filters_${this.uid}`);
            if (savedFilters) {
                const parsedFilters = JSON.parse(savedFilters);
                this.filters = { ...this.filters, ...parsedFilters };
                
                const dateRangeSelect = document.getElementById('dateRange');
                const reportTypeSelect = document.getElementById('reportType');
                const chartPeriodSelect = document.getElementById('chartPeriod');
                
                if (dateRangeSelect) dateRangeSelect.value = this.filters.dateRange;
                if (reportTypeSelect) reportTypeSelect.value = this.filters.reportType;
                if (chartPeriodSelect) chartPeriodSelect.value = this.filters.chartPeriod;
                
                if (this.filters.dateRange === 'custom') {
                    const customDateRange = document.getElementById('customDateRange');
                    if (customDateRange) {
                        customDateRange.style.display = 'block';
                    }
                    if (this.filters.startDate) {
                        document.getElementById('startDate').value = this.filters.startDate;
                    }
                    if (this.filters.endDate) {
                        document.getElementById('endDate').value = this.filters.endDate;
                    }
                }
            }
        } catch (error) {
            console.error('Error loading saved filters:', error);
        }
    }
    
    saveFilters() {
        try {
            localStorage.setItem(`report_filters_${this.uid}`, JSON.stringify(this.filters));
        } catch (error) {
            console.error('Error saving filters:', error);
        }
    }
    
    setupEventListeners() {
        // Generate report button
        const generateBtn = document.getElementById('generateReportBtn');
        if (generateBtn) {
            generateBtn.addEventListener('click', () => this.generateReport());
        }
        
        // Reset filters button
        const resetBtn = document.getElementById('resetFiltersBtn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => this.resetFilters());
        }
        
        // Export buttons
        const exportPrintBtn = document.getElementById('exportPrintBtn');
        if (exportPrintBtn) {
            exportPrintBtn.addEventListener('click', () => this.exportReport('print'));
        }
        
        // Back button
        const backBtn = document.getElementById('backToDashboard');
        if (backBtn) {
            backBtn.addEventListener('click', (e) => {
                e.preventDefault();
                window.location.href = `./user.html?uid=${this.uid}`;
            });
        }
    }
    
    async loadInitialData() {
        try {
            if (!this.uid) {
                throw new Error('No user ID available');
            }
            
            console.log('Loading data for user:', this.uid);
            
            // Load invoices data
            const { data: invoices, error } = await supabase
                .from('invoices')
                .select('*')
                .eq('user_id', this.uid)
                .order('created_at', { ascending: false });
            
            if (error) {
                console.error('Supabase error loading invoices:', error);
                throw error;
            }
            
            console.log('Loaded invoices:', invoices?.length || 0);
            
            this.reportsData.invoices = invoices || [];
            
            // Calculate summary statistics
            this.calculateSummaryStats();
            
            // Calculate client data
            this.calculateClientData();
            
            // Calculate monthly data
            this.calculateMonthlyData();
            
        } catch (error) {
            console.error('Error loading initial data:', error);
            this.reportsData.invoices = [];
            this.reportsData.summary = {
                totalRevenue: 0,
                totalInvoices: 0,
                avgInvoice: 0,
                pendingInvoices: 0
            };
            this.reportsData.previousSummary = {
                totalRevenue: 0,
                totalInvoices: 0,
                avgInvoice: 0,
                pendingInvoices: 0
            };
            this.reportsData.clients = {};
            this.reportsData.monthlyData = [];
            
            // Show user-friendly message
            this.showNotification('Could not load report data. Please check your connection.', 'error');
        }
    }
    
    calculateSummaryStats() {
        const invoices = this.reportsData.invoices;
        
        let totalRevenue = 0;
        let totalInvoices = invoices.length;
        let pendingInvoices = 0;
        
        invoices.forEach(invoice => {
            totalRevenue += parseFloat(invoice.total) || 0;
            
            // Check if invoice is pending
            if (!invoice.paid_at || invoice.paid_at === '' || invoice.paid_at === null) {
                pendingInvoices++;
            }
        });
        
        const avgInvoice = totalInvoices > 0 ? totalRevenue / totalInvoices : 0;
        
        this.reportsData.summary = {
            totalRevenue,
            totalInvoices,
            avgInvoice: parseFloat(avgInvoice.toFixed(2)),
            pendingInvoices
        };
    }
    
    calculateTrends() {
        // For now, using placeholder trends
        // In a real app, compare with previous period
        this.reportsData.trendData = {
            revenue: 12.5,
            invoices: 8.1,
            pending: -3.2,
            avgInvoice: 5.3
        };
    }
    
    calculateClientData() {
        const invoices = this.reportsData.invoices;
        const clients = {};
        
        invoices.forEach(invoice => {
            const clientName = invoice.customer_name || 'Unknown Client';
            
            if (!clients[clientName]) {
                clients[clientName] = {
                    name: clientName,
                    totalSpent: 0,
                    invoiceCount: 0,
                    lastInvoice: invoice.date || invoice.created_at
                };
            }
            
            clients[clientName].totalSpent += parseFloat(invoice.total) || 0;
            clients[clientName].invoiceCount++;
            
            const invoiceDate = new Date(invoice.date || invoice.created_at);
            const lastDate = new Date(clients[clientName].lastInvoice);
            
            if (invoiceDate > lastDate) {
                clients[clientName].lastInvoice = invoice.date || invoice.created_at;
            }
        });
        
        this.reportsData.clients = clients;
    }
    
    calculateMonthlyData() {
        const invoices = this.reportsData.invoices;
        const monthlyData = {};
        
        invoices.forEach(invoice => {
            const date = new Date(invoice.date || invoice.created_at);
            const monthYear = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
            
            if (!monthlyData[monthYear]) {
                monthlyData[monthYear] = {
                    month: monthYear,
                    revenue: 0,
                    invoices: 0,
                    pending: 0
                };
            }
            
            monthlyData[monthYear].revenue += parseFloat(invoice.total) || 0;
            monthlyData[monthYear].invoices++;
            
            if (!invoice.paid_at || invoice.paid_at === '' || invoice.paid_at === null) {
                monthlyData[monthYear].pending++;
            }
        });
        
        // Convert to array and sort
        this.reportsData.monthlyData = Object.values(monthlyData)
            .sort((a, b) => a.month.localeCompare(b.month));
    }
    
    initializeCharts() {
        try {
            if (typeof Chart === 'undefined') {
                console.error('Chart.js is not loaded');
                return;
            }
            
            // Revenue Trend Chart
            const revenueCtx = document.getElementById('revenueChart');
            if (revenueCtx) {
                const chartPeriod = parseInt(this.filters.chartPeriod) || 12;
                const monthlyData = this.reportsData.monthlyData.slice(-chartPeriod);
                
                // Create labels for the last X months if no data
                let labels = [];
                let data = [];
                
                if (monthlyData.length === 0) {
                    // Create placeholder data for last 6 months
                    const now = new Date();
                    for (let i = 5; i >= 0; i--) {
                        const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
                        labels.push(date.toLocaleDateString('en-US', { month: 'short' }));
                        data.push(0);
                    }
                } else {
                    labels = monthlyData.map(d => {
                        const [year, month] = d.month.split('-');
                        return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short' });
                    });
                    data = monthlyData.map(d => d.revenue);
                }
                
                this.charts.revenue = new Chart(revenueCtx.getContext('2d'), {
                    type: 'line',
                    data: {
                        labels: labels,
                        datasets: [{
                            label: 'Revenue ($)',
                            data: data,
                            borderColor: '#0086ca',
                            backgroundColor: 'rgba(0, 134, 202, 0.1)',
                            borderWidth: 2,
                            fill: true,
                            tension: 0.4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                display: false
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                grid: {
                                    color: 'rgba(0, 0, 0, 0.05)'
                                },
                                ticks: {
                                    callback: function(value) {
                                        return '$' + value.toLocaleString();
                                    }
                                }
                            },
                            x: {
                                grid: {
                                    display: false
                                }
                            }
                        }
                    }
                });
            }
            
        } catch (error) {
            console.error('Error initializing charts:', error);
        }
    }
    
    updateSummaryCards() {
        try {
            const summary = this.reportsData.summary;
            const trends = this.reportsData.trendData;
            
            // Total Revenue
            const revenueDisplay = document.getElementById('totalRevenueDisplay');
            const revenueChangeDisplay = document.getElementById('revenueChangeDisplay');
            if (revenueDisplay) {
                revenueDisplay.textContent = `$${summary.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
            if (revenueChangeDisplay) {
                const positive = trends.revenue >= 0;
                revenueChangeDisplay.innerHTML = `<i class="fas fa-arrow-${positive ? 'up' : 'down'}"></i> ${Math.abs(trends.revenue).toFixed(1)}%`;
                revenueChangeDisplay.className = `summary-card-change ${positive ? 'positive' : 'negative'}`;
            }
            
            // Pending Invoices
            const pendingDisplay = document.getElementById('pendingCountDisplay');
            const pendingChangeDisplay = document.getElementById('pendingChangeDisplay');
            if (pendingDisplay) {
                pendingDisplay.textContent = summary.pendingInvoices.toString();
            }
            if (pendingChangeDisplay) {
                const positive = trends.pending <= 0; // Negative is good for pending
                pendingChangeDisplay.innerHTML = `<i class="fas fa-arrow-${positive ? 'down' : 'up'}"></i> ${Math.abs(trends.pending).toFixed(1)}%`;
                pendingChangeDisplay.className = `summary-card-change ${positive ? 'positive' : 'negative'}`;
            }
            
            // Average Invoice
            const avgInvoiceDisplay = document.getElementById('avgInvoiceDisplay');
            const avgInvoiceChangeDisplay = document.getElementById('avgInvoiceChangeDisplay');
            if (avgInvoiceDisplay) {
                avgInvoiceDisplay.textContent = `$${summary.avgInvoice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
            if (avgInvoiceChangeDisplay) {
                const positive = trends.avgInvoice >= 0;
                avgInvoiceChangeDisplay.innerHTML = `<i class="fas fa-arrow-${positive ? 'up' : 'down'}"></i> ${Math.abs(trends.avgInvoice).toFixed(1)}%`;
                avgInvoiceChangeDisplay.className = `summary-card-change ${positive ? 'positive' : 'negative'}`;
            }
            
            // Total Invoices
            const totalInvoicesDisplay = document.getElementById('totalInvoicesDisplay');
            const invoicesChangeDisplay = document.getElementById('invoicesChangeDisplay');
            if (totalInvoicesDisplay) {
                totalInvoicesDisplay.textContent = summary.totalInvoices.toString();
            }
            if (invoicesChangeDisplay) {
                const positive = trends.invoices >= 0;
                invoicesChangeDisplay.innerHTML = `<i class="fas fa-arrow-${positive ? 'up' : 'down'}"></i> ${Math.abs(trends.invoices).toFixed(1)}%`;
                invoicesChangeDisplay.className = `summary-card-change ${positive ? 'positive' : 'negative'}`;
            }
            
        } catch (error) {
            console.error('Error updating summary cards:', error);
        }
    }
    
    updateDataTables() {
        try {
            // Recent Invoices Table
            const invoicesBody = document.getElementById('recentInvoicesBody');
            if (invoicesBody) {
                const recentInvoices = this.reportsData.invoices.slice(0, 10);
                
                if (recentInvoices.length === 0) {
                    invoicesBody.innerHTML = `
                        <tr>
                            <td colspan="5" style="text-align: center; padding: 2rem;">
                                No invoices found
                            </td>
                        </tr>
                    `;
                } else {
                    invoicesBody.innerHTML = recentInvoices.map(invoice => `
                        <tr>
                            <td>${this.formatInvoiceNumber(invoice.id)}</td>
                            <td>${this.escapeHtml(invoice.customer_name || 'Unknown Client')}</td>
                            <td>${new Date(invoice.date || invoice.created_at).toLocaleDateString('en-US')}</td>
                            <td>$${(parseFloat(invoice.total) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td>
                                <span class="status-badge ${invoice.paid_at ? 'status-paid' : 'status-pending'}">
                                    ${invoice.paid_at ? 'Paid' : 'Pending'}
                                </span>
                            </td>
                        </tr>
                    `).join('');
                }
            }
            
            // Top Clients Table
            const clientsBody = document.getElementById('topClientsBody');
            if (clientsBody) {
                const clients = Object.values(this.reportsData.clients)
                    .sort((a, b) => b.totalSpent - a.totalSpent)
                    .slice(0, 10);
                
                if (clients.length === 0) {
                    clientsBody.innerHTML = `
                        <tr>
                            <td colspan="4" style="text-align: center; padding: 2rem;">
                                No client data available
                            </td>
                        </tr>
                    `;
                } else {
                    clientsBody.innerHTML = clients.map(client => `
                        <tr>
                            <td>${this.escapeHtml(client.name)}</td>
                            <td>$${client.totalSpent.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td>${client.invoiceCount}</td>
                            <td>${new Date(client.lastInvoice).toLocaleDateString('en-US')}</td>
                        </tr>
                    `).join('');
                }
            }
            
        } catch (error) {
            console.error('Error updating data tables:', error);
        }
    }
    
    formatInvoiceNumber(id) {
        if (!id) return 'INV-0000';
        const shortId = id.substring(0, 8).toUpperCase();
        return `INV-${shortId}`;
    }
    
    async generateReport() {
        try {
            // Update filters from UI
            const dateRangeSelect = document.getElementById('dateRange');
            if (dateRangeSelect) {
                this.filters.dateRange = dateRangeSelect.value;
            }
            
            this.saveFilters();
            
            // Show loading state
            const generateBtn = document.getElementById('generateReportBtn');
            if (generateBtn) {
                const originalText = generateBtn.innerHTML;
                generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
                generateBtn.disabled = true;
                
                // Reload data
                await this.loadInitialData();
                
                // Calculate trends
                this.calculateTrends();
                
                // Update charts and tables
                this.updateCharts();
                this.updateSummaryCards();
                this.updateDataTables();
                
                // Reset button
                setTimeout(() => {
                    generateBtn.innerHTML = originalText;
                    generateBtn.disabled = false;
                    
                    this.showNotification('Report generated successfully!', 'success');
                }, 500);
            }
            
        } catch (error) {
            console.error('Error generating report:', error);
            this.showNotification('Error generating report. Please try again.', 'error');
            
            // Reset button
            const generateBtn = document.getElementById('generateReportBtn');
            if (generateBtn) {
                generateBtn.innerHTML = '<i class="fas fa-chart-line"></i> Generate Report';
                generateBtn.disabled = false;
            }
        }
    }
    
    updateCharts() {
        try {
            // Update revenue chart
            if (this.charts.revenue) {
                const chartPeriod = parseInt(this.filters.chartPeriod) || 12;
                const monthlyData = this.reportsData.monthlyData.slice(-chartPeriod);
                
                let labels = [];
                let data = [];
                
                if (monthlyData.length === 0) {
                    const now = new Date();
                    for (let i = 5; i >= 0; i--) {
                        const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
                        labels.push(date.toLocaleDateString('en-US', { month: 'short' }));
                        data.push(0);
                    }
                } else {
                    labels = monthlyData.map(d => {
                        const [year, month] = d.month.split('-');
                        return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short' });
                    });
                    data = monthlyData.map(d => d.revenue);
                }
                
                this.charts.revenue.data.labels = labels;
                this.charts.revenue.data.datasets[0].data = data;
                this.charts.revenue.update();
            }
            
        } catch (error) {
            console.error('Error updating charts:', error);
        }
    }
    
    resetFilters() {
        try {
            const dateRangeSelect = document.getElementById('dateRange');
            if (dateRangeSelect) {
                dateRangeSelect.value = 'week';
            }
            
            const customDateRange = document.getElementById('customDateRange');
            if (customDateRange) {
                customDateRange.style.display = 'none';
            }
            
            this.filters = {
                dateRange: 'week',
                reportType: 'overview',
                startDate: null,
                endDate: null,
                chartPeriod: '12'
            };
            
            this.saveFilters();
            
            this.showNotification('Filters have been reset', 'info');
            
        } catch (error) {
            console.error('Error resetting filters:', error);
            this.showNotification('Error resetting filters', 'error');
        }
    }
    
    exportReport(format) {
        try {
            if (format === 'print') {
                window.print();
                return;
            }
            
            this.showNotification(`Export to ${format} is not implemented yet`, 'info');
            
        } catch (error) {
            console.error('Error exporting report:', error);
            this.showNotification('Error exporting report', 'error');
        }
    }
    
    showNotification(message, type = 'info') {
        try {
            // Create notification
            const notification = document.createElement('div');
            notification.className = `notification notification-${type}`;
            notification.innerHTML = `
                <span>${message}</span>
                <button onclick="this.parentElement.remove()" class="notification-close">
                    <i class="fas fa-times"></i>
                </button>
            `;
            
            // Add styles if not already present
            if (!document.getElementById('notification-styles')) {
                const style = document.createElement('style');
                style.id = 'notification-styles';
                style.textContent = `
                    .notification {
                        position: fixed;
                        top: 20px;
                        right: 20px;
                        padding: 15px 20px;
                        border-radius: 6px;
                        color: white;
                        z-index: 1000;
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        animation: slideIn 0.3s ease;
                        max-width: 300px;
                    }
                    .notification-info {
                        background: #0086ca;
                    }
                    .notification-success {
                        background: #10b981;
                    }
                    .notification-error {
                        background: #ef4444;
                    }
                    .notification-warning {
                        background: #f59e0b;
                    }
                    .notification-close {
                        background: none;
                        border: none;
                        color: white;
                        cursor: pointer;
                        padding: 0;
                        margin-left: auto;
                    }
                    @keyframes slideIn {
                        from { transform: translateX(100%); opacity: 0; }
                        to { transform: translateX(0); opacity: 1; }
                    }
                `;
                document.head.appendChild(style);
            }
            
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
            alert(message);
        }
    }
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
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
                <button onclick="window.location.reload()" style="padding: 12px 30px; background: #0086ca; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
                    Retry
                </button>
            </div>
        `;
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    // Check if supabase is available
    if (typeof supabase === 'undefined') {
        console.error('Supabase client is not properly initialized');
        document.body.innerHTML = `
            <div style="padding: 40px; text-align: center;">
                <h2>Configuration Error</h2>
                <p>Supabase client is not properly configured.</p>
                <p>Please check your supabase.js file.</p>
            </div>
        `;
        return;
    }
    
    try {
        const app = new ReportsApp();
        window.reportsApp = app;
    } catch (error) {
        console.error('Failed to initialize ReportsApp:', error);
        document.body.innerHTML = `
            <div style="padding: 40px; text-align: center;">
                <h2>Initialization Error</h2>
                <p>Failed to initialize the reports application.</p>
                <p>Error: ${error.message}</p>
            </div>
        `;
    }
});