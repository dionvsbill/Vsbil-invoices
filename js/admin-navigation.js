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
})();
