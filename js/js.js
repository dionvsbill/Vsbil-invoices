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
  
  //const fullName = user.full_name || 'Signature';
  const fullName = (user.full_name || 'Signature').split(' ').slice(0, 2).join(' ');
  const truncated = fullName.length > 10 ? fullName.slice(0, 12) + '...' : fullName;
  const logoUrl = user.logo_url || 'default-logo.png';
  const primaryColor = user.primary_color || '#0086ca';
  
  loader.style.backgroundColor = hexToRGBA(primaryColor, 0.2);
  loader.style.backdropFilter = 'blur(8px)';
  loader.style.webkitBackdropFilter = 'blur(8px)'; // for Safari
  
  logo.src = logoUrl;
  
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('x', '20');
  text.setAttribute('y', '80');
  text.setAttribute('font-size', '48');
  text.setAttribute('font-family', 'cursive');
  text.setAttribute('fill', primaryColor
    
  );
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
  
  // Load branding from admin_config
  let logoUrl = activeUser.logo_url || 'default-logo.png';
  
  
  // Set favicon
  const favicon = document.querySelector("#dynamicFavicon") || document.createElement('link');
  favicon.rel = 'icon';
  favicon.id = 'dynamicFavicon';
  favicon.href = logoUrl;
  document.head.appendChild(favicon);
  
  const footerName = activeUser.full_name || user.username || 'Vsbil';
  
  document.title = `Shared ${footerName} — Vsbil Invoice`;
  
  // Load invoice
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
  }
  
  // Load invoice items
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
      <td>${i.price.toFixed(2)}</td>
      <td>${parseFloat(i.amount).toFixed(2)}</td>
    </tr>
  `).join('');
    
    const summaryRows = `
    ${hasMeter ? `<tr><td colspan="3">Total Meter:</td> <td colspan="3">${(inv.total_meter || 0).toFixed(2)}</td></tr>` : ''}
    <tr><td>Subtotal:</td> <td colspan="3">${(inv.subtotal - inv.workmanship).toFixed(2)}</td></tr>
    <tr><td colspan="3">Workmanship:</td> <td>${inv.workmanship.toFixed(2)}</td></tr>
    <tr><td colspan="3">Discount:</td> <td colspan="3">${inv.discount}%</td></tr>
    <tr><td colspan="3">Total:</td> <td style="background: var(--primary-color); color:var(--accent-color);" class="td" colspan="3">${inv.total.toFixed(2)}</td></tr>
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
  
  sharedCard.innerHTML = `
    ${letterheadHTML}
    <p><strong>Customer:</strong> ${name}<br/><strong>Date:</strong> ${invoice.date}
    <strong>Customer:</strong> ${address}<br/></p>
    ${buildTable(invoice, showMeter)}
    ${termsHTML}
    <footer>
      <p>© <b>${new Date().getFullYear()}</b> ${footerName} — All rights reserved.<br>Developer: <a href="tel:+233591857827" style="color: var(--text-color); text-decoration: underline;">+233591857827</a></p>
    </footer>
    <div class="actions" id="shareActions" style="display:flex;">
      <button id="printBtn">Print</button>
      <button id="downloadPDF">Download PDF</button>
      <a href="https://wa.me/?text=${encodedMessage}" target="_blank" class="share-btn" style="color: var(--primary-color)">WhatsApp</a>
      <a href="sms:?body=${encodedMessage}" class="share-btn">SMS</a>
      <a href="${shareUrl}">View</a>
    </div>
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
  
  
  
  // 📄 PDF download placeholder
  
  sharedCard.querySelector('#downloadPDF').addEventListener('click', async () => {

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
      
      if (typeof actions !== "undefined" && actions) actions.style.display = "flex";

    } catch (err) {
      console.error("❌ PDF generation failed:", err);
      alert("PDF generation failed. Check console for details.");
      
    }
  }, 100);
});

  
});