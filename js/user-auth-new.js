import { authService } from './auth-service.js';

const form = document.getElementById('loginForm');
const errorMsg = document.getElementById('errorMsg');

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorMsg.textContent = '';
    
    const input = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value.trim();
    
    if (!input || !password) {
      errorMsg.textContent = 'Please enter username/email and password';
      return;
    }
    
    const result = await authService.login(input, password);
    
    if (result.success) {
      // Handle legacy users who need password change
      if (result.isLegacy && result.user.must_change_password) {
        localStorage.setItem('tempUser', JSON.stringify(result.user));
        window.location.href = '/set-password.html';
        return;
      }
      
      // Redirect based on user type
      if (window.location.pathname.includes('invoice-login')) {
        window.location.href = `./invoice.html?uid=${result.user.id}`;
      } else {
        window.location.href = `./user.html?uid=${result.user.id}`;
      }
    } else {
      errorMsg.textContent = result.error;
      
      // Show reset password link after multiple failures
      if (result.error.includes('Too many incorrect attempts')) {
        const resetLink = document.createElement('a');
        resetLink.href = './reset-password.html';
        resetLink.textContent = 'Reset Password';
        resetLink.style.cssText = 'display: block; margin-top: 10px; color: green;';
        
        if (!document.querySelector('a[href="./reset-password.html"]')) {
          errorMsg.after(resetLink);
        }
      }
    }
  });
}

// Check for existing session on page load
window.addEventListener('DOMContentLoaded', async () => {
  const { authenticated, user } = await authService.checkAuth();
  
  if (authenticated && user) {
    // Redirect if already logged in
    if (!window.location.pathname.includes('user.html') &&
      !window.location.pathname.includes('invoice.html')) {
      window.location.href = `./user.html?uid=${user.id}`;
    }
  }
});