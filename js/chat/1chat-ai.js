import { config } from './chat-config.js';

export function setupSmartReply(userId = null) {
  const suggestionBox = document.createElement('div');
  suggestionBox.id = 'smartReplyBox';
  suggestionBox.style.marginBottom = '0.5rem';
  suggestionBox.style.fontSize = '0.9rem';
  suggestionBox.style.color = '#666';
  
  const suggestionList = document.createElement('div');
  suggestionList.id = 'smartReplyList';
  suggestionList.style.display = 'flex';
  suggestionList.style.flexWrap = 'wrap';
  suggestionList.style.gap = '6px';
  suggestionBox.innerHTML = '💡 Suggestions:';
  suggestionBox.appendChild(suggestionList);
  
  //config.dom.chatForm.insertBefore(suggestionBox, config.dom.chatInput);
  config.dom.chatForm.parentElement.insertBefore(suggestionBox, config.dom.chatForm);
  
  
  config.dom.chatInput.addEventListener('input', () => {
    const text = config.dom.chatInput.value.trim();
    if (!text) {
      suggestionList.innerHTML = '';
      return;
    }
    
    const suggestions = [
      "Got it — I'll look into that.",
      "Thanks for the update.",
      "Can you clarify what you mean?"
    ];
    
    suggestionList.innerHTML = '';
    suggestions.forEach(s => {
      const btn = document.createElement('button');
      btn.textContent = s;
      btn.style.padding = '4px 8px';
      btn.style.fontSize = '0.8rem';
      btn.style.border = '1px solid #ccc';
      btn.style.borderRadius = '6px';
      btn.style.background = '#f0f0f0';
      btn.style.cursor = 'pointer';
      btn.onclick = () => {
        config.dom.chatInput.value = s;
        config.dom.chatInput.focus();
      };
      suggestionList.appendChild(btn);
    });
  });
  
  if (userId) preloadSuggestions(userId, suggestionList);
}

async function preloadSuggestions(userId, container) {
  const { data: recent = [] } = await config.supabase
    .from('user_admin_chat')
    .select('message')
    .eq('sender_id', userId)
    .order('timestamp', { ascending: false })
    .limit(1);
  
  const lastMsg = recent[0]?.message?.toLowerCase() || '';
  const contextSuggestions = [];
  
  if (lastMsg.includes('reset')) contextSuggestions.push("You can reset your password via Settings.");
  if (lastMsg.includes('price')) contextSuggestions.push("Our pricing starts at $9.99/month.");
  if (lastMsg.includes('error')) contextSuggestions.push("Can you describe the issue in more detail?");
  if (contextSuggestions.length === 0) contextSuggestions.push("Thanks for reaching out! How can I assist?");
  
  container.innerHTML = '';
  contextSuggestions.forEach(s => {
    const btn = document.createElement('button');
    btn.textContent = s;
    btn.style.padding = '4px 8px';
    btn.style.fontSize = '0.8rem';
    btn.style.border = '1px solid #ccc';
    btn.style.borderRadius = '6px';
    btn.style.background = '#f0f0f0';
    btn.style.cursor = 'pointer';
    btn.onclick = () => {
      config.dom.chatInput.value = s;
      config.dom.chatInput.focus();
    };
    container.appendChild(btn);
  });
}
const inferredId = userId || config.activeUserIdRef.value || null;
if (inferredId) preloadSuggestions(inferredId, suggestionList);