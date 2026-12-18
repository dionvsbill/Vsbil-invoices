import { config } from './chat-config.js';

export function setupDragUpload() {
  const dropZone = config.dom.chatPanel;

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-hover');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-hover');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-hover');
    const file = e.dataTransfer.files[0];
    if (file) {
      config.dom.fileInput.files = e.dataTransfer.files;
      const reader = new FileReader();
      reader.onload = () => {
        config.dom.previewBox.innerHTML = file.type.startsWith('image/')
          ? `<img src="${reader.result}" style="max-width:100%; border-radius:8px;" />`
          : file.type.startsWith('video/')
          ? `<video controls style="max-width:100%; border-radius:8px;"><source src="${reader.result}" /></video>`
          : `<div style="color:gray;">Unsupported format</div>`;
      };
      reader.readAsDataURL(file);
    }
  });
}
