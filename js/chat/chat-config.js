export const config = {
  admin: JSON.parse(localStorage.getItem('adminUser')), // must include .role
  activeUserIdRef: { value: null },
  
  dom: {
    threadList: document.getElementById('threadList'),
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    chatForm: document.getElementById('chatForm'),
    chatHeader: document.getElementById('headerText'),
    chatPanel: document.getElementById('chatPanel'),
    uploadBtn: document.getElementById('uploadBtn'),
    fileInput: document.getElementById('fileInput'),
    backBtn: document.getElementById('backBtn'),
    sendBtn: document.getElementById('sendBtn'),
    massSendBtn: document.getElementById('massSendBtn'),
    previewBox: (() => {
      const box = document.createElement('div');
      box.id = 'previewBox';
      document.getElementById('chatForm').insertAdjacentElement('beforebegin', box);
      return box;
    })()
  }
};