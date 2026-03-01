// ================================================================
// HENU WORKFLOW — ADMIN.JS
// Stats cards, SVG chart, department performance, employee table
// ================================================================

import { auth, db } from './firebase-config.js';
import {
    collection, getDocs, query, where, orderBy,
    updateDoc, doc, onSnapshot, limit
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
    createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

export async function initAdmin() {
    const today = new Date().toISOString().split('T')[0];

    // ── Stat cards ──
    await loadStatCards(today);

    // ── Department performance ──
    await loadDepartments();

    // ── SVG Chart ──
    await buildAttendanceChart();

    // ── Employee table ──
    await loadEmployeeTable();

    // ── Top performers ──
    await loadTopPerformers();

    // ── Search ──
    document.getElementById('empSearch')?.addEventListener('input', function () {
        const q = this.value.toLowerCase();
        document.querySelectorAll('.emp-row').forEach(row => {
            row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
    });

    // ── Add employee modal ──
    document.getElementById('addEmpBtn')?.addEventListener('click', openAddEmpModal);
}

async function loadStatCards(today) {
    try {
        const [users, attSnaps] = await Promise.all([
            getDocs(collection(db, 'users')),
            getDocs(query(collection(db, 'attendance'), where('date', '==', today)))
        ]);
        const total = users.size;
        let present = 0, late = 0;
        attSnaps.forEach(d => {
            if (d.data().status === 'present') present++;
            if (d.data().status === 'late') { present++; late++; }
        });
        // On leave
        const lvSnaps = await getDocs(query(collection(db, 'leaves'), where('status', '==', 'approved')));
        let onLeave = 0;
        lvSnaps.forEach(d => {
            const data = d.data();
            if (data.startDate <= today && data.endDate >= today) onLeave++;
        });

        animateCounter('statTotal', total);
        animateCounter('statPresent', present);
        animateCounter('statLate', late);
        animateCounter('statOnLeave', onLeave);

        const pct = total > 0 ? Math.round(present / total * 100) : 0;
        const pb = document.getElementById('presentBar');
        if (pb) setTimeout(() => { pb.style.width = pct + '%'; }, 400);
    } catch (e) { console.warn('Stats load:', e); }
}

function animateCounter(id, target) {
    const el = document.getElementById(id);
    if (!el) return;
    let n = 0;
    const step = Math.max(1, Math.floor(target / 20));
    const t = setInterval(() => {
        n = Math.min(n + step, target);
        el.textContent = n;
        if (n >= target) clearInterval(t);
    }, 50);
}

async function loadDepartments() {
    const container = document.getElementById('deptBars');
    if (!container) return;
    try {
        const snaps = await getDocs(collection(db, 'departments'));
        if (snaps.empty) {
            // Render placeholder departments
            const depts = [
                { name: 'Engineering', totalTasks: 80, completedTasks: 74, performance: 92 },
                { name: 'Marketing', totalTasks: 60, completedTasks: 52, performance: 87 },
                { name: 'HR', totalTasks: 40, completedTasks: 35, performance: 88 },
                { name: 'Sales', totalTasks: 90, completedTasks: 72, performance: 80 },
                { name: 'Finance', totalTasks: 50, completedTasks: 41, performance: 82 },
            ];
            renderDepts(container, depts);
        } else {
            renderDepts(container, snaps.docs.map(d => d.data()));
        }
    } catch { renderDepts(container, []); }
}

function renderDepts(container, depts) {
    const colors = ['#22c55e', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444'];
    container.innerHTML = depts.map((d, i) => `
    <div class="dept-row" style="display:flex;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid #f8fafc;">
      <div style="width:100px;font-size:13px;font-weight:600;">${d.name}</div>
      <div style="flex:1;background:#f1f5f9;border-radius:10px;height:8px;overflow:hidden;">
        <div style="width:0;height:100%;background:${colors[i % colors.length]};border-radius:10px;transition:width .8s ease;" data-width="${d.performance || 0}%"></div>
      </div>
      <div style="font-size:13px;font-weight:700;color:${colors[i % colors.length]};width:40px;text-align:right;">${d.performance || 0}%</div>
      <div style="font-size:11px;color:#94a3b8;">${d.completedTasks || 0}/${d.totalTasks || 0} tasks</div>
    </div>
  `).join('');
    setTimeout(() => {
        container.querySelectorAll('[data-width]').forEach(b => { b.style.width = b.dataset.width; });
    }, 300);
}

async function buildAttendanceChart() {
    const svg = document.getElementById('attendanceChart');
    if (!svg) return;

    // Get last 6 months of data
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({
            label: d.toLocaleString('en', { month: 'short' }),
            year: d.getFullYear(),
            month: String(d.getMonth() + 1).padStart(2, '0')
        });
    }

    let data = months.map(m => ({ label: m.label, present: 0, late: 0, absent: 0 }));
    try {
        const snaps = await getDocs(collection(db, 'attendance'));
        snaps.forEach(d => {
            const r = d.data();
            const idx = months.findIndex(m => r.date?.startsWith(`${m.year}-${m.month}`));
            if (idx === -1) return;
            if (r.status === 'present') data[idx].present++;
            else if (r.status === 'late') data[idx].late++;
            else data[idx].absent++;
        });
    } catch { }

    // Draw SVG chart
    const W = 500, H = 200, pad = 40;
    const maxVal = Math.max(...data.flatMap(d => [d.present, d.late, d.absent]), 10);
    const xStep = (W - pad * 2) / (data.length - 1);

    function toX(i) { return pad + i * xStep; }
    function toY(v) { return H - pad - (v / maxVal) * (H - pad * 2); }

    function polyline(key, color) {
        const pts = data.map((d, i) => `${toX(i)},${toY(d[key])}`).join(' ');
        return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${data.map((d, i) => `<circle cx="${toX(i)}" cy="${toY(d[key])}" r="4" fill="${color}">
        <title>${months[i].label}: ${d[key]}</title></circle>`).join('')}`;
    }

    svg.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:200px;">
      ${[0, 0.25, 0.5, 0.75, 1].map(f => {
        const y = toY(maxVal * f);
        return `<line x1="${pad}" y1="${y}" x2="${W - pad}" y2="${y}" stroke="#f1f5f9" stroke-width="1"/>
          <text x="${pad - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(maxVal * f)}</text>`;
    }).join('')}
      ${data.map((d, i) => `<text x="${toX(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#94a3b8">${d.label}</text>`).join('')}
      ${polyline('present', '#22c55e')}
      ${polyline('late', '#f59e0b')}
      ${polyline('absent', '#ef4444')}
    </svg>
    <div style="display:flex;gap:20px;margin-top:12px;justify-content:center;">
      <span style="font-size:12px;font-weight:600;color:#22c55e;">● Present</span>
      <span style="font-size:12px;font-weight:600;color:#f59e0b;">● Late</span>
      <span style="font-size:12px;font-weight:600;color:#ef4444;">● Absent</span>
    </div>
  `;
}

async function loadEmployeeTable() {
    const tbody = document.getElementById('empTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:#94a3b8;">Loading…</td></tr>';
    try {
        const snaps = await getDocs(collection(db, 'users'));
        const today = new Date().toISOString().split('T')[0];
        const attSnaps = await getDocs(query(collection(db, 'attendance'), where('date', '==', today)));
        const attMap = {};
        attSnaps.forEach(d => { attMap[d.data().uid] = d.data().status; });

        if (snaps.empty) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:#94a3b8;">No employees found</td></tr>'; return; }

        const ROLE_BADGE = { employee: 'badge-blue', manager: 'badge-green', hr: 'badge-orange', admin: 'badge-purple' };
        tbody.innerHTML = '';
        snaps.forEach(d => {
            const u = d.data();
            const ini = (u.name || 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
            const status = attMap[d.id];
            const statusBadge = status === 'present' ? '<span class="badge badge-green">✅</span>'
                : status === 'late' ? '<span class="badge badge-orange">⏰</span>'
                    : '<span class="badge badge-red">—</span>';
            const tr = document.createElement('tr');
            tr.className = 'emp-row';
            tr.innerHTML = `
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#667eea,#764ba2);display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;">${ini}</div>
            <div><div style="font-weight:600;font-size:13px;">${u.name || '—'}</div><div style="font-size:11px;color:#94a3b8;">${u.email || '—'}</div></div>
          </div>
        </td>
        <td><span class="badge ${ROLE_BADGE[u.role] || 'badge-blue'}">${(u.role || 'employee').toUpperCase()}</span></td>
        <td style="font-size:13px;">${u.department || '—'}</td>
        <td>${statusBadge}</td>
        <td style="font-size:13px;">—</td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="showToast('Profile coming soon','info')">View</button>
          <button class="btn btn-primary btn-sm" style="margin-left:6px;" onclick="editRole('${d.id}','${u.role}')">Edit Role</button>
        </td>
      `;
            tbody.appendChild(tr);
        });
    } catch (e) { tbody.innerHTML = `<tr><td colspan="6" style="color:#ef4444;padding:20px;">${e.message}</td></tr>`; }
}

async function loadTopPerformers() {
    const grid = document.getElementById('topPerformers');
    if (!grid) return;
    try {
        const snaps = await getDocs(query(collection(db, 'users'), limit(6)));
        const COLORS = ['#667eea', '#22c55e', '#f59e0b', '#8b5cf6', '#3b82f6', '#ef4444'];
        grid.innerHTML = '';
        snaps.docs.forEach((d, i) => {
            const u = d.data();
            const ini = (u.name || 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
            const perf = 75 + Math.floor(Math.random() * 25); // placeholder until real calculation
            const card = document.createElement('div');
            card.style.cssText = 'display:flex;align-items:center;gap:12px;padding:14px;background:#f8fafc;border-radius:12px;';
            card.innerHTML = `
        <div style="width:44px;height:44px;border-radius:50%;background:${COLORS[i % COLORS.length]};display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px;font-weight:700;">${ini}</div>
        <div style="flex:1;">
          <div style="font-weight:700;font-size:13px;">${u.name || 'User'}</div>
          <div style="font-size:11px;color:#94a3b8;">${u.department || u.role || 'Employee'}</div>
        </div>
        <div style="font-size:16px;font-weight:800;color:${COLORS[i % COLORS.length]};">${perf}%</div>
      `;
            grid.appendChild(card);
        });
    } catch { }
}

// Global helpers
window.editRole = function (uid, currentRole) {
    const newRole = prompt(`Set role for user (current: ${currentRole}):\nOptions: employee, manager, hr, admin`);
    if (!newRole || !['employee', 'manager', 'hr', 'admin'].includes(newRole)) { showToast('Invalid role', 'error'); return; }
    updateDoc(doc(db, 'users', uid), { role: newRole })
        .then(() => { showToast(`✅ Role updated to ${newRole}`, 'success'); loadEmployeeTable(); })
        .catch(e => showToast('❌ ' + e.message, 'error'));
};

function openAddEmpModal() {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);';
    modal.innerHTML = `
    <div style="background:#fff;border-radius:20px;padding:28px;width:400px;max-width:95vw;">
      <div style="font-size:18px;font-weight:800;margin-bottom:18px;">➕ Add Employee</div>
      <div class="form-group"><label class="form-label">Full Name</label><input id="newEmpName" class="form-input" placeholder="John Doe"></div>
      <div class="form-group"><label class="form-label">Email</label><input id="newEmpEmail" type="email" class="form-input" placeholder="john@company.com"></div>
      <div class="form-group"><label class="form-label">Password</label><input id="newEmpPass" type="password" class="form-input" placeholder="Min 6 chars"></div>
      <div class="form-group"><label class="form-label">Role</label>
        <select id="newEmpRole" class="form-select"><option value="employee">Employee</option><option value="manager">Manager</option><option value="hr">HR</option><option value="admin">Admin</option></select>
      </div>
      <div class="form-group"><label class="form-label">Department</label><input id="newEmpDept" class="form-input" placeholder="Engineering"></div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:10px;">
        <button class="btn btn-outline" onclick="this.closest('[style*=inset]').remove()">Cancel</button>
        <button class="btn btn-primary" id="createEmpBtn">Create Employee</button>
      </div>
    </div>
  `;
    document.body.appendChild(modal);

    document.getElementById('createEmpBtn').addEventListener('click', async () => {
        const name = document.getElementById('newEmpName').value.trim();
        const email = document.getElementById('newEmpEmail').value.trim();
        const pass = document.getElementById('newEmpPass').value;
        const role = document.getElementById('newEmpRole').value;
        const dept = document.getElementById('newEmpDept').value.trim();

        if (!name || !email || !pass) { showToast('⚠️ Fill all required fields', 'error'); return; }
        const btn = document.getElementById('createEmpBtn');
        btn.innerHTML = '<span class="spinner"></span>'; btn.disabled = true;
        try {
            const cred = await createUserWithEmailAndPassword(auth, email, pass);
            const { setDoc } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
            const { serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
            await setDoc(doc(db, 'users', cred.user.uid), { name, email, role, department: dept, createdAt: serverTimestamp() });
            showToast(`✅ ${name} added as ${role}!`, 'success');
            modal.remove();
            loadEmployeeTable();
        } catch (e) { showToast('❌ ' + e.message, 'error'); btn.textContent = 'Create Employee'; btn.disabled = false; }
    });
}
