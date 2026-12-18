// js/auth-service.js - SIMPLIFIED VERSION
// Complete Authentication Service - Focused on signup without excessive checks

import supabase from './supabase.js';

/**
 * Auth helpers: validation, formatting, messages, avatar generation.
 */
const authHelpers = {
  isEmail(value) {
    if (!value || typeof value !== 'string') return false;
    const s = value.trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  },
  
  isPhone(value) {
    if (!value || typeof value !== 'string') return false;
    const clean = value.replace(/\D/g, '');
    return clean.length >= 9 && clean.length <= 15;
  },
  
  formatPhoneNumber(phone) {
    try {
      if (!phone || typeof phone !== 'string') return '';
      let clean = phone.replace(/\D/g, '');
      if (clean.startsWith('0') && clean.length >= 10) {
        return '233' + clean.substring(1);
      }
      if (phone.trim().startsWith('+')) {
        return clean;
      }
      if (clean.startsWith('233')) return clean;
      if (clean.length === 9) return '233' + clean;
      return clean;
    } catch (error) {
      console.error('Format phone number error:', error);
      return '';
    }
  },
  
  generateAvatar(name) {
    try {
      const initials = (name || 'User')
        .split(' ')
        .filter(Boolean)
        .map(w => w[0])
        .join('')
        .toUpperCase()
        .substring(0, 2) || 'US';
      return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=0086ca&color=fff&size=128`;
    } catch (error) {
      return `https://ui-avatars.com/api/?name=US&background=0086ca&color=fff&size=128`;
    }
  },
  
  getAuthErrorMessage(error) {
    const errorMessages = {
      'Invalid login credentials': 'Invalid email or password. Please try again.',
      'Email not confirmed': 'Please verify your email address before logging in.',
      'User already registered': 'This email is already registered. Please use the forgot password option.',
      'weak_password': 'Password is too weak. Use at least 8 characters with uppercase, lowercase, and numbers.',
      'Phone number already exists': 'This phone number is already registered.',
      'Invalid phone number': 'Please enter a valid phone number.',
      'Invalid OTP': 'The verification code is invalid or has expired.',
      'User not found': 'Account not found. Please check your credentials.',
      'Email rate limit exceeded': 'Too many attempts. Please try again in 15 minutes.',
      'Phone rate limit exceeded': 'Too many verification attempts. Please wait and try again.',
      'duplicate key value violates unique constraint': 'This information is already registered.',
      'row-level security policy': 'System configuration error. Please contact support.',
      '42501': 'Database security restriction. Please contact support.',
      'user_already_exists': 'User with this email already exists.',
      'invalid_phone_number': 'Invalid phone number format.',
      'sms_quota_exceeded': 'SMS quota exceeded. Please try again later.',
      'unexpected_failure': 'Authentication service error. Please try again.',
      'network_error': 'Network connection error. Please check your internet.',
      'auth_failure': 'Authentication failed. Please try again.',
      'rate limit exceeded': 'Too many attempts. Please wait a few minutes and try again.',
      'too many requests': 'Too many attempts. Please wait and try again.',
      'Too many signup attempts': 'Please wait before trying to sign up again.'
    };
    
    if (!error) return 'Authentication failed. Please try again.';
    const msg = (error.message || '').toString();
    
    for (const [key, value] of Object.entries(errorMessages)) {
      if (msg.toLowerCase().includes(key.toLowerCase())) {
        return value;
      }
    }
    
    if (error.code && errorMessages[error.code]) {
      return errorMessages[error.code];
    }
    
    // Default to original error message if no match
    return msg;
  },
  
  validatePassword(password) {
    const minLength = 8;
    const hasUpperCase = /[A-Z]/.test(password);
    const hasLowerCase = /[a-z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);
    
    const isValid = password && password.length >= minLength && hasUpperCase && hasLowerCase && (hasNumbers || hasSpecialChar);
    
    const score = [
      password && password.length >= minLength,
      hasUpperCase,
      hasLowerCase,
      hasNumbers,
      hasSpecialChar
    ].filter(Boolean).length;
    
    return {
      isValid,
      score,
      strength: score <= 2 ? 'Weak' : score === 3 ? 'Fair' : score === 4 ? 'Good' : 'Strong',
      suggestions: !isValid ? [
        password.length < minLength && `Minimum ${minLength} characters`,
        !hasUpperCase && 'Add uppercase letters',
        !hasLowerCase && 'Add lowercase letters',
        !hasNumbers && !hasSpecialChar && 'Add numbers or special characters'
      ].filter(Boolean) : []
    };
  }
};

