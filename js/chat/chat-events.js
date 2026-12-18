export function setupTypingIndicator(chatInput, chatHeader, activeUserIdRef) {
  let typingTimeout = null;

  chatInput.addEventListener('input', () => {
    if (!activeUserIdRef.value) return;
    clearTimeout(typingTimeout);
    chatHeader.textContent = `Chat with ${activeUserIdRef.value} · typing...`;
    typingTimeout = setTimeout(() => {
      chatHeader.textContent = `Chat with ${activeUserIdRef.value}`;
    }, 1000);
  });
}

export function setupGlobalCleanup() {
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.message')) {
      document.querySelectorAll('.actions').forEach(el => el.classList.add('hidden'));
      document.querySelectorAll('.reactions').forEach(el => el.classList.add('hidden'));
    }
  });
}
