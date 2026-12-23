import './admin-guard.js';
import { supabase } from './supabase.js';

const table = document.getElementById('banLiftRequestsTable');

async function loadBanLiftRequests() {
    const { data: requests, error } = await supabase
        .from('ban_lift_requests')
        .select(`id, user_id, reason, created_at, status, users (username, full_name)`)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
    
    if (error || !requests) {
        console.error('Failed to load ban lift requests:', error.message);
        return;
    }
    
    renderTable(requests);
}

function renderTable(requests) {
    table.innerHTML = '';
    requests.forEach((request) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${request.users.username}</td>
            <td>${request.reason}</td>
            <td>${request.created_at}</td>
            <td>
                <button class="approve-btn" data-request-id="${request.id}">Approve</button>
                <button class="deny-btn" data-request-id="${request.id}">Deny</button>
            </td>
        `;
        table.appendChild(tr);
    });
    
    // Add event listeners for approve/deny buttons
    const approveButtons = document.getElementsByClassName('approve-btn');
    const denyButtons = document.getElementsByClassName('deny-btn');
    
    Array.from(approveButtons).forEach((button) => {
        button.addEventListener('click', async () => {
            const requestId = button.dataset.requestId;
            await approveBanLiftRequest(requestId);
            loadBanLiftRequests();
        });
    });
    
    Array.from(denyButtons).forEach((button) => {
        button.addEventListener('click', async () => {
            const requestId = button.dataset.requestId;
            await denyBanLiftRequest(requestId);
            loadBanLiftRequests();
        });
    });
}

async function approveBanLiftRequest(requestId) {
    const { error } = await supabase
        .from('ban_lift_requests')
        .update({ status: 'approved' })
        .eq('id', requestId);
    
    if (error) {
        console.error('Failed to approve ban lift request:', error.message);
        return;
    }
    
    // Update user's ban status
    const { data: request } = await supabase
        .from('ban_lift_requests')
        .select('user_id')
        .eq('id', requestId)
        .single();
    
    if (request) {
        await supabase
            .from('users')
            .update({ is_banned: false })
            .eq('id', request.user_id);
    }
    
    // In the approveReset function
    await supabase.from('password_reset_requests').update({ status: 'approved' }).eq('id', requestId);
    updatePendingResetRequestsCounter();
}

async function denyBanLiftRequest(requestId) {
    const { error } = await supabase
        .from('ban_lift_requests')
        .update({ status: 'denied' })
        .eq('id', requestId);
    
    if (error) {
        console.error('Failed to deny ban lift request:', error.message);
        return;
    }
    
    await supabase.from('password_reset_requests').update({ status: 'denied' }).eq('id', requestId);
    updatePendingResetRequestsCounter();
}

loadBanLiftRequests();

document.getElementById('toggleSidebar').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
    
});