/**
 * authService: Simplified version focusing on signup without excessive checks
 */
export const authService = {
  // ---------- SIMPLIFIED: Only check database, skip auth checks ----------
  async checkEmailExistsInSystem(email) {
    try {
      if (!email || !authHelpers.isEmail(email)) {
        return { exists: false, existsIn: null, message: 'Invalid email format', user: null };
      }
      
      const emailLower = email.toLowerCase().trim();
      
      // Only check public.users table - skip auth checks entirely
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', emailLower)
        .maybeSingle();
      
      if (error) {
        // If RLS error, treat as doesn't exist (safer for signup)
        const rls = /row-level security/i.test(error.message || '') || error.code === '42501';
        if (rls) {
          return { exists: false, existsIn: null, message: 'Unable to verify due to security policy', user: null, rlsError: true };
        }
        return { exists: false, existsIn: null, message: 'Error checking email', user: null };
      }
      
      if (data) {
        return { exists: true, existsIn: 'database', message: 'Email found in users table', user: data };
      }
      
      return { exists: false, existsIn: null, message: 'Email available', user: null };
    } catch (error) {
      console.error('checkEmailExistsInSystem error:', error);
      return { exists: false, existsIn: null, message: 'Error checking email', user: null };
    }
  },
  
  async checkUsernameExists(username) {
    try {
      if (!username || typeof username !== 'string') {
        return { exists: false, user: null, message: 'Invalid username' };
      }
      const usernameLower = username.toLowerCase().trim();
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', usernameLower)
        .maybeSingle();
      
      if (error) {
        const rls = /row-level security/i.test(error.message || '') || error.code === '42501';
        if (rls) {
          return { exists: false, user: null, message: 'Unable to check due to security policy', rlsError: true };
        }
        return { exists: false, user: null, message: 'Error checking username' };
      }
      
      if (data) {
        return { exists: true, user: data, message: 'Username exists in users table' };
      }
      return { exists: false, user: null, message: 'Username available' };
    } catch (error) {
      console.error('checkUsernameExists error:', error);
      return { exists: false, user: null, message: 'Error checking username' };
    }
  },
  
  async checkPhoneExists(phone) {
    try {
      if (!phone) return { exists: false, user: null, message: 'No phone provided' };
      const formatted = authHelpers.formatPhoneNumber(phone);
      if (!formatted) return { exists: false, user: null, message: 'Invalid phone' };
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('phone', formatted)
        .maybeSingle();
      
      if (error) {
        const rls = /row-level security/i.test(error.message || '') || error.code === '42501';
        if (rls) {
          return { exists: false, user: null, message: 'Unable to check due to security policy', rlsError: true };
        }
        return { exists: false, user: null, message: 'Error checking phone' };
      }
      
      if (data) {
        return { exists: true, user: data, message: 'Phone exists in users table' };
      }
      return { exists: false, user: null, message: 'Phone available' };
    } catch (error) {
      console.error('checkPhoneExists error:', error);
      return { exists: false, user: null, message: 'Error checking phone' };
    }
  },
  
  // ---------- Signup flow - SIMPLIFIED ----------
  async signupEmail(fullName, email, phone, password, username = null) {
    try {
      // Client-side rate limiting
      const lastSignupAttempt = localStorage.getItem('vsbil-last-signup-attempt');
      if (lastSignupAttempt) {
        const timeSinceLast = Date.now() - parseInt(lastSignupAttempt);
        if (timeSinceLast < 60000) { // 60 seconds cooldown
          const waitSeconds = Math.ceil((60000 - timeSinceLast) / 1000);
          return {
            success: false,
            error: `Too many signup attempts. Please wait ${waitSeconds} seconds before trying again.`,
            code: 'RATE_LIMIT'
          };
        }
      }
      
      // Store current attempt time
      localStorage.setItem('vsbil-last-signup-attempt', Date.now().toString());
      
      // Basic validation
      if (!fullName || !email || !password) {
        return { success: false, error: 'Full name, email and password are required', code: 'VALIDATION_ERROR' };
      }
      
      const emailLower = email.toLowerCase().trim();
      if (!authHelpers.isEmail(emailLower)) {
        return { success: false, error: 'Please enter a valid email address', code: 'INVALID_EMAIL' };
      }
      
      // Password strength
      const passwordValidation = authHelpers.validatePassword(password);
      if (!passwordValidation.isValid) {
        return { success: false, error: passwordValidation.suggestions[0] || 'Password must be at least 8 characters with uppercase, lowercase, and numbers', code: 'WEAK_PASSWORD' };
      }
      
      // Format phone if provided
      let formattedPhone = null;
      if (phone && phone.trim().length > 0) {
        formattedPhone = authHelpers.formatPhoneNumber(phone);
        if (!formattedPhone) {
          return { success: false, error: 'Please enter a valid phone number', code: 'INVALID_PHONE' };
        }
      }
      
      // SIMPLIFIED: Only check database, skip auth checks to reduce API calls
      const emailCheck = await this.checkEmailExistsInSystem(emailLower);
      if (emailCheck.exists) {
        return { success: false, error: 'This email is already registered. Please use the "Forgot Password" option or login.', existsIn: emailCheck.existsIn, code: 'EMAIL_EXISTS' };
      }
      
      if (username && username.trim().length > 0) {
        const usernameLower = username.toLowerCase().trim();
        const usernameCheck = await this.checkUsernameExists(usernameLower);
        if (usernameCheck.exists) {
          return { success: false, error: 'This username is already taken. Please choose a different one.', code: 'USERNAME_TAKEN' };
        }
      }
      
      if (formattedPhone) {
        const phoneCheck = await this.checkPhoneExists(formattedPhone);
        if (phoneCheck.exists) {
          return { success: false, error: 'This phone number is already registered. Please use a different number.', code: 'PHONE_EXISTS' };
        }
      }
      
      // Create Supabase Auth user - ONE API CALL
      console.log('Attempting to create user with email:', emailLower);
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: emailLower,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            username: username ? username.toLowerCase().trim() : null,
            phone: formattedPhone,
            signup_method: 'email',
            avatar: authHelpers.generateAvatar(fullName)
          },
          emailRedirectTo: `${window.location.origin}/auth/callback.html`
        }
      });
      
      if (authError) {
        console.error('Supabase auth error:', authError);
        
        // Handle specific errors
        if (authError.message && authError.message.includes('User already registered')) {
          return {
            success: false,
            error: 'This email is already registered. Please use the "Forgot Password" option.',
            code: 'EMAIL_EXISTS'
          };
        }
        
        if (authError.message && (
            authError.message.includes('rate limit') ||
            authError.message.includes('too many requests') ||
            authError.message.includes('too many attempts') ||
            authError.code === 'rate_limit_exceeded'
          )) {
          return {
            success: false,
            error: 'Too many signup attempts. Please wait 5-10 minutes before trying again.',
            code: 'AUTH_RATE_LIMIT'
          };
        }
        
        return {
          success: false,
          error: authHelpers.getAuthErrorMessage(authError),
          code: 'AUTH_SIGNUP_FAILED',
          details: authError.message
        };
      }
      
      if (!authData?.user) {
        return { success: false, error: 'Failed to create user account. Please try again.', code: 'NO_USER_RETURNED' };
      }
      
      console.log('Auth user created:', authData.user.id);
      
      // Build profile object
      const userProfile = {
        auth_user_id: authData.user.id,
        email: emailLower,
        full_name: fullName.trim(),
        username: username ? username.toLowerCase().trim() : null,
        phone: formattedPhone,
        is_verified: authData.user.email_confirmed || false,
        is_banned: false,
        is_deleted: false,
        is_legacy: false,
        must_change_password: false,
        failed_login_attempts: 0,
        name_change_count: 0,
        logo_url: authHelpers.generateAvatar(fullName),
        last_login: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        signup_method: 'email'
      };
      
      // Insert profile into public.users - SECOND API CALL
      console.log('Creating user profile...');
      const { data: profileData, error: profileError } = await supabase
        .from('users')
        .insert([userProfile])
        .select()
        .single();
      
      if (profileError) {
        console.error('Profile creation error:', profileError);
        
        // Handle duplicate constraints
        if (profileError.code === '23505' || /duplicate key value/i.test(profileError.message || '')) {
          // Race condition - user already exists in DB
          // Try to get the existing user
          try {
            const { data: existingUser } = await supabase
              .from('users')
              .select('*')
              .eq('email', emailLower)
              .maybeSingle();
            
            if (existingUser) {
              // User exists, signup actually succeeded earlier
              console.log('User already exists in DB:', existingUser.id);
              return {
                success: true,
                user: existingUser,
                requiresVerification: !authData.user.email_confirmed,
                message: 'Account already exists. Please check your email to verify your account.',
                code: 'ALREADY_EXISTS'
              };
            }
          } catch (lookupError) {
            console.error('Error looking up existing user:', lookupError);
          }
          
          return {
            success: false,
            error: 'A user with the same email/username/phone already exists. Please login instead.',
            code: 'PROFILE_DUPLICATE'
          };
        }
        
        // RLS error - still consider signup successful since auth user was created
        if (profileError.code === '42501' || /row-level security/i.test(profileError.message || '')) {
          console.warn('RLS prevented profile creation, but auth user was created');
          const fallbackProfile = { ...userProfile, id: `temp_${Date.now()}`, rls_fallback: true };
          try {
            localStorage.setItem('vsbil-temp-profile', JSON.stringify(fallbackProfile));
          } catch (e) {}
          
          return {
            success: true,
            user: fallbackProfile,
            requiresVerification: !authData.user.email_confirmed,
            message: 'Account created! Please check your email to verify your account.',
            code: 'RLS_FALLBACK',
            rlsError: true
          };
        }
        
        // Other DB error - still consider auth successful
        console.warn('Profile creation failed but auth succeeded:', profileError);
        return {
          success: true,
          user: { ...userProfile, id: authData.user.id, profile_error: true },
          requiresVerification: !authData.user.email_confirmed,
          message: 'Account created but profile setup incomplete. Please contact support.',
          code: 'PROFILE_ERROR'
        };
      }
      
      console.log('Profile created successfully:', profileData.id);
      
      // Success: store minimal info locally
      try {
        localStorage.setItem('setPasswordUserId', profileData.id);
        localStorage.setItem('vsbil-new-user-id', profileData.id);
        // Clear the rate limit timer on successful signup
        localStorage.removeItem('vsbil-last-signup-attempt');
      } catch (e) {
        console.warn('Local storage error:', e);
      }
      
      // Auto sign-in if email is confirmed
      if (authData.user.email_confirmed) {
        try {
          await supabase.auth.signInWithPassword({ email: emailLower, password });
        } catch (e) {
          console.warn('Auto sign-in failed:', e);
        }
      }
      
      return {
        success: true,
        user: profileData,
        requiresVerification: !authData.user.email_confirmed,
        message: authData.user.email_confirmed ?
          'Account created successfully!' :
          'Account created! Please check your email to verify your account.',
        code: 'SUCCESS'
      };
    } catch (error) {
      console.error('Signup error:', error);
      return {
        success: false,
        error: error.message || 'An unexpected error occurred. Please try again.',
        code: 'UNKNOWN_ERROR'
      };
    }
  },
  
  // ---------- Other methods (keep existing) ----------
  async login(identifier, password) {
    try {
      if (!identifier || !password) {
        return { success: false, error: 'Please enter both identifier and password' };
      }
      
      const identifierLower = String(identifier).trim().toLowerCase();
      const isEmail = authHelpers.isEmail(identifierLower);
      const isPhone = authHelpers.isPhone(identifierLower);
      
      let authResponse;
      
      if (isEmail) {
        authResponse = await supabase.auth.signInWithPassword({ email: identifierLower, password });
      } else if (isPhone) {
        const formattedPhone = authHelpers.formatPhoneNumber(identifierLower);
        const { data: phoneUser, error } = await supabase.from('users').select('email').eq('phone', formattedPhone).maybeSingle();
        if (error) {
          console.warn('Phone lookup error:', error);
          return { success: false, error: 'Phone number authentication failed' };
        }
        if (!phoneUser?.email) {
          return { success: false, error: 'Phone number not found' };
        }
        authResponse = await supabase.auth.signInWithPassword({ email: phoneUser.email, password });
      } else {
        const { data: usernameUser, error } = await supabase.from('users').select('email').eq('username', identifierLower).maybeSingle();
        if (error) {
          console.warn('Username lookup error:', error);
          return { success: false, error: 'Username authentication failed' };
        }
        if (!usernameUser?.email) {
          return { success: false, error: 'Username not found' };
        }
        authResponse = await supabase.auth.signInWithPassword({ email: usernameUser.email, password });
      }
      
      if (authResponse.error) {
        // Check for rate limit errors
        if (authResponse.error.message && (
            authResponse.error.message.includes('rate limit') ||
            authResponse.error.message.includes('too many requests') ||
            authResponse.error.message.includes('too many attempts')
          )) {
          return { success: false, error: 'Too many login attempts. Please wait a few minutes before trying again.' };
        }
        
        return { success: false, error: authHelpers.getAuthErrorMessage(authResponse.error) };
      }
      
      // Get user profile
      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('*')
        .eq('auth_user_id', authResponse.data.user.id)
        .maybeSingle();
      
      if (profileError || !profile) {
        // Try to create profile from auth
        const created = await this.createUserProfileFromAuth(authResponse.data.user);
        if (!created) {
          return { success: true, user: null, message: 'Authenticated but profile missing. Contact support.' };
        }
        try {
          localStorage.setItem('activeUser', JSON.stringify(created));
          localStorage.setItem('vsbil-auth-user', JSON.stringify(created));
        } catch (e) {}
        return { success: true, user: created };
      }
      
      // Store locally
      try {
        localStorage.setItem('activeUser', JSON.stringify(profile));
        localStorage.setItem('vsbil-auth-user', JSON.stringify(profile));
      } catch (e) {}
      
      return { success: true, user: profile };
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Login failed. Please try again.' };
    }
  },
  
  async loginLegacy(identifier, password) {
    // Keep existing legacy login logic...
    try {
      if (!identifier || !password) {
        return { success: false, error: 'Please enter both identifier and password' };
      }
      
      const identifierLower = String(identifier).trim().toLowerCase();
      
      // Try to find user by email, phone, or username
      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .or(`email.eq.${identifierLower},phone.eq.${identifierLower},username.eq.${identifierLower}`)
        .maybeSingle();
      
      if (error || !user) {
        return { success: false, error: 'User not found', requiresSupport: false };
      }
      
      if (user.auth_user_id) {
        return { success: false, error: 'This is a modern account. Please use the main login page.', requiresSupport: false };
      }
      
      if (user.is_banned || user.status === 'banned') {
        return { success: false, error: 'Account has been suspended. Please contact support.', requiresSupport: true };
      }
      
      const failedAttempts = user.failed_login_attempts || 0;
      if (failedAttempts >= 5) {
        return { success: false, error: 'Too many failed attempts. Account is locked. Please contact support.', requiresSupport: true };
      }
      
      // NOTE: legacy password handling must be replaced with secure hashing in production.
      const isPasswordCorrect = user.password_hash === password;
      if (!isPasswordCorrect) {
        const newAttempts = failedAttempts + 1;
        try {
          await supabase.from('users').update({ failed_login_attempts: newAttempts }).eq('id', user.id);
        } catch (e) {}
        let errorMessage = `Incorrect password. (${newAttempts}/5 attempts)`;
        if (newAttempts >= 3) {
          errorMessage += ' Consider contacting support.';
          return { success: false, error: errorMessage, requiresSupport: true };
        }
        return { success: false, error: errorMessage, requiresSupport: false };
      }
      
      // Successful legacy login
      try {
        await supabase.from('users').update({
          failed_login_attempts: 0,
          last_login: new Date().toISOString()
        }).eq('id', user.id);
      } catch (e) {}
      
      try {
        localStorage.setItem('activeUser', JSON.stringify(user));
      } catch (e) {}
      
      return {
        success: true,
        user,
        isLegacy: true,
        requiresPasswordChange: user.must_change_password || false,
        message: 'Legacy login successful!'
      };
    } catch (error) {
      console.error('Legacy login error:', error);
      return { success: false, error: 'Legacy authentication failed. Please try again or contact support.', requiresSupport: true };
    }
  },
  
  async socialLogin(provider) {
    try {
      if (!['google', 'facebook'].includes(provider)) {
        return { success: false, error: 'Unsupported social provider' };
      }
      
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback.html`,
          queryParams: provider === 'google' ? {
            access_type: 'offline',
            prompt: 'consent'
          } : undefined,
          scopes: provider === 'google' ? 'email profile' : 'email'
        }
      });
      
      if (error) {
        console.error(`${provider} login error:`, error);
        return { success: false, error: authHelpers.getAuthErrorMessage(error) };
      }
      
      // Return success - the OAuth flow will redirect
      return { success: true, url: data.url };
      
    } catch (error) {
      console.error('Social login error:', error);
      return { success: false, error: 'Failed to sign in with provider. Please try again.' };
    }
  },
  
  // ---------- Helper methods ----------
  async createUserProfileFromAuth(authUser) {
    try {
      const newProfile = {
        auth_user_id: authUser.id,
        email: authUser.email?.toLowerCase() || '',
        full_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || 'User',
        username: authUser.user_metadata?.username || `user_${Date.now()}`,
        phone: authUser.user_metadata?.phone || null,
        is_verified: authUser.email_confirmed || false,
        is_banned: false,
        is_deleted: false,
        is_legacy: false,
        must_change_password: false,
        failed_login_attempts: 0,
        name_change_count: 0,
        logo_url: authUser.user_metadata?.avatar_url || authHelpers.generateAvatar(authUser.user_metadata?.full_name || 'User'),
        last_login: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        signup_method: authUser.app_metadata?.provider || 'social'
      };
      
      const { data: createdProfile, error } = await supabase.from('users').insert([newProfile]).select().single();
      if (error) {
        console.error('Create profile from auth error:', error);
        return null;
      }
      return createdProfile;
    } catch (error) {
      console.error('Create profile from auth error:', error);
      return null;
    }
  },
  
  async checkAuth() {
    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) {
        console.warn('Session check error:', error);
        return { authenticated: false, user: null };
      }
      if (session?.user) {
        const { data: profile } = await supabase
          .from('users')
          .select('*')
          .eq('auth_user_id', session.user.id)
          .maybeSingle();
        
        if (profile) return { authenticated: true, user: profile, isLegacy: profile.is_legacy || false };
        return { authenticated: true, user: { id: session.user.id, email: session.user.email }, isLegacy: false };
      }
      // Fallback: check localStorage legacy user
      const activeUser = JSON.parse(localStorage.getItem('activeUser') || 'null');
      if (activeUser?.id) {
        const { data: user } = await supabase.from('users').select('*').eq('id', activeUser.id).maybeSingle();
        if (user) return { authenticated: true, user, isLegacy: !user.auth_user_id };
      }
      return { authenticated: false, user: null };
    } catch (error) {
      console.error('Check auth error:', error);
      return { authenticated: false, user: null };
    }
  },
  
  async signOut() {
    try {
      await supabase.auth.signOut();
      try {
        localStorage.removeItem('vsbil-auth-user');
        localStorage.removeItem('activeUser');
        localStorage.removeItem('vsbil-last-signup-attempt');
        sessionStorage.clear();
      } catch (e) {}
      return { success: true, message: 'Signed out successfully' };
    } catch (error) {
      console.error('Sign out error:', error);
      return { success: false, error: 'Failed to sign out' };
    }
  },
  
  validatePassword(password) {
    return authHelpers.validatePassword(password);
  },
  
  async resetPassword(email) {
    try {
      // Rate limit check for password reset
      const lastResetAttempt = localStorage.getItem('vsbil-last-reset-attempt');
      if (lastResetAttempt) {
        const timeSinceLast = Date.now() - parseInt(lastResetAttempt);
        if (timeSinceLast < 300000) { // 5 minutes cooldown
          const waitMinutes = Math.ceil((300000 - timeSinceLast) / 60000);
          return {
            success: false,
            error: `Too many password reset attempts. Please wait ${waitMinutes} minutes before trying again.`
          };
        }
      }
      
      localStorage.setItem('vsbil-last-reset-attempt', Date.now().toString());
      
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password.html`
      });
      if (error) throw error;
      return { success: true, message: 'Password reset instructions sent to your email' };
    } catch (error) {
      console.error('Reset password error:', error);
      return { success: false, error: authHelpers.getAuthErrorMessage(error) };
    }
  },
  
  async getCurrentUser() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const { data: profile } = await supabase
          .from('users')
          .select('*')
          .eq('auth_user_id', session.user.id)
          .maybeSingle();
        return profile;
      }
      return null;
    } catch (error) {
      console.error('Get current user error:', error);
      return null;
    }
  },
  
  clearAuthData() {
    try {
      const keysToRemove = [
        'activeUser',
        'vsbil-user',
        'vsbil-auth-user',
        'vsbil-phone-temp',
        'vsbil-phone-signup-temp',
        'vsbil-remembered-user',
        'setPasswordUserId',
        'tempUser',
        'vsbil-new-user-id',
        'vsbil-temp-profile',
        'vsbil-last-signup-attempt',
        'vsbil-last-reset-attempt'
      ];
      keysToRemove.forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
      supabase.auth.signOut().catch(() => {});
      return true;
    } catch (error) {
      console.error('Error clearing auth data:', error);
      return false;
    }
  },
  
  // Simplified existence check methods
  async findUserByIdentifier(identifier) {
    try {
      if (!identifier || typeof identifier !== 'string') return null;
      const clean = identifier.trim().toLowerCase();
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .or(`email.eq.${clean},username.eq.${clean},phone.eq.${clean}`)
        .maybeSingle();
      
      if (error || !data) return null;
      return data;
    } catch (error) {
      console.error('findUserByIdentifier error:', error);
      return null;
    }
  }
};

// Export helpers for UI usage if needed
export { authHelpers };
export default authService;

// Expose globally for debugging
if (typeof window !== 'undefined') {
  window.authService = authService;
  window.authHelpers = authHelpers;
}