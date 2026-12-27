import './admin-guard.js';
import { supabase } from './supabase.js';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('bannerForm');
  const list = document.getElementById('bannerList');
  const bannerMessage = document.getElementById('bannerMessage');
  const startTime = document.getElementById('startTime');
  const endTime = document.getElementById('endTime');
  const status = document.getElementById('status');
  const editId = document.getElementById('editId');

  if (!form || !list) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const message = bannerMessage?.value?.trim();
    const starts_at = startTime?.value;
    const ends_at = endTime?.value;
    const currentStatus = status?.value;
    const bannerId = editId?.value;

    if (!message || !starts_at || !ends_at || !currentStatus) return;

    let response;
    if (bannerId) {
      response = await supabase.from('system_updates')
        .update({ message, starts_at, ends_at, status: currentStatus })
        .eq('id', bannerId);
    } else {
      response = await supabase.from('system_updates')
        .insert([{ message, starts_at, ends_at, status: currentStatus }]);
    }

    if (response.error) {
      alert('❌ Failed to save banner: ' + response.error.message);
      return;
    }

    form.reset();
    bannerMessage.value = '';
    editId.value = '';
    loadBanners();
  });

  async function loadBanners() {
    const { data, error } = await supabase
      .from('system_updates')
      .select('*')
      .order('starts_at', { ascending: false });

    list.innerHTML = '';

    if (error || !data?.length) {
      list.innerHTML = '<li>❌ Failed to load banners.</li>';
      return;
    }

    for (const banner of data) {
      const li = document.createElement('li');
      li.className = `banner-item status-${banner.status.toLowerCase()}`;
      li.innerHTML = `
        <strong>${banner.status.toUpperCase()}</strong><br/>
        ${banner.message}<br/>
        <em>${new Date(banner.starts_at).toLocaleString()} → ${new Date(banner.ends_at).toLocaleString()}</em>
        <div class="banner-actions">
          <button onclick="editBanner('${banner.id}')">✏️ Edit</button>
          <button onclick="deleteBanner('${banner.id}')">🗑️ Delete</button>
        </div>
      `;
      list.appendChild(li);
    }
  }

  window.editBanner = async (id) => {
    const { data, error } = await supabase
      .from('system_updates')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      alert('❌ Failed to load banner for editing.');
      return;
    }

    startTime.value = data.starts_at?.slice(0, 16);
    endTime.value = data.ends_at?.slice(0, 16);
    status.value = data.status;
    bannerMessage.value = data.message;
    editId.value = data.id;

    const quillEditor = document.querySelector('.ql-editor');
    if (quillEditor) quillEditor.innerHTML = data.message;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.deleteBanner = async (id) => {
    if (!confirm('Are you sure you want to delete this banner?')) return;

    const { error } = await supabase
      .from('system_updates')
      .delete()
      .eq('id', id);

    if (error) {
      alert('❌ Failed to delete banner: ' + error.message);
      return;
    }

    loadBanners();
  };

  loadBanners();
});
