(function () {
  var STYLE_ID = 'zeno-site-users-styles-v7';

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

  function getOrgProfile(u) {
    var o = (u && u.organizerProfile) || {};
    var team = Array.isArray(o.teamMembers) ? o.teamMembers.slice(0, 5) : [];
    return {
      title: String(o.title || '').trim(),
      bio: String(o.bio || '').trim(),
      instagram: String(o.instagram || '').replace(/^@+/, '').trim(),
      aboutLabel: String(o.aboutLabel || '').trim() || 'About Organizer',
      eventAboutLabel: String(o.eventAboutLabel || '').trim() || 'About Event',
      teamMembers: team,
    };
  }

  function getPermLabels(u) {
    var p = (u && u.permissions) || {};
    var list = [];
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

    if (u.verificationStatus === 'verified') {
      return (
        'Hello ' + name + ',\n' +
        'This is Zeno Gallery Studio regarding your verified account (' + email + ').\n' +
        'Granted Access: ' + permText + '\n' +
        'Open your Studio Dashboard here: https://zenogallery.in\n' +
        'Please let us know if you need any help or want to update event validity dates.'
      );
    }
    return (
      'Hello ' + name + ',\n' +
      'This is Zeno Gallery Studio. We received your account verification request (' + email + ').\n' +
      'Please share the access type (Events / Master Albums / Private Galleries / Face Search) you need so we can verify and activate your account.'
    );
  }

  function buildEmailContent(u) {
    var name = (u.name || 'User').trim();
    var email = (u.email || '').trim();
    var perms = getPermLabels(u);
    var permLines = perms.length
      ? perms.map(function (item) { return '  - ' + item; }).join('\n')
      : '  - Standard Verified Account';

    if (u.verificationStatus === 'verified') {
      return {
        subject: 'Zeno Gallery — Your Account Is Verified & Studio Access Is Active',
        body:
          'Hello ' + name + ',\n\n' +
          'Good news! Your Zeno Gallery account (' + email + ') has been verified and activated.\n\n' +
          'Granted Permissions:\n' + permLines + '\n\n' +
          'Please visit https://zenogallery.in and click your profile avatar in the top bar to open your Studio Dashboard.\n\n' +
          'Note: Validity dates are set per event, album, or private gallery. Once an item expires, it is immediately hidden from the live website and share link, while its data stays safely in storage for 7 days (extend validity to restore intact). After 7 days, it is permanently deleted and only the photo count remains in your "Past Events" tab.\n\n' +
          'Best regards,\nZeno Gallery Studio\nhttps://zenogallery.in',
      };
    }

    return {
      subject: 'Zeno Gallery — Verification Request Received',
      body:
        'Hello ' + name + ',\n\n' +
        'Thank you for registering on Zeno Gallery (' + email + '). We have received your verification request.\n\n' +
        'Please reply to confirm which studio tools you need so we can activate your account promptly.\n\n' +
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

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var old = document.getElementById('zeno-site-users-styles');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.zsu-wrap { display: flex; flex-direction: column; gap: 20px; font-family: "Plus Jakarta Sans", system-ui, sans-serif; color: #0f172a; }',
      '.zsu-hero { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #1d4ed8 100%); border-radius: 26px; padding: 24px 26px; color: #fff; box-shadow: 0 20px 44px -18px rgba(15,23,42,.45); position: relative; overflow: hidden; }',
      '.zsu-hero::after { content: ""; position: absolute; right: -60px; top: -60px; width: 240px; height: 240px; border-radius: 50%; background: radial-gradient(circle, rgba(56,189,248,.35) 0%, transparent 70%); pointer-events: none; }',
      '.zsu-hero-top { position: relative; z-index: 1; display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px; }',
      '.zsu-title { font-size: 22px; font-weight: 800; margin: 0; color: #fff; letter-spacing: -0.025em; }',
      '.zsu-sub { font-size: 12.5px; color: rgba(226,232,240,.88); margin: 5px 0 0; max-width: 680px; line-height: 1.5; }',
      '.zsu-stats { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; margin-top: 18px; }',
      '.zsu-stat { background: rgba(255,255,255,0.1); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.16); border-radius: 16px; padding: 12px 14px; }',
      '.zsu-stat-label { font-size: 10.5px; color: rgba(226,232,240,.82); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; margin: 0; }',
      '.zsu-stat-val { font-size: 23px; font-weight: 800; color: #fff; margin: 3px 0 0; letter-spacing: -0.03em; }',
      '.zsu-btn { border: 1px solid #e2e8f0; background: #fff; color: #0f172a; padding: 8px 13px; border-radius: 11px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: all .16s ease; text-decoration: none; }',
      '.zsu-btn:hover { border-color: #6366f1; color: #4338ca; transform: translateY(-1px); }',
      '.zsu-btn:disabled { opacity: .55; cursor: not-allowed; transform: none; }',
      '.zsu-btn-hero { background: rgba(255,255,255,.14); border-color: rgba(255,255,255,.28); color: #fff; }',
      '.zsu-btn-hero:hover { background: rgba(255,255,255,.24); color: #fff; border-color: rgba(255,255,255,.45); }',
      '.zsu-btn-primary { background: linear-gradient(135deg, #4f46e5, #2563eb); color: #fff; border-color: transparent; box-shadow: 0 8px 18px -6px rgba(79,70,229,.55); }',
      '.zsu-btn-primary:hover { color: #fff; filter: brightness(1.06); }',
      '.zsu-btn-indigo { background: #eef2ff; color: #3730a3; border-color: #c7d2fe; font-size: 11.5px; padding: 9px 10px; }',
      '.zsu-btn-indigo:hover { background: #e0e7ff; color: #312e81; border-color: #a5b4fc; }',
      '.zsu-btn-slate { background: #0f172a; color: #fff; border-color: #0f172a; font-size: 11.5px; padding: 9px 10px; }',
      '.zsu-btn-slate:hover { background: #1e293b; color: #fff; border-color: #1e293b; }',
      '.zsu-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }',
      '.zsu-btn-danger:hover { background: #ffe4e6; color: #9f1239; border-color: #fda4af; }',
      '.zsu-btn-purge { background: #fef3c7; color: #92400e; border-color: #fde68a; }',
      '.zsu-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; background: #fff; border: 1px solid #e2e8f0; padding: 12px 14px; border-radius: 18px; box-shadow: 0 2px 10px rgba(15,23,42,.03); }',
      '.zsu-search { flex: 1 1 260px; max-width: 380px; padding: 9px 14px; border-radius: 11px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 12.5px; outline: none; font-weight: 500; }',
      '.zsu-search:focus { border-color: #4f46e5; background: #fff; box-shadow: 0 0 0 3px rgba(79,70,229,.12); }',
      '.zsu-filters { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.zsu-pill { padding: 6px 12px; border-radius: 999px; border: 1px solid #e2e8f0; background: #f8fafc; color: #475569; font-size: 11px; font-weight: 700; cursor: pointer; transition: all .15s ease; }',
      '.zsu-pill:hover { border-color: #cbd5e1; color: #0f172a; }',
      '.zsu-pill.active { background: #0f172a; color: #fff; border-color: #0f172a; }',
      '.zsu-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 18px; }',
      '.zsu-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 24px; padding: 18px; display: flex; flex-direction: column; gap: 13px; box-shadow: 0 8px 24px -12px rgba(15,23,42,.12); transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }',
      '.zsu-card:hover { transform: translateY(-2px); box-shadow: 0 18px 34px -18px rgba(15,23,42,.22); border-color: #cbd5e1; }',
      '.zsu-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }',
      '.zsu-user-info { display: flex; align-items: center; gap: 12px; min-width: 0; }',
      '.zsu-avatar { width: 48px; height: 48px; border-radius: 16px; object-fit: cover; border: 2px solid #e2e8f0; flex-shrink: 0; background: #e2e8f0; }',
      '.zsu-avatar-fallback { width: 48px; height: 48px; border-radius: 16px; background: linear-gradient(135deg,#4f46e5,#0ea5e9); color: #fff; font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }',
      '.zsu-name { font-size: 14.5px; font-weight: 800; color: #0f172a; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-email { font-size: 11px; color: #64748b; margin: 2px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-role { font-size: 10.5px; color: #4338ca; font-weight: 700; margin: 2px 0 0; }',
      '.zsu-phone-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 11px; color: #334155; font-weight: 600; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 13px; padding: 8px 10px; }',
      '.zsu-phone-link { text-decoration: none; font-weight: 700; padding: 3px 8px; border-radius: 8px; font-size: 10px; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; }',
      '.zsu-call { background: #eff6ff; color: #1d4ed8; }',
      '.zsu-wa { background: #ecfdf5; color: #047857; }',
      '.zsu-mail { background: #eef2ff; color: #4338ca; }',
      '.zsu-ig { background: #fdf2f8; color: #be185d; }',
      '.zsu-badge { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 4px 10px; border-radius: 999px; flex-shrink: 0; }',
      '.zsu-badge-verified { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }',
      '.zsu-badge-expired { background: #ffe4e6; color: #be123c; border: 1px solid #fda4af; }',
      '.zsu-badge-upcoming { background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; }',
      '.zsu-badge-pending { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }',
      '.zsu-badge-none { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }',
      '.zsu-counts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }',
      '.zsu-count-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 7px 6px; text-align: center; }',
      '.zsu-count-box strong { display: block; font-size: 14px; font-weight: 800; color: #0f172a; line-height: 1.1; }',
      '.zsu-count-box span { font-size: 9.5px; color: #64748b; font-weight: 700; text-transform: uppercase; }',
      '.zsu-count-box.past { background: #fffbeb; border-color: #fde68a; }',
      '.zsu-count-box.past strong { color: #b45309; }',
      '.zsu-org-box { background: linear-gradient(135deg,#f8fafc 0%,#eef2ff 100%); border: 1px solid #e0e7ff; border-radius: 15px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }',
      '.zsu-label-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }',
      '.zsu-lbl-chip { font-size: 10px; font-weight: 700; background: #fff; border: 1px solid #c7d2fe; color: #3730a3; padding: 3px 8px; border-radius: 999px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-lbl-chip b { color: #64748b; font-weight: 600; margin-right: 3px; }',
      '.zsu-team-mini { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 10.5px; font-weight: 700; color: #334155; }',
      '.zsu-stack { display: flex; align-items: center; }',
      '.zsu-stack-av { width: 24px; height: 24px; border-radius: 50%; border: 2px solid #fff; object-fit: cover; background: linear-gradient(135deg,#4f46e5,#0ea5e9); color: #fff; font-size: 9px; font-weight: 800; display: flex; align-items: center; justify-content: center; margin-left: -6px; flex-shrink: 0; }',
      '.zsu-stack-av:first-child { margin-left: 0; }',
      '.zsu-dual-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }',
      '.zsu-perms-title { font-size: 10px; font-weight: 800; color: #475569; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .04em; }',
      '.zsu-perms { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }',
      '.zsu-perm { display: flex; align-items: flex-start; gap: 7px; padding: 8px 9px; border-radius: 12px; border: 1px solid #e2e8f0; background: #f8fafc; cursor: pointer; font-size: 11px; font-weight: 700; color: #1e293b; user-select: none; transition: all .14s ease; }',
      '.zsu-perm.on { background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }',
      '.zsu-perm.face.on { background: #f5f3ff; border-color: #c4b5fd; color: #5b21b6; }',
      '.zsu-perm input { margin: 2px 0 0; accent-color: #4f46e5; cursor: pointer; }',
      '.zsu-perm.face input { accent-color: #7c3aed; }',
      '.zsu-perm small { display: block; font-size: 9.5px; font-weight: 500; color: #64748b; margin-top: 2px; line-height: 1.25; }',
      '.zsu-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid #f1f5f9; }',
      '.zsu-actions .zsu-btn-primary { flex: 1 1 auto; }',
      '.zsu-empty { background: #fff; border: 1px solid #e2e8f0; border-radius: 24px; padding: 48px 20px; text-align: center; }',
      '.zsu-alert { padding: 12px 16px; border-radius: 14px; font-size: 12px; font-weight: 600; }',
      '.zsu-alert-err { background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; }',
      '.zsu-alert-ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; }',
      '.zsu-modal-bg { position: fixed; inset: 0; z-index: 9999; background: rgba(15,23,42,.58); backdrop-filter: blur(5px); display: flex; align-items: center; justify-content: center; padding: 16px; }',
      '.zsu-modal { background: #fff; border-radius: 26px; width: 100%; max-width: 780px; max-height: 89vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 30px 70px rgba(15,23,42,.34); font-family: "Plus Jakarta Sans", system-ui, sans-serif; }',
      '.zsu-modal-head { padding: 20px 24px; background: linear-gradient(135deg,#0f172a,#1e1b4b); color: #fff; display: flex; align-items: center; justify-content: space-between; gap: 12px; }',
      '.zsu-modal-body { padding: 20px 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; background: #f8fafc; }',
      '.zsu-sec-title { font-size: 11px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: .05em; margin: 0 0 8px; }',
      '.zsu-item-row { border: 1px solid #e2e8f0; background: #fff; border-radius: 16px; padding: 13px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 2px 8px rgba(15,23,42,.03); }',
      '.zsu-item-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }',
      '.zsu-item-left { display: flex; align-items: center; gap: 10px; min-width: 0; }',
      '.zsu-item-thumb { width: 54px; height: 40px; border-radius: 10px; object-fit: cover; background: #e2e8f0; flex-shrink: 0; }',
      '.zsu-item-title { font-size: 13px; font-weight: 800; color: #0f172a; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-item-meta { font-size: 11px; color: #64748b; margin: 2px 0 0; }',
      '.zsu-item-dates { display: grid; grid-template-columns: 1fr 1fr auto auto; gap: 8px; align-items: end; }',
      '.zsu-item-dates label { display: block; font-size: 10px; font-weight: 700; color: #475569; margin-bottom: 3px; text-transform: uppercase; }',
      '.zsu-item-dates input { width: 100%; box-sizing: border-box; padding: 7px 9px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-size: 11px; font-weight: 600; }',
      '.zsu-org-hero { background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 18px; display: flex; flex-wrap: wrap; gap: 16px; align-items: center; }',
      '.zsu-org-photo { width: 84px; height: 84px; border-radius: 22px; object-fit: cover; border: 3px solid #e0e7ff; background: linear-gradient(135deg,#4f46e5,#0ea5e9); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 26px; font-weight: 800; flex-shrink: 0; }',
      '.zsu-label-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }',
      '.zsu-label-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px; }',
      '.zsu-label-card p { margin: 0 0 8px; font-size: 10.5px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }',
      '.zsu-preview-pill { display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 800; }',
      '.zsu-team-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }',
      '.zsu-team-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px 10px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }',
      '.zsu-team-photo { width: 58px; height: 58px; border-radius: 50%; object-fit: cover; border: 2px solid #e0e7ff; background: linear-gradient(135deg,#eef2ff,#dbeafe); color: #3730a3; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 17px; }',
      '@media (max-width: 640px) { .zsu-perms, .zsu-grid, .zsu-dual-btns, .zsu-label-grid { grid-template-columns: 1fr; } .zsu-item-dates { grid-template-columns: 1fr 1fr; } .zsu-counts { grid-template-columns: repeat(2, 1fr); } }',
    ].join('\n');
    document.head.appendChild(style);
  }

  function updateNavBadge(count) {
    var badge = document.getElementById('zsu-nav-badge');
    if (badge) badge.textContent = String(count);
  }

  var state = {
    users: [],
    loading: false,
    error: '',
    notice: '',
    lastVerifiedUser: null,
    search: '',
    filter: 'all',
    drafts: {},
    savingId: null,
    root: null,
    itemsModalUser: null,
    itemsLoading: false,
    itemsData: { events: [], albums: [], galleries: [], pastEvents: [] },
    itemsMsg: '',
    itemsErr: '',
    savingItemKey: null,
    orgModalUser: null,
  };

  function getDraft(user) {
    if (!state.drafts[user.id]) {
      var p = user.permissions || {};
      state.drafts[user.id] = {
        events: Boolean(p.events),
        albums: Boolean(p.albums),
        privateGalleries: Boolean(p.privateGalleries),
        faceSearch: Boolean(p.faceSearch),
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
      if (!res.ok) throw new Error(data.error || 'Could not load website users (HTTP ' + res.status + ')');
      state.users = Array.isArray(data.users) ? data.users : [];
      state.drafts = {};
      state.users.forEach(function (u) { getDraft(u); });
      if (state.orgModalUser) {
        var freshOrg = state.users.find(function (x) { return x.id === state.orgModalUser.id; });
        state.orgModalUser = freshOrg || null;
      }
      updateNavBadge(state.users.length);
    } catch (err) {
      state.error = err.message || 'Failed to load website accounts.';
    } finally {
      state.loading = false;
      render();
    }
  }

  async function openUserItemsModal(user) {
    state.orgModalUser = null;
    state.itemsModalUser = user;
    state.itemsLoading = true;
    state.itemsErr = '';
    state.itemsMsg = '';
    state.itemsData = { events: [], albums: [], galleries: [], pastEvents: [] };
    render();
    try {
      var res = await fetch(
        getApiBase() + '/api/admin/site-users/items?userId=' + encodeURIComponent(user.id) + '&_t=' + Date.now(),
        { method: 'GET', headers: getAdminHeaders(), cache: 'no-store' }
      );
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Failed to load user events.');
      state.itemsData = {
        events: Array.isArray(data.events) ? data.events : [],
        albums: Array.isArray(data.albums) ? data.albums : [],
        galleries: Array.isArray(data.galleries) ? data.galleries : [],
        pastEvents: Array.isArray(data.pastEvents) ? data.pastEvents : [],
      };
    } catch (err) {
      state.itemsErr = err.message || 'Could not load events.';
    } finally {
      state.itemsLoading = false;
      render();
    }
  }

  async function saveItemDates(itemType, itemId, startVal, endVal) {
    var user = state.itemsModalUser;
    if (!user) return;
    if (startVal && endVal && endVal < startVal) {
      state.itemsErr = 'Expiry Date must be on or after the Start Date.';
      render();
      return;
    }

    state.savingItemKey = itemType + ':' + itemId;
    state.itemsErr = '';
    state.itemsMsg = '';
    render();
    try {
      var res = await fetch(getApiBase() + '/api/admin/site-users/item-dates', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          userId: user.id,
          itemType: itemType,
          itemId: itemId,
          accessStartDate: startVal || null,
          accessEndDate: endVal || null,
        }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Could not save dates.');

      state.itemsMsg = data.archivedNow
        ? 'Expiry passed more than 7 days ago — permanently deleted from DB & R2 and archived to Past Events.'
        : data.inGraceNow
        ? 'Expired — hidden from website & link. Data kept safe in DB & R2 for ' + (data.graceDaysRemaining || 1) + ' more day(s) (until ' + (data.purgeAfterDate || '') + '). Extend Expiry Date anytime to restore intact!'
        : startVal || endVal
        ? 'Dates updated! Item and all its photos are live with full data intact.'
        : 'Expiry cleared — item is live with full data intact.';

      await openUserItemsModal(user);
      fetchUsers();
    } catch (err) {
      state.itemsErr = err.message || 'Failed to save dates.';
      state.savingItemKey = null;
      render();
    } finally {
      state.savingItemKey = null;
    }
  }

  async function saveUserAccess(userId) {
    var user = state.users.find(function (u) { return u.id === userId; });
    if (!user) return;
    var draft = getDraft(user);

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
          permissions: {
            events: Boolean(draft.events),
            albums: Boolean(draft.albums),
            privateGalleries: Boolean(draft.privateGalleries),
            faceSearch: Boolean(draft.faceSearch),
          },
        }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.user) throw new Error(data.error || 'Failed to save access.');
      state.users = state.users.map(function (u) {
        return u.id === userId ? data.user : u;
      });
      state.drafts[userId] = Object.assign({}, data.user.permissions);
      state.notice = 'Verified & saved access for ' + data.user.name + '. Set event validity dates inside "Events & Dates".';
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
        return Object.assign({}, u, { counts: Object.assign({}, u.counts || {}, { pastEvents: 0 }) });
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
    if (!window.confirm('PERMANENTLY delete "' + userName + '"?\n\nThis deletes their account, ALL Events, Master Albums, Private Galleries, Past Events, Organizer Profile, Team Members, and ALL R2 photos.\nIf they sign up again with the same email, a brand-new unverified account will be created.')) return;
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

  function renderItemSection(title, itemType, list) {
    if (!list || !list.length) return '';
    var parts = ['<div><p class="zsu-sec-title">' + esc(title) + ' (' + list.length + ')</p><div style="display:flex;flex-direction:column;gap:10px;">'];
    list.forEach(function (it) {
      var key = itemType + ':' + it.id;
      var saving = state.savingItemKey === key;
      var badgeCls = 'zsu-badge-none';
      var badgeTxt = 'No Expiry';
      if (it.accessState === 'expired') {
        if (it.inGracePeriod) {
          badgeCls = 'zsu-badge-upcoming';
          badgeTxt = 'Grace · ' + (it.graceDaysRemaining || 1) + 'd left';
        } else {
          badgeCls = 'zsu-badge-expired';
          badgeTxt = 'Expired';
        }
      } else if (it.accessState === 'upcoming') {
        badgeCls = 'zsu-badge-upcoming';
        badgeTxt = 'Starts ' + it.accessStartDate;
      } else if (it.accessState === 'active' && typeof it.daysRemaining === 'number') {
        badgeCls = 'zsu-badge-verified';
        badgeTxt = 'Active · ' + it.daysRemaining + 'd left';
      }
      var thumb = safeImgUrl(it.coverImage);
      var meta =
        itemType === 'album'
          ? (it.eventCount || 0) + ' event(s) · ' + (it.photoCount || 0) + ' photo(s) (applies to all events inside)'
          : (it.photoCount || 0) + ' photo(s)' + (it.date ? ' · ' + it.date : '');
      if (it.accessState === 'expired' && it.inGracePeriod) {
        meta += ' · Hidden on site & link — Data safe in DB & R2 until ' + (it.purgeAfterDate || '') + ' (extend date to restore!)';
      }

      parts.push('<div class="zsu-item-row">');
      parts.push('<div class="zsu-item-top">');
      parts.push('<div class="zsu-item-left">');
      if (thumb) {
        parts.push('<img class="zsu-item-thumb" src="' + esc(thumb) + '" alt="" />');
      } else {
        parts.push('<div class="zsu-item-thumb" style="display:flex;align-items:center;justify-content:center;font-size:10px;color:#94a3b8;font-weight:700;">IMG</div>');
      }
      parts.push('<div style="min-width:0">');
      parts.push('<p class="zsu-item-title">' + esc(it.title) + '</p>');
      parts.push('<p class="zsu-item-meta">' + esc(meta) + '</p>');
      parts.push('</div></div>');
      parts.push('<span class="zsu-badge ' + badgeCls + '">' + esc(badgeTxt) + '</span>');
      parts.push('</div>');

      parts.push('<div class="zsu-item-dates">');
      parts.push('<div><label>From Date</label><input type="date" data-zsu-istart="' + esc(key) + '" value="' + esc(it.accessStartDate || '') + '" /></div>');
      parts.push('<div><label>Expiry Date</label><input type="date" data-zsu-iend="' + esc(key) + '" value="' + esc(it.accessEndDate || '') + '" /></div>');
      parts.push('<button type="button" class="zsu-btn zsu-btn-primary" style="padding:7px 12px;font-size:11px;" data-zsu-isave="' + esc(key) + '" ' + (saving ? 'disabled' : '') + '>' + (saving ? 'Saving...' : 'Save Date') + '</button>');
      parts.push('<button type="button" class="zsu-btn" style="padding:7px 10px;font-size:11px;" data-zsu-iclear="' + esc(key) + '" ' + (saving ? 'disabled' : '') + '>Clear</button>');
      parts.push('</div></div>');
    });
    parts.push('</div></div>');
    return parts.join('');
  }

  function render() {
    var root = state.root;
    if (!root || !document.body.contains(root)) return;

    var total = state.users.length;
    var pending = state.users.filter(function (u) { return u.verificationStatus !== 'verified'; }).length;
    var verifiedCnt = state.users.filter(function (u) { return u.verificationStatus === 'verified'; }).length;
    var faceCnt = state.users.filter(function (u) { return u.permissions && u.permissions.faceSearch; }).length;
    var teamTotal = state.users.reduce(function (acc, u) {
      return acc + getOrgProfile(u).teamMembers.length;
    }, 0);

    var q = state.search.trim().toLowerCase();
    var filtered = state.users.filter(function (u) {
      var org = getOrgProfile(u);
      if (state.filter === 'pending' && u.verificationStatus === 'verified') return false;
      if (state.filter === 'verified' && u.verificationStatus !== 'verified') return false;
      if (state.filter === 'face' && !(u.permissions && u.permissions.faceSearch)) return false;
      if (state.filter === 'team' && org.teamMembers.length === 0) return false;
      if (!q) return true;
      var teamText = org.teamMembers.map(function (m) { return (m.name || '') + ' ' + (m.role || ''); }).join(' ').toLowerCase();
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q) ||
        org.title.toLowerCase().includes(q) ||
        org.aboutLabel.toLowerCase().includes(q) ||
        org.eventAboutLabel.toLowerCase().includes(q) ||
        teamText.includes(q)
      );
    });

    var html = [];
    html.push('<div class="zsu-wrap">');

    // Hero Banner with Live KPI Strip
    html.push('<div class="zsu-hero">');
    html.push('<div class="zsu-hero-top">');
    html.push('<div>');
    html.push('<h2 class="zsu-title">Creator Accounts, Permissions &amp; Teams</h2>');
    html.push('<p class="zsu-sub">Verify Google signups, inspect every user&rsquo;s Organizer Profile, custom About button labels &amp; Team Members (up to 5), grant module permissions, and set per-event expiry dates.</p>');
    html.push('</div>');
    html.push('<button type="button" class="zsu-btn zsu-btn-hero" data-zsu-refresh="1">↻ Refresh Live Data</button>');
    html.push('</div>');

    html.push('<div class="zsu-stats">');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Total Accounts</p><p class="zsu-stat-val">' + total + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Pending Verify</p><p class="zsu-stat-val" style="color:#fde68a">' + pending + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Verified Active</p><p class="zsu-stat-val" style="color:#86efac">' + verifiedCnt + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Face AI Users</p><p class="zsu-stat-val" style="color:#ddd6fe">' + faceCnt + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Team Members</p><p class="zsu-stat-val" style="color:#bae6fd">' + teamTotal + '</p></div>');
    html.push('</div></div>');

    if (state.error) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.error) + '</div>');
    if (state.notice) {
      html.push('<div class="zsu-alert zsu-alert-ok" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">');
      html.push('<span>' + esc(state.notice) + '</span>');
      if (state.lastVerifiedUser) {
        html.push('<span style="display:inline-flex;flex-wrap:wrap;gap:6px;">');
        html.push('<a class="zsu-btn" style="background:#4f46e5;color:#fff;border-color:#4f46e5;padding:6px 12px;" href="' + esc(buildMailtoHref(state.lastVerifiedUser)) + '">✉ Send Verification Email</a>');
        if (state.lastVerifiedUser.phone) {
          html.push('<a class="zsu-btn" style="background:#059669;color:#fff;border-color:#059669;padding:6px 12px;" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(normalizeWa(state.lastVerifiedUser.phone)) + '?text=' + encodeURIComponent(buildWhatsAppMessage(state.lastVerifiedUser)) + '">WhatsApp User</a>');
        }
        html.push('</span>');
      }
      html.push('</div>');
    }

    // Controls Toolbar
    html.push('<div class="zsu-controls">');
    html.push('<input type="search" class="zsu-search" data-zsu-search="1" placeholder="Search name, email, phone, label or team member..." value="' + esc(state.search) + '" />');
    html.push('<div class="zsu-filters">');
    [
      ['all', 'All (' + total + ')'],
      ['pending', 'Unverified (' + pending + ')'],
      ['verified', 'Verified (' + verifiedCnt + ')'],
      ['face', 'Face AI (' + faceCnt + ')'],
      ['team', 'Has Team'],
    ].forEach(function (pair) {
      html.push('<button type="button" class="zsu-pill ' + (state.filter === pair[0] ? 'active' : '') + '" data-zsu-filter="' + pair[0] + '">' + esc(pair[1]) + '</button>');
    });
    html.push('</div></div>');

    if (state.loading) {
      html.push('<div class="zsu-empty"><p style="font-size:13px;font-weight:700;color:#475569;">Loading creator accounts &amp; team profiles...</p></div>');
    } else if (filtered.length === 0) {
      html.push(
        '<div class="zsu-empty"><h3 style="margin:0 0 6px;font-size:16px;font-weight:800;">' +
          (total === 0 ? 'No Website Signups Yet' : 'No Matching Users') +
          '</h3><p style="margin:0;font-size:12px;color:#64748b;">' +
          (total === 0
            ? 'When users sign up with Google on zenogallery.in, their account, organizer profile, labels, and team appear right here.'
            : 'Try clearing your search or switching the filter.') +
          '</p></div>'
      );
    } else {
      html.push('<div class="zsu-grid">');
      filtered.forEach(function (u) {
        var d = getDraft(u);
        var org = getOrgProfile(u);
        var isVerified = u.verificationStatus === 'verified';
        var isSaving = state.savingId === u.id;
        var avatar = safeImgUrl(u.avatarUrl);
        var counts = u.counts || { events: 0, albums: 0, privateGalleries: 0, pastEvents: 0, inGrace: 0 };
        var liveTotal = (counts.events || 0) + (counts.albums || 0) + (counts.privateGalleries || 0);

        html.push('<div class="zsu-card">');

        // Header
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
        if (org.title) {
          html.push('<p class="zsu-role">' + esc(org.title) + '</p>');
        }
        html.push('</div></div>');
        html.push('<span class="zsu-badge ' + (isVerified ? 'zsu-badge-verified' : 'zsu-badge-pending') + '">' + (isVerified ? 'Verified' : 'Pending') + '</span>');
        html.push('</div>');

        // Quick Contact Strip
        if (u.phone || u.email || org.instagram) {
          html.push('<div class="zsu-phone-row">');
          if (u.phone) {
            html.push('<span>📞 ' + esc(u.phone) + '</span>');
            html.push('<a class="zsu-phone-link zsu-call" href="tel:' + esc(normalizeTel(u.phone)) + '">Call</a>');
            html.push('<a class="zsu-phone-link zsu-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(normalizeWa(u.phone)) + '?text=' + encodeURIComponent(buildWhatsAppMessage(u)) + '">WhatsApp</a>');
          }
          if (u.email) {
            html.push('<a class="zsu-phone-link zsu-mail" href="' + esc(buildMailtoHref(u)) + '">✉ Mail</a>');
            html.push('<button type="button" class="zsu-phone-link" style="background:#f1f5f9;color:#334155;" data-zsu-copymail="' + esc(u.id) + '">Copy</button>');
          }
          if (org.instagram) {
            html.push('<a class="zsu-phone-link zsu-ig" target="_blank" rel="noopener noreferrer" href="https://instagram.com/' + esc(org.instagram) + '">@' + esc(org.instagram) + '</a>');
          }
          html.push('</div>');
        }

        // Counts Grid
        html.push('<div class="zsu-counts">');
        html.push('<div class="zsu-count-box"><strong>' + counts.events + '</strong><span>Events</span></div>');
        html.push('<div class="zsu-count-box"><strong>' + counts.albums + '</strong><span>Albums</span></div>');
        html.push('<div class="zsu-count-box"><strong>' + counts.privateGalleries + '</strong><span>Galleries</span></div>');
        html.push('<div class="zsu-count-box' + (counts.pastEvents > 0 ? ' past' : '') + '"><strong>' + counts.pastEvents + '</strong><span>Past</span></div>');
        html.push('</div>');
        if (counts.inGrace > 0) {
          html.push('<div style="padding:6px 10px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:11px;font-weight:700;">⏳ ' + counts.inGrace + ' expired item(s) in 7-day grace window — data safe in DB &amp; R2 (extend inside Events &amp; Dates to restore).</div>');
        }

        // Organizer Labels & Team Preview Box
        html.push('<div class="zsu-org-box">');
        html.push('<div class="zsu-label-row">');
        html.push('<span class="zsu-lbl-chip"><b>Outer:</b>' + esc(org.aboutLabel) + '</span>');
        html.push('<span class="zsu-lbl-chip"><b>Inner:</b>' + esc(org.eventAboutLabel) + '</span>');
        html.push('</div>');
        html.push('<div class="zsu-team-mini">');
        if (org.teamMembers.length > 0) {
          html.push('<div class="zsu-stack">');
          org.teamMembers.slice(0, 5).forEach(function (m) {
            var mp = safeImgUrl(m.photoUrl);
            if (mp) {
              html.push('<img class="zsu-stack-av" src="' + esc(mp) + '" alt="" referrerpolicy="no-referrer" />');
            } else {
              html.push('<div class="zsu-stack-av">' + esc(initials(m.name, m.role)) + '</div>');
            }
          });
          html.push('</div>');
          html.push('<span style="color:#3730a3;">Team: ' + org.teamMembers.length + '/5 member(s)</span>');
        } else {
          html.push('<span style="color:#64748b;font-weight:600;">No team members added yet</span>');
          html.push('<span style="color:#94a3b8;">0/5</span>');
        }
        html.push('</div></div>');

        // Action Modal Buttons
        html.push('<div class="zsu-dual-btns">');
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-indigo" data-zsu-manage-items="' + esc(u.id) + '">' +
            '📅 Events &amp; Dates (' + liveTotal + ')' +
          '</button>'
        );
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-slate" data-zsu-view-org="' + esc(u.id) + '">' +
            '👤 Organizer &amp; Team (' + org.teamMembers.length + ')' +
          '</button>'
        );
        html.push('</div>');

        // Permissions Grid
        html.push('<div>');
        html.push('<p class="zsu-perms-title">Permissions (Multiple Allowed)</p>');
        html.push('<div class="zsu-perms">');
        [
          ['events', 'Events', 'Create & fast upload', ''],
          ['albums', 'Master Albums', 'Group & share albums', ''],
          ['privateGalleries', 'Private Galleries', 'Share links & upload', ''],
          ['faceSearch', 'Search with Face', 'Index faces on upload', 'face'],
        ].forEach(function (perm) {
          var key = perm[0];
          var checked = Boolean(d[key]);
          html.push(
            '<label class="zsu-perm ' + (perm[3] ? perm[3] + ' ' : '') + (checked ? 'on' : '') + '">' +
              '<input type="checkbox" data-zsu-perm="' + esc(u.id) + ':' + key + '" ' + (checked ? 'checked' : '') + ' />' +
              '<span>' + esc(perm[1]) + '<small>' + esc(perm[2]) + '</small></span>' +
            '</label>'
          );
        });
        html.push('</div></div>');

        // Save / Purge / Delete
        html.push('<div class="zsu-actions">');
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-primary" data-zsu-save="' + esc(u.id) + '" ' + (isSaving ? 'disabled' : '') + '>' +
            (isSaving ? 'Saving...' : isVerified ? 'Save Access' : 'Verify & Save Access') +
          '</button>'
        );
        if (counts.pastEvents > 0) {
          html.push('<button type="button" class="zsu-btn zsu-btn-purge" data-zsu-purge="' + esc(u.id) + '" data-zsu-name="' + esc(u.name || u.email) + '" ' + (isSaving ? 'disabled' : '') + '>Purge Past</button>');
        }
        html.push('<button type="button" class="zsu-btn zsu-btn-danger" data-zsu-delete="' + esc(u.id) + '" data-zsu-name="' + esc(u.name || u.email) + '" ' + (isSaving ? 'disabled' : '') + '>Delete</button>');
        html.push('</div>');
        html.push('</div>');
      });
      html.push('</div>');
    }

    // 1. Organizer Profile & Team Members Modal
    if (state.orgModalUser) {
      var ou = state.orgModalUser;
      var op = getOrgProfile(ou);
      var oAvatar = safeImgUrl(ou.avatarUrl);
      html.push('<div class="zsu-modal-bg" data-zsu-modal-bg="1">');
      html.push('<div class="zsu-modal">');
      html.push('<div class="zsu-modal-head">');
      html.push('<div><h3 style="margin:0;font-size:17px;font-weight:800;color:#fff;">' + esc(ou.name) + ' — Organizer Profile &amp; Team</h3><p style="margin:2px 0 0;font-size:11px;color:rgba(226,232,240,.8);">' + esc(ou.email) + ' · Live preview synced from User Panel</p></div>');
      html.push('<button type="button" class="zsu-btn zsu-btn-hero" data-zsu-close-modal="1">✕ Close</button>');
      html.push('</div>');
      html.push('<div class="zsu-modal-body">');

      html.push('<div class="zsu-org-hero">');
      if (oAvatar) {
        html.push('<img class="zsu-org-photo" src="' + esc(oAvatar) + '" alt="' + esc(ou.name) + '" referrerpolicy="no-referrer" />');
      } else {
        html.push('<div class="zsu-org-photo">' + esc(initials(ou.name, ou.email)) + '</div>');
      }
      html.push('<div style="flex:1;min-width:200px;display:flex;flex-direction:column;gap:6px;">');
      html.push('<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;"><h4 style="margin:0;font-size:19px;font-weight:800;color:#0f172a;">' + esc(ou.name || 'Unnamed') + '</h4><span class="zsu-badge ' + (ou.verificationStatus === 'verified' ? 'zsu-badge-verified' : 'zsu-badge-pending') + '">' + (ou.verificationStatus === 'verified' ? 'Verified' : 'Pending') + '</span></div>');
      if (op.title) html.push('<p style="margin:0;font-size:13px;font-weight:700;color:#4f46e5;">' + esc(op.title) + '</p>');
      html.push('<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;">');
      html.push('<a class="zsu-phone-link zsu-mail" href="' + esc(buildMailtoHref(ou)) + '">✉ ' + esc(ou.email) + '</a>');
      if (ou.phone) {
        html.push('<a class="zsu-phone-link zsu-call" href="tel:' + esc(normalizeTel(ou.phone)) + '">📞 ' + esc(ou.phone) + '</a>');
        html.push('<a class="zsu-phone-link zsu-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(normalizeWa(ou.phone)) + '?text=' + encodeURIComponent(buildWhatsAppMessage(ou)) + '">WhatsApp</a>');
      }
      if (op.instagram) {
        html.push('<a class="zsu-phone-link zsu-ig" target="_blank" rel="noopener noreferrer" href="https://instagram.com/' + esc(op.instagram) + '">@' + esc(op.instagram) + '</a>');
      }
      html.push('</div></div></div>');

      html.push('<div><p class="zsu-sec-title">Custom Renamed About Buttons</p><div class="zsu-label-grid">');
      html.push('<div class="zsu-label-card"><p>Outer Button (Events Card · Album Main · Private Gallery)</p><span class="zsu-preview-pill" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;">👤 ' + esc(op.aboutLabel) + '</span></div>');
      html.push('<div class="zsu-label-card"><p>Inner Button (Inside Events · Event Details Only)</p><span class="zsu-preview-pill" style="background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;">📅 ' + esc(op.eventAboutLabel) + '</span></div>');
      html.push('</div></div>');

      if (op.bio) {
        html.push('<div style="background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:16px;"><p class="zsu-sec-title">Organizer Bio / Intro</p><p style="margin:0;font-size:13px;line-height:1.6;color:#334155;white-space:pre-line;">' + esc(op.bio) + '</p></div>');
      }

      html.push('<div><p class="zsu-sec-title">Team Members (' + op.teamMembers.length + '/5)</p>');
      if (op.teamMembers.length === 0) {
        html.push('<div style="background:#fff;border:1px dashed #cbd5e1;border-radius:16px;padding:24px;text-align:center;font-size:12px;color:#64748b;font-weight:600;">This user has not added any team members yet.</div>');
      } else {
        html.push('<div class="zsu-team-grid">');
        op.teamMembers.forEach(function (m) {
          var mp = safeImgUrl(m.photoUrl);
          html.push('<div class="zsu-team-card">');
          if (mp) {
            html.push('<img class="zsu-team-photo" src="' + esc(mp) + '" alt="' + esc(m.name) + '" referrerpolicy="no-referrer" />');
          } else {
            html.push('<div class="zsu-team-photo">' + esc(initials(m.name, m.role)) + '</div>');
          }
          html.push('<div style="width:100%;min-width:0;"><p style="margin:0;font-size:12.5px;font-weight:800;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m.name || 'Member') + '</p>');
          html.push('<p style="margin:2px 0 0;font-size:10.5px;font-weight:700;color:#4f46e5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m.role || 'Team Member') + '</p></div>');
          html.push('</div>');
        });
        html.push('</div>');
      }
      html.push('</div>');

      html.push('</div></div></div>');
    }

    // 2. Per-User Events / Albums / Private Galleries Date Modal
    if (state.itemsModalUser) {
      var mu = state.itemsModalUser;
      var idata = state.itemsData;
      var hasAnyItems =
        idata.events.length || idata.albums.length || idata.galleries.length || idata.pastEvents.length;

      html.push('<div class="zsu-modal-bg" data-zsu-modal-bg="1">');
      html.push('<div class="zsu-modal">');
      html.push('<div class="zsu-modal-head">');
      html.push('<div><h3 style="margin:0;font-size:17px;font-weight:800;color:#fff;">' + esc(mu.name) + ' — Events &amp; Validity Dates</h3><p style="margin:2px 0 0;font-size:11px;color:rgba(226,232,240,.8);">' + esc(mu.email) + ' · Set From → Expiry date separately for each event, album, or gallery.</p></div>');
      html.push('<button type="button" class="zsu-btn zsu-btn-hero" data-zsu-close-modal="1">✕ Close</button>');
      html.push('</div>');
      html.push('<div class="zsu-modal-body">');

      if (state.itemsErr) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.itemsErr) + '</div>');
      if (state.itemsMsg) html.push('<div class="zsu-alert zsu-alert-ok">' + esc(state.itemsMsg) + '</div>');

      if (state.itemsLoading) {
        html.push('<div style="padding:36px;text-align:center;font-size:12px;font-weight:700;color:#64748b;">Loading user events...</div>');
      } else if (!hasAnyItems) {
        html.push('<div style="padding:36px;text-align:center;font-size:12px;color:#64748b;">This user has not created any Events, Master Albums, or Private Galleries yet.</div>');
      } else {
        html.push(renderItemSection('Events (Active & 7-Day Grace)', 'event', idata.events));
        html.push(renderItemSection('Master Albums (Active & 7-Day Grace)', 'album', idata.albums));
        html.push(renderItemSection('Private Galleries (Active & 7-Day Grace)', 'gallery', idata.galleries));

        if (idata.pastEvents.length) {
          html.push('<div><p class="zsu-sec-title">Past Events (Permanently Deleted After 7-Day Grace) (' + idata.pastEvents.length + ')</p><div style="display:flex;flex-direction:column;gap:8px;">');
          idata.pastEvents.forEach(function (pe) {
            html.push(
              '<div class="zsu-item-row" style="opacity:.85;"><div class="zsu-item-top"><div class="zsu-item-left"><div>' +
                '<p class="zsu-item-title">' + esc(pe.title) + '</p>' +
                '<p class="zsu-item-meta">' + esc(pe.itemType) + ' · ' + (pe.photoCount || 0) + ' photo(s) · Expired ' + esc(pe.accessEndDate || '') + ' (Deleted from DB + R2)</p>' +
              '</div></div><span class="zsu-badge zsu-badge-expired">Archived</span></div></div>'
            );
          });
          html.push('</div></div>');
        }
      }

      html.push('</div></div></div>');
    }

    html.push('</div>');
    root.innerHTML = html.join('');

    var refreshBtn = root.querySelector('[data-zsu-refresh]');
    if (refreshBtn) refreshBtn.addEventListener('click', fetchUsers);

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

    root.querySelectorAll('[data-zsu-manage-items]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-zsu-manage-items');
        var u = state.users.find(function (x) { return x.id === uid; });
        if (u) openUserItemsModal(u);
      });
    });

    root.querySelectorAll('[data-zsu-view-org]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-zsu-view-org');
        var u = state.users.find(function (x) { return x.id === uid; });
        if (u) {
          state.itemsModalUser = null;
          state.orgModalUser = u;
          render();
        }
      });
    });

    root.querySelectorAll('[data-zsu-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.itemsModalUser = null;
        state.orgModalUser = null;
        render();
      });
    });

    var modalBg = root.querySelector('[data-zsu-modal-bg]');
    if (modalBg) {
      modalBg.addEventListener('click', function (e) {
        if (e.target === modalBg) {
          state.itemsModalUser = null;
          state.orgModalUser = null;
          render();
        }
      });
    }

    root.querySelectorAll('[data-zsu-isave]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-zsu-isave');
        var idx = key.indexOf(':');
        var itemType = key.slice(0, idx);
        var itemId = key.slice(idx + 1);
        var startEl = root.querySelector('[data-zsu-istart="' + CSS.escape(key) + '"]');
        var endEl = root.querySelector('[data-zsu-iend="' + CSS.escape(key) + '"]');
        saveItemDates(itemType, itemId, startEl ? startEl.value : '', endEl ? endEl.value : '');
      });
    });

    root.querySelectorAll('[data-zsu-iclear]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-zsu-iclear');
        var idx = key.indexOf(':');
        var itemType = key.slice(0, idx);
        var itemId = key.slice(idx + 1);
        saveItemDates(itemType, itemId, '', '');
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

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (state.itemsModalUser || state.orgModalUser)) {
      e.preventDefault();
      state.itemsModalUser = null;
      state.orgModalUser = null;
      render();
    }
  });

  window.__zenoSiteUsersMount = function (el) {
    if (!el) return;
    if (state.root === el && el.dataset.zsuMounted === '1') return;
    injectStyles();
    state.root = el;
    el.dataset.zsuMounted = '1';
    fetchUsers();
  };
})();
