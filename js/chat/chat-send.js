import { supabase } from '../supabase.js';
import { injectMessage } from './chat-actions.js';
import { hasPermission } from './chat-role.js';
import { config } from './chat-config.js';

export async function sendMessage(adminId, activeUserId, chatInput, fileInput, previewBox, chatMessages) {
  const text = chatInput.value.trim();
  const file = fileInput.files[0];
  if (!text && !file) return;
  if (!activeUserId) return alert('Select a user.');
  
  let mediaUrl = null;
  if (file) {
    const ext = file.name.split('.').pop();
    const path = `chat-${adminId}/media-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('media').upload(path, file, { upsert: true });
    if (error) return alert('Upload failed.');
    const { data } = supabase.storage.from('media').getPublicUrl(path);
    mediaUrl = data?.publicUrl || null;
  }
  
  const payload = {
    sender_id: adminId,
    receiver_id: activeUserId,
    message: text || null,
    media_url: mediaUrl,
    timestamp: new Date().toISOString(),
    deleted_globally: false
  };
  
  if (window.editingMessageId) {
    await supabase.from('user_admin_chat')
      .update({ ...payload, is_edited: true, edited_at: new Date().toISOString() })
      .eq('id', window.editingMessageId)
      .eq('sender_id', adminId);
    window.editingMessageId = null;
  } else {
    const { data, error } = await supabase.from('user_admin_chat').insert([payload]).select();
    if (!error && data?.[0]) {
      injectMessage(data[0], new Map(), adminId, chatMessages);
      setTimeout(() => {
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }, 50);
    }
  }
  
  chatInput.value = '';
  fileInput.value = '';
  previewBox.innerHTML = '';
}

export async function sendMassMessage(adminId, chatInput, loadThreads) {
  if (!hasPermission('canMassMessage', config.admin.role)) {
    return alert('You do not have permission to send mass messages.');
  }
  
  const text = chatInput.value.trim();
  if (!text) return alert('Message required.');
  
  const { data: users = [] } = await supabase.from('users').select('id');
  const payloads = users.map(u => ({
    sender_id: adminId,
    receiver_id: u.id,
    message: text,
    timestamp: new Date().toISOString(),
    deleted_globally: false
  }));
  
  const { error } = await supabase.from('user_admin_chat').insert(payloads);
  if (error) {
    console.error('Mass message error:', error.message);
    return alert('Failed to send mass message.');
  }
  
  alert('Sent to all users.');
  chatInput.value = '';
  await loadThreads();
}