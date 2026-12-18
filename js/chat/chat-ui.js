export function safeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

export function renderMedia(url) {
  return url.match(/\.(mp4|webm|mov)$/)
    ? `<video controls style="max-width:100%; border-radius:8px;"><source src="${url}" /></video>`
    : `<img src="${url}" style="max-width:100%; border-radius:8px;" />`;
}

export function toggleExclusive(className, activeNode) {
  document.querySelectorAll(`.${className}`).forEach(el => {
    if (el !== activeNode) el.classList.add('hidden');
  });
}
