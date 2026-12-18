import { loadThreads, loadConversation } from './chat-core.js';
import { sendMessage, sendMassMessage } from './chat-send.js';
import { setupRealtimeSync } from './chat-sync.js';
import { setupTypingIndicator, setupGlobalCleanup } from './chat-events.js';

const admin = JSON.parse(localStorage.getItem('adminUser'));
if (!admin?.id || !admin) {
  alert('No admin logged in.');
  location.href = 'adminlogin.html';
}

const adminId = admin.id;

const activeUserIdRef = { value: null };

const threadList = document.getElementById('threadList');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const chatForm = document.getElementById('chatForm');
const chatHeader = document.getElementById('headerText');
const chatPanel = document.getElementById('chatPanel');
const uploadBtn = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const backBtn = document.getElementById('backBtn');
const massSendBtn = document.getElementById('massSendBtn');
const previewBox = document.createElement('div');
previewBox.id = 'previewBox';
chatForm.insertAdjacentElement('beforebegin', previewBox);

// 🧭 Event bindings
chatForm.addEventListener('click', async (e) => {
  e.preventDefault();
  await sendMessage(adminId, activeUserIdRef.value, chatInput, fileInput, previewBox, chatMessages);
});

massSendBtn?.addEventListener('click', async () => {
  await sendMassMessage(adminId, chatInput, () =>
    loadThreads(adminId, threadList, chatPanel, chatHeader, (uid) =>
      loadConversation(adminId, uid, chatMessages)
    )
  );
});

backBtn.addEventListener('click', () => {
  chatPanel.classList.add('hidden');
  activeUserIdRef.value = null;
  chatHeader.textContent = 'Select a user';
});

// 🧠 Init
window.addEventListener('DOMContentLoaded', () => {
  loadThreads(adminId, threadList, chatPanel, chatHeader, async (uid) => {
    activeUserIdRef.value = uid;
    await loadConversation(adminId, uid, chatMessages);
  });
  
  setupRealtimeSync(adminId, activeUserIdRef, async (uid) => {
    await loadConversation(adminId, uid, chatMessages);
  }, () => loadThreads(adminId, threadList, chatPanel, chatHeader, async (uid) => {
    activeUserIdRef.value = uid;
    await loadConversation(adminId, uid, chatMessages);
  }));
  
  setupTypingIndicator(chatInput, chatHeader, activeUserIdRef);
  setupGlobalCleanup();
});