import { supabase } from './supabase.js';
import bcrypt from 'bcryptjs';

async function migrateExistingUsers() {
  try {
    console.log('Starting migration of existing users...');
    
    // Get all existing users without auth_user_id
    const { data: existingUsers, error } = await supabase
      .from('users')
      .select('*')
      .is('auth_user_id', null);
    
    if (error) throw error;
    
    console.log(`Found ${existingUsers.length} users to migrate`);
    
    for (const user of existingUsers) {
      try {
        // Generate a unique email if not present
        let email = user.email;
        if (!email) {
          email = `${user.username.replace(/\s+/g, '_')}@legacy.vsbil.com`;
        }
        
        // Check if auth user already exists
        const { data: authUser } = await supabase.auth.admin.getUserByEmail(email);
        
        if (authUser) {
          // Update existing user with auth_user_id
          const { error: updateError } = await supabase
            .from('users')
            .update({
              auth_user_id: authUser.id,
              email: email
            })
            .eq('id', user.id);
          
          if (updateError) throw updateError;
          console.log(`Migrated user: ${user.username} (existing auth user)`);
          continue;
        }
        
        // Create new auth user
        const { data: newAuthUser, error: authError } = await supabase.auth.admin.createUser({
          email: email,
          password: user.password_hash || 'LegacyUser123!',
          email_confirm: true,
          user_metadata: {
            full_name: user.full_name,
            phone: user.phone,
            username: user.username,
            is_legacy_user: true
          }
        });
        
        if (authError) {
          if (authError.message.includes('already registered')) {
            console.log(`Auth user already exists for: ${user.username}`);
            continue;
          }
          throw authError;
        }
        
        // Update user with auth_user_id
        const { error: updateError } = await supabase
          .from('users')
          .update({
            auth_user_id: newAuthUser.id,
            email: email,
            must_change_password: true // Force password reset
          })
          .eq('id', user.id);
        
        if (updateError) throw updateError;
        
        console.log(`Successfully migrated: ${user.username}`);
        
      } catch (userError) {
        console.error(`Error migrating user ${user.username}:`, userError.message);
        continue;
      }
    }
    
    console.log('Migration completed!');
    
  } catch (error) {
    console.error('Migration failed:', error);
  }
}

// Run migration
migrateExistingUsers();