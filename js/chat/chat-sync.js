import { supabase } from '../supabase.js';

export function setupRealtimeSync(adminId, activeUserIdRef, loadConversation, loadThreads) {
  supabase.channel('admin-chat-sync')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'user_admin_chat'
    }, async ({ new: msg }) => {
      const involved = [msg.sender_id, msg.receiver_id];
      if (involved.includes(adminId) && involved.includes(activeUserIdRef.value)) {
        await loadConversation(adminId, activeUserIdRef.value);
        await loadThreads();
      }
    })
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'chat_reactions'
    }, ({ new: r }) => {
      if (r?.message_id && activeUserIdRef.value) {
        loadConversation(adminId, activeUserIdRef.value);
      }
    })
    .subscribe();
}
