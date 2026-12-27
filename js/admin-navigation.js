/* Shared admin navigation: every admin module links to the user-management workspace. */
(() => {
  const file=(location.pathname.split('/').pop()||'admin.html').toLowerCase();
  if(!file.startsWith('admin') && file!=='users.html') return;
  const links=[
    ['admin.html','Dashboard','▦'],['users.html','Manage Users','♙'],
    ['adminsupport.html','Support Requests','✉'],['admin-support.html','Support Admin','◉'],
    ['admin-ai-support.html','AI Support Inbox','✦'],['adminmessage.html','User Chat','☏'],
    ['adminaccounts.html','Admin Accounts','♧'],['adminlogs.html','Admin Logs','≡'],
    ['admin-ban-lift.html','Ban Requests','⊘'],['adminreset.html','Reset Requests','↻'],
    ['adminbanner.html','System Banners','⚑']
  ];
  const usersPage=file==='users.html';
  const sidebar=document.querySelector('#sidebar');
  if(sidebar){
    if(!sidebar.querySelector('a[href="./users.html"],a[href="users.html"]')){
      const link=document.createElement('a');link.href='./users.html';link.className=usersPage?'active':'';
      link.innerHTML='<span class="icon">👥</span><span class="label">Manage Users</span>'; 
      const anchor=sidebar.querySelector('a[href="adminaccounts.html"]');
      if(anchor)anchor.insertAdjacentElement('afterend',link);else sidebar.append(link);
    }
    links.forEach(([href,label,icon])=>{
      if(href==='users.html'||sidebar.querySelector('a[href="'+href+'"]'))return;
      const a=document.createElement('a');a.href='./'+href;a.className=file===href?'active':'';
      a.innerHTML='<span class="icon" aria-hidden="true">'+icon+'</span><span class="label">'+label+'</span>';
      sidebar.append(a);
    });
  } else {
    let nav=document.getElementById('vsbilAdminNav');
    if(!nav){
      nav=document.createElement('nav');nav.id='vsbilAdminNav';nav.setAttribute('aria-label','Admin workspace');
      nav.innerHTML='<div class="vsbil-admin-nav-brand"><strong>Vsbil Admin</strong><button type="button" aria-label="Toggle admin navigation" aria-expanded="false">☰</button></div><div class="vsbil-admin-nav-links"></div>';
      const target=document.querySelector('body');target.prepend(nav);
      const toggle=nav.querySelector('button'),list=nav.querySelector('.vsbil-admin-nav-links');
      toggle.addEventListener('click',()=>{const open=list.classList.toggle('is-open');toggle.setAttribute('aria-expanded',String(open));});
      links.forEach(([href,label,icon])=>{const a=document.createElement('a');a.href='./'+href;a.textContent=icon+' '+label;if(file===href)a.setAttribute('aria-current','page');list.append(a);});
    }
  }

  // Shared controls on the legacy admin pages. The main Admin Dashboard already
  // owns these actions in admin.js, so avoid registering duplicate handlers there.
  const themeStyle = document.createElement('style');
  themeStyle.id = 'vsbil-admin-theme-style';
  themeStyle.textContent = `
    body.dark{background:#0b1220!important;color:#e2e8f0!important}
    body.dark header,body.dark main,body.dark .container,body.dark .card,body.dark .panel,body.dark .content,body.dark .table-container{background-color:#111c2e!important;color:#e2e8f0!important;border-color:#334155!important}
    body.dark input,body.dark select,body.dark textarea{background:#0f1b2e!important;color:#e2e8f0!important;border-color:#334155!important}
    body.dark #notificationPanel{background:#111c2e!important;color:#e2e8f0!important;border-color:#334155!important}
    body.dark a{color:#7dd3fc}
  `;
  if (!document.getElementById(themeStyle.id)) document.head.appendChild(themeStyle);

  if (file !== 'admin.html') {
    const darkToggle = document.getElementById('toggleDarkMode');
    if (darkToggle && !darkToggle.dataset.vsbilThemeBound) {
      darkToggle.dataset.vsbilThemeBound = 'true';
      const applyTheme = dark => {
        document.body.classList.toggle('dark', dark);
        darkToggle.setAttribute('aria-pressed', String(dark));
        darkToggle.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
      };
      applyTheme(localStorage.getItem('darkMode') === 'on');
      darkToggle.addEventListener('click', () => {
        const dark = !document.body.classList.contains('dark');
        applyTheme(dark);
        localStorage.setItem('darkMode', dark ? 'on' : 'off');
      });
    }

    const messagesButton = document.getElementById('openMessagesBtn');
    if (messagesButton && !messagesButton.dataset.vsbilMessagesBound) {
      messagesButton.dataset.vsbilMessagesBound = 'true';
      messagesButton.addEventListener('click', event => {
        event.preventDefault();
        window.location.href = './adminmessage.html';
      });
    }
  }
})();
