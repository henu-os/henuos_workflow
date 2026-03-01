// ================================================================
// HENU WORKFLOW — AUTH.JS
// Central auth management. Include on every protected page.
// Exposes: window.getCurrentUser, window.getUserData, window.logout
// Usage: <script type="module" src="assets/js/auth.js"></script>
// ================================================================

import { auth, db } from './firebase-config.js';
import {
    onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
    doc, getDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// ── Internal state ──
let _currentUser = null;
let _userData = null;
let _authReady = false;
const _listeners = [];

// Public API exposed globally
window.getCurrentUser = () => _currentUser;
window.getUserData = () => _userData;
window.logout = async () => {
    await signOut(auth);
    sessionStorage.clear();
    localStorage.removeItem('henuUser');
    window.location.href = 'index.html';
};

// ── Auth state listener ──
onAuthStateChanged(auth, async user => {
    _currentUser = user;

    if (user) {
        // Load + cache user data
        try {
            const snap = await getDoc(doc(db, 'users', user.uid));
            _userData = snap.exists() ? snap.data() : { name: user.displayName || 'User', role: 'employee', email: user.email };
        } catch {
            _userData = { name: user.displayName || 'User', role: 'employee', email: user.email };
        }
        // Sync session
        sessionStorage.setItem('uid', user.uid);
        sessionStorage.setItem('userRole', _userData.role || 'employee');
        sessionStorage.setItem('userName', _userData.name || 'User');
        // Apply dark mode from user settings
        if (_userData.settings?.darkMode || localStorage.getItem('darkMode') === 'true') {
            document.documentElement.classList.add('dark');
        }
        // Update top nav
        updateTopNav(_userData);
    } else {
        _userData = null;
    }

    _authReady = true;
    _listeners.forEach(fn => fn(user, _userData));
});

// Wait for auth to be ready, then call callback
window.onAuthReady = (fn) => {
    if (_authReady) { fn(_currentUser, _userData); }
    else { _listeners.push(fn); }
};

// Auth guard — redirect to index if not logged in, then call callback
window.authGuard = (callback) => {
    window.onAuthReady((user, userData) => {
        if (!user) { window.location.href = 'index.html'; return; }
        callback(user, userData);
    });
};

function updateTopNav(data) {
    const role = data.role || 'employee';
    const name = data.name || 'User';
    const ini = name.split(' ').map(w => w[0] || '').join('').toUpperCase().slice(0, 2);

    const AVATAR_BG = {
        employee: 'linear-gradient(135deg,#667eea,#764ba2)',
        manager: 'linear-gradient(135deg,#22c55e,#15803d)',
        hr: 'linear-gradient(135deg,#f59e0b,#d97706)',
        admin: 'linear-gradient(135deg,#8b5cf6,#6d28d9)'
    };

    const av = document.querySelector('.user-avatar');
    const nm = document.querySelector('.user-name');
    if (av) { av.textContent = ini; av.style.background = AVATAR_BG[role] || AVATAR_BG.employee; }
    if (nm) nm.textContent = `${name} ▾`;

    // Wire all logout links
    document.querySelectorAll('.logout-btn, [data-logout]').forEach(el => {
        el.addEventListener('click', e => { e.preventDefault(); window.logout(); });
    });
    // Wire Log Out sidebar link
    document.querySelectorAll('a[href="index.html"]').forEach(el => {
        el.addEventListener('click', e => { e.preventDefault(); window.logout(); });
    });
}

// ── Notification loader ──
async function loadNotifications(uid) {
    if (!uid) return;
    try {
        const { getDocs, collection, query, where, orderBy, limit } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
        const q = query(
            collection(db, `users/${uid}/notifications`),
            where('read', '==', false),
            orderBy('createdAt', 'desc'),
            limit(10)
        );
        const snaps = await getDocs(q);
        const badge = document.querySelector('.bell-badge');
        if (badge && snaps.size > 0) {
            badge.textContent = snaps.size;
            badge.style.display = 'flex';
        }
    } catch { /* notifications collection may not exist yet */ }
}

window.onAuthReady((user) => {
    if (user) loadNotifications(user.uid);
});
