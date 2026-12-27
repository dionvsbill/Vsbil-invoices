// view.js - Complete merged version with shared-card.js design, customer signature, no actions
import { supabase } from './supabase.js';

const params = new URLSearchParams(location.search);
const invoiceId = params.get('id');

const activeUser = (() => { try { return JSON.parse(localStorage.getItem('activeUser') || 'null'); } catch (_) { return null; } })();
const uid = params.get('uid') || activeUser?.id;

// 🔧 Store customer name in session storage for showcase access
function storeCustomerInfo(invoiceData) {
    if (invoiceData?.customer_name) {
        sessionStorage.setItem('showcase_customer_name', invoiceData.customer_name);
        // Also store in localStorage for persistence across refreshes
        localStorage.setItem(`showcase_customer_${uid}`, invoiceData.customer_name);
    }
    if (invoiceData?.customer_phone) {
        sessionStorage.setItem('showcase_customer_phone', invoiceData.customer_phone);
    }
}

// 🔧 Hex to RGB utility
function setRGBVariablesFromHex(hex, prefix) {
    if (!hex || !prefix) return;
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    document.documentElement.style.setProperty(`--${prefix}-r`, r);
    document.documentElement.style.setProperty(`--${prefix}-g`, g);
    document.documentElement.style.setProperty(`--${prefix}-b`, b);
}

function hexToRGBA(hex, alpha = 1) {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// UPDATED: Show signature with customer's name (requires invoice data)
// UPDATED: Show signature with customer's name (requires invoice data)
function showSignatureLoader(user, invoice) {
    const loader = document.getElementById('pageLoader');
    const svg = document.getElementById('signatureSVG');
    const logo = document.getElementById('userLogo');
    
    if (!loader || !svg || !logo || !user) return;
    
    // Use customer's name for the signature, fallback to generic
    const customerName = invoice?.customer_name || 'Customer';
    const fullName = customerName.split(' ').slice(0, 2).join(' ');
    const truncated = fullName.length > 10 ? fullName.slice(0, 12) + '...' : fullName;
    const logoUrl = user.logo_url || 'default-logo.png';
    const primaryColor = user.primary_color || '#0086ca';
    
    loader.style.backgroundColor = hexToRGBA(primaryColor, 0.2);
    loader.style.backdropFilter = 'blur(8px)';
    loader.style.webkitBackdropFilter = 'blur(8px)';
    
    logo.src = logoUrl;
    
    // Clear any existing text
    while (svg.firstChild) {
        svg.removeChild(svg.firstChild);
    }
    
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '50%');
    text.setAttribute('y', '50%');
    text.setAttribute('font-size', '36');
    text.setAttribute('font-family', 'cursive');
    text.setAttribute('fill', primaryColor);
    text.setAttribute('stroke', primaryColor);
    text.setAttribute('stroke-width', '1');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('class', 'signature-path');
    text.textContent = `Welcome ${truncated}`;
    
    svg.appendChild(text);
    
    // Start with logo hidden
    logo.style.opacity = '0';
    logo.style.transform = 'scale(0.96)';
    logo.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
    
    setTimeout(() => {
        logo.style.opacity = '1';
        logo.style.transform = 'scale(1)';
    }, 350);
}

function hideLoader() {
    const loader = document.getElementById('pageLoader');
    if (loader) loader.style.display = 'none';
}

function calculateInvoiceDisplayTotals(invoice = {}) {
    const items = Array.isArray(invoice.items) ? invoice.items : [];
    const showMeter = invoice.show_meter_square === true;
    let subtotal = 0;
    let totalMeter = 0;
    const lineItems = items.map(item => {
        const qty = Math.max(0, Number(item.qty) || 0);
        const price = Math.max(0, Number(item.price) || 0);
        const meter = showMeter ? Math.max(0, Number(item.meter) || 1) : 1;
        const amount = qty * price * meter;
        subtotal += amount;
        if (showMeter) totalMeter += meter;
        return { ...item, qty, price, meter, amount };
    });
    const workmanship = Math.max(0, Number(invoice.workmanship) || 0);
    const discount = Math.max(0, Number(invoice.discount) || 0);
    const discountType = invoice.discount_type === 'fixed' ? 'fixed' : 'percentage';
    const beforeDiscount = subtotal + workmanship;
    const discountAmount = discountType === 'percentage'
        ? beforeDiscount * (Math.min(discount, 100) / 100)
        : Math.min(discount, beforeDiscount);
    return {
        items: lineItems,
        subtotal,
        totalMeter,
        workmanship,
        discount,
        discountType,
        discountAmount,
        total: Math.max(0, beforeDiscount - discountAmount)
    };
}

class InvoiceViewer {
    constructor() {
        this.params = new URLSearchParams(window.location.search);
        this.invoiceId = this.params.get('id');
        this.uid = this.params.get('uid');
        this.currentUser = null;
        this.invoice = null;
        this.showcaseItems = [];
        this.carouselInterval = null;
        this.currentSlide = 0;
        this.isDragging = false;
        this.startX = 0;
        this.currentTranslate = 0;
        this.prevTranslate = 0;
        
        this.initialize();
    }
    
    async initialize() {
        try {
            await this.loadUser();
            if (!this.currentUser) return;
            await this.loadInvoice();
            if (!this.invoice) return;
            showSignatureLoader(this.currentUser, this.invoice);
            await this.loadShowcaseItems();
            this.renderInvoice();
            this.setupEventListeners();
            if (this.showcaseItems.length > 0) {
                setTimeout(() => this.initShowcaseCarousel(), 100);
            }
        } catch (error) {
            console.error('Invoice view loading failed:', error);
            this.renderFallback('We could not load this invoice right now. Please refresh and try again.');
        } finally {
            hideLoader();
        }
    }
    
