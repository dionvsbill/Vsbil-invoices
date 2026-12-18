import { supabase } from './supabase.js';

async function loadBanner() {
  const banner = document.getElementById('announcementBanner');
  if (!banner) return;

  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('system_updates')
    .select('message, starts_at, ends_at')
    .eq('status', 'active')
    .lte('starts_at', now)
    .gte('ends_at', now)
    .order('starts_at', { ascending: false })
    .limit(1);

  if (error || !data || !data.length) return;

  banner.innerHTML = data[0].message; // 🔥 render HTML not plain text
  banner.style.display = 'block';
}

loadBanner();
