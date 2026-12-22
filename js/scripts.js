import { supabase } from './supabase.js';
import { logAction } from './logs.js';

const params = new URLSearchParams(window.location.search);
const uid = params.get('uid');
const invoiceIdParam = params.get('invoice');

document.addEventListener('DOMContentLoaded', async () => {
  const { data: user, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', uid)
    .maybeSingle();
  
  if (error || !user || user.is_deleted) {
    document.body.innerHTML = `
    <div style="text-align:center; margin-top:3rem;">
      <img src="assets/vsbil-logo.svg" style="max-width:100px; margin-bottom:1rem;">
      <h2>User Not Found</h2>
      <p>This user may have been deleted or does not exist.</p>
    </div>
  `;
    return;
  }
  
  
  
  const isBanned = user.is_banned;
  const currentUser = user;
  const userId = user.id;
  
  document.getElementById('navUserName').textContent = currentUser.full_name;
document.getElementById('navUserPhone').textContent = currentUser.phone || 'No phone added';

  
  if (currentUser.is_deleted) {
    alert('This user was deleted and cannot modify their profile.');
    throw new Error('Deleted user — no further actions allowed');
  }
  
  
  const footerName = isBanned ? "Vsbiller" : (user.full_name || "Vsbil");
  const logoUrl = user.logo_url?.trim() ?
    user.logo_url :
    (adminLogoUrl || 'assets/vsbil-logo.svg');
  
  
  document.title = `${isBanned ? "Vsbiller" : user.full_name || user.username} — Vsbil Invoice`;
  
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.href = logoUrl;
  document.head.appendChild(favicon);
  
  document.getElementById('footerUsername').textContent = footerName;
  document.getElementById('footerYear').innerHTML = new Date().getFullYear();
  
  const toggleNav = document.getElementById('toggleNav');
  const closeNav = document.getElementById('closeNav');
  const sidebar = document.getElementById('sidebar');
  
  toggleNav.addEventListener('click', () => {
    sidebar.style.transform = 'translateX(0)'
    closeAll()
  });
  closeNav.addEventListener('click', () => {
    sidebar.style.transform = 'translateX(-100%)'
    openAll()
  });
  
  const profileLogo = document.getElementById('profileLogo');
  const profileName = document.getElementById('profileName');
  const editProfileBtn = document.getElementById('editProfileBtn');
  const editProfileSection = document.getElementById('editProfileSection');
  const editNameInput = document.getElementById('editNameInput');
  const editLogoInput = document.getElementById('editLogoInput');
  const saveProfileBtn = document.getElementById('saveProfileBtn');
  
  profileLogo.src = logoUrl;
  document.querySelector("header img").src = logoUrl;
  
  profileName.innerHTML = `${currentUser.full_name || currentUser.username}` +
    (currentUser.is_verified ? `<span class="verified-badge"><svg viewBox="0 0 24 24"><path d="M12 0C5.372 0 0 5.373 0 12c0 6.627 5.372 12 12 12s12-5.373 12-12C24 5.373 18.628 0 12 0zm-1.2 17.4l-4.8-4.8 1.68-1.68 3.12 3.12 6.72-6.72L19.2 9l-8.4 8.4z"/></svg></span>` : '');
  
  editProfileBtn.addEventListener('click', () => {
  sidebar.style.transform = 'translateX(-100%)';
  editNameInput.value = currentUser.full_name || '';
  editPhoneInput.value = currentUser.phone || '';
  showModal('editProfileSection');
});

  
  function closeAll() {
    
    document.getElementById('toggleNav').style.display = "none"
    closeLetterheadEditor()
    closeProfileEditor()
    closeTermsEditor()
    cancelColors()
  }
  
  function openAll() {
    document.getElementById("toggleNav").style.display = 'block';
  }
  
  function closeProfileEditor() {
    //editProfileSection.style.display = 'none';
    openAll()
    hideModal('editProfileSection');
    
  }
  
  
  saveProfileBtn.addEventListener('click', async () => {
  const full_name = editNameInput.value.trim();
  const phone = editPhoneInput.value.trim();
  let logo_url = currentUser.logo_url;

  try {
    if (!full_name || !phone) {
      return alert('Full name and phone number are required.');
    }
    let cleanedPhone = phone.replace(/\D/g, '');
if (cleanedPhone.startsWith('0')) {
  cleanedPhone = '233' + cleanedPhone.slice(1);
}
if (cleanedPhone.startsWith('+233')) {
  cleanedPhone = cleanedPhone.replace('+', '');
}

if (cleanedPhone.length !== 12 || !cleanedPhone.startsWith('233')) {
  return alert('❌ Please enter a valid Ghana phone number.');
}

    // Upload logo (if provided)
    if (editLogoInput.files.length > 0) {
      const file = editLogoInput.files[0];
      const ext = file.name.split('.').pop();
      const path = `user-${userId}/logo-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('media')
        .upload(path, file, { upsert: true });

      if (uploadErr) return alert('Logo upload failed: ' + uploadErr.message);

      const { data: publicUrlData } = supabase.storage
        .from('media')
        .getPublicUrl(path);

      if (!publicUrlData?.publicUrl) return alert('Failed to retrieve logo URL');
      logo_url = publicUrlData.publicUrl;
    }

    // Normalize username from full name
    const username = full_name.toLowerCase().replace(/\s+/g, '_');

    // Check if username is taken (but ignore own user)
    const { data: conflictUser, error: conflictErr } = await supabase
      .from('users')
      .select('id')
      .eq('username', username)
      .neq('id', userId);

    if (conflictErr) return alert('Failed to validate username');
    if (conflictUser.length > 0) return alert('❌ That username is already taken');

    const oldUser = { ...currentUser };

    // Update profile with full name, phone, username, logo
    const { error: updateErr } = await supabase
      .from('users')
      .update({
        full_name,
        phone,
        logo_url,
        username
      })
      .eq('id', userId);

    if (updateErr) throw new Error('Update failed: ' + updateErr.message);

    const { data: updatedUser } = await supabase
      .from('users')
      .select('id, username, full_name, phone')
      .eq('id', userId)
      .single();

    await logAction('Updated profile', oldUser, updatedUser);
    alert('✅ Profile updated!');
    window.location.href = `/user.html?uid=${userId}`;
  } catch (err) {
    alert('❌ ' + err.message);
  }
});

  
  
  document.getElementById('cancelProfileBtn').addEventListener('click', closeProfileEditor);
  
  
  // 🔧 [ADDED] Quill.js Letterhead Editor
  const toggleLetterheadBtn = document.getElementById('toggleLetterheadBtn');
  const letterheadEditor = document.getElementById('letterheadEditor');
  const saveLetterheadBtn = document.getElementById('saveLetterheadBtn');
  
  const letterheadQuill = new Quill('#letterheadInput', {
    theme: 'snow',
    placeholder: 'e.g. Carpentry • Interior Design • +233...',
    modules: {
      toolbar: [
        [{ header: [4, false] }],
        ['bold', 'italic', 'underline'],
        [{ color: [] }, { background: [] }],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['link'],
        ['clean']
      ],
      history: {
        delay: 1000,
        maxStack: 100,
        userOnly: true
      }
    }
  });
  
  function closeLetterheadEditor() {
    //letterheadEditor.style.display = 'none';
    openAll()
    hideModal('letterheadEditor');
    
  }
  
  
  toggleLetterheadBtn.addEventListener('click', () => {
    //letterheadEditor.style.display = 'block';
    showModal('letterheadEditor');
    
    sidebar.style.transform = 'translateX(-100%)';
    letterheadQuill.root.innerHTML = currentUser.letterhead || '';
    
  });
  
  saveLetterheadBtn.addEventListener('click', async () => {
    let html = sanitizeHTML(letterheadQuill.root.innerHTML);
    html = html.replace(/<a[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/g, (match, href, text) => {
      const label = text.trim() || 'View';
      return `<a href="${href}" target="_blank">${label}</a>`;
    });
    
    const { error } = await supabase
      .from('users')
      .update({ letterhead: html })
      .eq('id', userId);
    
    if (error) return alert('❌ Failed to save letterhead');
    
    alert('✅ Letterhead saved!');
    closeLetterheadEditor();
    location.reload();
  });
  
  document.getElementById('cancelLetterheadBtn').addEventListener('click', closeLetterheadEditor);
  
  
  // 🔧 [ADDED] HTML Sanitizer
  function sanitizeHTML(html) {
    const div = document.createElement('div');
    div.innerHTML = html;
    
    const allowedTags = ['B', 'I', 'STRONG', 'EM', 'UL', 'OL', 'LI', 'A', 'H4', 'P', 'BR'];
    const allowedAttrs = ['href', 'target', 'style'];
    const allowedStyles = ['text-align', 'font-weight', 'font-style', 'text-decoration'];
    
    const walker = document.createTreeWalker(div, NodeFilter.SHOW_ELEMENT, null, false);
    
    while (walker.nextNode()) {
      const node = walker.currentNode;
      
      // Remove disallowed tags
      if (!allowedTags.includes(node.tagName)) {
        node.replaceWith(...node.childNodes);
        continue;
      }
      
      // Clean attributes
      [...node.attributes].forEach(attr => {
        if (!allowedAttrs.includes(attr.name)) {
          node.removeAttribute(attr.name);
          return;
        }
        
        // Filter styles
        if (attr.name === 'style') {
          const filtered = attr.value
            .split(';')
            .map(s => s.trim())
            .filter(s => {
              const [prop] = s.split(':').map(p => p.trim());
              return allowedStyles.includes(prop);
            })
            .join('; ');
          
          if (node.tagName === 'A') {
            node.setAttribute('target', '_blank');
          }
          
          
          if (filtered) {
            node.setAttribute('style', filtered);
          } else {
            node.removeAttribute('style');
          }
        }
      });
    }
    
    return div.innerHTML;
  }
  
  
  // 🔧 [ADDED] Quill.js Terms Editor
  const toggleTermsEditorBtn = document.getElementById('toggleTermsEditorBtn');
  const termsEditorSection = document.getElementById('termsEditorSection');
  const saveTermsBtn = document.getElementById('saveTermsBtn');
  
  const termsQuill = new Quill('#termsEditor', {
    theme: 'snow',
    placeholder: 'Write your delivery and payment terms here...',
    modules: {
      toolbar: [
        [{ header: [4, false] }],
        ['bold', 'italic', 'underline'],
        [{ color: [] }, { background: [] }],
        ['link'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['clean']
      ],
      history: {
        delay: 1000,
        maxStack: 100,
        userOnly: true
      }
    }
  });
  
  function undoChange() {
    this.quill.history.undo();
    alert('undo')
  }
  
  function redoChange() {
    this.quill.history.redo();
  }
  
  function showModal(sectionId) {
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.style.display = 'block';
    setTimeout(() => el.classList.add('modal-show'), 10);
    lockScroll()
  }
  
  function hideModal(sectionId) {
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.classList.remove('modal-show');
    setTimeout(() => {
      el.style.display = 'none';
    }, 300);
    unlockScroll()
  }
  
  function lockScroll() {
    document.body.style.overflow = 'hidden';
  }
  
  function unlockScroll() {
    document.body.style.overflow = '';
  }
  
  const toolbar = termsQuill.getModule('toolbar');
  toolbar.addHandler('undo', undoChange);
  toolbar.addHandler('redo', redoChange);
  
  toggleTermsEditorBtn.addEventListener('click', () => {
    
    showModal('termsEditorSection');
    
    
    sidebar.style.transform = 'translateX(-100%)';
    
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
    
    
    const savedTerms = (currentUser.terms || '').trim();
    const isEmpty = !savedTerms || savedTerms === '<p><br></p>' || savedTerms.replace(/<[^>]*>/g, '').trim() === '';
    
    termsQuill.root.innerHTML = isEmpty ? fallbackTerms : savedTerms;
  });
  
  
  function closeTermsEditor() {
    //termsEditorSection.style.display = 'none';
    openAll()
    hideModal('termsEditorSection');
  }
  
  document.getElementById('cancelTermsBtn').addEventListener('click', closeTermsEditor);
  
  
  
  saveTermsBtn.addEventListener('click', async () => {
    let html = sanitizeHTML(termsQuill.root.innerHTML);
    html = html.replace(/<a[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/g, (match, href, text) => {
      const label = text.trim() || 'View';
      return `<a href="${href}" target="_blank">${label}</a>`;
    });
    
    try {
      const { error } = await supabase
        .from('users')
        .update({ terms: html })
        .eq('id', userId);
      
      if (error) throw new Error('Failed to save terms');
      
      const { data: updatedUser } = await supabase
        .from('users')
        .select('id, username, full_name')
        .eq('id', userId)
        .single();
      
      await logAction('Updated terms', null, updatedUser);
      
      alert('✅ Terms updated!');
      closeTermsEditor();
      location.reload();
    } catch (err) {
      alert('❌ ' + err.message);
    }
  });
  
  
  
  // 🎨 Color Customization
  const customizeBtn = document.getElementById('customizeColorsBtn');
  const colorForm = document.getElementById('colorForm');
  
  let originalColors = {};
  
  customizeBtn.addEventListener('click', async () => {
    sidebar.style.transform = 'translateX(-100%)';
    
    const { data: user, error } = await supabase
      .from('users')
      .select('primary_color, accent_color, text_color')
      .eq('id', uid)
      .maybeSingle();
    
    
    
    if (error || !user) {
      alert("Failed to load user colors.");
      return;
    }
    
    originalColors = {
      primary: user.primary_color || '#0086ca',
      accent: user.accent_color || '#f2f5f8',
      text: user.text_color || '#333'
    };
    
    const contrastWarning = document.getElementById('contrastWarning');
    if (contrastWarning) contrastWarning.remove();
    
    if (isColorDark(originalColors.accent) && isColorDark(originalColors.text)) {
      const warning = document.createElement('div');
      warning.id = 'contrastWarning';
      warning.textContent = '⚠️ Your text may be hard to read on this background.';
      warning.style.color = 'red';
      warning.style.marginTop = '0.5rem';
      colorForm.appendChild(warning);
    }
    
    
    document.getElementById('primaryColor').value = originalColors.primary;
    document.getElementById('accentColor').value = originalColors.accent;
    document.getElementById('textColor').value = originalColors.text;
    
    document.getElementById('primaryColor').oninput = e => {
      applyColors(e.target.value, null, null);
      
    };
    
    document.getElementById('accentColor').oninput = e => {
      const accent = e.target.value;
      const text = document.getElementById('textColor').value;
      applyColors(null, accent, null);
      updateContrastWarning(accent, text);
    };
    
    document.getElementById('textColor').oninput = e => {
      const text = e.target.value;
      const accent = document.getElementById('accentColor').value;
      applyColors(null, null, text);
      updateContrastWarning(accent, text);
    };
    
    setTimeout(() => {
      updateContrastWarning(
        document.getElementById('accentColor').value,
        document.getElementById('textColor').value
      );
    }, 50);
    showModal('colorForm');
    
    //colorForm.style.display = 'block';
    //customizeBtn.style.display = 'none';
  });
  
  
  function updateContrastWarning(accent, text) {
    
    const warning = document.getElementById('contrastWarning');
    const saveBtn = document.getElementById('saveColorsBtn');
    if (!accent || !text) return;
    
    if (!warning || !saveBtn) return;
    
    const isAccentDark = isColorDark(accent);
    const isTextDark = isColorDark(text);
    const lowContrast = (isAccentDark && isTextDark) || (!isAccentDark && !isTextDark);
    
    if (lowContrast) {
      warning.textContent = '⚠️ Low contrast: your text may be hard to read.';
      warning.style.color = 'red';
      warning.style.opacity = '0';
      warning.style.transition = 'opacity 0.3s ease';
      setTimeout(() => (warning.style.opacity = '1'), 10);
      
      saveBtn.disabled = true;
      saveBtn.style.opacity = '0.6';
      saveBtn.style.cursor = 'not-allowed';
      
      // Tooltip
      if (!saveBtn.dataset.tooltip) {
        const tooltip = document.createElement('div');
        tooltip.id = 'saveTooltip';
        tooltip.textContent = 'Fix contrast to enable saving';
        tooltip.style.position = 'absolute';
        tooltip.style.background = '#333';
        tooltip.style.color = '#fff';
        tooltip.style.padding = '6px 10px';
        tooltip.style.borderRadius = '4px';
        tooltip.style.fontSize = '0.85rem';
        tooltip.style.whiteSpace = 'nowrap';
        tooltip.style.top = `${saveBtn.offsetTop - 35}px`;
        tooltip.style.left = `${saveBtn.offsetLeft}px`;
        tooltip.style.opacity = '0';
        tooltip.style.transition = 'opacity 0.3s ease';
        tooltip.style.zIndex = '1000';
        tooltip.classList.add('tooltip-fade');
        
        document.body.appendChild(tooltip);
        saveBtn.dataset.tooltip = 'true';
        
        setTimeout(() => {
          tooltip.style.opacity = '1';
        }, 10);
      }
    } else {
      warning.textContent = '';
      saveBtn.disabled = false;
      saveBtn.style.opacity = '1';
      saveBtn.style.cursor = 'pointer';
      
      // Remove tooltip if it exists
      const tooltip = document.getElementById('saveTooltip');
      if (tooltip) {
        tooltip.style.opacity = '0';
        setTimeout(() => tooltip.remove(), 300);
      }
      delete saveBtn.dataset.tooltip;
    }
  }
  
  function setPrimaryColor(hex) {
    hex = hex.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    
    document.documentElement.style.setProperty('--primary-r', r);
    document.documentElement.style.setProperty('--primary-g', g);
    document.documentElement.style.setProperty('--primary-b', b);
  }
  
  function setRGBVariablesFromHex(hex, prefix) {
    if (!hex || !prefix) return;
    
    hex = hex.replace('#', '');
    
    // Convert 3-digit hex to 6-digit
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    
    document.documentElement.style.setProperty(`--${prefix}-r`, r);
    document.documentElement.style.setProperty(`--${prefix}-g`, g);
    document.documentElement.style.setProperty(`--${prefix}-b`, b);
  }
  
  
  
  function isColorDark(hex) {
    if (!hex) return false;
    hex = hex.replace('#', '');
    
    // Convert 3-digit to 6-digit
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    
    // Perceived brightness formula
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    
    return brightness < 128;
  }
  
  
  function applyColors(primary, accent, text) {
    if (primary) {
      document.documentElement.style.setProperty('--primary-color', primary);
      setRGBVariablesFromHex(primary, 'primary');
    }
    
    if (accent) {
      document.documentElement.style.setProperty('--accent-color', accent);
      setRGBVariablesFromHex(accent, 'accent');
    }
    
    if (text) {
      document.documentElement.style.setProperty('--text-color', text);
    } else if (accent) {
      const fallbackText = isColorDark(accent) ? '#ffffff' : '#333333';
      document.documentElement.style.setProperty('--text-color', fallbackText);
    }
    
    // ✅ Always run contrast check after applying colors
    const currentAccent = document.getElementById('accentColor')?.value;
    const currentText = document.getElementById('textColor')?.value;
    if (currentAccent && currentText) {
      updateContrastWarning(currentAccent, currentText);
    }
  }
  
  async function saveColors() {
    const primary = document.getElementById('primaryColor').value;
    const accent = document.getElementById('accentColor').value;
    const text = document.getElementById('textColor').value;
    
    try {
      const { error } = await supabase
        .from('users')
        .update({
          primary_color: primary,
          accent_color: accent,
          text_color: text
        })
        .eq('id', uid);
      
      if (error) throw new Error("❌ Failed to save colors.");
      
      const { data: updatedUser } = await supabase
        .from('users')
        .select('id, username, full_name')
        .eq('id', uid)
        .single();
      
      await logAction('Updated colors', null, updatedUser);
      
      applyColors(primary, accent, text);
      const tooltip = document.getElementById('saveTooltip');
      if (tooltip) tooltip.remove();
      
      colorForm.style.display = 'none';
      customizeBtn.style.display = 'inline-block';
      
      alert("✅ Colors updated!");
      location.reload();
    } catch (err) {
      alert(err.message);
    }
  }
  
  
  function cancelColors() {
    applyColors(originalColors.primary, originalColors.accent, originalColors.text);
    // colorForm.style.display = 'none';
    //customizeBtn.style.display = 'inline-block';
    hideModal('colorForm')
    openAll()
    const tooltip = document.getElementById('saveTooltip');
    if (tooltip) tooltip.remove();
    
  }
  
  function resetColors() {
    const defaults = {
      primary: '#0086ca',
      accent: '#f2f5f8',
      text: '#333'
    };
    hideModal('colorForm')
    document.getElementById('primaryColor').value = defaults.primary;
    document.getElementById('accentColor').value = defaults.accent;
    document.getElementById('textColor').value = defaults.text;
    
    applyColors(defaults.primary, defaults.accent, defaults.text);
  }
  
  window.saveColors = saveColors;
  window.cancelColors = cancelColors;
  window.resetColors = resetColors;
  
  (async () => {
    const params = new URLSearchParams(window.location.search);
    const uid = params.get('uid');
    
    const { data: user } = await supabase
      .from('users')
      .select('primary_color, accent_color, text_color')
      .eq('id', uid)
      .maybeSingle();
    
    if (user) {
      applyColors(user.primary_color, user.accent_color, user.text_color);
    }
  })();
  
  
  // 🧾 Invoice Form Setup
  const invoiceBtn = document.getElementById('newInvoiceBtn');
  const formSection = document.getElementById('invoiceFormSection');
  const invoiceForm = document.getElementById('invoiceForm');
  const itemRows = document.getElementById('itemRows');
  const addItemBtn = document.getElementById('addItemBtn');
  const msToggle = document.getElementById('msToggle');
  const invoicesSection = document.getElementById('invoiceList');
  const previewSection = document.getElementById('invoicePreview');
  const previewCard = document.getElementById('invoiceDetailCard');
  const sharedSection = document.getElementById('sharedInvoiceSection');
  const sharedCard = document.getElementById('sharedInvoiceCard');
  
  let editMode = null;
  let formWasVisible = false;
  let restoreTimer = null;
  
  if (isBanned) {
    document.querySelectorAll('button, input, select, textarea, a').forEach(el => {
      el.style.pointerEvents = 'none';
      el.style.opacity = '0.5';
    });
    
    applyColors('#0086ca', '#f2f5f8', '#333');
    
    const banner = document.createElement('div');
    banner.textContent = "🚫 This account has been restricted.";
    banner.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      background: #ff4d4f;
      color: white;
      text-align: center;
      padding: 0.75rem;
      font-weight: bold;
      z-index: 9999;
    `;
    document.body.appendChild(banner);
  }
  
  invoiceBtn.addEventListener('click', () => {
    invoiceForm.reset();
    itemRows.innerHTML = '';
    addItemRow();
    showModal('invoiceFormSection')
    formSection.classList.remove('hidden');
    editMode = null;
  });
  
  addItemBtn.addEventListener('click', () => addItemRow());
  
  invoiceForm.querySelector('.cancel').addEventListener('click', () => {
    //formSection.classList.add('hidden');
    hideModal('invoiceFormSection')
  });
  
  msToggle.addEventListener('change', () => {
    const show = msToggle.value === 'yes';
    
    [...itemRows.children].forEach(row => {
      const meterCell = row.querySelector('.meter-cell');
      if (meterCell) meterCell.style.display = show ? '' : 'none';
    });
    
    document.querySelectorAll('.meter-th').forEach(th => {
      th.style.display = show ? '' : 'none';
    });
    document.querySelectorAll('.meter-td').forEach(td => {
      td.style.display = show ? '' : 'none';
    });
  });
  
  invoiceForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = document.getElementById('invoiceDate').value;
    const customerName = document.getElementById('customerName').value;
    const discount = +document.getElementById('discount').value;
    const workmanship = +document.getElementById('workmanship').value || 0;
    const useMeter = msToggle.value === 'yes';
    const items = [...itemRows.children].map(row => {
      const qty = parseFloat(row.querySelector('.qty')?.value) || 0;
      const price = parseFloat(row.querySelector('.item-price')?.value) || 0;
      const meter = useMeter ? parseFloat(row.querySelector('.meter')?.value) || 1 : 1;
      const amount = qty * price;
      
      return { item: row.querySelector('.item').value, qty, price, meter, amount };
    });
    
    const subtotal = items.reduce((sum, i) => sum + i.amount, 0) + workmanship;
    const total = subtotal - subtotal * discount / 100;
    let invoiceId = editMode;
    if (editMode) {
      await supabase.from('invoices').update({
        date,
        customer_name: customerName,
        discount,
        subtotal,
        total,
        workmanship,
        show_meter_square: useMeter
      }).eq('id', editMode);
      await supabase.from('invoice_items').delete().eq('invoice_id', editMode);
    } else {
      const { data: invoice, error } = await supabase
        .from('invoices')
        .insert([{
          user_id: userId,
          date,
          customer_name: customerName,
          discount,
          subtotal,
          total,
          workmanship,
          show_meter_square: useMeter
        }])
        .select()
        .single();
      if (error) {
        console.error('Invoice insert error:', error);
        alert('Failed to save invoice.');
        return;
      }
      invoiceId = invoice.id;
    }
    const itemInserts = items.map(i => ({
      invoice_id: invoiceId,
      item: i.item,
      qty: i.qty,
      meter: i.meter,
      price: i.price,
      amount: i.amount
    }));
    const { error: itemError } = await supabase.from('invoice_items').insert(itemInserts);
    if (itemError) {
      
      alert('Failed to save invoice items.');
      return;
    }
    hideModal('invoiceFormSection')
    //formSection.classList.add('hidden');
    renderInvoices();
  });
  
  function addItemRow(data = {}) {
    const show = msToggle.value === 'yes';
    const row = document.createElement('tr');
    
    row.innerHTML = `
    <td><input class="item" value="${data.item || ''}"></td>
    <td><input type="number" step="any" min="0" class="qty" value="${data.qty || 1}"></td>
    <td class="meter-cell" style="${show ? '' : 'display:none;'}">
      <input type="number" step="any" min="0" class="meter" value="${data.meter ?? 1}">
    </td>
    <td><input type="number" step="any" min="0" class="item-price" value="${data.price || 0}"></td>
    <td class="amount">0.00</td>
    <td><button class="remove">✖</button></td>
  `;
    
    itemRows.appendChild(row);
    
    row.querySelectorAll('input').forEach(input => {
      input.addEventListener('input', updateAmounts);
    });
    
    row.querySelector('.remove').addEventListener('click', () => {
      row.remove();
      updateAmounts();
    });
    
    updateAmounts();
  }
  
  function updateAmounts() {
    let grandTotal = 0;
    
    [...itemRows.children].forEach(row => {
      const qty = parseFloat(row.querySelector('.qty')?.value) || 0;
      const price = parseFloat(row.querySelector('.item-price')?.value) || 0;
      const meter = msToggle.value === 'yes' ?
        parseFloat(row.querySelector('.meter')?.value) || 1 :
        1;
      
      const total = qty * meter * price;
      row.querySelector('.amount').textContent = total.toFixed(2);
      grandTotal += total;
    });
    
    document.getElementById('grandTotalDisplay').textContent = `Grand Total: GHS ${grandTotal.toFixed(2)}`;
  }
  
  
  async function renderInvoices() {
    invoiceList.innerHTML = '';
    
    const { data: invoices, error } = await supabase
      .from('invoices')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error('Error fetching invoices:', error);
      return;
    }
    
    for (const inv of invoices) {
      const { data: items } = await supabase
        .from('invoice_items')
        .select('*')
        .eq('invoice_id', inv.id);
      
      inv.items = items || [];
      
      const li = document.createElement('li');
      li.className = 'invoice-card';
      li.innerHTML = `
        <strong>${inv.customer_name}</strong> — ${inv.date}<br/>
        Total: <strong>${inv.total.toFixed(2)}</strong>
        <div class="invoice-actions">
          <button class="edit">Edit</button>
          <button class="share">Share</button>
          <button class="delete">Delete</button>
        </div>
      `;
      
      li.querySelector('.edit').addEventListener('click', () => loadInvoice(inv));
      li.querySelector('.delete').addEventListener('click', async () => {
        if (confirm('Delete this invoice?')) {
          await supabase.from('invoice_items').delete().eq('invoice_id', inv.id);
          await supabase.from('invoices').delete().eq('id', inv.id);
          previewSection.classList.add('hidden');
          renderInvoices();
        }
      });
      li.querySelector('.share').addEventListener('click', () => shareInvoice(inv));
      li.addEventListener('click', e => {
        if (!e.target.closest('.invoice-actions')) {
          previewInvoice(inv, li);
        }
      });
      
      invoiceList.appendChild(li);
    }
  }
  
  function loadInvoice(data) {
    //formSection.classList.remove('hidden');
    showModal("invoiceFormSection")
    document.getElementById('invoiceDate').value = data.date;
    document.getElementById('customerName').value = data.customer_name;
    document.getElementById('discount').value = data.discount;
    document.getElementById('workmanship').value = data.workmanship;
    msToggle.value = data.show_meter_square ? 'yes' : 'no';
    itemRows.innerHTML = '';
    data.items.forEach(item => addItemRow(item));
    editMode = data.id;
  }
  
  function buildTable(inv, showMeter = false) {
    const hasMeter = showMeter || inv.items.some(i => i.meter !== null && i.meter !== undefined);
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
        <td>${i.qty}${i.qty_unit ? ' ' + i.qty_unit : ''}</td>
        ${hasMeter ? `<td class="meter-td">${i.meter ?? ''}</td>` : ''}
        <td>${i.price.toFixed(2)}</td>
        <td>${parseFloat(i.amount).toFixed(2)}</td>
      </tr>
    `).join('');
    return `
      <div class="table-wrapper" style="background-image: url('${logoUrl}'); background-repeat: no-repeat; background-position: center center; background-size: contain;">
        <table>
          <thead>${thead}</thead>
          <tbody>${rows}</tbody>
        </table>
        <table class="t" border="0" style="margin-top:-18px;">
          <tr><td>Subtotal:</td> <td>${(inv.subtotal - inv.workmanship).toFixed(2)}</td></tr>
          <tr><td>Workmanship:</td> <td>${inv.workmanship.toFixed(2)}</td></tr>
          <tr><td>Discount:</td> <td>${inv.discount}%</td></tr>
          <tr><td>Total:</td> <td style="background: var(--primary-color); color:var(--accent-color);" class="td">${inv.total.toFixed(2)}</td></tr>
        </table>
      </div>
    `;
  }
  
  function previewInvoice(inv, li) {
    li.insertAdjacentElement('afterend', previewSection);
    previewSection.classList.remove('hidden');
    previewSection.classList.add("invoice-card");
    
    // Clear previous content
    previewCard.innerHTML = '';
    
    // 🖼️ Letterhead block
    if (currentUser.letterhead) {
      const letterheadContainer = document.createElement('div');
      letterheadContainer.className = 'letterhead-container';
      
      const logoImg = document.createElement('img');
      logoImg.src = logoUrl;
      logoImg.className = 'letterhead-logo';
      logoImg.alt = 'logo';
      letterheadContainer.appendChild(logoImg);
      
      const letterheadDiv = document.createElement('div');
      letterheadDiv.className = 'letterhead-text';
      letterheadDiv.innerHTML = currentUser.letterhead;
      letterheadContainer.appendChild(letterheadDiv);
      
      previewCard.appendChild(letterheadContainer);
    } else {
      const logoImg = document.createElement('img');
      logoImg.src = logoUrl;
      logoImg.className = 'letterhead-logo';
      logoImg.alt = 'logo';
      previewCard.appendChild(logoImg);
    }
    
    // 🧾 Invoice title
    const title = document.createElement('h3');
    title.textContent = `${inv.customer_name} — ${inv.date}`;
    previewCard.appendChild(title);
    
    // 📋 Invoice table
    const tableHTML = buildTable(inv);
    previewCard.insertAdjacentHTML('beforeend', tableHTML);
    
    // 📜 Styled terms section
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
    
    
    const cleanTerms = (currentUser.terms || '').trim();
    const isEmpty = !cleanTerms || cleanTerms === '<p><br></p>' || cleanTerms.replace(/<[^>]*>/g, '').trim() === '';
    
    const termsHTML = `
    <section style="background: var(--accent-color); padding: 1.5rem; border-left: 6px solid var(--primary-color); border-radius: 8px; margin-top: 2rem; font-size: 0.93rem; line-height: 1.6; box-shadow: 0 2px 4px rgba(0,0,0,0.05);" class="styled-terms">
      ${isEmpty ? fallbackTermsContent : cleanTerms}
    </section>
  `;
    
    previewCard.insertAdjacentHTML('beforeend', termsHTML);
  }
  
  function setFavicon(url) {
    let favicon = document.querySelector("#dynamicFavicon");
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      favicon.id = 'dynamicFavicon';
      document.head.appendChild(favicon);
    }
    favicon.href = url;
  }
  
  setFavicon(logoUrl);
  
  if (invoiceIdParam) {
    const { data: inv, error } = await supabase
      .from('invoices')
      .select('*')
      .eq('id', invoiceIdParam)
      .maybeSingle();
    
    if (inv) {
      const { data: items } = await supabase
        .from('invoice_items')
        .select('*')
        .eq('invoice_id', inv.id);
      
      inv.items = items || [];
      inv.customerName = inv.customer_name;
      
      shareInvoice(inv);
    }
  }
  
  function shareInvoice(inv) {
    formWasVisible = !formSection.classList.contains('hidden');
    formSection.classList.add('hidden');
    invoicesSection.parentElement.classList.add('hidden');
    previewSection.classList.add('hidden');
    
    sharedSection.classList.remove('hidden');
    sharedSection.scrollIntoView({ behavior: "smooth" });
    
    const name = inv.customerName || inv.customer_name || 'Customer';
    const shareUrl = `${location.origin}/view.html?id=${inv.id}&uid=${userId}`;
    const encodedMessage = encodeURIComponent(`Hello ${name}, Check out this invoice from ${footerName}:\n${shareUrl}`);
    
    // 🖼️ Letterhead block
    const letterheadHTML = currentUser.letterhead ?
      `<div class="letterhead-container">
         <img src="${logoUrl}" class="letterhead-logo" alt="logo" />
         <div class="letterhead-text">${currentUser.letterhead}</div>
       </div>` :
      `<img src="${logoUrl}" class="letterhead-logo" alt="logo" />`;
    
    // 📜 Terms block with fallback and styled wrapper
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
    
    
    const cleanTerms = (currentUser.terms || '').trim();
    const isEmpty = !cleanTerms || cleanTerms === '<p><br></p>' || cleanTerms.replace(/<[^>]*>/g, '').trim() === '';
    
    const termsHTML = `
    <section style="background: var(--accent-color); padding: 1.5rem; border-left: 6px solid var(--primary-color); border-radius: 8px; margin-top: 2rem; font-size: 0.93rem; line-height: 1.6; box-shadow: 0 2px 4px rgba(0,0,0,0.05);" class="styled-terms">
      ${isEmpty ? fallbackTermsContent : cleanTerms}
    </section>
  `;
    
    sharedCard.innerHTML = `
    ${letterheadHTML}
    <p><strong>Customer:</strong> ${name}<br/><strong>Date:</strong> ${inv.date}</p>
    ${buildTable(inv)}
    ${termsHTML}
    <footer>
      <p>© <b>${new Date().getFullYear()}</b> ${footerName} — All rights reserved.<br>Developer: +233591857827</p>
    </footer>
    <div class="actions" id="shareActions">
      <button id="cancelShare" class="cancel">Cancel</button>
      <button id="printBtn">Print</button>
      <button id="downloadPDF">Download PDF</button>
      <a href="https://wa.me/?text=${encodedMessage}" target="_blank" id="whatsappShare" class="share-btn">WhatsApp</a>
      <a href="sms:?body=${encodedMessage}" id="smsShare" class="share-btn">SMS</a>
      <a href="${shareUrl}">View</a>
    </div><br><br>
  `;
    
    // Cancel button
    sharedCard.querySelector('#cancelShare').addEventListener('click', restoreMainView);
    
    // Print button
    sharedCard.querySelector('#printBtn').addEventListener('click', () => {
      const actions = document.getElementById('shareActions');
      actions.style.display = 'none';
      setTimeout(() => {
        window.print();
        actions.style.display = 'flex';
      }, 100);
    });
    
    // PDF download
    sharedCard.querySelector('#downloadPDF').addEventListener('click', async () => {
      const menuBtn = document.getElementById('toggleNav');
      menuBtn.style.display = 'none';
      
      setTimeout(async () => {
        const { jsPDF } = window.jspdf;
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
        
        const imgData = canvas.toDataURL('image/jpeg', 1.0);
        const pdf = new jsPDF("p", "mm", "a4");
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const ratio = Math.min(pageWidth / canvas.width * 2, pageHeight / canvas.height * 2);
        const imgWidth = canvas.width * ratio / 2;
        const imgHeight = canvas.height * ratio / 2;
        const x = (pageWidth - imgWidth) / 2;
        const y = 10;
        
        const margin = 10;
        let currentY = margin;
        
        pdf.addImage(imgData, 'JPEG', margin, currentY, imgWidth, imgHeight);
        
        while (imgHeight + currentY > pageHeight) {
          currentY -= pageHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'JPEG', margin, currentY, imgWidth, imgHeight);
        }
        
        
        const safeName = name.trim().replace(/\s+/g, '_');
        const filename = `Invoice-${safeName}.pdf`;
        pdf.save(filename);
        
        document.body.removeChild(sandbox);
        menuBtn.style.display = '';
        actions.style.display = 'flex';
      }, 100);
    });
    
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(restoreMainView, 5 * 60 * 1000);
  }
  
  
  function restoreMainView() {
    sharedSection.classList.add('hidden');
    invoicesSection.parentElement.classList.remove('hidden');
    document.querySelector('header')?.classList.remove('hidden');
    if (formWasVisible) {
      formSection.classList.remove('hidden');
    }
  }
  
  document.addEventListener('click', (e) => {
    if (
      !previewCard.contains(e.target) &&
      !e.target.closest('.invoice-card') &&
      !e.target.closest('.invoice-actions')
    ) {
      previewSection.classList.add('hidden');
    }
  });
  
  const show = msToggle.value === 'yes';
  
  document.querySelectorAll('.meter-th').forEach(th => {
    th.style.display = show ? '' : 'none';
  });
  document.querySelectorAll('.meter-td').forEach(td => {
    td.style.display = show ? '' : 'none';
  });
  [...itemRows.children].forEach(row => {
    const meterCell = row.querySelector('.meter-cell');
    if (meterCell) meterCell.style.display = show ? '' : 'none';
  });
  
  function injectAppleTouchIcon(logoUrl) {
    const link = document.createElement('link');
    link.rel = 'apple-touch-icon';
    link.sizes = '180x180';
    link.href = logoUrl;
    document.head.appendChild(link);
  }
  
  function injectOpenGraphTags(logoUrl, title = 'Branded Invoice', desc = 'Create and share beautiful invoices with your logo') {
    const ogTags = [
      ['og:image', logoUrl],
      ['og:title', title],
      ['og:description', desc]
    ];
    
    ogTags.forEach(([prop, content]) => {
      const tag = document.createElement('meta');
      tag.setAttribute('property', prop);
      tag.content = content;
      document.head.appendChild(tag);
    });
  }
  
  function injectAndroidMeta(logoUrl, title, themeColor) {
    const iconSizes = ['192x192', '512x512'];
    iconSizes.forEach(size => {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.sizes = size;
      link.href = logoUrl;
      document.head.appendChild(link);
    });
    
    const metaTags = [
      ['name', 'application-name', title],
      ['name', 'theme-color', themeColor],
      ['name', 'mobile-web-app-capable', 'yes'],
      ['name', 'viewport', 'width=device-width, initial-scale=1']
    ];
    
    metaTags.forEach(([attr, name, content]) => {
      const meta = document.createElement('meta');
      meta.setAttribute(attr, name);
      meta.content = content;
      document.head.appendChild(meta);
    });
  }
  
  injectAppleTouchIcon(logoUrl);
  injectOpenGraphTags(logoUrl, footerName + ' | vsbil', 'Powered by DiOn');
  
  const activeUser = JSON.parse(localStorage.getItem('activeUser'));
if (!activeUser) {
  alert('Session expired. Please log in again.');
  location.href = '/invoice-login.html';
}

/*if (activeUser?.full_name) {
  document.getElementById('navUserName').textContent = activeUser.full_name;
}*/

  if (!currentUser.phone) {
  alert("🔐 Add your phone number now to enable password reset support via WhatsApp.");
}

  
  
  // Initial render
  await renderInvoices();
});