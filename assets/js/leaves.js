// ================================================================
// HENU WORKFLOW — LEAVES.JS
// Handles: apply leave form, file upload, real-time list,
//          approve/reject, leave balance calculation
// ================================================================

import { auth, db, storage } from './firebase-config.js';
import {
    collection, addDoc, onSnapshot, updateDoc, doc,
    query, where, orderBy, getDocs, serverTimestamp, limit
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

const COLORS = ['linear-gradient(135deg,#667eea,#764ba2)', 'linear-gradient(135deg,#22c55e,#15803d)', 'linear-gradient(135deg,#f59e0b,#d97706)', 'linear-gradient(135deg,#3b82f6,#1d4ed8)', 'linear-gradient(135deg,#8b5cf6,#6d28d9)'];
const TBADGE = { 'Casual Leave': 'badge-orange', 'Sick Leave': 'badge-red', 'Paid Leave': 'badge-blue', 'Unpaid Leave': 'badge-purple', 'Maternity / Paternity Leave': 'badge-green' };

export function initLeaves(uid, role, userData) {
    // Load leave balance
    loadLeaveBalance(uid);

    // Real-time leave list
    const isAdmin = ['admin', 'manager', 'hr'].includes(role);
    // No orderBy + where('uid') = no composite index needed; sort client-side
    const q = isAdmin
        ? query(collection(db, 'leaves'), limit(80))
        : query(collection(db, 'leaves'), where('uid', '==', uid));

    onSnapshot(q, snap => {
        // Sort newest first on client
        const all = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.appliedAt?.toMillis?.() || 0) - (a.appliedAt?.toMillis?.() || 0));
        renderLeavePanels(all, isAdmin, uid);
        // Update counts
        const p = all.filter(l => l.status === 'pending').length;
        const a = all.filter(l => l.status === 'approved').length;
        const r = all.filter(l => l.status === 'rejected').length;
        const pc = document.getElementById('pendingCount');
        const ac = document.getElementById('approvedCount');
        const rc = document.getElementById('rejectedCount');
        if (pc) pc.textContent = p;
        if (ac) ac.textContent = a;
        if (rc) rc.textContent = r;
    }, e => showToast('❌ ' + e.message, 'error'));

    // Tab switching
    document.querySelectorAll('.tab-item').forEach(tab => {
        tab.addEventListener('click', function () {
            document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
            this.classList.add('active');
            const panel = this.dataset.panel;
            document.querySelectorAll('.leave-panel').forEach(p => p.style.display = 'none');
            document.getElementById('panel-' + panel).style.display = 'block';
        });
    });

    // Submit form
    const btn = document.getElementById('submitLeave');
    if (btn) {
        btn.addEventListener('click', () => submitLeave(uid, userData));
    }
}

function clearFieldError(id) {
    const el = document.getElementById(id + 'Err');
    if (el) el.textContent = '';
}
function setFieldError(id, msg) {
    let el = document.getElementById(id + 'Err');
    if (!el) {
        el = document.createElement('div');
        el.id = id + 'Err'; el.className = 'field-error';
        document.getElementById(id)?.insertAdjacentElement('afterend', el);
    }
    el.textContent = msg;
}

async function submitLeave(uid, userData) {
    const type = document.getElementById('leaveType')?.value;
    const sub = document.getElementById('leaveSubType')?.value;
    const from = document.getElementById('leaveFrom')?.value;
    const to = document.getElementById('leaveTo')?.value;
    const dur = document.getElementById('leaveDuration')?.value || 'full';
    const reason = document.getElementById('leaveReason')?.value?.trim();
    const file = document.getElementById('leaveFile')?.files?.[0];

    let valid = true;
    if (!from) { setFieldError('leaveFrom', '⚠️ Select start date'); valid = false; }
    if (!to) { setFieldError('leaveTo', '⚠️ Select end date'); valid = false; }
    if (from && to && from > to) { setFieldError('leaveTo', '⚠️ End must be after start'); valid = false; }
    if (!reason) { setFieldError('leaveReason', '⚠️ Reason is required'); valid = false; }
    if (!valid) return;

    const btn = document.getElementById('submitLeave');
    btn.innerHTML = '<span class="spinner"></span> Submitting…'; btn.disabled = true;

    let attachmentURL = null;
    if (file) {
        try {
            const fileRef = ref(storage, `leave-proofs/${uid}/${Date.now()}_${file.name}`);
            const snap = await uploadBytes(fileRef, file);
            attachmentURL = await getDownloadURL(snap.ref);
        } catch { showToast('⚠️ File upload failed, submitting without attachment', 'warning'); }
    }

    try {
        await addDoc(collection(db, 'leaves'), {
            uid,
            name: userData.name || 'User',
            leaveType: type, subType: sub,
            startDate: from, endDate: to, duration: dur,
            reason, attachmentURL,
            status: 'pending',
            appliedAt: serverTimestamp()
        });
        showToast('📅 Leave request submitted!', 'success');
        // Reset form
        ['leaveFrom', 'leaveTo', 'leaveReason', 'leaveFile'].forEach(id => {
            const el = document.getElementById(id); if (el) el.value = '';
        });
        document.getElementById('leaveType')?.selectedIndex = 0;
    } catch (e) { showToast('❌ ' + e.message, 'error'); }

    btn.textContent = '📤 Submit Request'; btn.disabled = false;
}

