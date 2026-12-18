export function pushNotification(type, message, preview = '') {
  const list = document.getElementById('notificationList');
  if (!list) return;

  const item = document.createElement('li');
  item.innerHTML = `
    <strong>${message}</strong><br />
    <small style="color:#666;">${preview}</small>
  `;
  item.style.padding = '0.5rem';
  item.style.borderBottom = '1px solid #eee';

  switch (type) {
    case 'message': item.style.color = '#0086ca'; break;
    case 'alert': item.style.color = '#e67e00'; break;
    case 'critical': item.style.color = 'crimson'; break;
    default: item.style.color = '#555';
  }

  list.prepend(item);
  document.getElementById('notificationPanel').classList.remove('hidden');

  const audio = new Audio('/sounds/notify.mp3');
  audio.play();
}
