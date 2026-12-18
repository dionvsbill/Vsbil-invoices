async function loginUser(username, password) {
  const { data: user } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .single();
  
  if (!user || user.status === 'banned') {
    return alert('Account is not accessible.');
  }
  
  const isCorrect = await bcrypt.compare(password, user.password_hash);
  
  if (!isCorrect) {
    const failed = (user.failed_login_attempts || 0) + 1;
    
    await supabase
      .from('users')
      .update({ failed_login_attempts: failed })
      .eq('id', user.id);
    
    if (failed >= 3) {
      showResetForm(user);
    }
    
    return alert('Incorrect password.');
  }
  
  // Reset failed count and allow access
  await supabase
    .from('users')
    .update({ failed_login_attempts: 0 })
    .eq('id', user.id);
  
  localStorage.setItem('activeUser', JSON.stringify(user));
  window.location.href = `/user.html?uid=${user.id}`;
}