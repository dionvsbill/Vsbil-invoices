import { config } from './chat-config.js';
import { loadThreads, loadConversation } from './chat-core.js';
import { sendMessage, sendMassMessage } from './chat-send.js';
import { setupRealtimeSync } from './chat-sync.js';
import { setupTypingIndicator, setupGlobalCleanup } from './chat-events.js';
import { setupSidebarCounter } from './chat-sidebar.js';
import { setupDragUpload } from './chat-upload.js';
import { setupSmartReply } from './chat-ai.js';
import { loadAdminDashboard } from './chat-dashboard.js';

window.addEventListener('DOMContentLoaded', () => {
  loadThreads(config.admin.id, config.dom.threadList, config.dom.chatPanel, config.dom.chatHeader, async (uid) => {
    config.activeUserIdRef.value = uid;
    await loadConversation(config.admin.id, uid, config.dom.chatMessages);
  });

  setupRealtimeSync(config.admin.id, config.activeUserIdRef, async (uid) => {
    await loadConversation(config.admin.id, uid, config.dom.chatMessages);
  }, () => loadThreads(config.admin.id, config.dom.threadList, config.dom.chatPanel, config.dom.chatHeader, async (uid) => {
    config.activeUserIdRef.value = uid;
    await loadConversation(config.admin.id, uid, config.dom.chatMessages);
  }));

  config.dom.sendBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    await sendMessage(config.admin.id, config.activeUserIdRef.value, config.dom.chatInput, config.dom.fileInput, config.dom.previewBox, config.dom.chatMessages);
  });

  config.dom.massSendBtn?.addEventListener('click', async () => {
    await sendMassMessage(config.admin.id, config.dom.chatInput, () =>
      loadThreads(config.admin.id, config.dom.threadList, config.dom.chatPanel, config.dom.chatHeader, async (uid) => {
        config.activeUserIdRef.value = uid;
        await loadConversation(config.admin.id, uid, config.dom.chatMessages);
      })
    );
  });

  config.dom.backBtn.addEventListener('click', () => {
    config.dom.chatPanel.classList.add('hidden');
    config.activeUserIdRef.value = null;
    config.dom.chatHeader.textContent = 'Select a user';
  });

  setupTypingIndicator(config.dom.chatInput, config.dom.chatHeader, config.activeUserIdRef);
  setupGlobalCleanup();
  setupSidebarCounter();
  setupDragUpload();
  setupSmartReply();
  loadAdminDashboard();
});
