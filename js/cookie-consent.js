/* Vsbil site-wide cookie consent manager.
 * Essential storage is always on. Optional categories remain off until a visitor chooses.
 * No analytics or advertising scripts are loaded by this manager.
 */
(() => {
  const STORAGE_KEY = 'cookieConsent';
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return value && typeof value === 'object' ? value : null;
    } catch (_) { return null; }
  };
  const write = (prefs) => {
    const value = { essential: true, functional: !!prefs.functional, analytics: !!prefs.analytics,
      marketing: !!prefs.marketing, timestamp: new Date().toISOString(), version: 1 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('vsbil:cookie-preferences-changed', { detail: value }));
    return value;
  };
  const style = document.createElement('style');
  style.textContent = `
    #vsbil-cookie-consent{position:fixed;z-index:2147483000;left:16px;right:16px;bottom:16px;max-width:760px;margin:auto;background:#fff;color:#17212b;border:1px solid #dce4ec;border-radius:16px;box-shadow:0 18px 55px rgba(0,0,0,.22);padding:20px;font:14px/1.5 Inter,system-ui,sans-serif}
    #vsbil-cookie-consent[hidden]{display:none}#vsbil-cookie-consent h2{font-size:18px;margin:0 0 7px}#vsbil-cookie-consent p{margin:0 0 14px;color:#526171}
    #vsbil-cookie-consent .vc-actions{display:flex;gap:9px;flex-wrap:wrap}#vsbil-cookie-consent button{border:1px solid #cbd5df;border-radius:9px;padding:10px 14px;background:#f7f9fb;color:#17212b;font-weight:600;cursor:pointer}
    #vsbil-cookie-consent button.primary{background:#087db6;border-color:#087db6;color:#fff}#vsbil-cookie-consent button:focus-visible{outline:3px solid #80cfff;outline-offset:2px}
    #vsbil-cookie-consent .vc-prefs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0 16px}
    #vsbil-cookie-consent .vc-pref{border:1px solid #e1e7ed;border-radius:10px;padding:10px}#vsbil-cookie-consent .vc-pref label{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600}
    #vsbil-cookie-consent .vc-pref small{display:block;color:#617080;margin-top:4px}#vsbil-cookie-consent a{color:#087db6;text-decoration:underline}
    @media(max-width:560px){#vsbil-cookie-consent{left:10px;right:10px;bottom:10px;padding:16px}#vsbil-cookie-consent .vc-prefs{grid-template-columns:1fr}#vsbil-cookie-consent .vc-actions button{flex:1}}
  `;
  document.head.appendChild(style);
  const existing = document.getElementById('cookieConsentBanner');
  if (existing) {
    // The dedicated Cookie Policy page already provides its own full preference interface.
    window.VsbilCookieConsent = { get: read, save: write, open: () => {
      const panel = document.getElementById('cookiePreferences');
      if (panel) panel.classList.add('active');
      else existing.classList.add('active');
    }};
    return;
  }
  const panel = document.createElement('section');
  panel.id = 'vsbil-cookie-consent';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-labelledby', 'vsbil-cookie-title');
  panel.hidden = true;
  panel.innerHTML = `
    <h2 id="vsbil-cookie-title">Your privacy choices</h2>
    <p>Vsbil uses essential storage to keep the app working. With your permission, optional preferences, analytics, and marketing storage may also be used. You can change your choice at any time in the <a href="./cookie.html">Cookie Policy</a>.</p>
    <div class="vc-prefs" hidden>
      <div class="vc-pref"><label>Essential <input type="checkbox" checked disabled></label><small>Required for sign-in, security, and core app functions.</small></div>
      <div class="vc-pref"><label>Functional <input id="vc-functional" type="checkbox"></label><small>Remembers optional display and experience preferences.</small></div>
      <div class="vc-pref"><label>Analytics <input id="vc-analytics" type="checkbox"></label><small>Allows usage measurement when analytics is enabled.</small></div>
      <div class="vc-pref"><label>Marketing <input id="vc-marketing" type="checkbox"></label><small>Allows marketing-related storage when such tools are enabled.</small></div>
    </div>
    <div class="vc-actions">
      <button type="button" data-choice="reject">Reject optional</button>
      <button type="button" data-choice="customize">Customize</button>
      <button type="button" class="primary" data-choice="accept">Accept all</button>
      <button type="button" data-choice="save" hidden>Save choices</button>
    </div>`;
  document.body.appendChild(panel);
  const prefs = panel.querySelector('.vc-prefs');
  const btn = (choice) => panel.querySelector('[data-choice="'+choice+'"]');
  const close = () => { panel.hidden = true; };
  const show = () => {
    const saved = read();
    if (saved) {
      panel.querySelector('#vc-functional').checked = !!saved.functional;
      panel.querySelector('#vc-analytics').checked = !!saved.analytics;
      panel.querySelector('#vc-marketing').checked = !!saved.marketing;
    }
    panel.hidden = false;
  };
  const saveCurrent = () => {
    write({ functional: panel.querySelector('#vc-functional').checked,
      analytics: panel.querySelector('#vc-analytics').checked,
      marketing: panel.querySelector('#vc-marketing').checked });
    close();
  };
  btn('reject').addEventListener('click', () => { write({}); close(); });
  btn('accept').addEventListener('click', () => { write({ functional:true, analytics:true, marketing:true }); close(); });
  btn('customize').addEventListener('click', () => {
    prefs.hidden = false; btn('save').hidden = false; btn('customize').hidden = true;
    panel.querySelector('#vc-functional').focus();
  });
  btn('save').addEventListener('click', saveCurrent);
  window.VsbilCookieConsent = { get: read, save: write, open: show };
  document.addEventListener('DOMContentLoaded', () => { if (!read()) show(); });
  // A persistent entry point lets visitors revise consent after the initial choice.
  const manage = document.createElement('button');
  manage.type = 'button'; manage.textContent = 'Cookie settings';
  manage.setAttribute('aria-label','Open cookie settings');
  manage.style.cssText = 'position:fixed;z-index:2147482000;left:12px;bottom:12px;border:1px solid #cbd5df;border-radius:999px;background:#fff;color:#17212b;padding:8px 12px;font:600 12px Inter,system-ui,sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.12);cursor:pointer';
  manage.addEventListener('click', show);
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(manage));
})();