    async loadUser() {
        if (!this.uid) {
            this.renderFallback('User ID is missing');
            return;
        }
        
        const { data: user, error: userError } = await supabase
            .from('users')
            .select('*')
            .eq('id', this.uid)
            .maybeSingle();
            
        if (userError || !user) {
            this.renderFallback('User not found');
            return;
        }
        
        if (user.is_deleted) {
            this.renderFallback('This user was deleted and no longer has access.');
            return;
        }
        
        this.currentUser = user;
        this.applyBranding(user);
    }
    
    applyBranding(user) {
        if (!user) return;
        
        const displayName = user.is_banned ? 'Vsbiller' : user.full_name || 'Vsbil';
        const primary = user.is_banned ? '#0086ca' : user.primary_color || '#0086ca';
        const accent = user.is_banned ? '#f2f5f8' : user.accent_color || '#f2f5f8';
        const text = user.is_banned ? '#333' : user.text_color || '#333';
        const logoUrl = user.is_banned ? 'default-logo.png' : user.logo_url || 'default-logo.png';
        
        document.documentElement.style.setProperty('--primary-color', primary);
        document.documentElement.style.setProperty('--accent-color', accent);
        document.documentElement.style.setProperty('--text-color', text);
        
        setRGBVariablesFromHex(accent, 'accent');
        
        // Set favicon
        const favicon = document.getElementById('dynamicFavicon');
        if (favicon) {
            favicon.href = logoUrl;
        } else {
            // Create favicon if doesn't exist
            const newFavicon = document.createElement('link');
            newFavicon.rel = 'icon';
            newFavicon.id = 'dynamicFavicon';
            newFavicon.href = logoUrl;
            document.head.appendChild(newFavicon);
        }
        
        document.title = `${displayName} — Invoice`;
    }
    
    async loadInvoice() {
        if (!this.invoiceId || !this.uid) {
            this.renderFallback('Invoice ID or user ID is missing');
            return;
        }
        
        const { data: invoice, error: invoiceError } = await supabase
            .from('invoices')
            .select('*')
            .eq('id', this.invoiceId)
            .eq('user_id', this.uid)
            .or('is_deleted.is.null,is_deleted.eq.false')
            .maybeSingle();
            
        if (invoiceError || !invoice) {
            this.renderFallback('Invoice not found');
            return;
        }
        
        this.invoice = invoice;
        
        // Store customer info for showcase access
        storeCustomerInfo(invoice);
        
        const { data: items, error: itemsError } = await supabase
            .from('invoice_items')
            .select('*')
            .eq('invoice_id', this.invoiceId);
        if (itemsError) throw itemsError;
        this.invoice.items = items || [];
    }
    
    async loadShowcaseItems() {
        if (!this.uid || !this.currentUser) return;
        
        // Get all active showcase items
        const { data: allItems } = await supabase
            .from('showcase_items')
            .select('*')
            .eq('user_id', this.uid)
            .eq('is_active', true)
            .order('created_at', { ascending: false });
            
        if (!allItems || allItems.length === 0) {
            this.showcaseItems = [];
            return;
        }
        
        // Shuffle items to show random selection
        const shuffledItems = [...allItems].sort(() => Math.random() - 0.5);
        
        // Take up to 12 items for carousel
        this.showcaseItems = shuffledItems.slice(0, 12);
    }
    
    renderInvoice() {
        const container = document.querySelector('.invoice-container') || document.body;
        
        if (!this.invoice || !this.currentUser) {
            return;
        }
        
        const html = `
            ${this.createLetterheadHTML()}
            ${this.createShowcaseHTML()}
            ${this.createInvoiceHTML()}
            ${this.createTermsHTML()}
            ${this.createFooterHTML()}
            <!-- No actions for client view -->
        `;
        
        container.innerHTML = `
            <div id="invoiceContent" class="invoice-content">
                ${html}
            </div>
        `;
    }
    
    createLetterheadHTML() {
        const user = this.currentUser;
        if (!user) return '';
        
        const displayName = user.is_banned ? 'Vsbiller' : user.full_name || 'Vsbil';
        const logoUrl = user.is_banned ? 'default-logo.png' : user.logo_url || 'default-logo.png';
        
        if (user.letterhead) {
            return `
                <div class="letterhead-container" style="margin-bottom: 2rem;">
                    <img src="${logoUrl}" class="letterhead-logo" alt="Logo" style="max-width: 80px; margin-bottom: 1rem;">
                    <div class="letterhead-text">${user.letterhead}</div>
                </div>
            `;
        }
        
        return `
            <div style="text-align: center; margin-bottom: 2rem;">
                <img src="${logoUrl}" alt="Logo" style="max-width: 100px;">
            </div>
        `;
    }
    
