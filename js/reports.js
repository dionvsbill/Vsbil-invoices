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
            clients: {},
            monthlyData: []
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
            
            this.setupUI();
            this.setupEventListeners();
            
            // Load initial data
            await this.loadInitialData();
            
            // Initialize charts
            this.initializeCharts();
            
            // Update UI with loaded data
            this.updateSummaryCards();
            this.updateDataTables();
            
        } catch (error) {
            console.error('Reports initialization error:', error);
            this.showError('Initialization Error', 'Failed to initialize reports system.');
        }
    }
    
    async checkAuth() {
        try {
            const { authService } = await import('./auth-service.js');
            const authResult = await authService.checkAuth();
            if (!authResult?.authenticated || !authResult.user?.id) {
                this.showLoginRedirect();
                return false;
            }

            // Never trust a uid query parameter or cached localStorage profile as authentication.
            this.activeUser = authResult.user;
            this.currentUser = authResult.user;
            this.uid = authResult.user.id;
            localStorage.setItem('activeUser', JSON.stringify(authResult.user));
            return true;
        } catch (error) {
            console.error('Reports authentication check failed:', error);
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
            const logoUrl = user.logo_url || 'assets/vsbil-logo.svg';
            const logos = document.querySelectorAll('.logo');
            logos.forEach(logo => {
                if (logo) logo.src = logoUrl;
            });
            
            const favicon = document.getElementById('dynamicFavicon');
            if (favicon) favicon.href = logoUrl;
            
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
            // Set current date in footer
            const now = new Date();
            const formattedDate = now.toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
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
        const customEndDate = document.getElementById('customEndDate');
        
        if (dateRangeSelect && customDateRange && customEndDate) {
            dateRangeSelect.addEventListener('change', () => {
                if (dateRangeSelect.value === 'custom') {
                    customDateRange.style.display = 'block';
                    customEndDate.style.display = 'block';
                    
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
                    customEndDate.style.display = 'none';
                    this.filters.startDate = null;
                    this.filters.endDate = null;
                }
                this.filters.dateRange = dateRangeSelect.value;
            });
        }
    }
    
    loadSavedFilters() {
        try {
            const savedFilters = JSON.parse(localStorage.getItem(`report_filters_${this.uid}`));
            if (savedFilters) {
                this.filters = { ...this.filters, ...savedFilters };
                
                const dateRangeSelect = document.getElementById('dateRange');
                const reportTypeSelect = document.getElementById('reportType');
                const chartPeriodSelect = document.getElementById('chartPeriod');
                
                if (dateRangeSelect) dateRangeSelect.value = this.filters.dateRange;
                if (reportTypeSelect) reportTypeSelect.value = this.filters.reportType;
                if (chartPeriodSelect) chartPeriodSelect.value = this.filters.chartPeriod;
                
                if (this.filters.dateRange === 'custom') {
                    const customDateRange = document.getElementById('customDateRange');
                    const customEndDate = document.getElementById('customEndDate');
                    if (customDateRange && customEndDate) {
                        customDateRange.style.display = 'block';
                        customEndDate.style.display = 'block';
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
        const exportPdfBtn = document.getElementById('exportPdfBtn');
        if (exportPdfBtn) {
            exportPdfBtn.addEventListener('click', () => this.exportReport('pdf'));
        }
        
        const exportExcelBtn = document.getElementById('exportExcelBtn');
        if (exportExcelBtn) {
            exportExcelBtn.addEventListener('click', () => this.exportReport('excel'));
        }
        
        const exportCsvBtn = document.getElementById('exportCsvBtn');
        if (exportCsvBtn) {
            exportCsvBtn.addEventListener('click', () => this.exportReport('csv'));
        }
        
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
        
        // Date range and custom date filters
        const dateRangeSelect = document.getElementById('dateRange');
        const customDateRange = document.getElementById('customDateRange');
        const customEndDate = document.getElementById('customEndDate');
        const startDateInput = document.getElementById('startDate');
        const endDateInput = document.getElementById('endDate');
        const updateCustomVisibility = () => {
            const custom = dateRangeSelect?.value === 'custom';
            if (customDateRange) customDateRange.style.display = custom ? 'block' : 'none';
            if (customEndDate) customEndDate.style.display = custom ? 'block' : 'none';
        };
        if (dateRangeSelect) {
            updateCustomVisibility();
            dateRangeSelect.addEventListener('change', () => {
                this.filters.dateRange = dateRangeSelect.value;
                updateCustomVisibility();
                this.saveFilters();
            });
        }
        [startDateInput, endDateInput].forEach(input => {
            input?.addEventListener('change', () => {
                this.filters.startDate = startDateInput?.value || null;
                this.filters.endDate = endDateInput?.value || null;
                this.saveFilters();
            });
        });

        // Real-time filter changes
        const reportTypeSelect = document.getElementById('reportType');
        if (reportTypeSelect) {
            reportTypeSelect.addEventListener('change', () => {
                this.filters.reportType = reportTypeSelect.value;
                this.saveFilters();
                this.updateReportContent();
            });
        }
        
        // Chart period change
        const chartPeriodSelect = document.getElementById('chartPeriod');
        if (chartPeriodSelect) {
            chartPeriodSelect.addEventListener('change', () => {
                this.filters.chartPeriod = chartPeriodSelect.value;
                this.saveFilters();
                this.updateRevenueChart();
            });
        }
    }
    
    async loadInitialData() {
        try {
            // Load invoices data
            const { data: invoices, error } = await supabase
                .from('invoices')
                .select('*, invoice_items(*)')
                .eq('user_id', this.uid)
                .order('created_at', { ascending: false });
            
            if (error) throw error;
            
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
                totalItems: 0
            };
            this.reportsData.clients = {};
            this.reportsData.monthlyData = [];
        }
    }
    
    getFilteredInvoices() {
        const invoices = this.reportsData.invoices || [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const toIsoDate = date => {
            const copy = new Date(date);
            copy.setHours(0, 0, 0, 0);
            return `${copy.getFullYear()}-${String(copy.getMonth() + 1).padStart(2, '0')}-${String(copy.getDate()).padStart(2, '0')}`;
        };

        let start = null;
        let end = toIsoDate(today);
        const range = this.filters.dateRange || 'week';
        if (range === 'today') {
            start = toIsoDate(today);
        } else if (range === 'week') {
            const monday = new Date(today);
            monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
            start = toIsoDate(monday);
        } else if (range === 'month') {
            start = toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
        } else if (range === 'quarter') {
            start = toIsoDate(new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1));
        } else if (range === 'year') {
            start = toIsoDate(new Date(today.getFullYear(), 0, 1));
        } else if (range === 'custom') {
            start = this.filters.startDate || null;
            end = this.filters.endDate || null;
        } else {
            return invoices;
        }

        if (range === 'custom' && (!start || !end)) return invoices;
        return invoices.filter(invoice => {
            const invoiceDate = String(invoice.date || invoice.created_at || '').slice(0, 10);
            return invoiceDate && (!start || invoiceDate >= start) && (!end || invoiceDate <= end);
        });
    }

    getPreviousPeriodInvoices() {
        const parseLocalDate = value => {
            if (!value) return null;
            const raw = String(value).slice(0, 10);
            const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const date = match
                ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
                : new Date(value);
            return Number.isNaN(date.getTime())
                ? null
                : new Date(date.getFullYear(), date.getMonth(), date.getDate());
        };
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const range = this.filters.dateRange || 'week';
        let previousStart = null;
        let previousEnd = null;

        if (range === 'today') {
            previousEnd = new Date(today);
            previousStart = new Date(today);
            previousStart.setDate(previousStart.getDate() - 1);
        } else if (range === 'week') {
            const currentStart = new Date(today);
            currentStart.setDate(currentStart.getDate() - ((currentStart.getDay() + 6) % 7));
            previousStart = new Date(currentStart);
            previousStart.setDate(previousStart.getDate() - 7);
            previousEnd = new Date(tomorrow);
            previousEnd.setDate(previousEnd.getDate() - 7);
        } else if (range === 'month') {
            previousStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const daysInPreviousMonth = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
            const comparisonDay = Math.min(today.getDate(), daysInPreviousMonth);
            previousEnd = new Date(previousStart.getFullYear(), previousStart.getMonth(), comparisonDay + 1);
        } else if (range === 'quarter') {
            const currentQuarterStartMonth = Math.floor(today.getMonth() / 3) * 3;
            const currentQuarterStart = new Date(today.getFullYear(), currentQuarterStartMonth, 1);
            const elapsedDays = Math.round((tomorrow - currentQuarterStart) / 86400000);
            previousStart = new Date(today.getFullYear(), currentQuarterStartMonth - 3, 1);
            const previousQuarterEnd = new Date(today.getFullYear(), currentQuarterStartMonth, 1);
            previousEnd = new Date(previousStart);
            previousEnd.setDate(previousEnd.getDate() + elapsedDays);
            if (previousEnd > previousQuarterEnd) previousEnd = previousQuarterEnd;
        } else if (range === 'year') {
            previousStart = new Date(today.getFullYear() - 1, 0, 1);
            const elapsedDays = Math.round((tomorrow - new Date(today.getFullYear(), 0, 1)) / 86400000);
            previousEnd = new Date(previousStart);
            previousEnd.setDate(previousEnd.getDate() + elapsedDays);
            const currentYearStart = new Date(today.getFullYear(), 0, 1);
            if (previousEnd > currentYearStart) previousEnd = currentYearStart;
        } else if (range === 'custom') {
            const start = parseLocalDate(this.filters.startDate);
            const customEnd = parseLocalDate(this.filters.endDate);
            if (!start || !customEnd || customEnd < start) return [];
            const durationDays = Math.max(1, Math.round((customEnd - start) / 86400000) + 1);
            previousStart = new Date(start);
            previousStart.setDate(previousStart.getDate() - durationDays);
            previousEnd = new Date(start);
        } else {
            return [];
        }

        if (!previousStart || !previousEnd) return [];
        return (this.reportsData.invoices || []).filter(invoice => {
            const date = parseLocalDate(invoice.date || invoice.created_at);
            return date && date >= previousStart && date < previousEnd;
        });
    }

    calculateSummaryStats() {
        const summarize = invoices => {
            const totalInvoices = invoices.length;
            const totalRevenue = invoices.reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
            const totalItems = invoices.reduce((count, invoice) => count + (invoice.invoice_items?.length || 0), 0);
            return {
                totalRevenue,
                totalInvoices,
                avgInvoice: totalInvoices ? totalRevenue / totalInvoices : 0,
                totalItems
            };
        };

        this.reportsData.summary = summarize(this.getFilteredInvoices());
        this.reportsData.previousSummary = summarize(this.getPreviousPeriodInvoices());
    }
    
    calculateClientData() {
        const invoices = this.getFilteredInvoices();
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
            
            clients[clientName].totalSpent += invoice.total || 0;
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
                    invoices: 0
                };
            }
            
            monthlyData[monthYear].revenue += invoice.total || 0;
            monthlyData[monthYear].invoices++;
        });
        
        // Convert to array and sort
        this.reportsData.monthlyData = Object.values(monthlyData)
            .sort((a, b) => a.month.localeCompare(b.month));
    }
    
    initializeCharts() {
        try {
            // Revenue Trend Chart
            const revenueCtx = document.getElementById('revenueChart');
            if (revenueCtx) {
                const chartPeriod = parseInt(this.filters.chartPeriod) || 12;
                const monthlyData = this.reportsData.monthlyData.slice(-chartPeriod);
                
                this.charts.revenue = new Chart(revenueCtx.getContext('2d'), {
                    type: 'line',
                    data: {
                        labels: monthlyData.map(d => {
                            const [year, month] = d.month.split('-');
                            return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
                        }),
                        datasets: [{
                            label: 'Revenue (GHS)',
                            data: monthlyData.map(d => d.revenue),
                            borderColor: '#0086ca',
                            backgroundColor: 'rgba(0, 134, 202, 0.1)',
                            borderWidth: 3,
                            fill: true,
                            tension: 0.4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                display: true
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
                                        return 'GHS ' + value.toLocaleString();
                                    }
                                }
                            },
                            x: {
                                grid: {
                                    color: 'rgba(0, 0, 0, 0.05)'
                                }
                            }
                        }
                    }
                });
            }
            
            // Monthly Performance Chart
            const monthlyCtx = document.getElementById('monthlyChart');
            if (monthlyCtx) {
                const chartPeriod = parseInt(this.filters.chartPeriod) || 12;
                const monthlyData = this.reportsData.monthlyData.slice(-chartPeriod);
                
                this.charts.monthly = new Chart(monthlyCtx.getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels: monthlyData.map(d => {
                            const [year, month] = d.month.split('-');
                            return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short' });
                        }),
                        datasets: [
                            {
                                label: 'Revenue',
                                data: monthlyData.map(d => d.revenue),
                                backgroundColor: '#0086ca',
                                borderColor: '#0069a0',
                                borderWidth: 1
                            },
                            {
                                label: 'Invoices',
                                data: monthlyData.map(d => d.invoices),
                                backgroundColor: '#10b981',
                                borderColor: '#0da271',
                                borderWidth: 1
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                display: true,
                                position: 'top'
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                grid: {
                                    color: 'rgba(0, 0, 0, 0.05)'
                                }
                            },
                            x: {
                                grid: {
                                    color: 'rgba(0, 0, 0, 0.05)'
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
            
            // Total Revenue
            const revenueDisplay = document.getElementById('totalRevenueDisplay');
            if (revenueDisplay) {
                revenueDisplay.textContent = `GHS ${summary.totalRevenue.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
            
            // Invoice Items
            const pendingDisplay = document.getElementById('pendingCountDisplay');
            if (pendingDisplay) {
                pendingDisplay.textContent = (summary.totalItems || 0).toString();
            }
            
            // Average Invoice
            const avgInvoiceDisplay = document.getElementById('avgInvoiceDisplay');
            if (avgInvoiceDisplay) {
                avgInvoiceDisplay.textContent = `GHS ${summary.avgInvoice.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
            
            // Total Invoices
            const totalInvoicesDisplay = document.getElementById('totalInvoicesDisplay');
            if (totalInvoicesDisplay) {
                totalInvoicesDisplay.textContent = summary.totalInvoices.toString();
            }
            
            // Update trend indicators (simplified - in production you'd compare with previous period)
            this.updateTrendIndicators();
            
        } catch (error) {
            console.error('Error updating summary cards:', error);
        }
    }
    
    updateTrendIndicators() {
        try {
            const current = this.reportsData.summary || {};
            const previous = this.reportsData.previousSummary || {};
            const metrics = [
                { value: Number(current.totalRevenue) || 0, previous: Number(previous.totalRevenue) || 0 },
                { value: Number(current.totalItems) || 0, previous: Number(previous.totalItems) || 0 },
                { value: Number(current.avgInvoice) || 0, previous: Number(previous.avgInvoice) || 0 },
                { value: Number(current.totalInvoices) || 0, previous: Number(previous.totalInvoices) || 0 }
            ];

            document.querySelectorAll('.summary-card-change').forEach((element, index) => {
                const metric = metrics[index];
                if (!metric) return;
                const { value, previous: prior } = metric;
                element.className = 'summary-card-change';

                if (prior === 0) {
                    element.textContent = value > 0
                        ? 'New in this period · no previous baseline'
                        : '0% change vs previous period';
                    if (value > 0) element.classList.add('positive');
                    return;
                }

                const percent = ((value - prior) / prior) * 100;
                const rounded = Math.abs(percent).toFixed(1);
                const direction = percent > 0 ? '↑' : percent < 0 ? '↓' : '→';
                element.textContent = `${direction} ${rounded}% vs previous period`;
                if (percent > 0) element.classList.add('positive');
                if (percent < 0) element.classList.add('negative');
            });
        } catch (error) {
            console.error('Error calculating report period comparisons:', error);
        }
    }
    
    updateDataTables() {
        try {
            // Recent Invoices Table
            const invoicesBody = document.getElementById('recentInvoicesBody');
            if (invoicesBody) {
                const recentInvoices = this.getFilteredInvoices().slice(0, 10);
                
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
                            <td>${new Date(invoice.date || invoice.created_at).toISOString().split('T')[0]}</td>
                            <td>GHS ${(invoice.total || 0).toFixed(2)}</td>
                            <td>
                                <span class="status-badge status-recorded">
                                    ${'Recorded'}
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
                            <td>GHS ${client.totalSpent.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td>${client.invoiceCount}</td>
                            <td>${new Date(client.lastInvoice).toISOString().split('T')[0]}</td>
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
    
    getStatusText(status) {
        const statusMap = {
            'pending': 'Pending',
            'paid': 'Paid',
            'overdue': 'Overdue',
            'draft': 'Draft'
        };
        return statusMap[status] || 'Pending';
    }
    
    updateReportContent() {
        try {
            const type = this.filters.reportType || 'overview';
            const summary = document.querySelector('.report-summary');
            const charts = document.querySelector('.charts-section');
            const recentCard = document.getElementById('recentInvoicesTable')?.closest('.table-card');
            const clientsCard = document.getElementById('topClientsTable')?.closest('.table-card');
            const tables = document.querySelector('.data-tables');

            if (summary) summary.style.display = 'grid';
            if (charts) charts.style.display = type === 'invoices' || type === 'clients' ? 'none' : 'grid';
            if (tables) tables.style.display = type === 'revenue' ? 'none' : 'grid';
            if (recentCard) recentCard.style.display = type === 'clients' ? 'none' : 'block';
            if (clientsCard) clientsCard.style.display = type === 'invoices' ? 'none' : 'block';
        } catch (error) {
            console.error('Error updating report content:', error);
        }
    }
    
    async generateReport() {
        try {
            // Update filters from UI
            const dateRangeSelect = document.getElementById('dateRange');
            const reportTypeSelect = document.getElementById('reportType');
            const chartPeriodSelect = document.getElementById('chartPeriod');
            
            this.filters.dateRange = dateRangeSelect.value;
            this.filters.reportType = reportTypeSelect.value;
            this.filters.chartPeriod = chartPeriodSelect.value;
            
            if (this.filters.dateRange === 'custom') {
                const startDateInput = document.getElementById('startDate');
                const endDateInput = document.getElementById('endDate');
                if (!startDateInput?.value || !endDateInput?.value || startDateInput.value > endDateInput.value) {
                    this.showNotification('Choose a valid start and end date for the custom report.', 'error');
                    return;
                }
                this.filters.startDate = startDateInput.value;
                this.filters.endDate = endDateInput.value;
            }
            
            this.saveFilters();
            
            // Show loading state
            const generateBtn = document.getElementById('generateReportBtn');
            const originalText = generateBtn.innerHTML;
            generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
            generateBtn.disabled = true;
            
            // Reload data
            await this.loadInitialData();
            
            // Update charts and tables
            this.updateCharts();
            this.updateSummaryCards();
            this.updateDataTables();
            this.updateReportContent();
            
            // Reset button
            setTimeout(() => {
                generateBtn.innerHTML = originalText;
                generateBtn.disabled = false;
                
                this.showNotification('Report generated successfully!', 'success');
            }, 1000);
            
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
                
                this.charts.revenue.data.labels = monthlyData.map(d => {
                    const [year, month] = d.month.split('-');
                    return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
                });
                this.charts.revenue.data.datasets[0].data = monthlyData.map(d => d.revenue);
                this.charts.revenue.update();
            }
            
            // Update monthly chart
            if (this.charts.monthly) {
                const chartPeriod = parseInt(this.filters.chartPeriod) || 12;
                const monthlyData = this.reportsData.monthlyData.slice(-chartPeriod);
                
                this.charts.monthly.data.labels = monthlyData.map(d => {
                    const [year, month] = d.month.split('-');
                    return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short' });
                });
                this.charts.monthly.data.datasets[0].data = monthlyData.map(d => d.revenue);
                this.charts.monthly.data.datasets[1].data = monthlyData.map(d => d.invoices);
                this.charts.monthly.update();
            }
            
        } catch (error) {
            console.error('Error updating charts:', error);
        }
    }
    
    updateRevenueChart() {
        if (this.charts.revenue) {
            this.updateCharts();
        } else {
            this.initializeCharts();
        }
    }
    
    async resetFilters() {
        try {
            document.getElementById('dateRange').value = 'week';
            document.getElementById('reportType').value = 'overview';
            document.getElementById('chartPeriod').value = '12';
            const startDateInput = document.getElementById('startDate');
            const endDateInput = document.getElementById('endDate');
            if (startDateInput) startDateInput.value = '';
            if (endDateInput) endDateInput.value = '';

            const customDateRange = document.getElementById('customDateRange');
            const customEndDate = document.getElementById('customEndDate');
            if (customDateRange) customDateRange.style.display = 'none';
            if (customEndDate) customEndDate.style.display = 'none';

            this.filters = { dateRange: 'week', reportType: 'overview', startDate: null, endDate: null, chartPeriod: '12' };
            this.saveFilters();
            await this.loadInitialData();
            this.updateCharts();
            this.updateSummaryCards();
            this.updateDataTables();
            this.updateReportContent();
            this.showNotification('Filters reset and report refreshed', 'success');
        } catch (error) {
            console.error('Error resetting filters:', error);
            this.showNotification('Error resetting filters', 'error');
        }
    }
    
    exportReport(format) {
        try {
            let message = '';
            let icon = '';
            
            switch(format) {
                case 'pdf':
                    message = 'Opening print-ready report...';
                    icon = 'file-pdf';
                    break;
                case 'excel':
                    message = 'Excel spreadsheet is being generated...';
                    icon = 'file-excel';
                    break;
                case 'csv':
                    message = 'CSV file is being created...';
                    icon = 'file-csv';
                    break;
                case 'print':
                    window.print();
                    message = 'Print dialog opened';
                    icon = 'print';
                    return; // Return early for print
            }
            
            this.showNotification(message, 'info');
            
            // Start immediately from the user's click so browser downloads and the PDF print window are not blocked.
            this.createExportFile(format);
            this.showNotification(
                format === 'pdf'
                    ? 'Print-ready report opened. Choose Save as PDF in the print dialog.'
                    : 'Report export started. Check your downloads.',
                'success'
            );
            
        } catch (error) {
            console.error('Error exporting report:', error);
            this.showNotification('Error exporting report. Please try again.', 'error');
        }
    }
    
    createExportFile(format) {
        try {
            // Prepare data for export
            const exportData = {
                reportType: this.filters.reportType,
                dateRange: this.filters.dateRange,
                generatedAt: new Date().toISOString(),
                user: {
                    name: this.currentUser.full_name,
                    email: this.currentUser.email
                },
                summary: this.reportsData.summary,
                recentInvoices: this.getFilteredInvoices().slice(0, 10),
                topClients: Object.values(this.reportsData.clients)
                    .sort((a, b) => b.totalSpent - a.totalSpent)
                    .slice(0, 10)
            };
            
            let content = '';
            let filename = '';
            let mimeType = '';
            
            switch(format) {
                case 'pdf': {
                    // Open a print-ready report so the user can save it as a PDF.
                    const printWindow = window.open('', '_blank');
                    if (!printWindow) throw new Error('Allow pop-ups for Vsbil to export this report as PDF.');
                    printWindow.document.open();
                    printWindow.document.write(this.createPDFContent(exportData));
                    printWindow.document.close();
                    setTimeout(() => {
                        try { printWindow.focus(); printWindow.print(); } catch (printError) {
                            console.error('Print dialog could not be opened:', printError);
                        }
                    }, 350);
                    return;
                }
                    
                case 'excel':
                case 'csv':
                    content = this.createCSVContent(exportData);
                    filename = `vsbil-report-${Date.now()}.${format === 'excel' ? 'xls' : 'csv'}`;
                    mimeType = format === 'excel' ? 'application/vnd.ms-excel' : 'text/csv';
                    break;
            }
            
            // Create and trigger download
            const blob = new Blob([content], { type: mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
        } catch (error) {
            console.error('Error creating export file:', error);
            throw error;
        }
    }
    
    createPDFContent(data) {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <title>Vsbil Report - ${data.reportType}</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 40px; }
                    .header { text-align: center; margin-bottom: 40px; }
                    .section { margin-bottom: 30px; }
                    .section h2 { color: #0086ca; border-bottom: 2px solid #0086ca; padding-bottom: 10px; }
                    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                    th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
                    th { background-color: #f8f9fa; }
                    .summary-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; margin-bottom: 30px; }
                    .summary-card { background: #f8f9fa; padding: 20px; border-radius: 8px; }
                    .footer { margin-top: 50px; text-align: center; color: #666; font-size: 12px; }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1>Vsbil Report</h1>
                    <p>Report Type: ${data.reportType} | Date Range: ${data.dateRange}</p>
                    <p>Generated: ${new Date(data.generatedAt).toLocaleString()}</p>
                </div>
                
                <div class="section">
                    <h2>Summary Statistics</h2>
                    <div class="summary-grid">
                        <div class="summary-card">
                            <h3>Total Revenue</h3>
                            <p>GHS ${data.summary.totalRevenue.toLocaleString()}</p>
                        </div>
                        <div class="summary-card">
                            <h3>Total Invoices</h3>
                            <p>${data.summary.totalInvoices}</p>
                        </div>
                        <div class="summary-card">
                            <h3>Average Invoice</h3>
                            <p>GHS ${data.summary.avgInvoice.toFixed(2)}</p>
                        </div>
                        <div class="summary-card">
                            <h3>Invoice Items</h3>
                            <p>${data.summary.totalItems}</p>
                        </div>
                    </div>
                </div>
                
                ${data.recentInvoices.length > 0 ? `
                <div class="section">
                    <h2>Recent Invoices</h2>
                    <table>
                        <thead>
                            <tr>
                                <th>Client</th>
                                <th>Date</th>
                                <th>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${data.recentInvoices.map(invoice => `
                                <tr>
                                    <td>${this.escapeHtml(invoice.customer_name || 'Unknown')}</td>
                                    <td>${new Date(invoice.date || invoice.created_at).toLocaleDateString()}</td>
                                    <td>GHS ${(invoice.total || 0).toFixed(2)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                ` : ''}
                
                ${data.topClients.length > 0 ? `
                <div class="section">
                    <h2>Top Clients</h2>
                    <table>
                        <thead>
                            <tr>
                                <th>Client</th>
                                <th>Total Spent</th>
                                <th>Invoices</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${data.topClients.map(client => `
                                <tr>
                                    <td>${this.escapeHtml(client.name)}</td>
                                    <td>GHS ${client.totalSpent.toLocaleString()}</td>
                                    <td>${client.invoiceCount}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                ` : ''}
                
                <div class="footer">
                    <p>Generated by Vsbil Invoice Management System</p>
                    <p>© ${new Date().getFullYear()} Vsbil. All rights reserved.</p>
                </div>
            </body>
            </html>
        `;
    }
    
    createCSVContent(data) {
        let csv = 'Vsbil Report Export\n';
        csv += `Report Type: ${data.reportType}\n`;
        csv += `Date Range: ${data.dateRange}\n`;
        csv += `Generated: ${new Date(data.generatedAt).toLocaleString()}\n\n`;
        
        // Summary section
        csv += 'SUMMARY STATISTICS\n';
        csv += 'Metric,Value\n';
        csv += `Total Revenue,${data.summary.totalRevenue}\n`;
        csv += `Total Invoices,${data.summary.totalInvoices}\n`;
        csv += `Average Invoice,${data.summary.avgInvoice}\n`;
        csv += `Invoice Items,${data.summary.totalItems}\n\n`;
        
        // Recent invoices
        if (data.recentInvoices.length > 0) {
            csv += 'RECENT INVOICES\n';
            csv += 'Client,Date,Amount\n';
            data.recentInvoices.forEach(invoice => {
                csv += `"${invoice.customer_name || 'Unknown'}","${new Date(invoice.date || invoice.created_at).toLocaleDateString()}",${invoice.total || 0}\n`;
            });
            csv += '\n';
        }
        
        // Top clients
        if (data.topClients.length > 0) {
            csv += 'TOP CLIENTS\n';
            csv += 'Client,Total Spent,Invoice Count\n';
            data.topClients.forEach(client => {
                csv += `"${client.name}",${client.totalSpent},${client.invoiceCount}\n`;
            });
        }
        
        return csv;
    }
    
    showNotification(message, type = 'info') {
        try {
            // Remove existing notifications
            const existingNotifications = document.querySelectorAll('.toast');
            existingNotifications.forEach(notification => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            });
            
            const notification = document.createElement('div');
            notification.className = `toast toast-${type}`;
            notification.innerHTML = `
                <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i>
                <span>${message}</span>
                <button class="toast-close" onclick="this.parentElement.remove()">
                    <i class="fas fa-times"></i>
                </button>
            `;
            
            document.body.appendChild(notification);
            
            // Auto remove after 5 seconds
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.style.animation = 'slideOutRight 0.3s ease';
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
    const app = new ReportsApp();
    window.reportsApp = app;
});