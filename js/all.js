window.addEventListener('load', () => {
  const loader = document.getElementById('pageLoader');
  const svg = document.getElementById('signatureSVG');
  const logo = document.getElementById('userLogo');
  
  const activeUser = JSON.parse(localStorage.getItem('activeUser') || '{}');
  const fullName = activeUser.full_name || 'Signature';
  const logoUrl = activeUser.logo_url || 'default-logo.png';
  const primaryColor = activeUser.primary_color || '#0086ca';
  
  // Apply background and stroke color
  loader.style.backgroundColor = `${hexToRGBA(primaryColor, 0.2)}`;
  const strokeColor = primaryColor;
  
  logo.src = logoUrl;
  
  // Create SVG text element
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('x', '50');
  text.setAttribute('y', '80');
  text.setAttribute('font-size', '68');
  text.setAttribute('font-family', 'cursive');
  text.setAttribute('fill', 'none');
  text.setAttribute('stroke', strokeColor);
  text.setAttribute('stroke-width', '2');
  text.setAttribute('class', 'signature-path');
  text.textContent = fullName;
  
  svg.appendChild(text);
  
  // Show logo after signature animation
  setTimeout(() => {
    logo.style.opacity = '1';
    logo.style.transform = 'scale(1)';
  }, 3200);
  
  // Hide loader after everything
  setTimeout(() => {
    loader.style.display = 'none';
  }, 4200);
});

// Helper: Convert hex to rgba
function hexToRGBA(hex, alpha = 1) {
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}