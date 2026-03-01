// ================================================================
// HENU WORKFLOW — FIREBASE APP LOGIC  (firebase-app.js)
// All page-level Firebase operations in one ES module.
// Each HTML page imports and calls the relevant init function.
// ================================================================

import { auth, db, storage } from './firebase-config.js';

import {
    signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";

import {
    doc, getDoc, setDoc, addDoc, updateDoc,
    collection, query, where, orderBy, limit,
    getDocs, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

import {
    ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js";

// ── Shared helpers ─────────────────────────────────────────────

function toast(msg, type = 'success') {
    if (window.showToast) { window.showToast(msg, type); return; }
    const t = document.createElement('div');
    t.style.cssText = `position:fixed;bottom:90px;right:24px;z-index:9999;padding:12px 20px;
    border-radius:12px;font-family:Poppins,sans-serif;font-size:13px;font-weight:600;
    color:#fff;background:${type === 'error' ? '#ef4444' : type === 'success' ? '#22c55e' : '#3b82f6'};
    box-shadow:0 8px 24px rgba(0,0,0,.18);`;
    t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), 3000);
}

function todayStr() { return new Date().toISOString().split('T')[0]; }

function initials(name) {
    return (name || 'User').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

const AVATAR_BG = {
    employee: 'linear-gradient(135deg,#667eea,#764ba2)',
    manager: 'linear-gradient(135deg,#22c55e,#15803d)',
    hr: 'linear-gradient(135deg,#f59e0b,#d97706)',
    admin: 'linear-gradient(135deg,#8b5cf6,#6d28d9)'
};

// Wires all "Log Out" links to call Firebase signOut
function wireLogout() {
    document.querySelectorAll('a[href="index.html"]').forEach(el => {
        el.addEventListener('click', async e => {
            e.preventDefault();
            await signOut(auth);
            sessionStorage.clear();
            window.location.href = 'index.html';
        });
    });
}

// ── Auth Guard ─────────────────────────────────────────────────
// Call on every protected page. Runs callback(user, userData) when authed.
export function authGuard(callback) {
    onAuthStateChanged(auth, async user => {
        if (!user) { window.location.href = 'index.html'; return; }

        const snap = await getDoc(doc(db, 'users', user.uid));
        const data = snap.exists()
            ? snap.data()
            : { name: user.displayName || 'User', role: 'employee', email: user.email };

        // Sync session
        sessionStorage.setItem('uid', user.uid);
        sessionStorage.setItem('userRole', data.role || 'employee');
        sessionStorage.setItem('userName', data.name || 'User');

        // Update topnav avatar & name
        const role = data.role || 'employee';
        const ini = initials(data.name);
        const av = document.querySelector('.topnav .user-avatar');
        const nm = document.querySelector('.topnav .user-name');
        if (av) { av.textContent = ini; av.style.background = AVATAR_BG[role] || AVATAR_BG.employee; }
        if (nm) nm.textContent = `${data.name || 'User'} ▾`;

        wireLogout();
        callback(user, data);
    });
}

// ── LOGIN PAGE ─────────────────────────────────────────────────
export function initLogin() {
    // Already logged in → redirect
    onAuthStateChanged(auth, async user => {
        if (!user) return;
        const snap = await getDoc(doc(db, 'users', user.uid));
        goByRole(snap.exists() ? snap.data().role : 'employee');
    });

    // Override doLogin (called by inline onclick on the button)
    window.doLogin = async () => {
        const email = document.getElementById('loginEmail')?.value?.trim();
        const pass = document.getElementById('loginPassword')?.value;
        const btn = document.querySelector('.btn-login');
        if (!email || !pass) { toast('⚠️ Enter email and password', 'error'); return; }

        btn.textContent = '⏳ Signing in...'; btn.disabled = true;
        try {
            const cred = await signInWithEmailAndPassword(auth, email, pass);
            const snap = await getDoc(doc(db, 'users', cred.user.uid));
            let role = 'employee', name = cred.user.displayName || 'User';

            if (snap.exists()) {
                role = snap.data().role || 'employee';
                name = snap.data().name || name;
            } else {
                // First time — create user doc using selected role card
                role = document.getElementById('roleSelect')?.value || 'employee';
                await setDoc(doc(db, 'users', cred.user.uid), {
                    name, email, role, department: 'General', createdAt: serverTimestamp()
                });
            }
            sessionStorage.setItem('userRole', role);
            sessionStorage.setItem('userName', name);
            sessionStorage.setItem('uid', cred.user.uid);
            goByRole(role);
        } catch (e) {
            const msgs = {
                'auth/user-not-found': 'No account found with this email',
                'auth/wrong-password': 'Incorrect password',
                'auth/invalid-email': 'Invalid email address',
                'auth/invalid-credential': 'Invalid email or password',
                'auth/too-many-requests': 'Too many attempts — try later'
            };
            toast('❌ ' + (msgs[e.code] || e.message), 'error');
            btn.textContent = 'Login →'; btn.disabled = false;
        }
    };
}

function goByRole(role) {
    const dest = role === 'admin' ? 'admin.html?role=admin'
        : role === 'manager' ? 'admin.html?role=manager'
            : role === 'hr' ? 'admin.html?role=hr'
                : 'dashboard.html';
    window.location.href = dest;
}

// ── DASHBOARD ─────────────────────────────────────────────────
export function initDashboard() {
    authGuard(async (user, userData) => {
        const uid = user.uid, today = todayStr();

        // Greeting
        const greetEl = document.querySelector('.greeting-heading, [class*="greeting"] h2, .welcome-text');
        if (greetEl) greetEl.innerHTML = `Welcome back, ${userData.name?.split(' ')[0] || 'there'}! 👋`;

        // Today's attendance state
        const attSnap = await getDoc(doc(db, 'attendance', `${uid}_${today}`));
        const att = attSnap.exists() ? attSnap.data() : null;
        const btn = document.getElementById('checkInBtn');
        const statusEl = document.getElementById('attendanceStatus');

        if (att?.checkIn && !att?.checkOut) {
            // Currently checked in
            if (btn) { btn.textContent = '🔴 Check Out'; btn.className = btn.className.replace('btn-success', 'btn-danger'); }
            if (statusEl) { statusEl.textContent = '✅ Present'; statusEl.style.background = '#dcfce7'; statusEl.style.color = '#15803d'; }
        } else if (att?.checkIn && att?.checkOut) {
            if (btn) { btn.textContent = '✅ Done for Today'; btn.disabled = true; }
        }

        // Wire check-in/out (replace existing listeners by cloning)
        if (btn && !btn.hasAttribute('data-fb')) {
            btn.setAttribute('data-fb', '1');
            const newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);
            newBtn.addEventListener('click', () => handleCheckInOut(uid, today, newBtn, statusEl));
        }
    });
}

// ── ATTENDANCE ────────────────────────────────────────────────
export function initAttendance() {
    authGuard(async (user) => {
        const uid = user.uid, today = todayStr();
        const btn = document.getElementById('checkInBtn');
        const statusEl = document.getElementById('attendanceStatus');

        // Load state
        const snap = await getDoc(doc(db, 'attendance', `${uid}_${today}`));
        if (snap.exists()) {
            const d = snap.data();
            if (d.checkIn && !d.checkOut && btn) {
                btn.textContent = '🔴 Check Out'; btn.className = btn.className.replace('btn-success', 'btn-danger');
            } else if (d.checkIn && d.checkOut && btn) {
                btn.textContent = '✅ Done for Today'; btn.disabled = true;
            }
        }

        // Wire check-in button
        if (btn && !btn.hasAttribute('data-fb')) {
            btn.setAttribute('data-fb', '1');
            const nb = btn.cloneNode(true);
            btn.parentNode.replaceChild(nb, btn);
            nb.addEventListener('click', () => handleCheckInOut(uid, today, nb, statusEl));
        }

        // GPS button — get location then check in
        const gpsBtn = document.getElementById('gpsCheckIn');
        if (gpsBtn && !gpsBtn.hasAttribute('data-fb')) {
            gpsBtn.setAttribute('data-fb', '1');
            gpsBtn.addEventListener('click', () => {
                navigator.geolocation?.getCurrentPosition(
                    p => toast(`📍 ${p.coords.latitude.toFixed(4)}, ${p.coords.longitude.toFixed(4)}`, 'success'),
                    () => toast('📍 Location denied — checking in anyway', 'error')
                );
                handleCheckInOut(uid, today, gpsBtn, statusEl);
            });
        }

        // Load calendar from Firestore
        await loadAttendanceCalendar(uid);

        // Update stats row
        await renderAttendanceStats(uid);
    });
}

async function handleCheckInOut(uid, today, btn, statusEl) {
    btn.disabled = true;
    const ref2 = doc(db, 'attendance', `${uid}_${today}`);
    const snap = await getDoc(ref2);

    if (!snap.exists() || !snap.data().checkIn) {
        const now = new Date();
        const late = now.getHours() > 9 || (now.getHours() === 9 && now.getMinutes() > 15);
        await setDoc(ref2, { uid, date: today, checkIn: serverTimestamp(), checkOut: null, status: late ? 'late' : 'present', hoursWorked: 0 });
        btn.textContent = '🔴 Check Out'; btn.className = btn.className.replace('btn-success', 'btn-danger');
        btn.disabled = false;
        if (statusEl) { statusEl.textContent = '✅ Present'; statusEl.style.background = '#dcfce7'; statusEl.style.color = '#15803d'; }
        toast(`✅ Checked in at ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, 'success');
    } else {
        const ciTime = snap.data().checkIn.toDate();
        const hours = +((Date.now() - ciTime) / 3600000).toFixed(2);
        await setDoc(ref2, { checkOut: serverTimestamp(), hoursWorked: hours }, { merge: true });
        btn.textContent = '✅ Done for Today';
        toast(`🔴 Checked out — ${hours}h worked today`, 'success');
    }
}

async function loadAttendanceCalendar(uid) {
    const now = new Date();
    const mStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const q = query(collection(db, 'attendance'), where('uid', '==', uid), where('date', '>=', mStr + '-01'));
    const snaps = await getDocs(q);
    const map = {};
    snaps.forEach(d => { map[d.data().date] = d.data().status; });

    document.querySelectorAll('.cal-day[data-date]').forEach(cell => {
        const s = map[cell.dataset.date];
        if (!s) return;
        const dot = cell.querySelector('.cal-dot');
        if (dot) dot.style.background = s === 'present' ? '#22c55e' : s === 'late' ? '#f59e0b' : '#ef4444';
    });
}

async function renderAttendanceStats(uid) {
    const mStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const q = query(collection(db, 'attendance'), where('uid', '==', uid), where('date', '>=', mStr + '-01'));
    const snaps = await getDocs(q);
    let present = 0, late = 0, totalH = 0;
    snaps.forEach(d => {
        if (d.data().status === 'present') present++;
        if (d.data().status === 'late') { late++; present++; }
        totalH += d.data().hoursWorked || 0;
    });
    const pd = document.getElementById('statPresent');
    const ld = document.getElementById('statLate');
    const hd = document.getElementById('statHours');
    if (pd) pd.textContent = present;
    if (ld) ld.textContent = late;
    if (hd) hd.textContent = totalH.toFixed(1) + 'h';
}

// ── LEAVES ───────────────────────────────────────────────────
export function initLeaves() {
    authGuard(async (user, userData) => {
        const uid = user.uid, role = userData.role || 'employee';

        // Load existing leaves
        await loadLeaves(uid, role);

        // Override submit button (clone to remove old listeners)
        const btn = document.getElementById('submitLeave');
        if (btn) {
            const nb = btn.cloneNode(true);
            btn.parentNode.replaceChild(nb, btn);
            nb.addEventListener('click', () => fbSubmitLeave(uid, userData));
        }
    });
}

async function fbSubmitLeave(uid, userData) {
    const type = document.getElementById('leaveType')?.value;
    const subType = document.getElementById('leaveSubType')?.value;
    const from = document.getElementById('leaveFrom')?.value;
    const to = document.getElementById('leaveTo')?.value;
    const reason = document.getElementById('leaveReason')?.value?.trim();

    if (!from || !to) { toast('⚠️ Select leave dates', 'error'); return; }
    if (!reason) { toast('⚠️ Enter a reason', 'error'); return; }
    if (from > to) { toast('⚠️ End date must be after start date', 'error'); return; }

    const name = userData.name || sessionStorage.getItem('userName') || 'User';
    try {
        await addDoc(collection(db, 'leaves'), {
            uid, userName: name, userInitials: initials(name),
            type, subType, from, to, reason, status: 'pending', createdAt: serverTimestamp()
        });
        await loadLeaves(uid, userData.role);
        ['leaveFrom', 'leaveTo', 'leaveReason'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
        document.getElementById('leaveType')?.selectedIndex = 0;
        document.getElementById('leaveSubType')?.selectedIndex = 0;
        // Switch to Pending tab
        const tabFn = window.switchLeaveTab;
        if (tabFn) tabFn(document.querySelector('.tab-item'), 'pending');
        toast('📅 Leave request submitted!', 'success');
    } catch (e) { toast('❌ ' + e.message, 'error'); }
}

async function loadLeaves(uid, role) {
    const isAdmin = ['admin', 'manager', 'hr'].includes(role);
    // No orderBy on uid-filtered queries — avoid composite index requirement; sort client-side
    const q = isAdmin
        ? query(collection(db, 'leaves'), limit(80))
        : query(collection(db, 'leaves'), where('uid', '==', uid));
    const snaps = await getDocs(q);

    const pending = [], approved = [], rejected = [];
    snaps.forEach(d => {
        const data = { id: d.id, ...d.data() };
        if (data.status === 'approved') approved.push(data);
        else if (data.status === 'rejected') rejected.push(data);
        else pending.push(data);
    });

    renderLeavePanel('panel-pending', pending, true, uid);
    renderLeavePanel('panel-approved', approved, false, uid);
    renderLeavePanel('panel-rejected', rejected, false, uid);

    const pc = document.getElementById('pendingCount');
    const ac = document.getElementById('approvedCount');
    const rc = document.getElementById('rejectedCount');
    if (pc) pc.textContent = pending.length;
    if (ac) ac.textContent = approved.length;
    if (rc) rc.textContent = rejected.length;
}

const TBADGE = { 'Casual Leave': 'badge-orange', 'Sick Leave': 'badge-red', 'Paid Leave': 'badge-blue', 'Maternity / Paternity Leave': 'badge-green', 'Emergency Leave': 'badge-red' };
const COLORS = ['linear-gradient(135deg,#667eea,#764ba2)', 'linear-gradient(135deg,#22c55e,#15803d)', 'linear-gradient(135deg,#f59e0b,#d97706)', 'linear-gradient(135deg,#3b82f6,#1d4ed8)', 'linear-gradient(135deg,#8b5cf6,#6d28d9)'];

function renderLeavePanel(panelId, leaves, withActions, uid) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    panel.innerHTML = '';

    if (!leaves.length) {
        panel.innerHTML = '<div style="text-align:center;padding:24px;color:#94a3b8;font-size:13px;">No records found</div>';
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

        row.innerHTML = `
      <div class="leave-avatar" style="background:${COLORS[i % COLORS.length]};">${lv.userInitials || initials(lv.userName)}</div>
      <div class="leave-info">
        <div class="name">${lv.userName}</div>
        <div class="dates">${lv.from} – ${lv.to} &bull; <span class="badge ${TBADGE[lv.type] || 'badge-blue'}">${lv.type}</span></div>
        <div style="font-size:12px;color:#64748b;margin-top:3px;">📝 ${lv.reason}</div>
      </div>
      <div class="row-status">${statusBadge}</div>
      ${withActions ? `<div class="leave-row-actions">
        <button class="btn btn-success btn-sm approve-btn">✅</button>
        <button class="btn btn-danger  btn-sm reject-btn" >❌</button>
      </div>` : ''}
    `;

        if (withActions) {
            row.querySelector('.approve-btn').addEventListener('click', async () => {
                await updateDoc(doc(db, 'leaves', lv.id), { status: 'approved' });
                await loadLeaves(uid, sessionStorage.getItem('userRole'));
                toast('✅ Leave approved!', 'success');
            });
            row.querySelector('.reject-btn').addEventListener('click', async () => {
                await updateDoc(doc(db, 'leaves', lv.id), { status: 'rejected' });
                await loadLeaves(uid, sessionStorage.getItem('userRole'));
                toast('❌ Leave rejected!', 'error');
            });
        }

        panel.appendChild(row);
    });
}

// ── REPORT ───────────────────────────────────────────────────
export function initReport() {
    authGuard(async (user, userData) => {
        const uid = user.uid;

        // Wire file input to Storage upload
        const fileInput = document.getElementById('reportFile');
        const fileLabel = document.getElementById('reportFileLabel');
        if (fileInput && fileLabel) {
            fileInput.addEventListener('change', async () => {
                const file = fileInput.files[0];
                if (!file) return;
                fileLabel.textContent = '⏳ Uploading…';
                try {
                    const snap = await uploadBytes(ref(storage, `reports/${uid}/${Date.now()}_${file.name}`), file);
                    const url = await getDownloadURL(snap.ref);
                    // Store url for use on submit
                    fileInput.dataset.url = url;
                    fileLabel.innerHTML = `✅ <a href="${url}" target="_blank">${file.name}</a> uploaded`;
                    toast('📁 File uploaded!', 'success');
                } catch (e) { fileLabel.textContent = '❌ Upload failed: ' + e.message; }
            });
        }

        // Override submit button
        const btn = document.getElementById('submitReport');
        if (btn) {
            const nb = btn.cloneNode(true);
            btn.parentNode.replaceChild(nb, btn);
            nb.addEventListener('click', () => fbSubmitReport(uid, userData, nb));
        }
    });
}

async function fbSubmitReport(uid, userData, btn) {
    const tasks = [...document.querySelectorAll('#taskList .task-checkbox:checked')]
        .map(cb => cb.nextElementSibling?.textContent?.trim()).filter(Boolean);
    const hours = document.querySelector('.time-part:first-of-type input')?.value || '0';
    const mins = document.querySelector('.time-part:last-of-type input')?.value || '0';
    const rating = [...document.querySelectorAll('.star-btn')].filter(s => s.textContent === '⭐').length;
    const issues = document.querySelector('.form-textarea')?.value?.trim() || '';
    const fileUrl = document.getElementById('reportFile')?.dataset?.url || null;

    if (tasks.length === 0) { toast('⚠️ Check at least one task!', 'error'); return; }

    btn.textContent = '⏳ Submitting…'; btn.disabled = true;
    try {
        await addDoc(collection(db, 'reports'), {
            uid, userName: userData.name || 'User',
            tasks, hoursWorked: +hours, minsWorked: +mins,
            rating, issues, fileUrl,
            submittedAt: serverTimestamp()
        });
        toast('📤 Report submitted!', 'success');
        // Show confirmation (existing inline code handles the UI swap — we just trigger it)
        btn.click(); // fires the existing UI swap handler if still present
    } catch (e) {
        toast('❌ ' + e.message, 'error');
        btn.textContent = '📤 Submit Report'; btn.disabled = false;
    }
}

// ── ADMIN DASHBOARD ──────────────────────────────────────────
export function initAdmin() {
    authGuard(async (user, userData) => {
        const role = userData.role || sessionStorage.getItem('userRole') || 'admin';

        // Load real TODAY stats
        const today = todayStr();
        const attQ = query(collection(db, 'attendance'), where('date', '==', today));
        const attSnaps = await getDocs(attQ);

        let present = 0, late = 0;
        attSnaps.forEach(d => {
            if (d.data().status === 'present') present++;
            if (d.data().status === 'late') { present++; late++; }
        });

        // Load total users
        const usersSnaps = await getDocs(collection(db, 'users'));
        const total = usersSnaps.size;
        const onLeave = total - present; // rough estimate

        // Update stat cards
        const statEls = {
            total: document.querySelector('.stat-card:nth-child(1) .stat-value'),
            present: document.querySelector('.stat-card:nth-child(2) .stat-value'),
            late: document.querySelector('.stat-card:nth-child(3) .stat-value'),
            onLeave: document.querySelector('.stat-card:nth-child(4) .stat-value'),
        };
        if (statEls.total) statEls.total.textContent = total;
        if (statEls.present) statEls.present.textContent = `${present}`;
        if (statEls.late) statEls.late.textContent = late;
        if (statEls.onLeave) statEls.onLeave.textContent = Math.max(0, onLeave);
    });
}

// ── HISTORY ──────────────────────────────────────────────────
export function initHistory() {
    authGuard(async (user, userData) => {
        const uid = user.uid;
        const role = userData.role || 'employee';
        const isAdmin = ['admin', 'manager', 'hr'].includes(role);

        // No orderBy on uid queries — sort client-side to avoid composite index requirement
        const q = isAdmin
            ? query(collection(db, 'attendance'), limit(80))
            : query(collection(db, 'attendance'), where('uid', '==', uid));

        const snaps = await getDocs(q);
        const tbody = document.getElementById('historyBody');
        if (!tbody) return;

        if (snaps.empty) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:#94a3b8;">No attendance records found</td></tr>';
            return;
        }

        // Sort by date descending on client
        const records = snaps.docs.map(d => d.data()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        tbody.innerHTML = '';
        const statusBadge = {
            present: '<span class="badge badge-green">✅ Present</span>',
            late: '<span class="badge badge-orange">⏰ Late</span>',
            absent: '<span class="badge badge-red">❌ Absent</span>'
        };
        const fmtTs = ts => ts?.toDate ? ts.toDate().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';

        records.forEach((r, idx) => {
            const tr = document.createElement('tr');
            // history.html uses checkInTime/checkOutTime; firebase-app uses checkIn/checkOut — support both
            const ci = r.checkInTime || r.checkIn;
            const co = r.checkOutTime || r.checkOut;
            tr.innerHTML = `
        <td style="color:#94a3b8;font-weight:600;">${idx + 1}</td>
        <td style="font-weight:600;">${r.date || '—'}</td>
        <td>${isAdmin ? `<span style="font-size:12px;">${r.uid?.slice(0, 8)}…</span>` : '<span class="badge badge-blue">Self</span>'}</td>
        <td style="color:#22c55e;font-weight:600;">${fmtTs(ci)}</td>
        <td style="font-weight:600;">${fmtTs(co)}</td>
        <td style="font-weight:700;color:#2456a4;">${r.hoursWorked ? r.hoursWorked.toFixed(1) + 'h' : '—'}</td>
        <td>${statusBadge[r.status] || '—'}</td>
        <td style="color:#94a3b8;font-size:12px;">${r.checkInMethod || '—'}</td>
      `;
            tbody.appendChild(tr);
        });
    });
}