    createShowcaseHTML() {
        if (!this.showcaseItems.length) return '';
        
        const user = this.currentUser;
        const displayName = user.is_banned ? 'Vsbiller' : user.full_name || 'Professional';
        
        // Calculate items per slide based on screen size
        const itemsPerSlide = this.getItemsPerView();
        const totalSlides = Math.ceil(this.showcaseItems.length / itemsPerSlide);
        
        // Generate items HTML - each slide will show itemsPerSlide items
        const itemsHTML = this.showcaseItems.map((item, index) => `
            <div class="showcase-item" 
                 style="flex: 0 0 calc(${100 / itemsPerSlide}% - 0.5rem); margin: 0 0.25rem; cursor: pointer; overflow: hidden; border-radius: 8px; border: 1px solid rgba(0,0,0,0.1); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); background: white; position: relative;"
                 onclick="window.open('./showcase.html?uid=${this.uid}&fromInvoice=${this.invoiceId}&customerName=${encodeURIComponent(this.invoice?.customer_name || '')}', '_blank')">
                <div style="position: relative; width: 100%; aspect-ratio: 4/3; overflow: hidden; border-radius: 6px 6px 0 0; background: #f8f9fa;">
                    ${item.media_type === 'image' 
                        ? `<img src="${item.media_url}" alt="${item.caption || 'Showcase'}" 
                             style="width: 100%; height: 100%; object-fit: cover; transition: transform 0.5s ease; display: block;"
                             onload="this.style.opacity='1'">`
                        : `<div style="position: relative; width: 100%; height: 100%;">
                             <video style="width: 100%; height: 100%; object-fit: cover; display: block;" muted playsinline>
                               <source src="${item.media_url}" type="video/mp4">
                             </video>
                             <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(0,0,0,0.6); border-radius: 50%; padding: 0.75rem; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(2px);">
                               <svg style="width: 28px; height: 28px; color: white;" fill="currentColor" viewBox="0 0 24 24">
                                 <path d="M8 5v14l11-7z"/>
                               </svg>
                             </div>
                           </div>`}
                    <div style="position: absolute; inset: 0; background: linear-gradient(to bottom, transparent 50%, rgba(0,0,0,0.4) 100%); display: flex; align-items: flex-end; padding: 1rem; opacity: 1; transition: opacity 0.3s ease;">
                        <svg style="width: 24px; height: 24px; color: white; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/>
                        </svg>
                    </div>
                </div>
                ${item.caption ? `
                    <div style="padding: 1rem; font-size: 0.875rem; color: var(--text-color); background: white; border-top: 1px solid rgba(0,0,0,0.08); min-height: 60px; display: flex; align-items: center;">
                        <p style="margin: 0; font-weight: 500; line-height: 1.4; color: var(--text-color);">${item.caption}</p>
                    </div>
                ` : ''}
            </div>
        `).join('');
        
        return `
            <div class="showcase-container" style="margin-bottom: 2rem; padding: 1.5rem; background: linear-gradient(135deg, var(--accent-color), #fff); border-radius: 12px; border-left: 4px solid var(--primary-color);">
                <h3 style="color: var(--primary-color); margin-bottom: 1.25rem; font-size: 1.1rem; font-weight: 600; display: flex; align-items: center; gap: 0.5rem;">
                    <svg style="width: 18px; height: 18px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                        <circle cx="8.5" cy="8.5" r="1.5"/>
                        <polyline points="21 15 16 10 5 21"/>
                    </svg>
                    ${displayName} Portfolio
                </h3>
                
                <div class="showcase-carousel-wrapper" style="position: relative; overflow: hidden; border-radius: 10px; background: white; padding: 0.75rem; border: 1px solid rgba(0,0,0,0.1); box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
                    <div class="showcase-carousel-track" style="display: flex; gap: 1rem; cursor: grab; user-select: none; transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1); will-change: transform;"
                         data-current-slide="0">
                        ${itemsHTML}
                    </div>
                    
                    ${this.showcaseItems.length > itemsPerSlide ? `
                        <button class="carousel-btn prev" style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.95); color: var(--primary-color); border: 1px solid rgba(0,0,0,0.1); width: 44px; height: 44px; border-radius: 50%; cursor: pointer; z-index: 2; transition: all 0.3s ease; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.15); backdrop-filter: blur(4px);">
                            <svg style="width: 22px; height: 22px;" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                                <path d="M15 18l-6-6 6-6"/>
                            </svg>
                        </button>
                        <button class="carousel-btn next" style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.95); color: var(--primary-color); border: 1px solid rgba(0,0,0,0.1); width: 44px; height: 44px; border-radius: 50%; cursor: pointer; z-index: 2; transition: all 0.3s ease; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.15); backdrop-filter: blur(4px);">
                            <svg style="width: 22px; height: 22px;" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                                <path d="M9 18l6-6-6-6"/>
                            </svg>
                        </button>
                        
                        <div style="display: flex; justify-content: center; gap: 0.5rem; margin-top: 1.25rem;">
                            ${Array.from({length: totalSlides}).map((_, index) => `
                                <span class="carousel-dot" data-index="${index}" style="width: 10px; height: 10px; border-radius: 50%; background: ${index === 0 ? 'var(--primary-color)' : 'rgba(0,0,0,0.1)'}; cursor: pointer; transition: all 0.3s ease; border: 2px solid ${index === 0 ? 'var(--primary-color)' : 'transparent'};"></span>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
                
                <div style="display: flex; justify-content: center; margin-top: 1rem;">
                    <a href="./showcase.html?uid=${this.uid}&fromInvoice=${this.invoiceId}&customerName=${encodeURIComponent(this.invoice?.customer_name || '')}" 
                       target="_blank"
                       style="background: var(--primary-color); color: white; padding: 0.5rem 1.5rem; border-radius: 6px; border: none; cursor: pointer; font-weight: 500; text-decoration: none; display: inline-flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease; font-size: 0.875rem; box-shadow: 0 2px 8px rgba(var(--primary-r, 0), var(--primary-g, 134), var(--primary-b, 202), 0.2);">
                        <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                            <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                            <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                        </svg>
                        View Full Portfolio (${this.showcaseItems.length} works)
                    </a>
                </div>
            </div>
            
            <style>
                .showcase-item:hover {
                    transform: translateY(-6px) scale(1.02);
                    box-shadow: 0 12px 32px rgba(0,0,0,0.15);
                    border-color: var(--primary-color);
                }
                .showcase-item:hover div:first-child img,
                .showcase-item:hover div:first-child video {
                    transform: scale(1.08);
                }
                .carousel-btn:hover {
                    background: var(--primary-color) !important;
                    color: white !important;
                    transform: translateY(-50%) scale(1.1);
                    box-shadow: 0 6px 16px rgba(0,0,0,0.2);
                }
                .carousel-btn:active {
                    transform: translateY(-50%) scale(0.95);
                }
                .carousel-dot.active {
                    background: var(--primary-color) !important;
                    width: 32px !important;
                    border-radius: 16px !important;
                    border-color: var(--primary-color) !important;
                }
                .carousel-dot:hover {
                    background: rgba(var(--primary-r, 0), var(--primary-g, 134), var(--primary-b, 202), 0.3) !important;
                }
                .showcase-carousel-track:active {
                    cursor: grabbing;
                }
                
                /* Responsive adjustments */
                @media (max-width: 1024px) {
                    .showcase-item {
                        flex: 0 0 calc(50% - 0.5rem) !important;
                    }
                    .carousel-btn {
                        width: 36px !important;
                        height: 36px !important;
                    }
                    .carousel-btn svg {
                        width: 18px !important;
                        height: 18px !important;
                    }
                }
                
                @media (max-width: 768px) {
                    .showcase-item {
                        flex: 0 0 calc(100% - 0.5rem) !important;
                    }
                    .carousel-btn {
                        display: none !important;
                    }
                }
            </style>
        `;
    }
    
    getItemsPerView() {
        const width = window.innerWidth;
        if (width < 768) return 1; // Mobile: 1 item
        if (width < 1024) return 2; // Tablet: 2 items
        return 3; // Desktop: 3 items
    }
    
    // ⬇️ EXACT TABLE STRUCTURE FROM OLD VERSION (shared-card.js) ⬇️
    buildTable(inv, showMeter = false) {
        const hasMeter = showMeter || inv.show_meter_square === true;
        const totals = calculateInvoiceDisplayTotals(inv);
        const logoUrl = this.currentUser?.logo_url || 'default-logo.png';
        
        const thead = `
            <tr style="background: var(--accent-color);">
                <th style="padding: 1rem; text-align: left;">Description</th>
                <th style="padding: 1rem; text-align: center;">Qty</th>
                ${hasMeter ? '<th style="padding: 1rem; text-align: center;">M²</th>' : ''}
                <th style="padding: 1rem; text-align: right;">Unit Price</th>
                <th style="padding: 1rem; text-align: right;">Amount</th>
            </tr>
        `;
        
        const rows = totals.items.map(i => `
            <tr style="border-bottom: 1px solid var(--border-color);">
                <td style="padding: 1rem;">${i.item || 'Item'}</td>
                <td style="padding: 1rem; text-align: center;">${i.qty || 0}</td>
                ${hasMeter ? `<td style="padding: 1rem; text-align: center;">${i.meter || ''}</td>` : ''}
                <td style="padding: 1rem; text-align: right;">GHS ${i.price?.toFixed(2) || '0.00'}</td>
                <td style="padding: 1rem; text-align: right; font-weight: 600;">GHS ${i.amount.toFixed(2)}</td>
            </tr>
        `).join('');
        
        const discountAmount = totals.discountAmount;
        const discountType = totals.discountType;
        
        // Determine number of columns for colspan
        const colSpan = hasMeter ? 4 : 3;
        
        const summaryRows = `
            ${hasMeter && totals.totalMeter > 0 ? `
                <tr style="border-bottom: 1px solid var(--border-color);">
                    <td style="padding: 0.5rem 0;">Total Meter:</td>
                    <td colspan="${colSpan}" style="padding: 0.5rem 0; text-align: right; font-weight: 600;">${totals.totalMeter.toFixed(2)} m²</td>
                </tr>
            ` : ''}
            <tr style="border-bottom: 1px solid var(--border-color);">
                <td style="padding: 0.5rem 0;">Subtotal:</td>
                <td colspan="${colSpan}" style="padding: 0.5rem 0; text-align: right;">GHS ${totals.subtotal.toFixed(2)}</td>
            </tr>
            ${totals.workmanship > 0 ? `
                <tr style="border-bottom: 1px solid var(--border-color);">
                    <td style="padding: 0.5rem 0;">Workmanship:</td>
                    <td colspan="${colSpan}" style="padding: 0.5rem 0; text-align: right;">GHS ${totals.workmanship.toFixed(2)}</td>
                </tr>
            ` : ''}
            ${totals.discount > 0 ? `
                <tr style="border-bottom: 1px solid var(--border-color);">
                    <td style="padding: 0.5rem 0;">Discount ${discountType === 'percentage' ? `(${totals.discount}%)` : ''}:</td>
                    <td colspan="${colSpan}" style="padding: 0.5rem 0; text-align: right;">- GHS ${discountAmount.toFixed(2)}</td>
                </tr>
            ` : ''}
            <tr>
                <td style="padding: 1rem 0; font-size: 1.25rem; font-weight: 700; color: var(--primary-color);">TOTAL:</td>
                <td colspan="${colSpan}" style="padding: 1rem 0; font-size: 1.25rem; font-weight: 700; color: var(--primary-color); text-align: right;">GHS ${totals.total.toFixed(2)}</td>
            </tr>
        `;
        
        return `
            <div class="preview-table-section" style="margin-bottom: 2rem; position: relative; min-height: 200px;">
                <!-- Subtle watermark background - positioned behind content -->
                <div style="
                    position: absolute;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background-image: url('${logoUrl}');
                    background-repeat: no-repeat;
                    background-position: center center;
                    background-size: 200px;
                    opacity: 0.12;
                    filter: blur(0.8px);
                    z-index: 0;
                    pointer-events: none;
                "></div>
                
                <!-- Content with higher z-index -->
                <div style="position: relative; z-index: 2;">
                    <!-- Main items table -->
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 0;">
                        <thead>${thead}</thead>
                        <tbody>${rows}</tbody>
                    </table>
                    
                    <!-- Summary table - aligned to the right with same width as main table -->
                    <div style="display: flex; justify-content: flex-end; width: 100%; margin-top: -1rem;">
                        <div style="width: 400px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tbody>${summaryRows}</tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
    // ⬆️ END OF TABLE REPLACEMENT ⬆️
    
    createInvoiceHTML() {
        const invoice = this.invoice;
        const user = this.currentUser;
        const totals = calculateInvoiceDisplayTotals(invoice);
        const showMeter = invoice.show_meter_square === true;
        const userFullName = user?.full_name || user?.username || 'Vsbil';
        
        return `
            <div class="invoice-preview" style="max-width: 800px; margin: 0 auto;">
                <div class="preview-header-section" style="margin-bottom: 2rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
                        <div>
                            <h2 style="color: var(--primary-color); margin: 0;">INVOICE</h2>
                            <p style="color: var(--text-light); margin: 0.25rem 0;">#${invoice.id.substring(0, 8)}</p>
                        </div>
                        <div style="text-align: right;">
                            <div style="font-size: 1.5rem; font-weight: 700; color: var(--primary-color);">
                                GHS ${totals.total.toFixed(2)}
                            </div>
                            <p style="color: var(--text-light); margin: 0.25rem 0;">Total Amount</p>
                        </div>
                    </div>
                    
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-bottom: 2rem;">
                        <div>
                            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem;">From</h4>
                            <p style="margin: 0.25rem 0;"><strong>${userFullName}</strong></p>
                            ${user?.phone ? `<p style="margin: 0.25rem 0;">${user.phone}</p>` : ''}
                        </div>
                        <div>
                            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem;">Bill To</h4>
                            <p style="margin: 0.25rem 0;"><strong>Customer: ${invoice.customer_name || 'Customer'}</strong></p>
                            ${invoice.customer_address ? `<p style="margin: 0.25rem 0;">${invoice.customer_address}</p>` : ''}
                        </div>
                    </div>
                </div>
                
                ${this.buildTable(invoice, showMeter)}
            </div>
        `;
    }
    
    createTermsHTML() {
        const user = this.currentUser;
        if (!user) return '';
        
        const fallbackTermsContent = `
            <h4 style="color: var(--primary-color); margin-bottom: 1rem; font-size: 1.1rem; font-weight: 600;">🚚 Delivery Terms</h4>
            <p style="margin-bottom: 0.75rem;"><strong>Delivery Location:</strong> Delivery is made to the address provided by the client. Additional charges may apply for difficult access or locations beyond standard service areas.</p>
            <p style="margin-bottom: 0.75rem;"><strong>Installation:</strong> For items requiring on-site assembly or fitting, our team will coordinate a suitable time with the client after delivery.</p>
            <p style="margin-bottom: 0.75rem;"><strong>Ownership:</strong> Ownership of goods transfers only upon full payment.</p>
            <p style="margin-bottom: 1.5rem;"><strong>Delays:</strong> While we strive for timely delivery, unforeseen delays (such as material shortages or extreme weather) will be communicated promptly.</p>

            <h4 style="color: var(--primary-color); margin-bottom: 1rem; font-size: 1.1rem; font-weight: 600;">💰 Payment Terms</h4>
            <p style="margin-bottom: 0.75rem;"><strong>Deposit Requirement:</strong> A minimum 70% deposit is required to begin production. The remaining 30% is due on delivery or installation.</p>
            <p style="margin-bottom: 0.75rem;"><strong>Accepted Methods:</strong> We accept bank transfers, mobile money, Cash and verified digital payments.</p>
            <p style="margin-bottom: 0.75rem;"><strong>Late Payments:</strong> Payments made beyond the agreed terms may attract a fee of 5% per week of the outstanding balance.</p>
            <p style="margin-bottom: 0.75rem;"><strong>Cancellations:</strong> Orders canceled after production begins may incur material and labor deductions.</p>
            <p><strong>Refunds:</strong> Custom orders are non-refundable once materials are purchased or production begins.</p>
        `;
        
        const cleanTerms = (user.terms || '').trim();
        const isEmpty = !cleanTerms || cleanTerms.replace(/<[^>]*>/g, '').trim() === '';
        
        return `
            <div class="preview-terms-section" style="margin-top: 3rem; padding: 1.5rem; border-left: 6px solid var(--primary-color); border-radius: 8px; background: linear-gradient(135deg, var(--accent-color), #f8fafc); font-size: 0.93rem; line-height: 1.6; box-shadow: 0 2px 4px rgba(0,0,0,0.05); position: relative; z-index: 1;">
                <h4 style="color: var(--primary-color); margin-bottom: 1rem; font-size: 1.1rem; font-weight: 600; display: flex; align-items: center; gap: 0.5rem;">
                    <svg style="width: 18px; height: 18px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                    </svg>
                    Terms & Conditions
                </h4>
                <div style="color: var(--text-color);">
                    ${isEmpty ? fallbackTermsContent : cleanTerms}
                </div>
            </div>
        `;
    }
    
    createFooterHTML() {
        const user = this.currentUser;
        const displayName = user.is_banned ? 'Vsbiller' : user.full_name || 'Vsbil';
        
        return `
            <div class="preview-footer-section" style="margin-top: 3rem; padding-top: 2rem; border-top: 1px solid var(--border-color, #e5e7eb); text-align: center; color: var(--text-color); font-size: 0.875rem; position: relative; z-index: 1;">
                <p style="font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem;">Thank you for your business!</p>
                <p style="margin-bottom: 1rem;">Generated by ${displayName}</p>
                <div style="background: var(--primary-color); color: #fff; font-size: 0.875rem; padding: 1.5rem; border-radius: 8px;">
                    <p style="margin: 0;">
                        © <b>${new Date().getFullYear()}</b> ${displayName} — All rights reserved.<br>
                        Developer: <a href="tel:+233591857827" style="color: #fff; text-decoration: underline;">+233 59 185 7827</a>
                    </p>
                </div>
            </div>
        `;
    }
    
    // No actions for client view – method kept empty to avoid errors
    createActionsHTML() {
        return '';
    }
    
    createErrorHTML(message) {
        return `
            <div style="text-align: center; padding: 3rem 1rem;">
                <svg style="width: 64px; height: 64px; margin: 0 auto 1rem; color: var(--text-light);" fill="none" stroke="currentColor" stroke-width="1" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="15" y1="9" x2="9" y2="15"></line>
                    <line x1="9" y1="9" x2="15" y2="15"></line>
                </svg>
                <h2 style="font-size: 1.5rem; font-weight: bold; color: var(--text-color); margin-bottom: 0.5rem;">Invoice Not Found</h2>
                <p style="color: var(--text-light); margin-bottom: 1.5rem;">${message}</p>
                <div style="display: flex; gap: 0.5rem; justify-content: center;">
                    <a href="/" style="background: var(--primary-color); color: white; padding: 0.5rem 1rem; border-radius: 6px; border: none; cursor: pointer; font-weight: 500; text-decoration: none;">Go Home</a>
                    <button onclick="location.reload()" style="background: white; color: var(--primary-color); padding: 0.5rem 1rem; border-radius: 6px; border: 2px solid var(--primary-color); cursor: pointer; font-weight: 500;">Try Again</button>
                </div>
            </div>
        `;
    }
    
    initShowcaseCarousel() {
        const track = document.querySelector('.showcase-carousel-track');
        const items = document.querySelectorAll('.showcase-item');
        const prevBtn = document.querySelector('.carousel-btn.prev');
        const nextBtn = document.querySelector('.carousel-btn.next');
        const dots = document.querySelectorAll('.carousel-dot');
        
        if (!track || items.length === 0) return;
        
        const itemsPerSlide = this.getItemsPerView();
        const itemWidth = items[0].offsetWidth;
        const gap = 16; // 1rem gap
        const totalSlides = Math.ceil(items.length / itemsPerSlide);
        const slideWidth = (itemWidth + gap) * itemsPerSlide;
        
        // Setup manual controls
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                this.currentSlide = Math.max(0, this.currentSlide - 1);
                this.slideToPosition(track, slideWidth);
                this.updateDots(dots);
                this.resetAutoSlide(track, slideWidth, dots, totalSlides);
            });
        }
        
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                this.currentSlide = Math.min(totalSlides - 1, this.currentSlide + 1);
                this.slideToPosition(track, slideWidth);
                this.updateDots(dots);
                this.resetAutoSlide(track, slideWidth, dots, totalSlides);
            });
        }
        
        // Setup dot navigation
        this.updateDots(dots);
        
        dots.forEach(dot => {
            dot.addEventListener('click', () => {
                const index = parseInt(dot.dataset.index);
                this.currentSlide = index;
                this.slideToPosition(track, slideWidth);
                this.updateDots(dots);
                this.resetAutoSlide(track, slideWidth, dots, totalSlides);
            });
        });
        
        // Setup drag/swipe functionality
        this.setupDragEvents(track, slideWidth, totalSlides, dots);
        
        // Setup auto-slide
        this.startAutoSlide(track, slideWidth, dots, totalSlides);
        
        // Pause on hover
        track.addEventListener('mouseenter', () => {
            if (this.carouselInterval) {
                clearInterval(this.carouselInterval);
                this.carouselInterval = null;
            }
        });
        
        track.addEventListener('mouseleave', () => {
            if (!this.carouselInterval) {
                this.startAutoSlide(track, slideWidth, dots, totalSlides);
            }
        });
        
        // Initial slide position
        this.slideToPosition(track, slideWidth);
    }
    
    setupDragEvents(track, slideWidth, totalSlides, dots) {
        let startX = 0;
        let currentTranslate = 0;
        let isDragging = false;
        
        const startDrag = (event) => {
            startX = event.type.includes('mouse') ? event.pageX : event.touches[0].clientX;
            isDragging = true;
            track.style.cursor = 'grabbing';
            track.style.transition = 'none';
            
            // Clear auto-slide
            if (this.carouselInterval) {
                clearInterval(this.carouselInterval);
                this.carouselInterval = null;
            }
        };
        
        const drag = (event) => {
            if (!isDragging) return;
            
            const currentX = event.type.includes('mouse') ? event.pageX : event.touches[0].clientX;
            const diff = currentX - startX;
            
            // Calculate new position with boundaries
            let newTranslate = (-this.currentSlide * slideWidth) + diff;
            const maxTranslate = -(totalSlides - 1) * slideWidth;
            newTranslate = Math.max(maxTranslate, Math.min(0, newTranslate));
            
            currentTranslate = newTranslate;
            track.style.transform = `translateX(${currentTranslate}px)`;
        };
        
        const endDrag = () => {
            if (!isDragging) return;
            isDragging = false;
            track.style.cursor = 'grab';
            track.style.transition = 'transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
            
            // Snap to nearest slide
            const slideIndex = Math.round(-currentTranslate / slideWidth);
            this.currentSlide = Math.max(0, Math.min(slideIndex, totalSlides - 1));
            
            this.slideToPosition(track, slideWidth);
            this.updateDots(dots);
            
            // Restart auto-slide
            if (!this.carouselInterval) {
                this.startAutoSlide(track, slideWidth, dots, totalSlides);
            }
        };
        
        // Mouse events
        track.addEventListener('mousedown', startDrag);
        track.addEventListener('mousemove', drag);
        track.addEventListener('mouseup', endDrag);
        track.addEventListener('mouseleave', endDrag);
        
        // Touch events
        track.addEventListener('touchstart', (e) => {
            startDrag(e);
        }, { passive: true });
        
        track.addEventListener('touchmove', (e) => {
            if (isDragging) e.preventDefault();
            drag(e);
        }, { passive: false });
        
        track.addEventListener('touchend', endDrag);
        
        // Prevent image drag
        track.addEventListener('dragstart', (e) => e.preventDefault());
    }
    
    slideToPosition(track, slideWidth) {
        const newTranslate = -this.currentSlide * slideWidth;
        track.style.transform = `translateX(${newTranslate}px)`;
        if (track) track.dataset.currentSlide = this.currentSlide;
    }
    
    updateDots(dots) {
        if (!dots.length) return;
        
        dots.forEach((dot, index) => {
            if (index === this.currentSlide) {
                dot.classList.add('active');
                dot.style.background = 'var(--primary-color)';
                dot.style.width = '32px';
                dot.style.borderRadius = '16px';
                dot.style.borderColor = 'var(--primary-color)';
            } else {
                dot.classList.remove('active');
                dot.style.background = 'rgba(0,0,0,0.1)';
                dot.style.width = '10px';
                dot.style.borderRadius = '50%';
                dot.style.borderColor = 'transparent';
            }
        });
    }
    
    startAutoSlide(track, slideWidth, dots, totalSlides) {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
        }
        
        this.carouselInterval = setInterval(() => {
            this.currentSlide = this.currentSlide >= totalSlides - 1 ? 0 : this.currentSlide + 1;
            this.slideToPosition(track, slideWidth);
            this.updateDots(dots);
        }, 5000);
    }
    
    resetAutoSlide(track, slideWidth, dots, totalSlides) {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
            this.startAutoSlide(track, slideWidth, dots, totalSlides);
        }
    }
    
    setupEventListeners() {
        // No action buttons for client view – only handle window resize for carousel
        let resizeTimeout;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                if (this.showcaseItems.length > 0) {
                    this.initShowcaseCarousel();
                }
            }, 250);
        });
    }
    
    renderFallback(message) {
        const fallbackName = 'Vsbiller';
        const fallbackLogo = 'default-logo.png';
        
        document.title = `${fallbackName} — Invoice`;
        const favicon = document.getElementById('dynamicFavicon');
        if (favicon) favicon.href = fallbackLogo;
        
        const container = document.querySelector('.invoice-container') || document.body;
        container.innerHTML = `
            <div class="error-container" style="max-width: 600px; margin: 3rem auto; padding: 2rem; text-align: center;">
                <div style="margin-bottom: 2rem;">
                    <img src="${fallbackLogo}" alt="Logo" style="width: 120px; height: auto; margin-bottom: 1.5rem;">
                    <h2 style="color: var(--primary-color); margin-bottom: 1rem; font-size: 1.5rem;">❌ ${message}</h2>
                    <p style="color: var(--text-light); margin-bottom: 0.5rem;"><strong>Invoice ID:</strong> <code style="background: var(--accent-color); padding: 0.25rem 0.5rem; border-radius: 4px;">${this.invoiceId || 'Unknown'}</code></p>
                    <p style="color: var(--text-light);">Please enter your name below and we'll help via WhatsApp:</p>
                </div>
                
                <div id="supportBox" style="background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                    <form id="whatsappSupportForm" style="display: flex; flex-direction: column; gap: 1rem;">
                        <h3 style="color: var(--primary-color); margin-bottom: 1rem; display: flex; align-items: center; gap: 0.5rem; justify-content: center;">
                            <svg style="width: 20px; height: 20px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
                            </svg>
                            Contact Support via WhatsApp
                        </h3>
                        
                        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
                            <label for="viewerName" style="font-weight: 500; color: var(--text-color);">Your Name:</label>
                            <input type="text" 
                                   id="viewerName" 
                                   required 
                                   placeholder="Enter your full name..." 
                                   style="padding: 0.75rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 1rem;">
                        </div>
                        
                        <button type="submit" style="background: var(--primary-color); color: white; padding: 0.75rem; border-radius: 6px; border: none; font-weight: 500; cursor: pointer; transition: background 0.3s ease;" onmouseover="this.style.background='#0066a0'" onmouseout="this.style.background='var(--primary-color)'">
                            Send via WhatsApp
                        </button>
                        
                        <div id="formMessage" style="margin-top: 1rem;"></div>
                    </form>
                </div>
                
                <div style="margin-top: 2rem; padding-top: 2rem; border-top: 1px solid var(--border-color); color: var(--text-color); font-size: 0.875rem;">
                    <p>© <b>${new Date().getFullYear()}</b> ${fallbackName} — All rights reserved.</p>
                    <p style="margin-top: 0.5rem; color: var(--text-light);">Developer: <a href="tel:+233591857827" style="color: var(--primary-color); text-decoration: underline;">+233 59 185 7827</a></p>
                </div>
            </div>
        `;
        
        hideLoader();
        this.setupSupportForm();
    }
    
    setupSupportForm() {
        const form = document.getElementById('whatsappSupportForm');
        if (!form) return;
        
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('viewerName').value.trim();
            const messageBox = document.getElementById('formMessage');
            
            if (!name || !this.invoiceId) {
                messageBox.innerHTML = `
                    <div style="background: #fee2e2; border: 1px solid #fca5a5; color: #dc2626; padding: 0.75rem; border-radius: 6px;">
                        ❌ Please enter your name.
                    </div>
                `;
                return;
            }
            
            const message = `Hi, my name is ${name}. I tried to view invoice ID: ${this.invoiceId} but it says it's not found. Can you help?`;
            
            try {
                const { error } = await supabase.from('invoice_support_requests').insert([
                    {
                        invoice_id: this.invoiceId,
                        viewer_name: name,
                        message,
                        created_at: new Date().toISOString(),
                        resolved: false,
                        uid: this.uid || null
                    }
                ]);
                
                if (error) {
                    messageBox.innerHTML = `
                        <div style="background: #fee2e2; border: 1px solid #fca5a5; color: #dc2626; padding: 0.75rem; border-radius: 6px;">
                            ❌ Failed to submit request. Please try again.
                        </div>
                    `;
                    return;
                }
                
                // Open WhatsApp
                window.open(`https://wa.me/233591857827?text=${encodeURIComponent(message)}`, '_blank');
                
                messageBox.innerHTML = `
                    <div style="background: #d1fae5; border: 1px solid #86efac; color: #059669; padding: 0.75rem; border-radius: 6px;">
                        ✅ Request sent successfully. WhatsApp is opening...
                    </div>
                `;
                
                form.reset();
                
            } catch (err) {
                console.error('Support form error:', err);
                messageBox.innerHTML = `
                    <div style="background: #fee2e2; border: 1px solid #fca5a5; color: #dc2626; padding: 0.75rem; border-radius: 6px;">
                        ❌ Something went wrong. Please try again.
                    </div>
                `;
            }
        });
    }
    
    showToast(message, type = 'info') {
        // Not used in client view, but kept for compatibility
        console.log(`Toast (${type}): ${message}`);
    }
    
    cleanup() {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
            this.carouselInterval = null;
        }
    }
}

