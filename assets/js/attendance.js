// ================================================================
// HENU WORKFLOW — ATTENDANCE.JS
// Handles: GPS check-in/out, selfie, WiFi, calendar, stats
// ================================================================

import { auth, db, storage } from './firebase-config.js';
import {
    doc, getDoc, setDoc, getDocs, collection, query,
    where, orderBy, limit, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
    ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

let _uid, _today, _attSnap;

export async function initAttendance(uid) {
    _uid = uid;
    _today = new Date().toISOString().split('T')[0];

    // Load today's attendance
    _attSnap = await getDoc(doc(db, 'attendance', `${uid}_${_today}`));
    renderCheckInState();

    // Build calendar
    buildCalendar(uid);

    // Load stats
    loadMonthlyStats(uid);

    // Wire GPS button
    document.getElementById('gpsCheckIn')?.addEventListener('click', gpsCheckIn);
    // Wire plain check-in button
    document.getElementById('checkInBtn')?.addEventListener('click', handleCheckInOut);
    // Wire WiFi button
    document.getElementById('wifiCheckIn')?.addEventListener('click', wifiCheckIn);
    // Wire selfie button
    document.getElementById('selfieBtn')?.addEventListener('click', takeSelfie);
}

function renderCheckInState() {
    const btn = document.getElementById('checkInBtn');
    const stel = document.getElementById('attendanceStatus');
    const att = _attSnap?.data();

    if (att?.checkInTime && !att?.checkOutTime) {
        if (btn) { btn.textContent = '🔴 Check Out'; btn.className = btn.className.replace('btn-success', 'btn-danger').replace('btn-primary', 'btn-danger'); }
        if (stel) { stel.textContent = att.status === 'late' ? '⏰ Late' : '✅ Present'; stel.style.background = att.status === 'late' ? '#fef3c7' : '#dcfce7'; }
    } else if (att?.checkInTime && att?.checkOutTime) {
        if (btn) { btn.textContent = '✅ Done for Today'; btn.disabled = true; }
    }
}

async function handleCheckInOut() {
    const btn = document.getElementById('checkInBtn');
    btn.disabled = true;
    const attRef = doc(db, 'attendance', `${_uid}_${_today}`);
    const snap = await getDoc(attRef);

    if (!snap.exists() || !snap.data().checkInTime) {
        await doCheckIn(attRef, 'Manual', null);
    } else {
        await doCheckOut(attRef, snap.data());
    }
    _attSnap = await getDoc(attRef);
    renderCheckInState();
}

async function doCheckIn(attRef, method, location) {
    const now = new Date();
    const late = now.getHours() > 9 || (now.getHours() === 9 && now.getMinutes() > 30);
    try {
        await setDoc(attRef, {
            uid: _uid, date: _today,
            checkInTime: serverTimestamp(), checkOutTime: null,
            checkInMethod: method, location: location || null,
            status: late ? 'late' : 'present', hoursWorked: 0, overtime: 0
        });
        showToast(`✅ Checked in (${method}) at ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, 'success');
    } catch (e) { showToast('❌ ' + e.message, 'error'); }
}

async function doCheckOut(attRef, attData) {
    const now = new Date();
    const ci = attData.checkInTime?.toDate?.() || new Date();
    const hrs = +((now - ci) / 3600000).toFixed(2);
    const ot = Math.max(0, +(hrs - 9).toFixed(2));
    try {
        await setDoc(attRef, { checkOutTime: serverTimestamp(), hoursWorked: hrs, overtime: ot }, { merge: true });
        showToast(`🔴 Checked out — ${hrs}h worked${ot > 0 ? ' (+' + ot + 'h OT)' : ''}`, 'success');
    } catch (e) { showToast('❌ ' + e.message, 'error'); }
}

async function gpsCheckIn() {
    if (!navigator.geolocation) { showToast('GPS not supported', 'error'); return; }
    const btn = document.getElementById('gpsCheckIn');
    btn.innerHTML = '<span class="spinner"></span>';
    btn.disabled = true;

    navigator.geolocation.getCurrentPosition(async (pos) => {
        const loc = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
        document.getElementById('gpsInfo')?.setAttribute('textContent', `📍 ${loc}`);
        const attRef = doc(db, 'attendance', `${_uid}_${_today}`);
        await doCheckIn(attRef, 'GPS', loc);
        _attSnap = await getDoc(attRef);
        renderCheckInState();
        btn.textContent = '📍 GPS Check-In';
        btn.disabled = false;
        showToast(`📍 Location: ${loc}`, 'success');
    }, () => {
        showToast('📍 Location denied — checking in without GPS', 'warning');
        handleCheckInOut();
        btn.textContent = '📍 GPS Check-In'; btn.disabled = false;
    });
}

async function wifiCheckIn() {
    const attRef = doc(db, 'attendance', `${_uid}_${_today}`);
    const snap = await getDoc(attRef);
    if (!snap.exists() || !snap.data().checkInTime) {
        await doCheckIn(attRef, 'WiFi', 'Office Network');
        _attSnap = await getDoc(attRef);
        renderCheckInState();
    } else {
        showToast('Already checked in today', 'info');
    }
}

async function takeSelfie() {
    const selfieBox = document.getElementById('selfiePreview');
    if (!selfieBox) return;
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        const video = document.createElement('video');
        video.srcObject = stream; video.autoplay = true;
        selfieBox.innerHTML = '';
        selfieBox.appendChild(video);
        const capBtn = document.createElement('button');
        capBtn.className = 'btn btn-primary btn-full'; capBtn.style.marginTop = '8px';
        capBtn.textContent = '📸 Capture';
        selfieBox.appendChild(capBtn);
        capBtn.addEventListener('click', async () => {
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            canvas.getContext('2d').drawImage(video, 0, 0);
            stream.getTracks().forEach(t => t.stop());
            canvas.toBlob(async blob => {
                try {
                    capBtn.textContent = '⏳ Uploading…';
                    const fileRef = ref(storage, `selfies/${_uid}/${_today}.jpg`);
                    await uploadBytes(fileRef, blob);
                    const url = await getDownloadURL(fileRef);
                    const attRef = doc(db, 'attendance', `${_uid}_${_today}`);
                    await setDoc(attRef, { selfieURL: url }, { merge: true });
                    selfieBox.innerHTML = `<img src="${url}" style="width:100%;border-radius:8px;">`;
                    showToast('📸 Selfie uploaded!', 'success');
                } catch (e) { showToast('❌ Upload failed', 'error'); }
            }, 'image/jpeg');
        });
    } catch { showToast('📷 Camera access denied', 'error'); }
}

async function buildCalendar(uid) {
    const grid = document.getElementById('calGrid');
    if (!grid) return;

    const now = new Date();
    const year = now.getFullYear(), month = now.getMonth();
    const first = new Date(year, month, 1).getDay();
    const total = new Date(year, month + 1, 0).getDate();
    const mStr = `${year}-${String(month + 1).padStart(2, '0')}`;

    // Fetch this month's attendance
    const q = query(collection(db, 'attendance'), where('uid', '==', uid), where('date', '>=', mStr + '-01'));
    const snaps = await getDocs(q);
    const map = {};
    snaps.forEach(d => { map[d.data().date] = d.data().status; });

    grid.innerHTML = '';
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => {
        const el = document.createElement('div');
        el.className = 'cal-day-label'; el.textContent = d; grid.appendChild(el);
    });
    for (let i = 0; i < first; i++) {
        const el = document.createElement('div'); el.className = 'cal-day empty'; grid.appendChild(el);
    }
    for (let d = 1; d <= total; d++) {
        const el = document.createElement('div');
        const dStr = `${mStr}-${String(d).padStart(2, '0')}`;
        const stat = map[dStr];
        el.className = `cal-day ${stat || ''}`;
        if (d === now.getDate()) el.classList.add('today');
        el.textContent = d;
        el.title = stat ? stat.charAt(0).toUpperCase() + stat.slice(1) : '';
        grid.appendChild(el);
    }
}

async function loadMonthlyStats(uid) {
    const mStr = new Date().toISOString().slice(0, 7);
    const q = query(collection(db, 'attendance'), where('uid', '==', uid), where('date', '>=', mStr + '-01'));
    const snaps = await getDocs(q);
    let p = 0, l = 0, totalH = 0, ot = 0;
    snaps.forEach(d => {
        const r = d.data();
        if (r.status === 'present') p++;
        if (r.status === 'late') { l++; p++; }
        totalH += r.hoursWorked || 0;
        ot += r.overtime || 0;
    });
    const el = id => document.getElementById(id);
    if (el('statPresent')) el('statPresent').textContent = p;
    if (el('statLate')) el('statLate').textContent = l;
    if (el('statHours')) el('statHours').textContent = totalH.toFixed(1) + 'h';
    if (el('statOT')) el('statOT').textContent = ot.toFixed(1) + 'h';
}
