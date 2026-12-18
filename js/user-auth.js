// js/user-auth.js (simplified version)
import { supabase } from './supabase.js';

const form = document.getElementById('loginForm');
const errorMsg = document.getElementById('errorMsg');
const supportLink = document.querySelector('a[href="./usermessage.html"]');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorMsg.textContent = '';
  if (supportLink) supportLink.style.display = 'none';
  
  const input = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value.trim();
  
  if (!input || !password) {
    errorMsg.textContent = 'Please enter both username/phone and password';
    return;
  }
  
  try {
    // Determine whether input is phone or username
    const cleanInput = input.replace(/\D/g, '');
    const isPhone = cleanInput.length >= 9;
    
    let user = null;
    
    if (isPhone) {
      // Format phone number for query
      let phoneToSearch = cleanInput;
      if (cleanInput.startsWith('0')) {
        phoneToSearch = '233' + cleanInput.slice(1);
      } else if (cleanInput.startsWith('+233')) {
        phoneToSearch = cleanInput.replace('+', '');
      }
      
      console.log('Searching by phone:', phoneToSearch);
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phoneToSearch)
        .maybeSingle();
      
      if (error || !data) {
        errorMsg.textContent = '📱 Phone number not recognized.';
        return;
      }
      
      user = data;
    } else {
      // Search by username (case insensitive)
      const normalized = input.toLowerCase().replace(/\s+/g, '_');
      console.log('Searching by username:', normalized);
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', normalized)
        .maybeSingle();
      
      if (error || !data) {
        errorMsg.textContent = '👤 Username not found.';
        return;
      }
      
      user = data;
    }
    
    // Check if user is banned
    if (user.is_banned || user.status === 'banned') {
      errorMsg.textContent = '🚫 Your account has been banned. Please contact support.';
      return;
    }
    
    // Check if user needs migration (has auth_user_id)
    if (user.auth_user_id) {
      errorMsg.textContent = '🔄 Please use the main login page for this account.';
      setTimeout(() => {
        window.location.href = './login.html';
      }, 2000);
      return;
    }
    
    // Get failed login attempts
    const tries = user.failed_login_attempts || 0;
    
    // Compare password (temporary plaintext comparison)
    const correct = await comparePassword(password, user.password_hash);
    
    if (!correct) {
      const updatedTries = tries + 1;
      
      // Update failed attempts in database
      await supabase
        .from('users')
        .update({ failed_login_attempts: updatedTries })
        .eq('id', user.id);
      
      // Show appropriate error messages
      if (updatedTries >= 5) {
        errorMsg.textContent = 'Too many incorrect attempts. Please contact support.';
        if (supportLink) {
          supportLink.style.display = 'block';
          supportLink.style.color = 'red';
        }
      } else if (updatedTries >= 3) {
        errorMsg.textContent = `Too many incorrect attempts (${updatedTries}/5). If you need help, click the button below or enter ${5 - updatedTries} more unsuccessful login(s) to be locked out.`;
        if (supportLink) {
          supportLink.style.display = 'block';
          supportLink.style.color = 'orange';
        }
      } else {
        errorMsg.textContent = `Incorrect password. (${updatedTries}/5 attempts used)`;
      }
      return;
    }
    
    // ✅ Login successful
    
    // Reset failed attempts
    await supabase
      .from('users')
      .update({
        failed_login_attempts: 0,
        last_login: new Date().toISOString()
      })
      .eq('id', user.id);
    
    // Check if user needs to change password
    if (user.must_change_password) {
      localStorage.setItem('tempUser', JSON.stringify(user));
      window.location.href = './set-password.html';
      return;
    }
    
    // Store user in localStorage and redirect
    localStorage.setItem('activeUser', JSON.stringify(user));
    window.location.href = `./user.html?uid=${user.id}`;
    
  } catch (err) {
    console.error('Login error:', err);
    errorMsg.textContent = 'Login failed. Please try again or contact support.';
    if (supportLink) supportLink.style.display = 'block';
  }
});

/**
 * 🔐 Temporary plaintext comparison — replace with hashing la:ter
 */
async function comparePassword(input, storedHash) {
  // This is temporary - assuming storedHash might be plaintext for legacy users
  // In production, use proper password hashing comparison
  return input === storedHash || input === storedHash; // Same for now
}