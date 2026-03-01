// ================================================================
// HENU WORKFLOW — REPORT.JS
// End of day report: tasks, file upload, star rating, submit
// ================================================================

import { auth, db, storage } from './firebase-config.js';
import {
    collection, addDoc, onSnapshot, doc, setDoc,
    query, where, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

const DRAFT_KEY = 'henu_report_draft';
let _uid, _today, _rating = 4, _fileURLs = [];

export function initReport(uid, userData) {
    _uid = uid;
    _today = new Date().toISOString().split('T')[0];

    // Load tasks from Firestore (real-time)
    loadTasks(uid);

    // Star rating
    initStars();

    // Add task input
    const addInput = document.getElementById('addTaskInput');
    addInput?.addEventListener('keydown', e => {
        if (e.key === 'Enter' && addInput.value.trim()) {
            addTaskToList(addInput.value.trim(), false);
            addInput.value = '';
        }
    });

    // File upload
    const fileInput = document.getElementById('reportFile');
    const fileLabel = document.querySelector('.file-upload');
    if (fileLabel) {
        fileLabel.addEventListener('click', () => fileInput?.click());
    }
    fileInput?.addEventListener('change', () => handleFileUpload(fileInput));

    // Auto-save draft to localStorage every 10s
    setInterval(saveDraft, 10000);
    loadDraft();

    // Submit
    document.getElementById('submitReport')?.addEventListener('click', () => submitReport(uid, userData));
}

function loadTasks(uid) {
    const q = query(
        collection(db, 'tasks'),
        where('uid', '==', uid), where('date', '==', new Date().toISOString().split('T')[0]),
        orderBy('createdAt', 'desc')
    );
    const list = document.getElementById('taskList');
    if (!list) return;

    onSnapshot(q, snap => {
        list.innerHTML = '';
        if (snap.empty) {
            // keep default static tasks if none in Firestore
            return;
        }
        snap.docs.forEach(d => {
            const data = { id: d.id, ...d.data() };
            const row = createTaskRow(data);
            list.appendChild(row);
        });
    });
}

function createTaskRow(data) {
    const row = document.createElement('div');
    row.className = 'completed-task';
    const cbId = 'task_' + (data.id || Date.now());
    row.innerHTML = `
    <div class="check-icon" style="background:${data.completed ? '#dcfce7' : '#f1f5f9'}">${data.completed ? '✓' : '○'}</div>
    <input type="checkbox" class="task-checkbox" id="${cbId}" ${data.completed ? 'checked' : ''} />
    <label for="${cbId}" style="font-size:14px;font-weight:500;flex:1;${data.completed ? 'text-decoration:line-through;opacity:.6;' : ''}">${data.title}</label>
    <span class="badge badge-${data.priority === 'high' ? 'red' : data.priority === 'medium' ? 'orange' : 'blue'}">${data.priority || 'normal'}</span>
  `;
    if (data.id) {
        row.querySelector('input')?.addEventListener('change', async function () {
            await setDoc(doc(db, 'tasks', data.id), { completed: this.checked }, { merge: true });
        });
    }
    return row;
}

function addTaskToList(title, completed) {
    // Add to Firestore
    addDoc(collection(db, 'tasks'), {
        uid: _uid, title, date: _today,
        completed: !!completed, priority: 'medium',
        createdAt: serverTimestamp()
    }).catch(e => showToast('❌ ' + e.message, 'error'));
}

function initStars() {
    const stars = document.querySelectorAll('.star-btn');
    stars.forEach((btn, i) => {
        btn.addEventListener('mouseenter', () => highlightStars(i + 1));
        btn.addEventListener('mouseleave', () => highlightStars(_rating));
        btn.addEventListener('click', () => {
            _rating = i + 1;
            highlightStars(_rating);
            const ratingText = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'][_rating];
            const rp = document.querySelector('.rating-text');
            if (rp) rp.textContent = `${_rating} / 5 — ${ratingText}`;
        });
    });
    highlightStars(_rating);
}

function highlightStars(n) {
    document.querySelectorAll('.star-btn').forEach((b, i) => {
        b.textContent = i < n ? '⭐' : '☆';
        b.style.opacity = i < n ? '1' : '0.4';
    });
}

async function handleFileUpload(input) {
    const file = input.files[0];
    if (!file) return;
    const fileEl = document.getElementById('reportFileLabel');
    if (fileEl) fileEl.textContent = '⏳ Uploading…';
    try {
        const fileRef = ref(storage, `report-files/${_uid}/${_today}/${Date.now()}_${file.name}`);
        const snap = await uploadBytes(fileRef, file);
        const url = await getDownloadURL(snap.ref);
        _fileURLs.push(url);
        appendFileTag(file.name, url);
        if (fileEl) fileEl.textContent = '📁 Upload more files';
        showToast('📁 File uploaded!', 'success');
    } catch (e) { showToast('❌ Upload failed: ' + e.message, 'error'); }
}

function appendFileTag(name, url) {
    const container = document.getElementById('fileTagList');
    if (!container) return;
    const tag = document.createElement('div');
    tag.className = 'file-tag';
    tag.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;">
      <span>🖼️ ${name}</span>
      <a href="${url}" target="_blank" style="color:#3b82f6;font-size:11px;">Open</a>
    </div>
    <button onclick="this.closest('.file-tag').remove()">🗑️</button>
  `;
    container.appendChild(tag);
}

function saveDraft() {
    const autosave = document.getElementById('autosaveDraft');
    if (!autosave?.checked) return;
    const draft = {
        issues: document.querySelector('.issues-textarea')?.value || '',
        plan: document.querySelector('.plan-textarea')?.value || '',
        rating: _rating
    };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

function loadDraft() {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    try {
        const d = JSON.parse(raw);
        const iss = document.querySelector('.issues-textarea');
        const pln = document.querySelector('.plan-textarea');
        if (iss && d.issues) iss.value = d.issues;
        if (pln && d.plan) pln.value = d.plan;
        if (d.rating) { _rating = d.rating; highlightStars(_rating); }
    } catch { }
}

async function submitReport(uid, userData) {
    const tasks = [...document.querySelectorAll('#taskList .task-checkbox:checked')]
        .map(cb => cb.nextElementSibling?.textContent?.trim()).filter(Boolean);

    if (tasks.length === 0) { showToast('⚠️ Check at least one task!', 'error'); return; }

    const hours = document.querySelector('.time-input-display input:first-of-type')?.value || '0';
    const mins = document.querySelector('.time-input-display input:last-of-type')?.value || '0';
    const issues = document.querySelector('.issues-textarea')?.value?.trim() || '';
    const plan = document.querySelector('.plan-textarea')?.value?.trim() || '';
    const pending = [...document.querySelectorAll('.pending-task-check')]
        .map(cb => cb.nextElementSibling?.textContent?.trim()).filter(Boolean);

    const btn = document.getElementById('submitReport');
    btn.innerHTML = '<span class="spinner"></span> Submitting…'; btn.disabled = true;

    try {
        await addDoc(collection(db, 'reports'), {
            uid, name: userData.name || 'User', date: _today,
            tasksCompleted: tasks, pendingTasks: pending,
            issues, planForTomorrow: plan,
            timeSpent: `${hours}h ${mins}m`,
            productivity: _rating,
            attachments: _fileURLs,
            submittedAt: serverTimestamp()
        });
        localStorage.removeItem(DRAFT_KEY);
        showSubmitSuccess(tasks, hours, mins);
    } catch (e) {
        showToast('❌ Submit failed: ' + e.message, 'error');
        btn.textContent = '📤 Submit Report'; btn.disabled = false;
    }
}

function showSubmitSuccess(tasks, hours, mins) {
    const rightCol = document.querySelector('.grid-2 > div:last-child');
    if (!rightCol) return;

    const ratingLabels = ['', 'Poor 😞', 'Fair 😐', 'Good 😊', 'Great 👍', 'Excellent 🌟'];
    const now = new Date();

    rightCol.innerHTML = `
    <div class="card" style="animation:popIn .4s cubic-bezier(.34,1.56,.64,1);text-align:center;padding:32px 24px;">
      <div style="font-size:56px;margin-bottom:12px;">🎉</div>
      <div style="font-size:20px;font-weight:800;color:#1e293b;">Report Submitted!</div>
      <div style="font-size:13px;color:#64748b;margin-bottom:20px;">
        ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
        <div style="background:#f0fdf4;border-radius:12px;padding:14px;">
          <div style="font-size:22px;font-weight:800;color:#22c55e;">${tasks.length}</div>
          <div style="font-size:11px;color:#64748b;font-weight:600;">Tasks Done</div>
        </div>
        <div style="background:#eff6ff;border-radius:12px;padding:14px;">
          <div style="font-size:22px;font-weight:800;color:#3b82f6;">${hours}h ${mins}m</div>
          <div style="font-size:11px;color:#64748b;font-weight:600;">Time Logged</div>
        </div>
        <div style="background:#fef3c7;border-radius:12px;padding:14px;">
          <div style="font-size:18px;font-weight:800;color:#f59e0b;">${'⭐'.repeat(_rating)}</div>
          <div style="font-size:11px;color:#64748b;font-weight:600;">${ratingLabels[_rating] || ''}</div>
        </div>
        <div style="background:#f5f3ff;border-radius:12px;padding:14px;">
          <div style="font-size:22px;font-weight:800;color:#8b5cf6;">✅</div>
          <div style="font-size:11px;color:#64748b;font-weight:600;">Submitted</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;">
        <a href="history.html"><button class="btn btn-primary btn-sm">🕐 View History</button></a>
        <button class="btn btn-outline btn-sm" onclick="location.reload()">📝 New Report</button>
      </div>
    </div>
  `;
    if (!document.getElementById('popInStyle')) {
        const s = document.createElement('style');
        s.id = 'popInStyle';
        s.textContent = '@keyframes popIn{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:scale(1)}}';
        document.head.appendChild(s);
    }
    showToast('📤 Report submitted! Have a great evening 🎉', 'success');
}
