(function () {
  var STYLE_ID = 'zeno-site-users-styles';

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
          'Note: Validity dates are set per event, album, or private gallery. Once an item expires, it is automatically removed from the live website and safely archived inside your "Past Events" tab.\n\n' +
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
      '.zsu-btn-indigo { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; width: 100%; justify-content: center; }',
      '.zsu-btn-indigo:hover { background: #e0e7ff; color: #3730a3; border-color: #a5b4fc; }',
      '.zsu-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }',
      '.zsu-btn-purge { background: #fef3c7; color: #92400e; border-color: #fde68a; }',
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
      '.zsu-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }',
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
      '.zsu-badge-none { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }',
      '.zsu-counts { display: flex; flex-wrap: wrap; gap: 6px; font-size: 10px; font-weight: 700; color: #475569; }',
      '.zsu-count-chip { background: #f1f5f9; padding: 3px 8px; border-radius: 8px; }',
      '.zsu-count-past { background: #fef3c7; color: #92400e; }',
      '.zsu-perms-title { font-size: 10px; font-weight: 800; color: #334155; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .04em; }',
      '.zsu-perms { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }',
      '.zsu-perm { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 12px; border: 1px solid #e2e8f0; background: #f8fafc; cursor: pointer; font-size: 11px; font-weight: 700; color: #1e293b; user-select: none; }',
      '.zsu-perm.on { background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }',
      '.zsu-perm.face.on { background: #f5f3ff; border-color: #c4b5fd; color: #5b21b6; }',
      '.zsu-perm input { margin: 2px 0 0; accent-color: #2563eb; cursor: pointer; }',
      '.zsu-perm.face input { accent-color: #7c3aed; }',
      '.zsu-perm small { display: block; font-size: 10px; font-weight: 500; color: #64748b; margin-top: 2px; line-height: 1.25; }',
      '.zsu-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid #f1f5f9; }',
      '.zsu-actions .zsu-btn-primary { flex: 1 1 auto; justify-content: center; }',
      '.zsu-empty { background: rgba(255,255,255,.9); border: 1px solid #e2e8f0; border-radius: 24px; padding: 48px 20px; text-align: center; }',
      '.zsu-alert { padding: 12px 14px; border-radius: 14px; font-size: 12px; font-weight: 600; }',
      '.zsu-alert-err { background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; }',
      '.zsu-alert-ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; }',
      '.zsu-modal-bg { position: fixed; inset: 0; z-index: 9999; background: rgba(15,23,42,.5); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px; }',
      '.zsu-modal { background: #fff; border-radius: 24px; width: 100%; max-width: 760px; max-height: 88vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 60px rgba(15,23,42,.28); font-family: "Plus Jakarta Sans", system-ui, sans-serif; }',
      '.zsu-modal-head { padding: 18px 22px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 12px; }',
      '.zsu-modal-body { padding: 18px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }',
      '.zsu-sec-title { font-size: 11px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: .05em; margin: 0 0 8px; }',
      '.zsu-item-row { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }',
      '.zsu-item-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }',
      '.zsu-item-left { display: flex; align-items: center; gap: 10px; min-width: 0; }',
      '.zsu-item-thumb { width: 52px; height: 38px; border-radius: 9px; object-fit: cover; background: #e2e8f0; flex-shrink: 0; }',
      '.zsu-item-title { font-size: 13px; font-weight: 800; color: #0f172a; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.zsu-item-meta { font-size: 11px; color: #64748b; margin: 2px 0 0; }',
      '.zsu-item-dates { display: grid; grid-template-columns: 1fr 1fr auto auto; gap: 8px; align-items: end; }',
      '.zsu-item-dates label { display: block; font-size: 10px; font-weight: 700; color: #475569; margin-bottom: 3px; text-transform: uppercase; }',
      '.zsu-item-dates input { width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 9px; border: 1px solid #cbd5e1; background: #fff; font-size: 11px; font-weight: 600; }',
      '@media (max-width: 640px) { .zsu-perms, .zsu-grid { grid-template-columns: 1fr; } .zsu-item-dates { grid-template-columns: 1fr 1fr; } }',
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
    // Per-user Items & Dates modal state
    itemsModalUser: null,
    itemsLoading: false,
    itemsData: { events: [], albums: [], galleries: [], pastEvents: [] },
    itemsMsg: '',
    itemsErr: '',
    savingItemKey: null,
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
      updateNavBadge(state.users.length);
    } catch (err) {
      state.error = err.message || 'Failed to load website accounts.';
    } finally {
      state.loading = false;
      render();
    }
  }

  async function openUserItemsModal(user) {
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
        ? 'Expiry date passed — item moved to Past Events & removed from live site!'
        : startVal || endVal
        ? 'Dates updated successfully!'
        : 'Expiry cleared (item has no expiry now).';

      // Refresh modal items + main user counts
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
      state.notice = 'Verified & saved access for ' + data.user.name + '. Set event validity dates inside "Manage Events & Dates".';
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

  function renderItemSection(title, itemType, list) {
    if (!list || !list.length) return '';
    var parts = ['<div><p class="zsu-sec-title">' + esc(title) + ' (' + list.length + ')</p><div style="display:flex;flex-direction:column;gap:10px;">'];
    list.forEach(function (it) {
      var key = itemType + ':' + it.id;
      var saving = state.savingItemKey === key;
      var badgeCls = 'zsu-badge-none';
      var badgeTxt = 'No Expiry';
      if (it.accessState === 'expired') {
        badgeCls = 'zsu-badge-expired';
        badgeTxt = 'Expired';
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
          ? (it.eventCount || 0) + ' event(s)'
          : (it.photoCount || 0) + ' photo(s)' + (it.date ? ' · ' + it.date : '');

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

    var q = state.search.trim().toLowerCase();
    var filtered = state.users.filter(function (u) {
      if (state.filter === 'pending' && u.verificationStatus === 'verified') return false;
      if (state.filter === 'verified' && u.verificationStatus !== 'verified') return false;
      if (state.filter === 'face' && !(u.permissions && u.permissions.faceSearch)) return false;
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
    html.push('<p class="zsu-sub">Verify website users and grant module permissions. Click <strong>Manage Events &amp; Dates</strong> on any user to view their Events, Master Albums &amp; Private Galleries and set individual From → Expiry dates per event.</p>');
    html.push('</div>');
    html.push('<button type="button" class="zsu-btn" data-zsu-refresh="1">↻ Refresh</button>');
    html.push('</div>');

    html.push('<div class="zsu-stats">');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Total Accounts</p><p class="zsu-stat-val">' + total + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Needs Verification</p><p class="zsu-stat-val" style="color:#b45309">' + pending + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Verified Users</p><p class="zsu-stat-val" style="color:#047857">' + verifiedCnt + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Face AI Access</p><p class="zsu-stat-val" style="color:#6d28d9">' + faceCnt + '</p></div>');
    html.push('</div>');

    if (state.error) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.error) + '</div>');
    if (state.notice) {
      html.push('<div class="zsu-alert zsu-alert-ok" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">');
      html.push('<span>' + esc(state.notice) + '</span>');
      if (state.lastVerifiedUser) {
        html.push('<span style="display:inline-flex;flex-wrap:wrap;gap:6px;">');
        html.push('<a class="zsu-btn" style="background:#4338ca;color:#fff;border-color:#4338ca;text-decoration:none;padding:6px 12px;" href="' + esc(buildMailtoHref(state.lastVerifiedUser)) + '">✉ Send Verification Email</a>');
        if (state.lastVerifiedUser.phone) {
          html.push('<a class="zsu-btn" style="background:#059669;color:#fff;border-color:#059669;text-decoration:none;padding:6px 12px;" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(normalizeWa(state.lastVerifiedUser.phone)) + '?text=' + encodeURIComponent(buildWhatsAppMessage(state.lastVerifiedUser)) + '">WhatsApp User</a>');
        }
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
      ['verified', 'Verified (' + verifiedCnt + ')'],
      ['face', 'Face AI (' + faceCnt + ')'],
    ].forEach(function (pair) {
      html.push('<button type="button" class="zsu-pill ' + (state.filter === pair[0] ? 'active' : '') + '" data-zsu-filter="' + pair[0] + '">' + esc(pair[1]) + '</button>');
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
            ? 'When users sign up with Google on zenogallery.in, they appear here for verification, permissions, and per-event expiry dates.'
            : 'Try clearing your search or switching the filter.') +
          '</p></div>'
      );
    } else {
      html.push('<div class="zsu-grid">');
      filtered.forEach(function (u) {
        var d = getDraft(u);
        var isVerified = u.verificationStatus === 'verified';
        var isSaving = state.savingId === u.id;
        var avatar = safeImgUrl(u.avatarUrl);
        var counts = u.counts || { events: 0, albums: 0, privateGalleries: 0, pastEvents: 0 };
        var liveTotal = (counts.events || 0) + (counts.albums || 0) + (counts.privateGalleries || 0);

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
        html.push('<span class="zsu-badge ' + (isVerified ? 'zsu-badge-verified' : 'zsu-badge-pending') + '">' + (isVerified ? 'Verified' : 'Pending') + '</span>');
        html.push('</div>');

        if (u.phone || u.email) {
          html.push('<div class="zsu-phone-row">');
          if (u.phone) {
            html.push('<span>📞 ' + esc(u.phone) + '</span>');
            html.push('<a class="zsu-phone-link zsu-call" href="tel:' + esc(normalizeTel(u.phone)) + '">Call</a>');
            html.push('<a class="zsu-phone-link zsu-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(normalizeWa(u.phone)) + '?text=' + encodeURIComponent(buildWhatsAppMessage(u)) + '">WhatsApp</a>');
          }
          if (u.email) {
            html.push('<a class="zsu-phone-link zsu-mail" href="' + esc(buildMailtoHref(u)) + '">✉ Mail</a>');
            html.push('<button type="button" class="zsu-phone-link" style="background:#f1f5f9;color:#334155;border:none;cursor:pointer;" data-zsu-copymail="' + esc(u.id) + '">Copy Mail</button>');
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

        // Button to view this user's Events / Albums / Galleries & set per-item From -> Expiry dates
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-indigo" data-zsu-manage-items="' + esc(u.id) + '">' +
            '📅 Manage Events &amp; Dates (' + liveTotal + (counts.pastEvents ? ' · ' + counts.pastEvents + ' past' : '') + ')' +
          '</button>'
        );

        html.push('<div>');
        html.push('<p class="zsu-perms-title">Permissions (Multiple Allowed)</p>');
        html.push('<div class="zsu-perms">');
        [
          ['events', 'Events', 'Create events & fast upload', ''],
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

    // Per-User Events / Albums / Private Galleries Date Modal
    if (state.itemsModalUser) {
      var mu = state.itemsModalUser;
      var idata = state.itemsData;
      var hasAnyItems =
        idata.events.length || idata.albums.length || idata.galleries.length || idata.pastEvents.length;

      html.push('<div class="zsu-modal-bg" data-zsu-modal-bg="1">');
      html.push('<div class="zsu-modal">');
      html.push('<div class="zsu-modal-head">');
      html.push('<div><h3 style="margin:0;font-size:17px;font-weight:800;">' + esc(mu.name) + ' — Events &amp; Validity Dates</h3><p style="margin:2px 0 0;font-size:11px;color:#64748b;">' + esc(mu.email) + ' · Set From → Expiry date separately for each event, album, or gallery.</p></div>');
      html.push('<button type="button" class="zsu-btn" data-zsu-close-modal="1">✕ Close</button>');
      html.push('</div>');
      html.push('<div class="zsu-modal-body">');

      if (state.itemsErr) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.itemsErr) + '</div>');
      if (state.itemsMsg) html.push('<div class="zsu-alert zsu-alert-ok">' + esc(state.itemsMsg) + '</div>');

      if (state.itemsLoading) {
        html.push('<div style="padding:36px;text-align:center;font-size:12px;font-weight:700;color:#64748b;">Loading user events...</div>');
      } else if (!hasAnyItems) {
        html.push('<div style="padding:36px;text-align:center;font-size:12px;color:#64748b;">This user has not created any Events, Master Albums, or Private Galleries yet.</div>');
      } else {
        html.push(renderItemSection('Live Events', 'event', idata.events));
        html.push(renderItemSection('Live Master Albums', 'album', idata.albums));
        html.push(renderItemSection('Live Private Galleries', 'gallery', idata.galleries));

        if (idata.pastEvents.length) {
          html.push('<div><p class="zsu-sec-title">Past Events (Expired &amp; Removed from Live Site) (' + idata.pastEvents.length + ')</p><div style="display:flex;flex-direction:column;gap:8px;">');
          idata.pastEvents.forEach(function (pe) {
            html.push(
              '<div class="zsu-item-row" style="opacity:.85;"><div class="zsu-item-top"><div class="zsu-item-left"><div>' +
                '<p class="zsu-item-title">' + esc(pe.title) + '</p>' +
                '<p class="zsu-item-meta">' + esc(pe.itemType) + ' · ' + (pe.photoCount || 0) + ' item(s) · Expired ' + esc(pe.accessEndDate || '') + '</p>' +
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

    root.querySelectorAll('[data-zsu-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.itemsModalUser = null;
        render();
      });
    });

    var modalBg = root.querySelector('[data-zsu-modal-bg]');
    if (modalBg) {
      modalBg.addEventListener('click', function (e) {
        if (e.target === modalBg) {
          state.itemsModalUser = null;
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
    if (e.key === 'Escape' && state.itemsModalUser) {
      e.preventDefault();
      state.itemsModalUser = null;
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
