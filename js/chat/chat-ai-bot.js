import { supabase } from '../supabase.js';

const AI_ID = 999999; // Reserved sender ID for AI assistant

export async function startAIConversation(uid) {
  const { data: existing = [] } = await supabase
    .from('user_admin_chat')
    .select('id')
    .eq('sender_id', AI_ID)
    .eq('receiver_id', uid)
    .limit(1);
  
  if (existing.length) return;
  
  await supabase.from('user_admin_chat').insert([{
    sender_id: AI_ID,
    receiver_id: uid,
    message: "👋 Hi! I'm your assistant. What can I help you with today?",
    timestamp: new Date().toISOString(),
    deleted_globally: false
  }]);
}

export async function handleUserMessage(msg) {
  const uid = msg.sender_id;
  const text = msg.message?.toLowerCase() || '';
  
  // 🔒 Respect AI toggle setting
  const { data: aiSetting } = await supabase
    .from('ai_settings')
    .select('enabled')
    .eq('user_id', uid)
    .single();
  
  if (aiSetting?.enabled === false) return;
  
  let response = null;
  let escalate = false;
  
  // 🧠 Basic AI logic
  if (text.includes('reset password')) {
    response = "🔐 You can reset your password from Settings > Account.";
  } else if (text.includes('price') || text.includes('cost')) {
    response = "💰 Our pricing starts at $9.99/month. Would you like a full breakdown?";
  } else if (text.includes('urgent') || text.includes('not working') || text.length > 200) {
    escalate = true;
  } else {
    response = "🤖 I'm not sure I understand yet. Could you clarify or ask differently?";
  }
  
  if (escalate) {
    const { data: admins = [] } = await supabase
      .from('admin_users')
      .select('id')
      .limit(1);
    const adminId = admins[0]?.id;
    if (!adminId) return;
    
    await supabase.from('user_admin_chat').insert([{
      sender_id: uid,
      receiver_id: adminId,
      message: msg.message,
      timestamp: new Date().toISOString(),
      deleted_globally: false
    }]);
    
    await new Promise(resolve => setTimeout(resolve, 1200)); // Typing delay
    
    await supabase.from('user_admin_chat').insert([{
      sender_id: AI_ID,
      receiver_id: uid,
      message: "📨 I've forwarded your request to an admin. They'll reply shortly.",
      timestamp: new Date().toISOString(),
      deleted_globally: false
    }]);
  } else {
    await new Promise(resolve => setTimeout(resolve, 1000)); // Typing delay
    
    await supabase.from('user_admin_chat').insert([{
      sender_id: AI_ID,
      receiver_id: uid,
      message: response,
      timestamp: new Date().toISOString(),
      deleted_globally: false
    }]);
  }
}