function renderLeavePanels(leaves, isAdmin, currentUid) {
    const pending = leaves.filter(l => l.status === 'pending');
    const approved = leaves.filter(l => l.status === 'approved');
    const rejected = leaves.filter(l => l.status === 'rejected');
    renderPanel('panel-pending', pending, isAdmin, true, currentUid);
    renderPanel('panel-approved', approved, isAdmin, false, currentUid);
    renderPanel('panel-rejected', rejected, isAdmin, false, currentUid);
}

function renderPanel(panelId, leaves, isAdmin, withActions, currentUid) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    panel.innerHTML = '';
    if (!leaves.length) {
        panel.innerHTML = '<div style="text-align:center;padding:28px;color:#94a3b8;font-size:13px;">No records</div>';
        return;
    }
    leaves.forEach((lv, i) => {
        const row = document.createElement('div');
        row.className = 'leave-row';
        const statusBadge = lv.status === 'approved'
            ? '<span class="badge badge-green">✅ Approved</span>'
            : lv.status === 'rejected'
                ? '<span class="badge badge-red">❌ Rejected</span>'
                : '<span class="badge badge-orange">⏳ Pending</span>';
        const ini = (lv.name || 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
        row.innerHTML = `
      <div class="leave-avatar" style="background:${COLORS[i % COLORS.length]}">${ini}</div>
      <div class="leave-info">
        <div class="name">${lv.name}</div>
        <div class="dates">
          ${lv.startDate} – ${lv.endDate}
          <span class="badge ${TBADGE[lv.leaveType] || 'badge-blue'}" style="margin-left:6px;">${lv.leaveType}</span>
        </div>
        <div style="font-size:12px;color:#64748b;margin-top:3px;">📝 ${lv.reason}</div>
        ${lv.attachmentURL ? `<a href="${lv.attachmentURL}" target="_blank" style="font-size:11px;color:#3b82f6;">📎 Attachment</a>` : ''}
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
        ${statusBadge}
        ${withActions && isAdmin ? `
          <div class="leave-row-actions">
            <button class="btn btn-success btn-sm approve-btn" data-id="${lv.id}">✅ Approve</button>
            <button class="btn btn-danger btn-sm reject-btn"  data-id="${lv.id}">❌ Reject</button>
          </div>` : ''}
      </div>
    `;
        panel.appendChild(row);
    });

    // Wire approve/reject
    panel.querySelectorAll('.approve-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            await updateStatus(btn.dataset.id, 'approved');
        });
    });
    panel.querySelectorAll('.reject-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            await updateStatus(btn.dataset.id, 'rejected');
        });
    });
}

async function updateStatus(id, status) {
    try {
        await updateDoc(doc(db, 'leaves', id), {
            status, reviewedAt: serverTimestamp(),
            reviewedBy: sessionStorage.getItem('uid') || 'admin'
        });
        showToast(status === 'approved' ? '✅ Leave approved!' : '❌ Leave rejected!', status === 'approved' ? 'success' : 'error');
    } catch (e) { showToast('❌ ' + e.message, 'error'); }
}

async function loadLeaveBalance(uid) {
    const thisYear = new Date().getFullYear().toString();
    const q = query(collection(db, 'leaves'), where('uid', '==', uid), where('status', '==', 'approved'));
    const snaps = await getDocs(q);
    let casual = 0, sick = 0, paid = 0;
    snaps.forEach(d => {
        const data = d.data();
        if (!data.startDate?.startsWith(thisYear)) return;
        const days = daysBetween(data.startDate, data.endDate) * (data.duration === 'full' ? 1 : 0.5);
        if (data.leaveType === 'Casual Leave') casual += days;
        else if (data.leaveType === 'Sick Leave') sick += days;
        else if (data.leaveType === 'Paid Leave') paid += days;
    });
    const el = id => document.getElementById(id);
    if (el('balCasual')) el('balCasual').textContent = Math.max(0, 12 - casual) + ' / 12';
    if (el('balSick')) el('balSick').textContent = Math.max(0, 10 - sick) + ' / 10';
    if (el('balPaid')) el('balPaid').textContent = Math.max(0, 15 - paid) + ' / 15';
}

function daysBetween(d1, d2) {
    return Math.max(1, Math.ceil((new Date(d2) - new Date(d1)) / 86400000) + 1);
}
