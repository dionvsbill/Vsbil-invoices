const sidebar = document.getElementById('sidebar');
const mainContent = document.getElementById('mainContent');
const toggleBtn = document.getElementById('toggleSidebar');

function openMenu() {
  sidebar.style.left = '0';
}

function closeMenu() {
  sidebar.style.left = '-100%';
}

// 🚪 Logout
window.logout = () => {
  localStorage.removeItem('adminUser');
  location.href = 'adminlogin.html';
};

const banner = document.getElementById('offlineBanner');

window.addEventListener('offline', () => {
  banner.style.display = 'block';
  setTimeout(()=>{
    location ='./offline.html'
  }, 3000
  )
});

window.addEventListener('online', () => {
  banner.style.display = 'none';
  location.reload()
});

