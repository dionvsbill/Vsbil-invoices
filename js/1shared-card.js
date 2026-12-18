import { supabase } from './supabase.js';

const params = new URLSearchParams(location.search);
const invoiceId = params.get('id');

const activeUser = JSON.parse(localStorage.getItem('activeUser'));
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
  
  const fullName = (user.full_name || 'Signature').split(' ').slice(0, 2).join(' ');
  const truncated = fullName.length > 10 ? fullName.slice(0, 12) + '...' : fullName;
  const logoUrl = user.logo_url || 'default-logo.png';
  const primaryColor = user.primary_color || '#0086ca';
  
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
  }, 3200);
}

function hideLoader() {
  const loader = document.getElementById('pageLoader');
  if (loader) loader.style.display = 'none';
}

document.addEventListener('DOMContentLoaded', async () => {
  showSignatureLoader(activeUser);
  
  if (!invoiceId || !uid) return;
  
  const sharedSection = document.getElementById('sharedInvoiceSection');
  const sharedCard = document.getElementById('sharedInvoiceCard');
  if (!sharedSection || !sharedCard) return console.warn('Missing sharedInvoiceSection or sharedInvoiceCard');
  
  // Load user
  const { data: user, error: userError } = await supabase
    .from('users')
    .select('*')
    .eq('id', uid)
    .maybeSingle();
  
  if (userError || !user || user.is_deleted) {
    sharedCard.innerHTML = `
      <div style="text-align:center; margin-top:3rem;">
        <img src="default-logo.png" style="max-width:100px; margin-bottom:1rem;">
        <h2>User Not Found</h2>
        <p>This user may have been deleted or does not exist.</p>
      </div>
    `;
    sharedSection.classList.remove('hidden');
    setTimeout(() => {
      hideLoader();
    }, 4200);
    
    return;
  }
  
  // Branding colors
  const primary = user.is_banned ? '#0086ca' : user.primary_color || '#0086ca';
  const accent = user.is_banned ? '#f2f5f8' : user.accent_color || '#f2f5f8';
  const text = user.is_banned ? '#333' : user.text_color || '#333';
  
  document.documentElement.style.setProperty('--primary-color', primary);
  document.documentElement.style.setProperty('--accent-color', accent);
  document.documentElement.style.setProperty('--text-color', text);
  setRGBVariablesFromHex(accent, 'accent');
  
  let logoUrl = activeUser.logo_url || 'default-logo.png';
  
  const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
  favicon.rel = 'icon';
  favicon.id = 'dynamicFavicon';
  favicon.href = logoUrl;
  document.head.appendChild(favicon);
  
  const footerName = activeUser.full_name || user.username || 'Vsbil';
  const userFullName = activeUser.full_name || user.full_name || user.username || 'User';
  
  document.title = `Shared ${footerName} — Vsbil Invoice`;
  
  const { data: invoice, error: invoiceError } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', invoiceId)
    .eq('user_id', uid)
    .maybeSingle();
  
  if (invoiceError || !invoice) {
    sharedCard.innerHTML = `
      <div style="text-align:center; margin-top:3rem;">
        <img src="default-logo.png" style="max-width:100px; margin-bottom:1rem;">
        <h2>Invoice Not Found</h2>
        <p>This invoice may not be approved for sharing.</p>
      </div>
    `;
    sharedSection.classList.remove('hidden');
    setTimeout(() => {
      hideLoader();
    }, 4200);
    return;
  }
  
  const { data: items } = await supabase
    .from('invoice_items')
    .select('*')
    .eq('invoice_id', invoice.id);
  
  invoice.items = items || [];
  
  const name = invoice.customer_name || 'Customer';
  const address = invoice.customer_address || 'Customer Address';
  const shareUrl = `${location.origin}/view.html?id=${invoice.id}&uid=${uid}`;
  const encodedMessage = encodeURIComponent(`Hello ${name}, Check out this invoice from ${footerName}:\n${shareUrl}`);
  const showMeter = invoice.show_meter_square === true;
  
  function buildTable(inv, showMeter = false) {
    const hasMeter = showMeter || inv.show_meter_square === true;
    
    const thead = `
    <tr>
      <th>Discriptions</th>
      <th>Qty</th>
      ${hasMeter ? '<th class="meter-th">M²</th>' : ''}
      <th>Unit Price</th>
      <th>Amount</th>
    </tr>
  `;
    
    const rows = inv.items.map(i => `
    <tr>
      <td>${i.item}</td>
      <td>${i.qty}</td>
      ${hasMeter ? `<td class="meter-td">${i.meter ?? ''}</td>` : ''}
      <td>GHS ${i.price.toFixed(2)}</td>
      <td>GHS ${parseFloat(i.amount).toFixed(2)}</td>
    </tr>
  `).join('');
    
    const summaryRows = `
    ${hasMeter ? `<tr><td colspan="3">Total Meter:</td> <td colspan="3">GHS ${(inv.total_meter || 0).toFixed(2)}</td></tr>` : ''}
    <tr><td>Subtotal:</td> <td colspan="3">GHS ${(inv.subtotal - inv.workmanship).toFixed(2)}</td></tr>
    <tr><td colspan="3">Workmanship:</td> <td>GHS ${inv.workmanship.toFixed(2)}</td></tr>
    <tr><td colspan="3">Discount:</td> <td colspan="3">${inv.discount}%</td></tr>
    <tr><td colspan="3">Total:</td> <td style="background: var(--primary-color); color:var(--accent-color);" class="td" colspan="3">GHS ${inv.total.toFixed(2)}</td></tr>
  `;
    
    return `
    <div class="table-wrapper" style="background-image: url('${logoUrl}'); background-repeat: no-repeat; background-position: center center; background-size: 100px;">
      <table>
        <thead>${thead}</thead>
        <tbody>${rows}</tbody>
      </table>
      <table class="t" border="0" style="margin-top:-18px;">
        ${summaryRows}
      </table>
    </div>
  `;
  }
  
  const letterheadHTML = user.letterhead ?
    `<div class="letterhead-container"><img src="${logoUrl}" class="letterhead-logo" alt="logo" /><div class="letterhead-text">${user.letterhead}</div></div>` :
    `<img src="${logoUrl}" class="letterhead-logo" alt="logo" />`;
  
  const fallbackTermsContent = `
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
  
  const cleanTerms = (user.terms || '').trim();
  const isEmpty = !cleanTerms || cleanTerms.replace(/<[^>]*>/g, '').trim() === '';
  
  const termsHTML = `
    <section style="background: var(--accent-color); padding: 1.5rem; border-left: 6px solid var(--primary-color); border-radius: 8px; margin-top: 2rem; font-size: 0.93rem; line-height: 1.6; box-shadow: 0 2px 4px rgba(0,0,0,0.05);" class="styled-terms">
      ${isEmpty ? fallbackTermsContent : cleanTerms}
    </section>
  `;
  
  // Customer and User Info Section with Invoice Header
  const customerInfoHTML = `
    <div class="invoice-preview" style="max-width: 800px; margin: 0 auto; position: relative; z-index: 2;">
      <div class="preview-header-section" style="margin-bottom: 2rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
          <div>
            <h2 style="color: var(--primary-color); margin: 0; font-size: 2rem;">INVOICE</h2>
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
          <div style="background: var(--accent-color); padding: 1rem; border-radius: 8px;">
            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem; font-size: 1rem;">From</h4>
            <p style="margin: 0.25rem 0; color: var(--text-color);"><strong>${userFullName}</strong></p>
            ${user?.phone ? `<p style="margin: 0.25rem 0; color: var(--text-color);">${user.phone}</p>` : ''}
          </div>
          <div style="background: var(--accent-color); padding: 1rem; border-radius: 8px;">
            <h4 style="color: var(--primary-color); margin-bottom: 0.5rem; font-size: 1rem;">Bill To</h4>
            <p style="margin: 0.25rem 0; color: var(--text-color);"><strong>${invoice.customer_name || 'Customer'}</strong></p>
            ${invoice.customer_address ? `<p style="margin: 0.25rem 0; color: var(--text-color);">${invoice.customer_address}</p>` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
  
  // Footer with styling from first code
  const footerHTML = `
    <div class="preview-footer-section" style="margin-top: 3rem; padding-top: 2rem; border-top: 1px solid var(--border-color); text-align: center; color: var(--text-color); font-size: 0.875rem; position: relative; z-index: 2;">
      <p style="font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem;">Thank you for your business!</p>
      <p style="margin-bottom: 1rem;">Generated by ${footerName}</p>
      <div style="background: var(--primary-color); color: #fff; font-size: 0.875rem; padding: 1.5rem; border-radius: 8px;">
        <p style="margin: 0;">
          © <b>${new Date().getFullYear()}</b> ${footerName} — All rights reserved.<br>
          Developer: <a href="tel:+233591857827" style="color: #fff; text-decoration: underline;">+233 59 185 7827</a>
        </p>
      </div>
    </div>
  `;
  
  // Actions with icons
  const actionsHTML = `
    <div class="actions" id="shareActions" style="display:flex; gap:0.5rem; justify-content:center; margin-top:2rem;">
      <button id="printBtn" style="background: linear-gradient(135deg, var(--primary-color), #0066a0); color: white; border: none; padding:0.5rem 1rem; border-radius:6px; cursor:pointer; font-weight:500; display:inline-flex; align-items:center; gap:0.5rem;">
        <svg style="width:16px;height:16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <polyline points="6 9 6 2 18 2 18 9"></polyline>
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
          <rect x="6" y="14" width="12" height="8"></rect>
        </svg>
        Print
      </button>
      
      <button id="downloadPDF" style="background: linear-gradient(135deg, var(--primary-color), #0066a0); color: white; border: none; padding:0.5rem 1rem; border-radius:6px; cursor:pointer; font-weight:500; display:inline-flex; align-items:center; gap:0.5rem;">
        <svg style="width:16px;height:16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        PDF
      </button>
      
      <a href="https://wa.me/?text=${encodedMessage}" target="_blank" rel="noopener noreferrer" style="background:white; color:var(--primary-color); padding:0.5rem 1rem; border-radius:6px; border:2px solid var(--primary-color); cursor:pointer; font-weight:500; text-decoration:none; display:inline-flex; align-items:center; gap:0.5rem;">
        <svg style="width:16px;height:16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
        </svg>
        WhatsApp
      </a>
      
      <a href="sms:?body=${encodedMessage}" style="background:white; color:var(--primary-color); padding:0.5rem 1rem; border-radius:6px; border:2px solid var(--primary-color); cursor:pointer; font-weight:500; text-decoration:none; display:inline-flex; align-items:center; gap:0.5rem;">
        <svg style="width:16px;height:16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
        SMS
      </a>
      
      <a href="${shareUrl}" style="background:white; color:var(--primary-color); padding:0.5rem 1rem; border-radius:6px; border:2px solid var(--primary-color); cursor:pointer; font-weight:500; text-decoration:none; display:inline-flex; align-items:center; gap:0.5rem;">
        <svg style="width:16px;height:16px;" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="M12 16v-4"></path>
          <path d="M12 8h.01"></path>
        </svg>
        View
      </a>
    </div>
  `;
  
  // Combine all sections
  sharedCard.innerHTML = `
    ${letterheadHTML}
    ${customerInfoHTML}
    ${buildTable(invoice, showMeter)}
    ${termsHTML}
    ${footerHTML}
    ${actionsHTML}
  `;
  
  sharedSection.classList.remove('hidden');
  setTimeout(() => {
    hideLoader();
  }, 4200);
  
  // 🖨️ Print button
  document.getElementById('printBtn')?.addEventListener('click', () => {
    const actions = document.getElementById('shareActions');
    actions.style.display = 'none';
    setTimeout(() => {
      window.print();
      actions.style.display = 'flex';
    }, 100);
  });
  
  // 📄 PDF download - EXACT same logic as second code
  document.getElementById('downloadPDF').addEventListener('click', async () => {
    const actions = document.getElementById('shareActions');
    actions.style.display = 'none';

    setTimeout(async () => {
      try {
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF) throw new Error("jsPDF is not available");

        const invoiceElement = sharedCard.cloneNode(true);
        invoiceElement.querySelector('#shareActions')?.remove();
        invoiceElement.style.padding = '20px';

        const sandbox = document.createElement('div');
        sandbox.style.position = 'absolute';
        sandbox.style.left = '-9999px';
        sandbox.style.width = sharedCard.offsetWidth + 'px';
        sandbox.appendChild(invoiceElement);
        document.body.appendChild(sandbox);

        const canvas = await html2canvas(invoiceElement, {
          scale: 2,
          useCORS: true
        });

        if (canvas.width === 0 || canvas.height === 0) {
          throw new Error("Canvas dimensions are invalid");
        }

        const imgData = canvas.toDataURL('image/jpeg', 1.0);
        const pdf = new jsPDF("p", "px", [canvas.width, canvas.height]);
        pdf.addImage(imgData, 'JPEG', 0, 0, canvas.width, canvas.height);

        const safeName = (typeof name === "string" ? name : "Invoice").trim().replace(/\s+/g, "_");
        pdf.save(`Invoice-${safeName}.pdf`);

        document.body.removeChild(sandbox);
        
        actions.style.display = "flex";

      } catch (err) {
        console.error("❌ PDF generation failed:", err);
        alert("PDF generation failed. Check console for details.");
        actions.style.display = "flex";
      }
    }, 100);
  });
});