// Global function for opening showcase items in showcase.js view
window.openShowcaseItem = async function(itemId, uid) {
    window.open(`showcase.html?uid=${uid}&item=${itemId}`, '_blank');
    try {
        localStorage.setItem('showcaseViewItemId', itemId);
        localStorage.setItem('showcaseViewUid', uid);
    } catch (e) {
        console.error('Failed to store showcase item in localStorage:', e);
    }
};

// Add CSS for animations and styles
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
    }
    
    @keyframes draw {
        to { stroke-dashoffset: 0; }
    }
    
    .invoice-preview {
        animation: fadeIn 0.5s ease;
    }
    
    .letterhead-container {
        background: linear-gradient(135deg, var(--accent-color), #fff);
        padding: 1.5rem;
        border-radius: 10px;
        border-left: 4px solid var(--primary-color);
        margin-bottom: 2rem;
    }
    
    .letterhead-logo {
        max-width: 80px;
        margin-bottom: 1rem;
    }
    
    .signature-path {
        animation: draw 3s ease-in-out forwards;
        stroke-dasharray: 1000;
        stroke-dashoffset: 1000;
    }
    
    /* Responsive design for carousel */
    @media (max-width: 768px) {
        .showcase-item {
            flex: 0 0 calc(50% - 0.5rem) !important;
        }
        .carousel-btn {
            display: none !important;
        }
    }
    
    @media (max-width: 480px) {
        .showcase-item {
            flex: 0 0 100% !important;
        }
    }
    
    @media print {
        .showcase-container {
            display: none !important;
        }
        
        /* Ensure watermark stays in background for print */
        .preview-table-section > div:first-child {
            opacity: 0.05 !important;
            filter: blur(0.5px) !important;
        }
    }
    
    /* Ensure tables have proper styling for print */
    table {
        width: 100%;
        border-collapse: collapse;
        background: rgba(255,255,255,.5);
    }
    
    /* Border color variable */
    :root {
        --border-color: rgba(0,0,0,0.1);
        --text-light: rgba(0,0,0,0.6);
    }
`;
document.head.appendChild(style);

// Initialize the invoice viewer
window.invoiceViewerInstance = new InvoiceViewer();

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (window.invoiceViewerInstance && typeof window.invoiceViewerInstance.cleanup === 'function') {
        window.invoiceViewerInstance.cleanup();
    }
});