// ================================================================
// HENU WORKFLOW — APP.JS  (Global utilities, non-module)
// Runs on every page via <script src="assets/js/app.js"></script>
// ================================================================

// ── Toast notifications ──────────────────────────────────────────
window.showToast = function (msg, type = 'info') {
  const colors = { success: '#22c55e', error: '#ef4444', warning: '#f59e0b', info: '#3b82f6' };
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const t = document.createElement('div');
  t.className = 'toast-msg';
  t.style.cssText = `
    position:fixed;bottom:90px;right:24px;z-index:99999;
    padding:14px 20px;border-radius:14px;
    font-family:Poppins,sans-serif;font-size:13px;font-weight:600;
    color:#fff;background:${colors[type] || colors.info};
    box-shadow:0 8px 32px rgba(0,0,0,.22);
    display:flex;align-items:center;gap:10px;
    animation:toastIn .3s cubic-bezier(.34,1.56,.64,1);
    max-width:320px;
  `;
  t.innerHTML = `<span>${icons[type] || ''}</span><span>${msg}</span>`;
  document.body.appendChild(t);
  setTimeout(() => {
    t.style.animation = 'toastOut .25s ease forwards';
    setTimeout(() => t.remove(), 250);
  }, 3000);
};

// ── Toast animation style ──
(function addToastCSS() {
  const s = document.createElement('style');
  s.textContent = `
    @keyframes toastIn{from{opacity:0;transform:translateY(12px) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes toastOut{to{opacity:0;transform:translateY(8px)}}
  `;
  document.head.appendChild(s);
})();

// ── Live clock ──────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  const str = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  document.querySelectorAll('.live-clock').forEach(el => el.textContent = str);
}
updateClock(); setInterval(updateClock, 1000);

// ── Date in page header ─────────────────────────────────────────
(function setDate() {
  const el = document.querySelector('.page-date');
  if (!el) return;
  el.textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
})();

// ── Sidebar hamburger ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('hamburgerBtn');
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebarOverlay');
  if (btn && sb) {
    btn.addEventListener('click', () => {
      sb.classList.toggle('mobile-open');
      if (ov) ov.classList.toggle('active');
    });
  }
  if (ov) {
    ov.addEventListener('click', () => {
      if (sb) sb.classList.remove('mobile-open');
      ov.classList.remove('active');
    });
  }

  // ── Bell notification dropdown ──────────────────────────────
  const bell = document.querySelector('.bell-btn');
  if (bell) {
    let bPanel = null;
    bell.addEventListener('click', (e) => {
      e.stopPropagation();
      if (bPanel) { bPanel.remove(); bPanel = null; return; }
      bPanel = document.createElement('div');
      bPanel.className = 'notif-panel';
      bPanel.innerHTML = `
        <div style="font-weight:700;font-size:14px;margin-bottom:12px;">🔔 Notifications</div>
        <div class="notif-item"><span class="notif-dot"></span><div><div style="font-size:13px;font-weight:600;">Leave request pending review</div><div style="font-size:11px;color:#94a3b8;">2 hours ago</div></div></div>
        <div class="notif-item"><span class="notif-dot"></span><div><div style="font-size:13px;font-weight:600;">Daily report reminder</div><div style="font-size:11px;color:#94a3b8;">4 hours ago</div></div></div>
        <div class="notif-item read"><span></span><div><div style="font-size:13px;">Task completed by team</div><div style="font-size:11px;color:#94a3b8;">Yesterday</div></div></div>
        <div style="text-align:center;margin-top:12px;"><button onclick="showToast('All marked as read','success')" style="background:none;border:1.5px solid #e2e8f0;border-radius:8px;padding:6px 16px;font-family:Poppins,sans-serif;font-size:12px;cursor:pointer;">Mark all read</button></div>
      `;
      document.body.appendChild(bPanel);
      const r = bell.getBoundingClientRect();
      bPanel.style.cssText = `position:fixed;top:${r.bottom + 6}px;right:${window.innerWidth - r.right}px;z-index:9999;background:#fff;border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,0.15);padding:18px;min-width:280px;`;
      document.addEventListener('click', () => { bPanel?.remove(); bPanel = null; }, { once: true });
    });
  }

  // ── User menu dropdown ──────────────────────────────────────
  const userInfo = document.querySelector('.user-info');
  if (userInfo) {
    let uPanel = null;
    userInfo.style.cursor = 'pointer';
    userInfo.addEventListener('click', (e) => {
      e.stopPropagation();
      if (uPanel) { uPanel.remove(); uPanel = null; return; }
      const role = sessionStorage.getItem('userRole') || 'employee';
      const name = sessionStorage.getItem('userName') || 'User';
      uPanel = document.createElement('div');
      uPanel.innerHTML = `
        <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${name}</div>
        <div style="font-size:11px;color:#94a3b8;text-transform:capitalize;margin-bottom:14px;">${role}</div>
        <hr style="border:none;border-top:1px solid #f1f5f9;margin-bottom:12px;">
        <div class="umenu-item" onclick="showToast('Profile coming soon','info')">👤 My Profile</div>
        <div class="umenu-item settings-trigger">⚙️ Settings</div>
        <hr style="border:none;border-top:1px solid #f1f5f9;margin:12px 0;">
        <div class="umenu-item" style="color:#ef4444;" data-logout>🚪 Log Out</div>
      `;
      uPanel.style.cssText = 'position:fixed;z-index:9999;background:#fff;border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,.15);padding:18px;min-width:200px;';
      document.body.appendChild(uPanel);
      const r = userInfo.getBoundingClientRect();
      uPanel.style.top = `${r.bottom + 6}px`;
      uPanel.style.right = `${window.innerWidth - r.right}px`;

      uPanel.querySelector('[data-logout]')?.addEventListener('click', () => window.logout?.());
      uPanel.querySelector('.settings-trigger')?.addEventListener('click', () => window.openSettings?.());
      document.addEventListener('click', () => { uPanel?.remove(); uPanel = null; }, { once: true });
    });
  }

  // ── Settings trigger (sidebar) ──────────────────────────────
  document.querySelectorAll('.settings-trigger').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); window.openSettings?.(); });
  });

  // ── Progress bars animate on load ──────────────────────────
  setTimeout(() => {
    document.querySelectorAll('[data-width]').forEach(b => { b.style.width = b.dataset.width; });
  }, 400);
});
