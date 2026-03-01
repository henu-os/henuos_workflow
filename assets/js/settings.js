// ================================================================
// HENU WORKFLOW — SETTINGS.JS
// Injects the settings modal into every page. Reads/writes to
// Firestore users/{uid}.settings. Dark mode toggles instantly.
// ================================================================

import { auth, db } from './firebase-config.js';
import {
    doc, getDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

// ── Inject modal HTML into body ──────────────────────────────────
const MODAL_HTML = `
<div id="settingsModal" style="display:none;">
  <div class="modal-backdrop" id="settingsBackdrop"></div>
  <div class="settings-modal">
    <div class="modal-header">
      <span style="font-size:20px;font-weight:800;">⚙️ Settings</span>
      <button class="modal-close" id="closeSettingsBtn">✕</button>
    </div>
    <div class="settings-body">

      <div class="settings-section-title">ACCOUNT</div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🌙</span>
          <div><div class="settings-row-label">Dark Mode</div><div class="settings-row-sub">Toggle dark/light theme</div></div>
        </div>
        <label class="toggle-switch"><input type="checkbox" id="settingDarkMode"><span class="toggle-slider"></span></label>
      </div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🔔</span>
          <div><div class="settings-row-label">Push Notifications</div><div class="settings-row-sub">Browser push alerts</div></div>
        </div>
        <label class="toggle-switch"><input type="checkbox" id="settingPushNotif"><span class="toggle-slider"></span></label>
      </div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">📧</span>
          <div><div class="settings-row-label">Email Alerts</div><div class="settings-row-sub">Leave + report digests</div></div>
        </div>
        <label class="toggle-switch"><input type="checkbox" id="settingEmailAlerts"><span class="toggle-slider"></span></label>
      </div>

      <div class="settings-section-title">APPEARANCE</div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🌐</span>
          <div><div class="settings-row-label">Language</div></div>
        </div>
        <select class="form-select" id="settingLang" style="width:140px;padding:8px;">
          <option value="en">English</option>
          <option value="hi">Hindi</option>
          <option value="es">Spanish</option>
          <option value="fr">French</option>
        </select>
      </div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🕐</span>
          <div><div class="settings-row-label">Timezone</div></div>
        </div>
        <select class="form-select" id="settingTz" style="width:180px;padding:8px;">
          <option value="Asia/Kolkata">IST +5:30 (India)</option>
          <option value="America/New_York">EST -5:00 (New York)</option>
          <option value="America/Los_Angeles">PST -8:00 (LA)</option>
          <option value="America/Chicago">CST -6:00 (Chicago)</option>
          <option value="Europe/London">GMT +0:00 (London)</option>
          <option value="Europe/Paris">CET +1:00 (Paris)</option>
          <option value="Europe/Berlin">CET +1:00 (Berlin)</option>
          <option value="Asia/Tokyo">JST +9:00 (Tokyo)</option>
          <option value="Asia/Shanghai">CST +8:00 (Shanghai)</option>
          <option value="Asia/Dubai">GST +4:00 (Dubai)</option>
          <option value="Asia/Singapore">SGT +8:00 (Singapore)</option>
          <option value="Australia/Sydney">AEDT +11 (Sydney)</option>
          <option value="America/Sao_Paulo">BRT -3:00 (Sao Paulo)</option>
          <option value="Africa/Cairo">EET +2:00 (Cairo)</option>
          <option value="Pacific/Auckland">NZDT +13 (Auckland)</option>
        </select>
      </div>

      <div class="settings-section-title">SECURITY</div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🔑</span>
          <div><div class="settings-row-label">Change Password</div><div class="settings-row-sub">Send reset link to email</div></div>
        </div>
        <button class="btn btn-outline btn-sm" id="resetPasswordBtn">Reset</button>
      </div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🔒</span>
          <div><div class="settings-row-label">Two-Factor Auth</div><div class="settings-row-sub">Extra login security</div></div>
        </div>
        <button class="btn btn-outline btn-sm" onclick="showToast('2FA coming soon!','info')">Enable</button>
      </div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">📱</span>
          <div><div class="settings-row-label">Active Sessions</div><div class="settings-row-sub" id="sessionInfo">Loading…</div></div>
        </div>
      </div>

      <div class="settings-section-title" style="color:#ef4444;">DANGER ZONE</div>

      <div class="settings-row">
        <div class="settings-row-left">
          <span class="settings-icon">🗑️</span>
          <div><div class="settings-row-label" style="color:#ef4444;">Delete Account</div><div class="settings-row-sub">Permanently remove your account</div></div>
        </div>
        <button class="btn btn-danger btn-sm" id="deleteAccountBtn">Delete</button>
      </div>

    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" id="cancelSettingsBtn">Cancel</button>
      <button class="btn btn-primary" id="saveSettingsBtn">💾 Save Changes</button>
    </div>
  </div>
</div>`;

document.body.insertAdjacentHTML('beforeend', MODAL_HTML);

// ── State ──────────────────────────────────────────────────────
let _savedSettings = {};

// ── Open / Close ───────────────────────────────────────────────
window.openSettings = async function () {
    document.getElementById('settingsModal').style.display = 'block';
    document.body.style.overflow = 'hidden';
    await loadSettings();
};

window.closeSettings = function () {
    document.getElementById('settingsModal').style.display = 'none';
    document.body.style.overflow = '';
};

async function loadSettings() {
    const uid = sessionStorage.getItem('uid');
    let settings = {};
    if (uid) {
        try {
            const snap = await getDoc(doc(db, 'users', uid));
            settings = snap.data()?.settings || {};
        } catch { }
    }
    // Fallback to localStorage
    if (localStorage.getItem('darkMode') === 'true') settings.darkMode = true;
    _savedSettings = { ...settings };

    // Populate UI
    const dm = document.getElementById('settingDarkMode');
    const pn = document.getElementById('settingPushNotif');
    const ea = document.getElementById('settingEmailAlerts');
    const lg = document.getElementById('settingLang');
    const tz = document.getElementById('settingTz');
    if (dm) dm.checked = !!settings.darkMode;
    if (pn) pn.checked = !!settings.pushNotifications;
    if (ea) ea.checked = !!settings.emailAlerts;
    if (lg) lg.value = settings.language || 'en';
    if (tz) tz.value = settings.timezone || 'Asia/Kolkata';

    const si = document.getElementById('sessionInfo');
    if (si) si.textContent = `${navigator.userAgent.includes('Chrome') ? 'Chrome' : 'Browser'} — ${navigator.platform}`;
}

// ── Dark mode instant toggle ───────────────────────────────────
document.getElementById('settingDarkMode')?.addEventListener('change', function () {
    document.documentElement.classList.toggle('dark', this.checked);
    localStorage.setItem('darkMode', this.checked);
});

// ── Save settings to Firestore ─────────────────────────────────
document.getElementById('saveSettingsBtn')?.addEventListener('click', async () => {
    const uid = sessionStorage.getItem('uid');
    const settings = {
        darkMode: document.getElementById('settingDarkMode')?.checked || false,
        pushNotifications: document.getElementById('settingPushNotif')?.checked || false,
        emailAlerts: document.getElementById('settingEmailAlerts')?.checked || false,
        language: document.getElementById('settingLang')?.value || 'en',
        timezone: document.getElementById('settingTz')?.value || 'Asia/Kolkata',
    };

    // Apply dark mode
    document.documentElement.classList.toggle('dark', settings.darkMode);
    localStorage.setItem('darkMode', settings.darkMode);

    if (uid) {
        try {
            await updateDoc(doc(db, 'users', uid), { settings });
            showToast('✅ Settings saved!', 'success');
            _savedSettings = settings;
            window.closeSettings();
        } catch (e) {
            showToast('❌ Save failed: ' + e.message, 'error');
        }
    } else {
        showToast('⚠️ Not logged in — settings saved locally only', 'warning');
        window.closeSettings();
    }
});

// ── Cancel — revert to saved state ────────────────────────────
document.getElementById('cancelSettingsBtn')?.addEventListener('click', () => {
    document.documentElement.classList.toggle('dark', !!_savedSettings.darkMode);
    window.closeSettings();
});

// ── Close on backdrop click ────────────────────────────────────
document.getElementById('settingsBackdrop')?.addEventListener('click', window.closeSettings);
document.getElementById('closeSettingsBtn')?.addEventListener('click', window.closeSettings);

// ── Password reset ─────────────────────────────────────────────
document.getElementById('resetPasswordBtn')?.addEventListener('click', async () => {
    const email = auth.currentUser?.email;
    if (!email) { showToast('⚠️ Not logged in', 'error'); return; }
    try {
        await sendPasswordResetEmail(auth, email);
        showToast(`📧 Reset email sent to ${email}`, 'success');
    } catch (e) { showToast('❌ ' + e.message, 'error'); }
});

// ── Delete account ─────────────────────────────────────────────
document.getElementById('deleteAccountBtn')?.addEventListener('click', () => {
    if (confirm('⚠️ This will permanently delete your account. Are you sure?')) {
        auth.currentUser?.delete()
            .then(() => { showToast('Account deleted', 'success'); location.href = 'index.html'; })
            .catch(e => showToast('❌ Re-login required: ' + e.message, 'error'));
    }
});

// ── Apply dark mode on page load (localStorage fallback) ───────
(function applyDarkOnLoad() {
    if (localStorage.getItem('darkMode') === 'true') {
        document.documentElement.classList.add('dark');
    }
})();
