import { supabase } from './supabase.js';

const params = new URLSearchParams(location.search);
const invoiceId = params.get('id');

const activeUser = (() => { try { return JSON.parse(localStorage.getItem('activeUser') || 'null'); } catch (_) { return null; } })();
const uid = params.get('uid') || activeUser?.id;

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

function showSignatureLoader(user) {
    const loader = document.getElementById('pageLoader');
    const svg = document.getElementById('signatureSVG');
    const logo = document.getElementById('userLogo');
    
    if (!loader || !svg || !logo) return;
    
    const fullName = (user?.full_name || 'Signature').split(' ').slice(0, 2).join(' ');
    const truncated = fullName.length > 10 ? fullName.slice(0, 12) + '...' : fullName;
    const logoUrl = user?.logo_url || 'assets/vsbil-logo.svg';
    const primaryColor = user?.primary_color || '#0086ca';
    
    loader.style.backgroundColor = hexToRGBA(primaryColor, 0.2);
    loader.style.backdropFilter = 'blur(8px)';
    loader.style.webkitBackdropFilter = 'blur(8px)';
    
    logo.src = logoUrl;
    
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '20');
    text.setAttribute('y', '80');
    text.setAttribute('font-size', '48');
    text.setAttribute('font-family', 'cursive');
    text.setAttribute('fill', primaryColor);
    text.setAttribute('stroke', primaryColor);
    text.setAttribute('stroke-width', '2');
    text.setAttribute('class', 'signature-path');
    text.textContent = truncated;
    
    svg.appendChild(text);
    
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

