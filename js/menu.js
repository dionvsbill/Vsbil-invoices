// 🚪 Logout
window.logout = () => {
  localStorage.removeItem('adminUser');
  location.href = 'adminlogin.html';
};

const banner = document.getElementById('offlineBanner');

window.addEventListener('offline', () => {
  if (banner) banner.style.display = 'block';
  setTimeout(()=>{
    location ='./offline.html'
  }, 3000
  )
});

window.addEventListener('online', () => {
  if (banner) banner.style.display = 'none';
  location.reload()
});

