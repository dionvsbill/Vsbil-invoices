import { config } from './chat-config.js';

export function setupSmartReply() {
  const suggestionBox = document.createElement('div');
  suggestionBox.id = 'smartReplyBox';
  suggestionBox.style.marginTop = '8px';
  suggestionBox.style.fontSize = '0.9rem';
  suggestionBox.style.color = '#666';
  config.dom.chatForm.parentElement.insertBefore(suggestionBox, config.dom.chatForm);
  config.dom.chatForm.appendChild(suggestionBox);

  config.dom.chatInput.addEventListener('input', () => {
    const text = config.dom.chatInput.value.trim();
    if (!text) {
      suggestionBox.innerHTML = '';
      return;
    }

    // Mocked suggestion logic
    const suggestions = [
      `Got it — I'll look into that.`,
      `Thanks for the update.`,
      `Can you clarify what you mean?`
    ];

    suggestionBox.innerHTML = `
      💡 Suggestions:
      <ul style="list-style:none; padding-left:0;">
        ${suggestions.map(s => `<li><button style="margin:2px;" onclick="document.getElementById('chatInput').value='${s}'">${s}</button></li>`).join('')}
      </ul>
    `;
  });
}