class SharedInvoice {
    constructor() {
        this.params = new URLSearchParams(location.search);
        this.invoiceId = this.params.get('id');
        this.uid = this.params.get('uid') || activeUser?.id;
        this.activeUser = activeUser;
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
            showSignatureLoader(this.activeUser || {});
            await this.loadUser();
            if (!this.currentUser) return;
            await this.loadInvoice();
            if (!this.invoice) return;
            await this.loadShowcaseItems();
            this.renderInvoice();
            this.setupEventListeners();
        } catch (error) {
            console.error('Shared invoice loading failed:', error);
            this.showError('We could not load this invoice right now. Please refresh and try again.');
        } finally {
            hideLoader();
        }
    }
    
    async loadUser() {
        if (!this.uid) {
            this.showError('User ID is missing from this shared invoice link.');
            return;
        }
        
        const { data: user, error: userError } = await supabase
            .from('users')
            .select('id,username,full_name,logo_url,primary_color,accent_color,text_color,letterhead,is_deleted,is_banned,share_approved,phone,terms')
            .eq('id', this.uid)
            .maybeSingle();
            
        if (userError || !user || user.is_deleted) {
            this.showError('User not found or account has been deleted');
            return;
        }
        
        this.currentUser = user;
        this.applyBranding(user);
    }
    
    applyBranding(user) {
        if (!user) return;
        
        const primary = user.is_banned ? '#0086ca' : user.primary_color || '#0086ca';
        const accent = user.is_banned ? '#f2f5f8' : user.accent_color || '#f2f5f8';
        const text = user.is_banned ? '#333' : user.text_color || '#333';
        
        document.documentElement.style.setProperty('--primary-color', primary);
        document.documentElement.style.setProperty('--accent-color', accent);
        document.documentElement.style.setProperty('--text-color', text);
        
        setRGBVariablesFromHex(accent, 'accent');
        
        // Set favicon
        const logoUrl = this.activeUser?.logo_url || user.logo_url || 'assets/vsbil-logo.svg';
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
        
        const footerName = this.activeUser?.full_name || user.full_name || user.username || 'Vsbil';
        document.title = `Invoice - ${footerName}`;
    }
    
    async loadInvoice() {
        if (!this.invoiceId || !this.uid) {
            this.showError('Invoice ID or User ID is missing');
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
            this.showError('Invoice not found or not approved for sharing');
            return;
        }
        
        this.invoice = invoice;
        
        const { data: items, error: itemsError } = await supabase
            .from('invoice_items')
            .select('*')
            .eq('invoice_id', this.invoiceId);
        if (itemsError) throw itemsError;
        this.invoice.items = items || [];
    }
    
    async loadShowcaseItems() {
        if (!this.uid) return;
        
        const { data: items } = await supabase
            .from('showcase_items')
            .select('*')
            .eq('user_id', this.uid)
            .eq('is_active', true)
            .order('sort_order', { ascending: true })
            .limit(12);
            
        this.showcaseItems = items || [];
    }
    
    renderInvoice() {
        const section = document.getElementById('sharedInvoiceSection');
        const card = document.getElementById('sharedInvoiceCard');
        
        if (!this.invoice) {
            section.classList.remove('hidden');
            card.innerHTML = this.createErrorHTML('Invoice not found or not approved for sharing');
            return;
        }
        
        const html = `
            ${this.createLetterheadHTML()}
            ${this.createShowcaseHTML()}
            ${this.createInvoiceHTML()}
            ${this.createTermsHTML()}
            ${this.createFooterHTML()}
            ${this.createActionsHTML()}
        `;
        
        card.innerHTML = html;
        section.classList.remove('hidden');
        
        // Initialize showcase carousel after DOM is ready
        setTimeout(() => {
            if (this.showcaseItems.length > 0) {
                this.initShowcaseCarousel();
            }
        }, 100);
    }
    
    createLetterheadHTML() {
        const user = this.currentUser;
        if (!user) return '';
        
        const logoUrl = this.activeUser?.logo_url || user.logo_url || 'assets/vsbil-logo.svg';
        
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
        
        return `
            <div class="showcase-container" style="margin-bottom: 2rem; padding: 1.5rem; background: linear-gradient(135deg, var(--accent-color), #fff); border-radius: 12px; border-left: 4px solid var(--primary-color);">
                <h3 style="color: var(--primary-color); margin-bottom: 1.25rem; font-size: 1.1rem; font-weight: 600; display: flex; align-items: center; gap: 0.5rem;">
                    <svg style="width: 18px; height: 18px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                        <circle cx="8.5" cy="8.5" r="1.5"/>
                        <polyline points="21 15 16 10 5 21"/>
                    </svg>
                    ${this.currentUser?.full_name || 'Professional'} Portfolio
                </h3>
                
                <div class="showcase-carousel-wrapper" style="position: relative; overflow: hidden; border-radius: 10px; background: white; padding: 0.75rem; border: 1px solid rgba(0,0,0,0.1); box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
                    <div class="showcase-carousel-track" style="display: flex; gap: 1rem; cursor: grab; user-select: none; transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1); will-change: transform;">
                        ${this.showcaseItems.map(item => `
                            <div class="showcase-item" 
                                 style="flex: 0 0 calc(33.333% - 0.666rem); min-width: 0; cursor: pointer; overflow: hidden; border-radius: 8px; border: 1px solid rgba(0,0,0,0.1); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); background: white;"
                                 onclick="window.open('./showcase.html?uid=${this.uid}', '_blank')">
                                <div style="position: relative; width: 100%; aspect-ratio: 1; overflow: hidden; border-radius: 6px 6px 0 0; background: #f8f9fa;">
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
                        `).join('')}
                    </div>
                    
                    ${this.showcaseItems.length > 3 ? `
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
                            ${this.showcaseItems.slice(0, Math.ceil(this.showcaseItems.length / 3)).map((_, index) => `
                                <span class="carousel-dot" data-index="${index}" style="width: 10px; height: 10px; border-radius: 50%; background: ${index === 0 ? 'var(--primary-color)' : 'rgba(0,0,0,0.1)'}; cursor: pointer; transition: all 0.3s ease; border: 2px solid ${index === 0 ? 'var(--primary-color)' : 'transparent'};"></span>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
                
                <div style="display: flex; justify-content: center; margin-top: 1rem;">
                    <a href="./showcase.html?uid=${this.uid}" 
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
            </style>
        `;
    }
    
    createInvoiceHTML() {
        const invoice = this.invoice;
        const user = this.currentUser;
        const logoUrl = this.activeUser?.logo_url || user?.logo_url || 'assets/vsbil-logo.svg';
        const showMeter = invoice.show_meter_square === true;
        const hasMeter = showMeter || invoice.show_meter_square === true;
        const userFullName = this.activeUser?.full_name || user?.full_name || user?.username || 'Vsbil';
        
        // Recalculate from saved line items so stale invoice summary columns
        // cannot make shared totals disagree with the visible quantities/prices.
        const totals = calculateInvoiceDisplayTotals(invoice);
        const discountAmount = totals.discountAmount;
        const discountType = totals.discountType;
        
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
                
                <div class="preview-table-section" style="margin-bottom: 2rem; position: relative; isolation:isolate; background:#fff !important; opacity:1 !important; filter:none !important;">
                    <table style="width: 100%; border-collapse: collapse; position: relative; z-index: 2; color: #172b3a !important; background: #ffffff !important; opacity: 1 !important; filter: none !important; mix-blend-mode: normal !important;">
                        <thead>
                            <tr style="background: #e8f1f7 !important; color: #172b3a !important; opacity: 1 !important;">
                                <th style="padding: 1rem; text-align: left; background:#e8f1f7 !important; color:#172b3a !important; opacity:1 !important;">Description</th>
                                <th style="padding: 1rem; text-align: center; background:#e8f1f7 !important; color:#172b3a !important; opacity:1 !important;">Qty</th>
                                ${hasMeter ? '<th style="padding: 1rem; text-align: center; background:#e8f1f7 !important; color:#172b3a !important; opacity:1 !important;">M²</th>' : ''}
                                <th style="padding: 1rem; text-align: right; background:#e8f1f7 !important; color:#172b3a !important; opacity:1 !important;">Unit Price</th>
                                <th style="padding: 1rem; text-align: right; background:#e8f1f7 !important; color:#172b3a !important; opacity:1 !important;">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${totals.items.map((item, index) => `
                                <tr style="border-bottom: 1px solid #d5dde5 !important; background:#fff !important; color:#172b3a !important; opacity:1 !important;">
                                    <td style="padding: 1rem; color:#172b3a !important; background:#fff !important; opacity:1 !important;">${item.item || 'Item'}</td>
                                    <td style="padding: 1rem; text-align: center; color:#172b3a !important; background:#fff !important; opacity:1 !important;">${item.qty || 0}${item.qty_unit ? ' ' + item.qty_unit : ''}</td>
                                    ${hasMeter ? `<td style="padding: 1rem; text-align: center; color:#172b3a !important; background:#fff !important; opacity:1 !important;">${item.meter || 1}</td>` : ''}
                                    <td style="padding: 1rem; text-align: right; color:#172b3a !important; background:#fff !important; opacity:1 !important;">GHS ${item.price?.toFixed(2) || '0.00'}</td>
                                    <td style="padding: 1rem; text-align: right; font-weight: 700; color:#172b3a !important; background:#fff !important; opacity:1 !important;">GHS ${totals.items[index].amount.toFixed(2)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                    
                </div>
                
                <div class="preview-summary-section">
                    <div style="display: flex; justify-content: flex-end;">
                        <div style="width: 300px; position: relative; z-index: 1;">
                            ${hasMeter && totals.totalMeter > 0 ? `
                                <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                                    <span>Total Meter:</span>
                                    <span style="font-weight: 600;">${totals.totalMeter.toFixed(2)} m²</span>
                                </div>
                            ` : ''}
                            <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                                <span>Subtotal:</span>
                                <span>GHS ${totals.subtotal.toFixed(2)}</span>
                            </div>
                            ${totals.workmanship > 0 ? `
                                <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                                    <span>Workmanship:</span>
                                    <span>GHS ${totals.workmanship.toFixed(2)}</span>
                                </div>
                            ` : ''}
                            ${totals.discount > 0 ? `
                                <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--border-color);">
                                    <span>Discount ${discountType === 'percentage' ? `(${totals.discount}%)` : ''}:</span>
                                    <span>- GHS ${discountAmount.toFixed(2)}</span>
                                </div>
                            ` : ''}
                            <div style="display: flex; justify-content: space-between; padding: 1rem 0; font-size: 1.25rem; font-weight: 700; color: var(--primary-color);">
                                <span>TOTAL:</span>
                                <span>GHS ${totals.total.toFixed(2)}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
    
    createTermsHTML() {
        const user = this.currentUser;
        if (!user) return '';
        
        const fallbackTermsContent = `
            <h4 style="color: var(--primary-color); margin-bottom: 1rem;">🚚 Delivery Terms</h4>
            <p><strong>Delivery Location:</strong> Delivery is made to the address provided by the client. Additional charges may apply for difficult access or locations beyond standard service areas.</p>
            <p><strong>Installation:</strong> For items requiring on-site assembly or fitting, our team will coordinate a suitable time with the client after delivery.</p>
            <p><strong>Ownership:</strong> Ownership of goods transfers only upon full payment.</p>
            <p><strong>Delays:</strong> While we strive for timely delivery, unforeseen delays (such as material shortages or extreme weather) will be communicated promptly.</p>

            <h4 style="color: var(--primary-color); margin-top: 1.5rem; margin-bottom: 1rem;">💰 Payment Terms</h4>
            <p><strong>Deposit Requirement:</strong> A minimum 70% deposit is required to begin production. The remaining 30% is due on delivery or installation.</p>
            <p><strong>Accepted Methods:</strong> We accept bank transfers, mobile money, Cash and verified digital payments.</p>
            <p><strong>Late Payments:</strong> Payments made beyond the agreed terms may attract a fee of 5% per week of the outstanding balance.</p>
            <p><strong>Cancellations:</strong> Orders canceled after production begins may incur material and labor deductions.</p>
            <p><strong>Refunds:</strong> Custom orders are non-refundable once materials are purchased or production begins.</p>
        `;
        
        const cleanTerms = (user.terms || '').trim();
        const isEmpty = !cleanTerms || cleanTerms.replace(/<[^>]*>/g, '').trim() === '';
        
        return `
            <div class="preview-terms-section" style="margin-top: 3rem; padding: 1.5rem; border-left: 6px solid var(--primary-color); border-radius: 8px; background: var(--accent-color); font-size: 0.93rem; line-height: 1.6; box-shadow: 0 2px 4px rgba(0,0,0,0.05); position: relative; z-index: 1;">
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
        const footerName = this.activeUser?.full_name || user?.full_name || user?.username || 'Vsbil';
        
        return `
            <div class="preview-footer-section" style="margin-top: 3rem; padding-top: 2rem; border-top: 1px solid var(--border-color); text-align: center; color: var(--text-color); font-size: 0.875rem; position: relative; z-index: 1;">
                <p>Thank you for your business!</p>
                <p>Generated by ${footerName}</p>
                <p style="margin-top: 1rem;background:var(--primary-color); color: #fff; font-size: 0.75rem;padding:1.5rem; border-bottom-left-radius:5px;border-bottom-right-radius:5px;">
                    © <b>${new Date().getFullYear()}</b> ${footerName} — All rights reserved.<br>
                    Developer: <a href="tel:+233591857827" style="color: #fff; text-decoration: underline;">+233 59 185 7827</a>
                </p>
            </div>
        `;
    }
    
    createActionsHTML() {
        // FIXED: Properly construct the share URL
        const shareUrl = `${window.location.origin}${window.location.pathname.includes('/view.html') ? '' : '/view.html'}?id=${this.invoiceId}&uid=${this.uid}`;
        const invoice = this.invoice;
        const totals = calculateInvoiceDisplayTotals(invoice);
        const footerName = this.activeUser?.full_name || this.currentUser?.full_name || this.currentUser?.username || 'Vsbil';
        const encodedMessage = encodeURIComponent(
            `Hello ${invoice.customer_name},\n\n` +
            `Check out this invoice from ${footerName}:\n\n` +
            `Amount: GHS ${totals.total.toFixed(2)}\n` +
            `Date: ${invoice.date}\n` +
            `Status: Pending\n\n` +
            `View invoice: ${shareUrl}`
        );
        
        return `
            <div class="actions" style="margin-top: 2rem; display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; position: relative; z-index: 1;">
                <button id="printBtn" style="background: linear-gradient(135deg, var(--primary-color), #0066a0); color: white; padding: 0.5rem 1rem; border-radius: 6px; border: none; cursor: pointer; font-weight: 500; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <polyline points="6 9 6 2 18 2 18 9"></polyline>
                        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                        <rect x="6" y="14" width="12" height="8"></rect>
                    </svg>
                    Print
                </button>
                
                <button id="downloadPDF" style="background: linear-gradient(135deg, var(--primary-color), #0066a0); color: white; padding: 0.5rem 1rem; border-radius: 6px; border: none; cursor: pointer; font-weight: 500; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="7 10 12 15 17 10"></polyline>
                        <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    PDF
                </button>
                
                <a href="https://wa.me/?text=${encodedMessage}" 
                   target="_blank" 
                   style="background: white; color: var(--primary-color); padding: 0.5rem 1rem; border-radius: 6px; border: 2px solid var(--primary-color); cursor: pointer; font-weight: 500; text-decoration: none; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                    </svg>
                    WhatsApp
                </a>
                
                <a href="sms:?body=${encodedMessage}" 
                   style="background: white; color: var(--primary-color); padding: 0.5rem 1rem; border-radius: 6px; border: 2px solid var(--primary-color); cursor: pointer; font-weight: 500; text-decoration: none; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                        <polyline points="22,6 12,13 2,6"></polyline>
                    </svg>
                    SMS
                </a>
                
                <button id="copyLink" style="background: white; color: var(--primary-color); padding: 0.5rem 1rem; border-radius: 6px; border: 2px solid var(--primary-color); cursor: pointer; font-weight: 500; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    Copy Link
                </button>
                
                <a href="${shareUrl}" 
                   target="_blank"
                   style="background: white; color: var(--primary-color); padding: 0.5rem 1rem; border-radius: 6px; border: 2px solid var(--primary-color); cursor: pointer; font-weight: 500; text-decoration: none; display: flex; align-items: center; gap: 0.5rem; transition: all 0.3s ease;">
                    <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="10"></circle>
                        <path d="M12 16v-4"></path>
                        <path d="M12 8h.01"></path>
                    </svg>
                    View
                </a>
            </div>
            
            <style>
                .actions button:hover, .actions a:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 4px 12px rgba(0, 134, 202, 0.3);
                }
                .actions button:hover {
                    background: linear-gradient(135deg, #0066a0, var(--primary-color)) !important;
                }
                .actions a:hover {
                    background: var(--primary-color) !important;
                    color: white !important;
                }
                
                @media print {
                    .actions, .showcase-container {
                        display: none !important;
                    }
                    
                    .preview-table-section::before {
                        display: none !important;
                    }
                }
            </style>
        `;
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
        
        if (!track || items.length <= 3) {
            track?.style.setProperty('justify-content', 'center');
            return;
        }
        
        const containerWidth = track.parentElement.offsetWidth;
        const itemWidth = items[0].offsetWidth;
        const gap = 16; // 1rem gap
        const itemsPerView = 3;
        const maxTranslate = Math.max(0, (items.length - itemsPerView) * (itemWidth + gap));
        
        // Setup event listeners for dragging
        this.setupDragEvents(track, containerWidth, itemWidth, gap, itemsPerView, maxTranslate, dots);
        
        // Setup manual controls
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                this.currentSlide = Math.max(0, this.currentSlide - 1);
                this.slideToPosition(track, itemWidth, gap);
                this.updateDots(dots);
                this.resetAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
            });
        }
        
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                const maxSlides = Math.ceil(items.length / itemsPerView) - 1;
                this.currentSlide = Math.min(maxSlides, this.currentSlide + 1);
                this.slideToPosition(track, itemWidth, gap);
                this.updateDots(dots);
                this.resetAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
            });
        }
        
        // Setup dot navigation
        this.updateDots(dots);
        
        dots.forEach(dot => {
            dot.addEventListener('click', () => {
                const index = parseInt(dot.dataset.index);
                this.currentSlide = index;
                this.slideToPosition(track, itemWidth, gap);
                this.updateDots(dots);
                this.resetAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
            });
        });
        
        // Setup auto-slide
        this.startAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
        
        // Pause on hover
        track.addEventListener('mouseenter', () => {
            if (this.carouselInterval) {
                clearInterval(this.carouselInterval);
                this.carouselInterval = null;
            }
        });
        
        track.addEventListener('mouseleave', () => {
            if (!this.carouselInterval) {
                this.startAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
            }
        });
    }
    
    setupDragEvents(track, containerWidth, itemWidth, gap, itemsPerView, maxTranslate, dots) {
        let startX = 0;
        let currentTranslate = 0;
        let prevTranslate = 0;
        let isDragging = false;
        
        const getPositionX = (event) => {
            return event.type.includes('mouse') ? event.pageX : event.touches[0].clientX;
        };
        
        const startDrag = (event) => {
            startX = getPositionX(event);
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
            
            const currentX = getPositionX(event);
            const diff = currentX - startX;
            
            // Calculate new position with boundaries
            let newTranslate = prevTranslate + diff;
            newTranslate = Math.max(-maxTranslate, Math.min(0, newTranslate));
            
            currentTranslate = newTranslate;
            track.style.transform = `translateX(${currentTranslate}px)`;
        };
        
        const endDrag = () => {
            isDragging = false;
            track.style.cursor = 'grab';
            track.style.transition = 'transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
            
            // Snap to nearest slide
            const slideWidth = itemWidth + gap;
            const currentSlideIndex = Math.round(-currentTranslate / slideWidth);
            this.currentSlide = Math.max(0, Math.min(currentSlideIndex, Math.ceil(this.showcaseItems.length / itemsPerView) - 1));
            
            this.slideToPosition(track, itemWidth, gap);
            this.updateDots(dots);
            
            // Restart auto-slide
            if (!this.carouselInterval) {
                this.startAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
            }
            
            prevTranslate = -this.currentSlide * slideWidth;
        };
        
        // Mouse events
        track.addEventListener('mousedown', startDrag);
        track.addEventListener('mousemove', drag);
        track.addEventListener('mouseup', endDrag);
        track.addEventListener('mouseleave', endDrag);
        
        // Touch events
        track.addEventListener('touchstart', (e) => {
            startDrag(e.touches[0] ? e : { touches: [e] });
        });
        track.addEventListener('touchmove', (e) => {
            drag(e.touches[0] ? e : { touches: [e] });
        });
        track.addEventListener('touchend', endDrag);
        
        // Prevent image drag
        track.addEventListener('dragstart', (e) => e.preventDefault());
    }
    
    slideToPosition(track, itemWidth, gap) {
        const slideWidth = itemWidth + gap;
        const newTranslate = -this.currentSlide * slideWidth;
        track.style.transform = `translateX(${newTranslate}px)`;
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
    
    startAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots) {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
        }
        
        this.carouselInterval = setInterval(() => {
            const maxSlides = Math.ceil(this.showcaseItems.length / itemsPerView) - 1;
            this.currentSlide = this.currentSlide >= maxSlides ? 0 : this.currentSlide + 1;
            
            this.slideToPosition(track, itemWidth, gap);
            this.updateDots(dots);
        }, 5000);
    }
    
    resetAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots) {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
            this.startAutoSlide(track, itemWidth, gap, maxTranslate, itemsPerView, dots);
        }
    }
    
    setupEventListeners() {
        // Print button
        document.getElementById('printBtn')?.addEventListener('click', () => {
            const actions = document.querySelector('.actions');
            const showcase = document.querySelector('.showcase-container');
            
            if (actions) actions.style.display = 'none';
            if (showcase) showcase.style.display = 'none';
            
            setTimeout(() => {
                window.print();
                
                if (actions) actions.style.display = 'flex';
                if (showcase) showcase.style.display = 'block';
            }, 100);
        });
        
        // Download PDF button
        document.getElementById('downloadPDF')?.addEventListener('click', () => {
            this.downloadPDF();
        });
        
        // Copy Link button
        document.getElementById('copyLink')?.addEventListener('click', () => {
            const shareUrl = `${window.location.origin}${window.location.pathname.includes('/view.html') ? '' : '/view.html'}?id=${this.invoiceId}&uid=${this.uid}`;
            navigator.clipboard.writeText(shareUrl)
                .then(() => this.showToast('Link copied to clipboard', 'success'))
                .catch(() => this.showToast('Failed to copy link', 'error'));
        });
    }
    
    async downloadPDF() {
        const actions = document.querySelector('.actions');
        const showcase = document.querySelector('.showcase-container');
        let sandbox = null;
        try {
            this.showToast('Preparing your full-length invoice PDF…', 'info');
            if (actions) actions.style.display = 'none';
            if (showcase) showcase.style.display = 'none';
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const jsPDF = window.jspdf?.jsPDF;
            if (!jsPDF) throw new Error('The PDF library did not load. Refresh the page and try again.');
            const source = document.getElementById('sharedInvoiceCard');
            if (!source) throw new Error('The invoice preview is not available.');

            const invoiceElement = source.cloneNode(true);
            invoiceElement.querySelector('.actions')?.remove();
            invoiceElement.querySelector('.showcase-container')?.remove();
            Object.assign(invoiceElement.style, {
                width: '800px', maxWidth: 'none', height: 'auto',
                maxHeight: 'none', overflow: 'visible', padding: '20px',
                background: '#ffffff'
            });
            invoiceElement.style.setProperty('opacity', '1', 'important');
            invoiceElement.style.setProperty('filter', 'none', 'important');
            invoiceElement.style.setProperty('mix-blend-mode', 'normal', 'important');
            invoiceElement.querySelectorAll('table, thead, tbody, tr, th, td').forEach(node => {
                node.style.setProperty('opacity', '1', 'important');
                node.style.setProperty('color', '#172b3a', 'important');
                node.style.setProperty('visibility', 'visible', 'important');
            });
            const tableSection = invoiceElement.querySelector('.preview-table-section');
            if (tableSection) {
                tableSection.style.setProperty('background', '#ffffff', 'important');
                tableSection.style.setProperty('opacity', '1', 'important');
                tableSection.style.setProperty('filter', 'none', 'important');
                tableSection.style.setProperty('mix-blend-mode', 'normal', 'important');
            }

            sandbox = document.createElement('div');
            sandbox.style.cssText = 'position:fixed;left:-10000px;top:0;width:840px;height:auto;max-height:none;overflow:visible;pointer-events:none;z-index:2147483000;background:#fff;opacity:1;visibility:visible;contain:layout style';
            sandbox.appendChild(invoiceElement);
            document.body.appendChild(sandbox);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const contentHeight = Math.max(invoiceElement.scrollHeight, invoiceElement.getBoundingClientRect().height);
            if (!contentHeight) throw new Error('The invoice content is empty. Reopen the invoice and try again.');
            // Keep the raster canvas within browser limits, especially on iPhone.
            const pixelBudget = 16000000;
            const areaLimitedScale = Math.sqrt(pixelBudget / (840 * contentHeight));
            const scale = Math.max(0.5, Math.min(1.5, 28000 / contentHeight, areaLimitedScale));
            const canvas = await html2canvas(invoiceElement, {
                scale, useCORS: true, logging: false, backgroundColor: '#ffffff',
                windowWidth: 1200, scrollX: 0, scrollY: 0,
                width: 840, height: contentHeight
            });
            if (!canvas.width || !canvas.height) throw new Error('The invoice could not be rendered. Please try again.');

            const imageData = canvas.toDataURL('image/jpeg', 0.94);
            const pageWidth = 210;
            const imageWidth = 190;
            const imageHeight = (canvas.height * imageWidth) / canvas.width;
            // One continuous custom-height page, rather than splitting into A4 pages.
            const maxPageHeight = 5000;
            if (imageHeight + 20 > maxPageHeight) {
                throw new Error('This invoice is too long for a single PDF page. Please reduce the number of rows and try again.');
            }
            const pageHeight = Math.max(297, imageHeight + 20);
            const pdf = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: [pageWidth, pageHeight],
                compress: true
            });
            pdf.addImage(imageData, 'JPEG', 10, 10, imageWidth, imageHeight, undefined, 'FAST');
            const safeName = (this.invoice?.customer_name || 'Invoice').trim().replace(/[^a-z0-9_-]+/gi, '_');
            const blob = pdf.output('blob');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Invoice-${safeName}.pdf`;
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            this.showToast('Full-length PDF prepared. Open the downloaded file to check the complete invoice.', 'success');
        } catch (error) {
            console.error('Invoice PDF generation failed:', error);
            this.showToast(error.message || 'Failed to generate PDF.', 'error');
        } finally {
            sandbox?.remove();
            if (actions) actions.style.display = 'flex';
            if (showcase) showcase.style.display = 'block';
        }
    }

    showError(message) {
        const section = document.getElementById('sharedInvoiceSection');
        const card = document.getElementById('sharedInvoiceCard');
        
        section?.classList.remove('hidden');
        if (card) {
            card.innerHTML = this.createErrorHTML(message);
        }
    }
    
    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 1000;
            padding: 12px 20px;
            border-radius: 8px;
            color: white;
            font-weight: 500;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            transform: translateX(100%);
            opacity: 0;
            transition: all 0.3s ease;
        `;
        
        if (type === 'success') {
            toast.style.background = 'linear-gradient(135deg, #10b981, #059669)';
        } else if (type === 'error') {
            toast.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
        } else {
            toast.style.background = 'linear-gradient(135deg, #3b82f6, #1d4ed8)';
        }
        
        document.body.appendChild(toast);
        
        setTimeout(() => {
            toast.style.transform = 'translateX(0)';
            toast.style.opacity = '1';
        }, 10);
        
        setTimeout(() => {
            toast.style.transform = 'translateX(100%)';
            toast.style.opacity = '0';
            setTimeout(() => {
                if (toast.parentNode) {
                    document.body.removeChild(toast);
                }
            }, 300);
        }, 3000);
    }
    
    cleanup() {
        if (this.carouselInterval) {
            clearInterval(this.carouselInterval);
            this.carouselInterval = null;
        }
    }
}

// Add CSS for animations and styles
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeIn {
        from { opacity: 0; transform: translateY(20px); }
        to { opacity: 1; transform: translateY(0); }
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
        .actions, .showcase-container {
            display: none !important;
        }
        
    }
    
    /* Ensure tables have proper styling for print */
    table {
        width: 100%;
        border-collapse: collapse;
        background: #fff !important;
        color: #172b3a !important;
        opacity: 1 !important;
    }
    .preview-table-section table th,
    .preview-table-section table td {
        color: #172b3a !important;
        opacity: 1 !important;
        visibility: visible !important;
        text-shadow: none !important;
    }
    .preview-table-section table th {
        background: #e8f1f7 !important;
        font-weight: 700 !important;
    }
    .preview-table-section table tbody tr {
        background: rgba(255,255,255,.94) !important;
        border-bottom: 1px solid #d5dde5 !important;
    }
`;
document.head.appendChild(style);

// Initialize the shared invoice
window.sharedInvoiceInstance = new SharedInvoice();

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (window.sharedInvoiceInstance && typeof window.sharedInvoiceInstance.cleanup === 'function') {
        window.sharedInvoiceInstance.cleanup();
    }
});