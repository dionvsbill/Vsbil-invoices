import { supabase } from './supabase.js';

async function invoke(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('support-assistant', {
    body: { action, ...payload }
  });
  if (error) {
    let message = error.message || 'Support service is unavailable.';
    const response = error.context instanceof Response ? error.context : null;
    if (response) {
      try {
        const payload = await response.clone().json();
        message = payload?.error || payload?.message || message;
      } catch (_) {}
    }
    throw new Error(message);
  }
  if (!data || data.error) throw new Error(data?.error || 'Support service returned an invalid response.');
  return data;
}

export const aiSupport = {
  async startConversation(subject = 'Support request', isPremium = false) {
    const data = await invoke('start', { subject, is_premium: isPremium });
    return data.conversation;
  },

  async resumeConversation() {
    const data = await invoke('resume');
    return data.conversation || null;
  },

  async getMessages(conversationId) {
    const { data, error } = await supabase
      .from('vsbil_support_messages')
      .select('id, conversation_id, sender_id, sender_type, body, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async listConversations() {
    const data = await invoke('history');
    return data.conversations || [];
  },

  async sendMessage(conversationId, message) {
    return invoke('message', { conversation_id: conversationId, message });
  },

  async askFAQ(question) {
    return invoke('faq_answer', { question });
  },

  async requestHuman(conversationId) {
    const result = await invoke('request_human', { conversation_id: conversationId });
    try {
      const { error } = await supabase.functions.invoke('support-notification', {
        body: { type: 'human_chat_requested', conversation_id: conversationId }
      });
      if (error) console.warn('Human handoff saved, but admin notification failed:', error);
    } catch (notificationError) {
      console.warn('Human handoff saved, but admin notification failed:', notificationError);
    }
    return result;
  },

  async switchToAI(conversationId) {
    return invoke('switch_to_ai', { conversation_id: conversationId });
  },

  subscribeToConversation(conversationId, callback) {
    return supabase
      .channel('vsbil-support-' + conversationId)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'vsbil_support_messages',
        filter: 'conversation_id=eq.' + conversationId
      }, payload => callback(payload.new))
      .subscribe();
  },

  unsubscribe(channel) {
    if (channel) supabase.removeChannel(channel);
  },

  async adminStatus() {
    return invoke("admin_status");
  },

  async adminList() {
    return invoke('admin_list');
  },

  async adminMessages(conversationId) {
    return invoke('admin_messages', { conversation_id: conversationId });
  },

  async adminReply(conversationId, message) {
    return invoke('admin_reply', { conversation_id: conversationId, message });
  },

  async adminResolve(conversationId) {
    return invoke('admin_resolve', { conversation_id: conversationId });
  },

  async bootstrapAdmin() {
    return invoke('bootstrap_admin');
  }
};


export function openInvoiceFromSupport(instructions) {
  const description = String(instructions || '').trim().slice(0, 4000);
  if (description.length < 8) throw new Error('Please provide more invoice details first.');
  if (document.getElementById('aiInvoiceComposer')) {
    window.dispatchEvent(new CustomEvent('vsbil:open-ai-invoice', {
      detail: { instructions: description, autoGenerate: true, source: 'live-support' }
    }));
    return;
  }
  const target = new URL('./index.html', window.location.href);
  target.searchParams.set('vsbilCreateInvoice', '1');
  target.searchParams.set('instructions', description);
  window.location.assign(target.toString());
}
