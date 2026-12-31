(function () {
  var STYLE_ID = 'zeno-site-users-styles';
  var GOOGLE_CLIENT_ID = '243483287904-92mc8lsj222ftmbobmrlhejokhl7d0d9.apps.googleusercontent.com';

  function getApiBase() {
    try {
      var stored = localStorage.getItem('lumina_backend_url');
      if (
        stored &&
        stored.startsWith('http') &&
        !stored.includes('api.zenogallery.in') &&
        !stored.includes('trycloudflare.com') &&
        !stored.includes('localhost')
      ) {
        return stored.replace(/\/+$/, '');
      }
    } catch (e) {}
    return 'https://zenogallery.in';
  }

  function getAdminHeaders() {
    var h = { 'Content-Type': 'application/json' };
    try {
      var code =
        sessionStorage.getItem('lumina_admin_passcode') ||
        localStorage.getItem('cf_admin_passcode_v1');
      if (code) h['x-admin-passcode'] = code;
    } catch (e) {}
    return h;
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImgUrl(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    if (s.startsWith('/api/images?key=')) return getApiBase() + s;
    if (s.startsWith('https://')) return s;
    return '';
  }

  function normalizeWa(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.length === 10) return '91' + d;
    if (d.length === 11 && d.startsWith('0')) return '91' + d.slice(1);
    return d;
  }

  function normalizeTel(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.length === 10) return '+91' + d;
    if (d.length === 11 && d.startsWith('0')) return '+91' + d.slice(1);
    return String(raw || '').replace(/[^\d+]/g, '');
  }

  function getPermLabels(u) {
    var p = (u && u.permissions) || {};
    var list = [];
    if (p.admin) list.push('Full Admin Panel Access');
    if (p.events) list.push('Events (Create & Upload)');
    if (p.albums) list.push('Master Albums');
    if (p.privateGalleries) list.push('Private Galleries');
    if (p.faceSearch) list.push('Search with Face Indexing');
    return list;
  }

  function buildWhatsAppMessage(u) {
    var name = (u.name || 'there').trim();
    var email = (u.email || '').trim();
    var perms = getPermLabels(u);
    var permText = perms.length ? perms.join(', ') : 'Pending assignment';
    var start = u.accessStartDate || '';
    var end = u.accessEndDate || '';

    if (u.accessState === 'expired') {
      return (
        'Hello ' + name + ',\n' +
        'This is Zeno Gallery Studio. Your account access (' + email + ') expired on ' + (end || 'recently') + '.\n' +
        'Your previous work has been safely moved to Past Events in your panel.\n' +
        'Please reply here if you would like to renew or extend your access.'
      );
    }
    if (u.verificationStatus === 'verified') {
      return (
        'Hello ' + name + ',\n' +
        'This is Zeno Gallery Studio regarding your verified account (' + email + ').\n' +
        'Granted Access: ' + permText + '\n' +
        (start && end ? 'Validity: ' + start + ' to ' + end + '\n' : '') +
        'Open here: ' + (u.permissions && u.permissions.admin && state.adminPanelUrl ? state.adminPanelUrl : 'https://zenogallery.in') + '\n' +
        'Please let us know if you need any help.'
      );
    }
    return (
      'Hello ' + name + ',\n' +
      'This is Zeno Gallery Studio. We received your account verification request (' + email + ').\n' +
      'Please share the access type (Events / Master Albums / Private Galleries / Face Search) and duration you need so we can verify and activate your account.'
    );
  }

  function buildEmailContent(u) {
    var name = (u.name || 'User').trim();
    var email = (u.email || '').trim();
    var perms = getPermLabels(u);
    var permLines = perms.length
      ? perms.map(function (item) { return '  - ' + item; }).join('\n')
      : '  - Standard Verified Account';
    var start = u.accessStartDate || '—';
    var end = u.accessEndDate || '—';
    var isAdmin = Boolean(u.permissions && u.permissions.admin);
    var loginUrl = isAdmin && state.adminPanelUrl ? state.adminPanelUrl : 'https://zenogallery.in';

    if (u.accessState === 'expired') {
      return {
        subject: 'Zeno Gallery — Your Account Access Has Expired (Renewal Info)',
        body:
          'Hello ' + name + ',\n\n' +
          'We are writing to inform you that your Zeno Gallery Studio access for ' + email + ' expired on ' + end + '.\n\n' +
          'Your live items have been removed from the public website and safely archived inside the "Past Events" tab of your dashboard.\n\n' +
          'To renew or extend your access dates, please reply to this email or contact us on WhatsApp.\n\n' +
          'Best regards,\nZeno Gallery Studio\nhttps://zenogallery.in',
      };
    }

    if (u.verificationStatus === 'verified') {
      return {
        subject: isAdmin
          ? 'Zeno Gallery — Your Full Admin Panel Access Is Now Active'
          : 'Zeno Gallery — Your Account Is Verified & Studio Access Is Active',
        body:
          'Hello ' + name + ',\n\n' +
          'Good news! Your Zeno Gallery account (' + email + ') has been verified and activated.\n\n' +
          'Access Validity: ' + start + ' to ' + end + '\n' +
          'Granted Permissions:\n' + permLines + '\n\n' +
          (isAdmin
            ? 'You can now open the full Zeno Admin Panel directly using this Gmail account:\n' + loginUrl + '\n'
            : 'Please visit https://zenogallery.in and click your profile avatar in the top bar to open your Studio Dashboard.\n') +
          '\nNote: After the expiry date (' + end + '), live items are automatically removed from the public website and moved to your Past Events archive.\n\n' +
          'Best regards,\nZeno Gallery Studio\nhttps://zenogallery.in',
      };
    }

    return {
      subject: 'Zeno Gallery — Verification Request Received',
      body:
        'Hello ' + name + ',\n\n' +
        'Thank you for registering on Zeno Gallery (' + email + '). We have received your verification request.\n\n' +
        'Please reply to confirm which studio tools and access dates you need so we can activate your account promptly.\n\n' +
        'Best regards,\nZeno Gallery Studio\nhttps://zenogallery.in',
    };
  }

  function buildMailtoHref(u) {
    var mail = buildEmailContent(u);
    return (
      'mailto:' +
      encodeURIComponent(u.email || '') +
      '?subject=' +
      encodeURIComponent(mail.subject) +
      '&body=' +
      encodeURIComponent(mail.body)
    );
  }

  function initials(name, email) {
    var src = String(name || email || 'U').trim();
    var parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }

  function todayYmd(offsetDays) {
    var d = new Date(Date.now() + (offsetDays || 0) * 86400000);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  // ------------------------------------------------------------------
  // 1. Auto-handle #sso=<token> handoff from main website (zenogallery.in)
  // ------------------------------------------------------------------
  (function handleSsoHashOnBoot() {
    try {
      var hash = window.location.hash || '';
      if (!hash.startsWith('#sso=')) return;
      var ssoToken = decodeURIComponent(hash.slice(5).trim());
      if (!ssoToken) return;

      // Strip token immediately from URL bar & browser history
      window.history.replaceState(null, '', window.location.pathname + window.location.search);

      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,sans-serif;gap:12px;color:#0f172a;';
      overlay.innerHTML = '<div style="width:36px;height:36px;border:3px solid #cbd5e1;border-top-color:#2563eb;border-radius:50%;animation:zsuSpin .7s linear infinite"></div><p style="font-size:14px;font-weight:700;margin:0">Signing into Admin Panel...</p><style>@keyframes zsuSpin{to{transform:rotate(360deg)}}</style>';
      document.addEventListener('DOMContentLoaded', function () {
        document.body.appendChild(overlay);
      });
      if (document.body) document.body.appendChild(overlay);

      fetch(getApiBase() + '/api/admin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssoToken: ssoToken }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d || !res.d.adminToken) {
            throw new Error((res.d && res.d.error) || 'Admin login link expired.');
          }
          // Store 24h delegated admin JWT in sessionStorage (never in localStorage cf_admin_passcode_v1)
          sessionStorage.setItem('lumina_admin_passcode', res.d.adminToken);
          sessionStorage.setItem('lumina_admin_session', 'true');
          window.location.reload();
        })
        .catch(function (err) {
          overlay.innerHTML = '<div style="max-width:340px;padding:24px;border-radius:20px;background:#fff;border:1px solid #fecdd3;text-align:center;box-shadow:0 12px 32px rgba(15,23,42,.1)"><h3 style="margin:0 0 8px;color:#be123c;font-size:16px;font-weight:800">Admin Access Denied</h3><p style="margin:0 0 16px;color:#475569;font-size:13px">' + esc(err.message || 'Could not authorize.') + '</p><button onclick="this.closest(\'div\').parentNode.remove()" style="background:#0f172a;color:#fff;border:none;padding:9px 18px;border-radius:10px;font-size:12px;font-weight:700;cursor:pointer">Continue to Login</button></div>';
        });
    } catch (e) {}
  })();

  // ------------------------------------------------------------------
  // 2. Direct Google Sign-In button inside zenoadmin Login Screen
  // ------------------------------------------------------------------
  var gsiLoaded = false;
  var gsiPromise = null;
  function loadGsi() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (gsiPromise) return gsiPromise;
    gsiPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { gsiPromise = null; reject(new Error('Could not load Google Sign-In.')); };
      document.head.appendChild(s);
    });
    return gsiPromise;
  }

  window.__zenoAdminGoogleLoginMount = function (el) {
    if (!el || el.dataset.gMounted === '1') return;
    el.dataset.gMounted = '1';
    el.innerHTML =
      '<div style="margin-top:16px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;">' +
      '<p style="font-size:11px;font-weight:700;color:#64748b;margin:0 0 10px;text-transform:uppercase;letter-spacing:.05em">Or Sign In With Authorized Admin Gmail</p>' +
      '<div data-g-btn style="display:flex;justify-content:center;min-height:42px"></div>' +
      '<p data-g-msg style="font-size:11px;font-weight:600;color:#be123c;margin:8px 0 0;min-height:14px"></p>' +
      '</div>';

    var btnWrap = el.querySelector('[data-g-btn]');
    var msgEl = el.querySelector('[data-g-msg]');

    loadGsi()
      .then(function () {
        if (!window.google || !window.google.accounts || !window.google.accounts.id) return;
        if (!gsiLoaded) {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: function (resp) {
              if (!resp || !resp.credential) return;
              msgEl.style.color = '#2563eb';
              msgEl.textContent = 'Verifying Admin Gmail access...';
              fetch(getApiBase() + '/api/admin/google-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ credential: resp.credential }),
              })
                .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
                .then(function (res) {
                  if (!res.ok || !res.d || !res.d.adminToken) {
                    throw new Error((res.d && res.d.error) || 'Access denied.');
                  }
                  sessionStorage.setItem('lumina_admin_passcode', res.d.adminToken);
                  sessionStorage.setItem('lumina_admin_session', 'true');
                  window.location.reload();
                })
                .catch(function (err) {
                  msgEl.style.color = '#be123c';
                  msgEl.textContent = err.message || 'This Gmail does not have Admin access.';
                });
            },
          });
          gsiLoaded = true;
        }
        window.google.accounts.id.renderButton(btnWrap, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'signin_with',
          width: 280,
        });
      })
      .catch(function () {
        msgEl.textContent = 'Could not load Google Sign-In.';
      });
  };

  // ------------------------------------------------------------------
  // 3. Website User Access & Expiry Management Panel
  // ------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.zsu-wrap { display: flex; flex-direction: column; gap: 18px; font-family: "Plus Jakarta Sans", system-ui, sans-serif; color: #0f172a; }',
      '.zsu-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }',
      '.zsu-title { font-size: 20px; font-weight: 800; margin: 0; color: #0f172a; letter-spacing: -0.02em; }',
      '.zsu-sub { font-size: 12px; color: #64748b; margin: 4px 0 0; max-width: 680px; line-height: 1.5; }',
      '.zsu-btn { border: 1px solid #e2e8f0; background: #fff; color: #0f172a; padding: 8px 14px; border-radius: 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all .16s ease; }',
      '.zsu-btn:hover { border-color: #0ea5e9; color: #0284c7; transform: translateY(-1px); }',
      '.zsu-btn:disabled { opacity: .55; cursor: not-allowed; transform: none; }',
      '.zsu-btn-primary { background: linear-gradient(135deg, #0284c7, #2563eb); color: #fff; border-color: transparent; box-shadow: 0 4px 12px rgba(37,99,235,.22); }',
      '.zsu-btn-primary:hover { color: #fff; filter: brightness(1.06); }',
      '.zsu-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }',
      '.zsu-btn-purge { background: #fef3c7; color: #92400e; border-color: #fde68a; }',
      '.zsu-config-bar { background: rgba(255,255,255,0.92); border: 1px solid #dbeafe; border-radius: 18px; padding: 14px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }',
      '.zsu-config-bar label { font-size: 11px; font-weight: 800; color: #1e3a8a; }',
      '.zsu-config-bar input { flex: 1 1 260px; padding: 8px 12px; border-radius: 10px; border: 1px solid #cbd5e1; font-size: 12px; font-weight: 500; }',
      '.zsu-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }',
      '.zsu-stat { background: rgba(255,255,255,0.9); border: 1px solid #e2e8f0; border-radius: 18px; padding: 14px 16px; box-shadow: 0 4px 12px rgba(15,23,42,.04); }',
      '.zsu-stat-label { font-size: 11px; color: #64748b; font-weight: 600; margin: 0; }',
      '.zsu-stat-val { font-size: 22px; font-weight: 800; color: #0f172a; margin: 4px 0 0; }',
      '.zsu-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }',
      '.zsu-search { flex: 1 1 240px; max-width: 360px; padding: 9px 14px; border-radius: 12px; border: 1px solid #cbd5e1; background: #fff; font-size: 12px; outline: none; }',
      '.zsu-search:focus { border-color: #0284c7; box-shadow: 0 0 0 3px rgba(2,132,199,.12); }',
      '.zsu-filters { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.zsu-pill { padding: 6px 12px; border-radius: 999px; border: 1px solid #e2e8f0; background: #fff; color: #475569; font-size: 11px; font-weight: 700; cursor: pointer; }',
      '.zsu-pill.active { background: #0284c7; color: #fff; border-color: #0284c7; }',
      '.zsu-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); gap: 16px; }',
      '.zsu-card { background: rgba(255,255,255,0.95); border: 1px solid #e2e8f0; border-radius: 22px; padding: 18px; display: flex; flex-direction: column; gap: 13px; box-shadow: 0 6px 20px rgba(15,23,42,.05); }',
      '.zsu-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }',
      '.zsu-user-info { display: flex; align-items: center; gap: 11px; min-width: 0; }',
      '.zsu-avatar { width: 46px; height: 46px; border-radius: 50%; object-fit: cover; border: 2px solid #e2e8f0; flex-shrink: 0; background: #e2e8f0; }',
      '.zsu-avatar-fallback { width: 46px; height: 46px; border-radius: 50%; background: linear-gradient(135deg,#2563eb,#7c3aed); color: #fff; font-weight: 800; font-size: 15px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }',
      '.zsu-name { font-size: 14px; font-weight: 800; color: #0f172a; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-email { font-size: 11px; color: #475569; margin: 2px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-phone-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11px; color: #334155; font-weight: 600; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 10px; }',
      '.zsu-phone-link { text-decoration: none; font-weight: 700; padding: 3px 8px; border-radius: 8px; font-size: 10px; }',
      '.zsu-call { background: #eff6ff; color: #1d4ed8; }',
      '.zsu-wa { background: #ecfdf5; color: #047857; }',
      '.zsu-mail { background: #eef2ff; color: #4338ca; }',
      '.zsu-badge { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 4px 9px; border-radius: 999px; flex-shrink: 0; }',
      '.zsu-badge-verified { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }',
      '.zsu-badge-expired { background: #ffe4e6; color: #be123c; border: 1px solid #fda4af; }',
      '.zsu-badge-upcoming { background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; }',
      '.zsu-badge-pending { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }',
      '.zsu-badge-admin { background: #0f172a; color: #fff; border: 1px solid #0f172a; }',
      '.zsu-counts { display: flex; flex-wrap: wrap; gap: 6px; font-size: 10px; font-weight: 700; color: #475569; }',
      '.zsu-count-chip { background: #f1f5f9; padding: 3px 8px; border-radius: 8px; }',
      '.zsu-count-past { background: #fef3c7; color: #92400e; }',
      '.zsu-dates-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }',
      '.zsu-dates-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }',
      '.zsu-date-field label { display: block; font-size: 10px; font-weight: 700; color: #475569; margin-bottom: 3px; text-transform: uppercase; }',
      '.zsu-date-field input { width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 9px; border: 1px solid #cbd5e1; background: #fff; font-size: 11px; font-weight: 600; color: #0f172a; }',
      '.zsu-perms-title { font-size: 10px; font-weight: 800; color: #334155; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .04em; }',
      '.zsu-perms { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }',
      '.zsu-perm { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 12px; border: 1px solid #e2e8f0; background: #f8fafc; cursor: pointer; font-size: 11px; font-weight: 700; color: #1e293b; user-select: none; }',
      '.zsu-perm.on { background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }',
      '.zsu-perm.face.on { background: #f5f3ff; border-color: #c4b5fd; color: #5b21b6; }',
      '.zsu-perm.admin { grid-column: 1 / -1; background: #f8fafc; border-color: #cbd5e1; }',
      '.zsu-perm.admin.on { background: #0f172a; border-color: #0f172a; color: #fff; }',
      '.zsu-perm.admin.on small { color: #cbd5e1; }',
      '.zsu-perm input { margin: 2px 0 0; accent-color: #2563eb; cursor: pointer; }',
      '.zsu-perm.face input { accent-color: #7c3aed; }',
      '.zsu-perm.admin input { accent-color: #38bdf8; }',
      '.zsu-perm small { display: block; font-size: 10px; font-weight: 500; color: #64748b; margin-top: 2px; line-height: 1.25; }',
      '.zsu-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid #f1f5f9; }',
      '.zsu-actions .zsu-btn-primary { flex: 1 1 auto; justify-content: center; }',
      '.zsu-empty { background: rgba(255,255,255,.9); border: 1px solid #e2e8f0; border-radius: 24px; padding: 48px 20px; text-align: center; }',
      '.zsu-alert { padding: 12px 14px; border-radius: 14px; font-size: 12px; font-weight: 600; }',
      '.zsu-alert-err { background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; }',
      '.zsu-alert-ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; }',
      '@media (max-width: 520px) { .zsu-perms, .zsu-dates-grid, .zsu-grid { grid-template-columns: 1fr; } }',
    ].join('\n');
    document.head.appendChild(style);
  }

  function updateNavBadge(count) {
    var badge = document.getElementById('zsu-nav-badge');
    if (badge) badge.textContent = String(count);
  }

  var state = {
    users: [],
    adminPanelUrl: '',
    loading: false,
    error: '',
    notice: '',
    lastVerifiedUser: null,
    search: '',
    filter: 'all',
    drafts: {},
    savingId: null,
    savingUrl: false,
    root: null,
  };

  function getDraft(user) {
    if (!state.drafts[user.id]) {
      var p = user.permissions || {};
      var isNewVerify = user.verificationStatus !== 'verified';
      state.drafts[user.id] = {
        events: Boolean(p.events),
        albums: Boolean(p.albums),
        privateGalleries: Boolean(p.privateGalleries),
        faceSearch: Boolean(p.faceSearch),
        admin: Boolean(p.admin),
        accessStartDate: user.accessStartDate || (isNewVerify ? todayYmd(0) : ''),
        accessEndDate: user.accessEndDate || (isNewVerify ? todayYmd(30) : ''),
      };
    }
    return state.drafts[user.id];
  }

  async function fetchUsers() {
    state.loading = true;
    state.error = '';
    render();
    try {
      var res = await fetch(getApiBase() + '/api/admin/site-users?_t=' + Date.now(), {
        method: 'GET',
        headers: getAdminHeaders(),
        cache: 'no-store',
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        throw new Error(data.error || 'Could not load website users (HTTP ' + res.status + ')');
      }
      state.users = Array.isArray(data.users) ? data.users : [];
      state.adminPanelUrl = data.adminPanelUrl || window.location.origin;
      state.drafts = {};
      state.users.forEach(function (u) { getDraft(u); });
      updateNavBadge(state.users.length);
    } catch (err) {
      state.error = err.message || 'Failed to load website accounts.';
    } finally {
      state.loading = false;
      render();
    }
  }

  async function saveAdminPanelUrl(nextUrl) {
    state.savingUrl = true;
    state.error = '';
    state.notice = '';
    render();
    try {
      var res = await fetch(getApiBase() + '/api/admin/panel-config', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ adminPanelUrl: nextUrl.trim() }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Could not save Admin Panel URL.');
      state.adminPanelUrl = data.adminPanelUrl || '';
      state.notice = 'Admin Panel URL saved! Admin-access Gmails will redirect here automatically.';
    } catch (err) {
      state.error = err.message || 'Failed to save URL.';
    } finally {
      state.savingUrl = false;
      render();
    }
  }

  async function saveUserAccess(userId) {
    var user = state.users.find(function (u) { return u.id === userId; });
    if (!user) return;
    var draft = getDraft(user);

    if (!draft.accessStartDate || !draft.accessEndDate) {
      state.error = 'Please select both Start Date and Expiry Date before verifying.';
      render();
      return;
    }
    if (draft.accessEndDate < draft.accessStartDate) {
      state.error = 'Expiry Date must be on or after the Start Date.';
      render();
      return;
    }

    state.savingId = userId;
    state.error = '';
    state.notice = '';
    render();
    try {
      var res = await fetch(getApiBase() + '/api/admin/site-users', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          id: userId,
          verificationStatus: 'verified',
          accessStartDate: draft.accessStartDate,
          accessEndDate: draft.accessEndDate,
          permissions: {
            events: Boolean(draft.events),
            albums: Boolean(draft.albums),
            privateGalleries: Boolean(draft.privateGalleries),
            faceSearch: Boolean(draft.faceSearch),
            admin: Boolean(draft.admin),
          },
        }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Failed to save access.');
      }
      state.users = state.users.map(function (u) {
        return u.id === userId ? data.user : u;
      });
      state.drafts[userId] = Object.assign({}, data.user.permissions, {
        accessStartDate: data.user.accessStartDate || '',
        accessEndDate: data.user.accessEndDate || '',
      });
      state.notice =
        'Verified & saved access for ' +
        data.user.name +
        ' (' +
        data.user.accessStartDate +
        ' to ' +
        data.user.accessEndDate +
        ').';
      state.lastVerifiedUser = data.user;
    } catch (err) {
      state.error = err.message || 'Could not save access.';
    } finally {
      state.savingId = null;
      render();
    }
  }

  async function purgePastArchive(userId, userName) {
    if (!window.confirm('Permanently delete all archived Past Events & R2 photos for "' + userName + '"? This cannot be undone.')) {
      return;
    }
    state.savingId = userId;
    state.error = '';
    state.notice = '';
    render();
    try {
      var res = await fetch(
        getApiBase() + '/api/admin/site-users/past-events?userId=' + encodeURIComponent(userId),
        { method: 'DELETE', headers: getAdminHeaders() }
      );
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Could not purge archive.');
      state.users = state.users.map(function (u) {
        if (u.id !== userId) return u;
        var nextCounts = Object.assign({}, u.counts || {}, { pastEvents: 0 });
        return Object.assign({}, u, { counts: nextCounts });
      });
      state.notice = 'Purged archived Past Events for ' + userName + '.';
    } catch (err) {
      state.error = err.message || 'Purge failed.';
    } finally {
      state.savingId = null;
      render();
    }
  }

  async function deleteUser(userId, userName) {
    if (!window.confirm('Remove account "' + userName + '" from website users?')) return;
    state.savingId = userId;
    state.error = '';
    state.notice = '';
    render();
    try {
      var res = await fetch(
        getApiBase() + '/api/admin/site-users?id=' + encodeURIComponent(userId),
        { method: 'DELETE', headers: getAdminHeaders() }
      );
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Failed to delete user.');
      state.users = state.users.filter(function (u) { return u.id !== userId; });
      delete state.drafts[userId];
      updateNavBadge(state.users.length);
      state.notice = 'Removed ' + userName + '.';
    } catch (err) {
      state.error = err.message || 'Could not delete account.';
    } finally {
      state.savingId = null;
      render();
    }
  }

  function render() {
    var root = state.root;
    if (!root || !document.body.contains(root)) return;

    var total = state.users.length;
    var pending = state.users.filter(function (u) {
      return u.verificationStatus !== 'verified';
    }).length;
    var activeCnt = state.users.filter(function (u) {
      return u.verificationStatus === 'verified' && u.accessState !== 'expired';
    }).length;
    var expiredCnt = state.users.filter(function (u) {
      return u.accessState === 'expired';
    }).length;
    var adminCnt = state.users.filter(function (u) {
      return u.permissions && u.permissions.admin;
    }).length;

    var q = state.search.trim().toLowerCase();
    var filtered = state.users.filter(function (u) {
      if (state.filter === 'pending' && u.verificationStatus === 'verified') return false;
      if (state.filter === 'active' && (u.verificationStatus !== 'verified' || u.accessState === 'expired')) return false;
      if (state.filter === 'expired' && u.accessState !== 'expired') return false;
      if (state.filter === 'admins' && !(u.permissions && u.permissions.admin)) return false;
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q)
      );
    });

    var html = [];
    html.push('<div class="zsu-wrap">');
    html.push('<div class="zsu-top">');
    html.push('<div>');
    html.push('<h2 class="zsu-title">User Accounts &amp; Access (' + total + ')</h2>');
    html.push('<p class="zsu-sub">Select validity dates when verifying users. After expiry, live website &amp; database items are automatically deleted and moved to the user’s Past Events tab. Grant Full Admin Access to open this Admin Panel directly on that Gmail.</p>');
    html.push('</div>');
    html.push('<button type="button" class="zsu-btn" data-zsu-refresh="1">↻ Refresh</button>');
    html.push('</div>');

    // Admin Panel URL setting for Gmail Admin SSO redirect
    html.push('<div class="zsu-config-bar">');
    html.push('<label for="zsu-admin-url">Admin Panel URL (for Full Admin Gmail redirect):</label>');
    html.push('<input id="zsu-admin-url" type="url" data-zsu-admin-url="1" value="' + esc(state.adminPanelUrl) + '" placeholder="https://admin.zenogallery.in" />');
    html.push('<button type="button" class="zsu-btn zsu-btn-primary" data-zsu-save-url="1" ' + (state.savingUrl ? 'disabled' : '') + '>' + (state.savingUrl ? 'Saving...' : 'Save Admin URL') + '</button>');
    html.push('</div>');

    html.push('<div class="zsu-stats">');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Total Accounts</p><p class="zsu-stat-val">' + total + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Needs Verification</p><p class="zsu-stat-val" style="color:#b45309">' + pending + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Active Access</p><p class="zsu-stat-val" style="color:#047857">' + activeCnt + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Expired</p><p class="zsu-stat-val" style="color:#be123c">' + expiredCnt + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Admin Gmails</p><p class="zsu-stat-val" style="color:#0f172a">' + adminCnt + '</p></div>');
    html.push('</div>');

    if (state.error) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.error) + '</div>');
    if (state.notice) {
      html.push('<div class="zsu-alert zsu-alert-ok" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">');
      html.push('<span>' + esc(state.notice) + '</span>');
      if (state.lastVerifiedUser) {
        html.push('<span style="display:inline-flex;flex-wrap:wrap;gap:6px;">');
        html.push(
          '<a class="zsu-btn" style="background:#4338ca;color:#fff;border-color:#4338ca;text-decoration:none;padding:6px 12px;" href="' +
            esc(buildMailtoHref(state.lastVerifiedUser)) +
            '">✉ Send Verification Email</a>'
        );
        html.push(
          '<a class="zsu-btn" style="background:#059669;color:#fff;border-color:#059669;text-decoration:none;padding:6px 12px;" target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
            esc(normalizeWa(state.lastVerifiedUser.phone || '')) +
            '?text=' +
            encodeURIComponent(buildWhatsAppMessage(state.lastVerifiedUser)) +
            '">WhatsApp User</a>'
        );
        html.push('</span>');
      }
      html.push('</div>');
    }

    html.push('<div class="zsu-controls">');
    html.push('<input type="search" class="zsu-search" data-zsu-search="1" placeholder="Search by name, email, or phone..." value="' + esc(state.search) + '" />');
    html.push('<div class="zsu-filters">');
    [
      ['all', 'All (' + total + ')'],
      ['pending', 'Unverified (' + pending + ')'],
      ['active', 'Active (' + activeCnt + ')'],
      ['expired', 'Expired (' + expiredCnt + ')'],
      ['admins', 'Admins (' + adminCnt + ')'],
    ].forEach(function (pair) {
      html.push(
        '<button type="button" class="zsu-pill ' +
          (state.filter === pair[0] ? 'active' : '') +
          '" data-zsu-filter="' + pair[0] + '">' + esc(pair[1]) + '</button>'
      );
    });
    html.push('</div></div>');

    if (state.loading) {
      html.push('<div class="zsu-empty"><p style="font-size:13px;font-weight:700;color:#475569;">Loading website accounts...</p></div>');
    } else if (filtered.length === 0) {
      html.push(
        '<div class="zsu-empty"><h3 style="margin:0 0 6px;font-size:16px;font-weight:800;">' +
          (total === 0 ? 'No Website Signups Yet' : 'No Matching Users') +
          '</h3><p style="margin:0;font-size:12px;color:#64748b;">' +
          (total === 0
            ? 'When users sign up with Google on zenogallery.in, they appear here for date-bound verification and permissions.'
            : 'Try clearing your search or switching the filter.') +
          '</p></div>'
      );
    } else {
      html.push('<div class="zsu-grid">');
      filtered.forEach(function (u) {
        var d = getDraft(u);
        var isVerified = u.verificationStatus === 'verified';
        var isExpired = u.accessState === 'expired';
        var isUpcoming = u.accessState === 'upcoming';
        var isSaving = state.savingId === u.id;
        var avatar = safeImgUrl(u.avatarUrl);
        var counts = u.counts || { events: 0, albums: 0, privateGalleries: 0, pastEvents: 0 };

        var badgeCls = 'zsu-badge-pending';
        var badgeTxt = 'Pending';
        if (isVerified && u.permissions && u.permissions.admin && !isExpired) {
          badgeCls = 'zsu-badge-admin';
          badgeTxt = 'Admin Gmail';
        } else if (isExpired) {
          badgeCls = 'zsu-badge-expired';
          badgeTxt = 'Expired';
        } else if (isUpcoming) {
          badgeCls = 'zsu-badge-upcoming';
          badgeTxt = 'Upcoming';
        } else if (isVerified) {
          badgeCls = 'zsu-badge-verified';
          badgeTxt =
            typeof u.daysRemaining === 'number'
              ? 'Active · ' + u.daysRemaining + 'd left'
              : 'Verified';
        }

        html.push('<div class="zsu-card">');
        html.push('<div class="zsu-card-head">');
        html.push('<div class="zsu-user-info">');
        if (avatar) {
          html.push('<img class="zsu-avatar" src="' + esc(avatar) + '" alt="' + esc(u.name) + '" referrerpolicy="no-referrer" />');
        } else {
          html.push('<div class="zsu-avatar-fallback">' + esc(initials(u.name, u.email)) + '</div>');
        }
        html.push('<div style="min-width:0">');
        html.push('<h4 class="zsu-name">' + esc(u.name || 'Unnamed User') + '</h4>');
        html.push('<p class="zsu-email">' + esc(u.email) + '</p>');
        html.push('</div></div>');
        html.push('<span class="zsu-badge ' + badgeCls + '">' + esc(badgeTxt) + '</span>');
        html.push('</div>');

        if (u.phone || u.email) {
          html.push('<div class="zsu-phone-row">');
          if (u.phone) {
            html.push('<span>📞 ' + esc(u.phone) + '</span>');
            html.push('<a class="zsu-phone-link zsu-call" href="tel:' + esc(normalizeTel(u.phone)) + '">Call</a>');
            html.push(
              '<a class="zsu-phone-link zsu-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
                esc(normalizeWa(u.phone)) +
                '?text=' +
                encodeURIComponent(buildWhatsAppMessage(u)) +
                '">WhatsApp</a>'
            );
          }
          if (u.email) {
            html.push(
              '<a class="zsu-phone-link zsu-mail" href="' +
                esc(buildMailtoHref(u)) +
                '">✉ Mail</a>'
            );
            html.push(
              '<button type="button" class="zsu-phone-link" style="background:#f1f5f9;color:#334155;border:none;cursor:pointer;" data-zsu-copymail="' +
                esc(u.id) +
                '">Copy Mail</button>'
            );
          }
          html.push('</div>');
        }

        html.push('<div class="zsu-counts">');
        html.push('<span class="zsu-count-chip">Events: ' + counts.events + '</span>');
        html.push('<span class="zsu-count-chip">Albums: ' + counts.albums + '</span>');
        html.push('<span class="zsu-count-chip">Galleries: ' + counts.privateGalleries + '</span>');
        if (counts.pastEvents > 0) {
          html.push('<span class="zsu-count-chip zsu-count-past">Past Events: ' + counts.pastEvents + '</span>');
        }
        html.push('</div>');

        // Date Range Picker (From Date -> Expiry Date)
        html.push('<div class="zsu-dates-box">');
        html.push('<div class="zsu-dates-grid">');
        html.push(
          '<div class="zsu-date-field"><label>Access From Date</label>' +
            '<input type="date" data-zsu-date="' + esc(u.id) + ':accessStartDate" value="' + esc(d.accessStartDate) + '" /></div>'
        );
        html.push(
          '<div class="zsu-date-field"><label>Expiry Date</label>' +
            '<input type="date" data-zsu-date="' + esc(u.id) + ':accessEndDate" value="' + esc(d.accessEndDate) + '" /></div>'
        );
        html.push('</div></div>');

        // Permission Checkboxes
        html.push('<div>');
        html.push('<p class="zsu-perms-title">Permissions (Multiple Allowed)</p>');
        html.push('<div class="zsu-perms">');

        [
          ['events', 'Events', 'Create events & fast upload', ''],
          ['albums', 'Master Albums', 'Group & share albums', ''],
          ['privateGalleries', 'Private Galleries', 'Share links & upload', ''],
          ['faceSearch', 'Search with Face', 'Index faces on upload', 'face'],
          ['admin', 'Full Admin Access', 'Opens this full Admin Panel directly on this Gmail instead of User Dashboard', 'admin'],
        ].forEach(function (perm) {
          var key = perm[0];
          var checked = Boolean(d[key]);
          html.push(
            '<label class="zsu-perm ' +
              (perm[3] ? perm[3] + ' ' : '') +
              (checked ? 'on' : '') +
              '">' +
              '<input type="checkbox" data-zsu-perm="' + esc(u.id) + ':' + key + '" ' + (checked ? 'checked' : '') + ' />' +
              '<span>' + esc(perm[1]) + '<small>' + esc(perm[2]) + '</small></span>' +
              '</label>'
          );
        });

        html.push('</div></div>');

        // Actions (NO Set Pending button!)
        html.push('<div class="zsu-actions">');
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-primary" data-zsu-save="' + esc(u.id) + '" ' + (isSaving ? 'disabled' : '') + '>' +
            (isSaving ? 'Saving...' : isVerified ? 'Save Dates & Access' : 'Verify & Save Access') +
            '</button>'
        );
        if (counts.pastEvents > 0) {
          html.push(
            '<button type="button" class="zsu-btn zsu-btn-purge" data-zsu-purge="' + esc(u.id) + '" data-zsu-name="' + esc(u.name || u.email) + '" ' + (isSaving ? 'disabled' : '') + '>Purge Past</button>'
          );
        }
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-danger" data-zsu-delete="' + esc(u.id) + '" data-zsu-name="' + esc(u.name || u.email) + '" ' + (isSaving ? 'disabled' : '') + '>Delete</button>'
        );
        html.push('</div>');
        html.push('</div>');
      });
      html.push('</div>');
    }

    html.push('</div>');
    root.innerHTML = html.join('');

    var refreshBtn = root.querySelector('[data-zsu-refresh]');
    if (refreshBtn) refreshBtn.addEventListener('click', fetchUsers);

    var saveUrlBtn = root.querySelector('[data-zsu-save-url]');
    if (saveUrlBtn) {
      saveUrlBtn.addEventListener('click', function () {
        var inp = root.querySelector('[data-zsu-admin-url]');
        saveAdminPanelUrl(inp ? inp.value : '');
      });
    }

    var searchInput = root.querySelector('[data-zsu-search]');
    if (searchInput) {
      searchInput.addEventListener('input', function (e) {
        var pos = e.target.selectionStart;
        state.search = e.target.value;
        render();
        var next = root.querySelector('[data-zsu-search]');
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch (err) {}
        }
      });
    }

    root.querySelectorAll('[data-zsu-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filter = btn.getAttribute('data-zsu-filter') || 'all';
        render();
      });
    });

    root.querySelectorAll('[data-zsu-date]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var parts = inp.getAttribute('data-zsu-date').split(':');
        if (!state.drafts[parts[0]]) state.drafts[parts[0]] = {};
        state.drafts[parts[0]][parts[1]] = inp.value;
      });
    });

    root.querySelectorAll('[data-zsu-perm]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var parts = cb.getAttribute('data-zsu-perm').split(':');
        if (!state.drafts[parts[0]]) state.drafts[parts[0]] = {};
        state.drafts[parts[0]][parts[1]] = cb.checked;
        var label = cb.closest('.zsu-perm');
        if (label) label.classList.toggle('on', cb.checked);
      });
    });

    root.querySelectorAll('[data-zsu-save]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveUserAccess(btn.getAttribute('data-zsu-save'));
      });
    });

    root.querySelectorAll('[data-zsu-purge]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        purgePastArchive(btn.getAttribute('data-zsu-purge'), btn.getAttribute('data-zsu-name'));
      });
    });

    root.querySelectorAll('[data-zsu-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        deleteUser(btn.getAttribute('data-zsu-delete'), btn.getAttribute('data-zsu-name'));
      });
    });

    root.querySelectorAll('[data-zsu-copymail]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-zsu-copymail');
        var u = state.users.find(function (x) { return x.id === uid; });
        if (!u) return;
        var mail = buildEmailContent(u);
        var full = 'To: ' + u.email + '\nSubject: ' + mail.subject + '\n\n' + mail.body;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(full).then(function () {
            state.notice = 'Email text copied for ' + u.email + '!';
            render();
          });
        }
      });
    });
  }

  window.__zenoSiteUsersMount = function (el) {
    if (!el) return;
    if (state.root === el && el.dataset.zsuMounted === '1') return;
    injectStyles();
    state.root = el;
    el.dataset.zsuMounted = '1';
    fetchUsers();
  };
})();
