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
      '.zsu-wrap { display: flex; flex-direction: column; gap: 20px; font-family: "Plus Jakarta Sans", system-ui, sans-serif; color: #0f172a; }',
      '.zsu-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }',
      '.zsu-title { font-size: 20px; font-weight: 800; margin: 0; color: #0f172a; letter-spacing: -0.02em; }',
      '.zsu-sub { font-size: 12px; color: #64748b; margin: 4px 0 0; max-width: 640px; line-height: 1.5; }',
      '.zsu-btn { border: 1px solid #e2e8f0; background: #fff; color: #0f172a; padding: 8px 14px; border-radius: 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all .18s ease; }',
      '.zsu-btn:hover { border-color: #0ea5e9; color: #0284c7; transform: translateY(-1px); }',
      '.zsu-btn:disabled { opacity: .55; cursor: not-allowed; transform: none; }',
      '.zsu-btn-primary { background: linear-gradient(135deg, #0284c7, #2563eb); color: #fff; border-color: transparent; box-shadow: 0 4px 12px rgba(37,99,235,.22); }',
      '.zsu-btn-primary:hover { color: #fff; filter: brightness(1.06); }',
      '.zsu-btn-emerald { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }',
      '.zsu-btn-amber { background: #fffbeb; color: #b45309; border-color: #fde68a; }',
      '.zsu-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }',
      '.zsu-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }',
      '.zsu-stat { background: rgba(255,255,255,0.88); border: 1px solid rgba(255,255,255,0.95); border-radius: 18px; padding: 14px 16px; box-shadow: 0 4px 14px rgba(15,23,42,.05); }',
      '.zsu-stat-label { font-size: 11px; color: #64748b; font-weight: 600; margin: 0; }',
      '.zsu-stat-val { font-size: 22px; font-weight: 800; color: #0f172a; margin: 4px 0 0; }',
      '.zsu-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }',
      '.zsu-search { flex: 1 1 240px; max-width: 360px; padding: 9px 14px; border-radius: 12px; border: 1px solid #cbd5e1; background: #fff; font-size: 12px; font-weight: 500; outline: none; }',
      '.zsu-search:focus { border-color: #0284c7; box-shadow: 0 0 0 3px rgba(2,132,199,.12); }',
      '.zsu-filters { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.zsu-pill { padding: 6px 12px; border-radius: 999px; border: 1px solid #e2e8f0; background: #fff; color: #475569; font-size: 11px; font-weight: 700; cursor: pointer; }',
      '.zsu-pill.active { background: #0284c7; color: #fff; border-color: #0284c7; }',
      '.zsu-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }',
      '.zsu-card { background: rgba(255,255,255,0.92); border: 1px solid #e2e8f0; border-radius: 22px; padding: 18px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 6px 20px rgba(15,23,42,.05); }',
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
      '.zsu-badge { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 4px 9px; border-radius: 999px; flex-shrink: 0; }',
      '.zsu-badge-verified { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }',
      '.zsu-badge-pending { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }',
      '.zsu-badge-draft { background: #e2e8f0; color: #475569; border: 1px solid #cbd5e1; }',
      '.zsu-counts { display: flex; flex-wrap: wrap; gap: 6px; font-size: 10px; font-weight: 700; color: #475569; }',
      '.zsu-count-chip { background: #f1f5f9; padding: 3px 8px; border-radius: 8px; }',
      '.zsu-perms-title { font-size: 11px; font-weight: 800; color: #334155; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .04em; }',
      '.zsu-perms { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }',
      '.zsu-perm { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 12px; border: 1px solid #e2e8f0; background: #f8fafc; cursor: pointer; font-size: 11px; font-weight: 700; color: #1e293b; transition: all .15s ease; user-select: none; }',
      '.zsu-perm.on { background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }',
      '.zsu-perm.face.on { background: #f5f3ff; border-color: #c4b5fd; color: #5b21b6; }',
      '.zsu-perm input { margin: 2px 0 0; accent-color: #2563eb; cursor: pointer; }',
      '.zsu-perm.face input { accent-color: #7c3aed; }',
      '.zsu-perm small { display: block; font-size: 10px; font-weight: 500; color: #64748b; margin-top: 2px; line-height: 1.25; }',
      '.zsu-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid #f1f5f9; }',
      '.zsu-actions .zsu-btn-primary { flex: 1 1 auto; justify-content: center; }',
      '.zsu-empty { background: rgba(255,255,255,.88); border: 1px solid #e2e8f0; border-radius: 24px; padding: 48px 20px; text-align: center; }',
      '.zsu-alert { padding: 12px 14px; border-radius: 14px; font-size: 12px; font-weight: 600; }',
      '.zsu-alert-err { background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; }',
      '.zsu-alert-ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; }',
      '@media (max-width: 520px) { .zsu-perms { grid-template-columns: 1fr; } .zsu-grid { grid-template-columns: 1fr; } }',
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
    search: '',
    filter: 'all',
    drafts: {},
    savingId: null,
    root: null,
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
      if (!res.ok) {
        throw new Error(data.error || 'Could not load website users (HTTP ' + res.status + ')');
      }
      state.users = Array.isArray(data.users) ? data.users : [];
      state.drafts = {};
      state.users.forEach(function (u) {
        getDraft(u);
      });
      updateNavBadge(state.users.length);
    } catch (err) {
      state.error = err.message || 'Failed to load website accounts.';
    } finally {
      state.loading = false;
      render();
    }
  }

  async function saveUserAccess(userId, nextStatus) {
    var user = state.users.find(function (u) { return u.id === userId; });
    if (!user) return;
    var draft = getDraft(user);
    var hasAny = draft.events || draft.albums || draft.privateGalleries;
    var finalStatus = nextStatus || (hasAny ? 'verified' : user.verificationStatus);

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
          verificationStatus: finalStatus,
          permissions: {
            events: Boolean(draft.events),
            albums: Boolean(draft.albums),
            privateGalleries: Boolean(draft.privateGalleries),
            faceSearch: Boolean(draft.faceSearch),
          },
        }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Failed to update access.');
      }
      state.users = state.users.map(function (u) {
        if (u.id !== userId) return u;
        return Object.assign({}, u, data.user);
      });
      state.drafts[userId] = Object.assign({}, data.user.permissions);
      state.notice = 'Saved access settings for ' + data.user.name + '.';
    } catch (err) {
      state.error = err.message || 'Could not save user permissions.';
    } finally {
      state.savingId = null;
      render();
    }
  }

  async function deleteUser(userId, userName) {
    if (!window.confirm('Remove account "' + userName + '" from website users? Their existing events/galleries will stay intact.')) {
      return;
    }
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
      return u.verificationStatus === 'pending' || u.verificationStatus === 'draft';
    }).length;
    var verified = state.users.filter(function (u) {
      return u.verificationStatus === 'verified';
    }).length;
    var withFace = state.users.filter(function (u) {
      return u.permissions && u.permissions.faceSearch;
    }).length;

    var q = state.search.trim().toLowerCase();
    var filtered = state.users.filter(function (u) {
      if (state.filter === 'pending' && u.verificationStatus !== 'pending' && u.verificationStatus !== 'draft') return false;
      if (state.filter === 'verified' && u.verificationStatus !== 'verified') return false;
      if (
        state.filter === 'no_access' &&
        u.permissions &&
        (u.permissions.events || u.permissions.albums || u.permissions.privateGalleries)
      ) {
        return false;
      }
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
    html.push('<h2 class="zsu-title">Website User Accounts &amp; Access (' + total + ')</h2>');
    html.push('<p class="zsu-sub">Verify users who signed up with Google on your main website and grant multiple permissions: Events, Master Albums, Private Galleries, and Search with Face indexing.</p>');
    html.push('</div>');
    html.push('<button type="button" class="zsu-btn" data-zsu-refresh="1">↻ Refresh Accounts</button>');
    html.push('</div>');

    html.push('<div class="zsu-stats">');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Total Accounts</p><p class="zsu-stat-val">' + total + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Pending Verification</p><p class="zsu-stat-val" style="color:#b45309">' + pending + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Verified Users</p><p class="zsu-stat-val" style="color:#047857">' + verified + '</p></div>');
    html.push('<div class="zsu-stat"><p class="zsu-stat-label">Face Search Access</p><p class="zsu-stat-val" style="color:#6d28d9">' + withFace + '</p></div>');
    html.push('</div>');

    if (state.error) html.push('<div class="zsu-alert zsu-alert-err">' + esc(state.error) + '</div>');
    if (state.notice) html.push('<div class="zsu-alert zsu-alert-ok">' + esc(state.notice) + '</div>');

    html.push('<div class="zsu-controls">');
    html.push('<input type="search" class="zsu-search" data-zsu-search="1" placeholder="Search by name, email, or phone..." value="' + esc(state.search) + '" />');
    html.push('<div class="zsu-filters">');
    [
      ['all', 'All (' + total + ')'],
      ['pending', 'Pending (' + pending + ')'],
      ['verified', 'Verified (' + verified + ')'],
      ['no_access', 'No Access'],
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
            ? 'When visitors sign up with Google on zenogallery.in, their accounts will appear here for verification and access control.'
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
        var badgeCls = isVerified
          ? 'zsu-badge-verified'
          : u.verificationStatus === 'pending'
          ? 'zsu-badge-pending'
          : 'zsu-badge-draft';
        var counts = u.counts || { events: 0, albums: 0, privateGalleries: 0 };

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
        html.push('<span class="zsu-badge ' + badgeCls + '">' + esc(u.verificationStatus || 'pending') + '</span>');
        html.push('</div>');

        if (u.phone) {
          html.push('<div class="zsu-phone-row">');
          html.push('<span>📞 ' + esc(u.phone) + '</span>');
          html.push('<a class="zsu-phone-link zsu-call" href="tel:' + esc(normalizeTel(u.phone)) + '">Call</a>');
          html.push(
            '<a class="zsu-phone-link zsu-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
              esc(normalizeWa(u.phone)) +
              '">WhatsApp</a>'
          );
          html.push('</div>');
        }

        html.push('<div class="zsu-counts">');
        html.push('<span class="zsu-count-chip">Events: ' + counts.events + '</span>');
        html.push('<span class="zsu-count-chip">Albums: ' + counts.albums + '</span>');
        html.push('<span class="zsu-count-chip">Galleries: ' + counts.privateGalleries + '</span>');
        html.push('</div>');

        html.push('<div>');
        html.push('<p class="zsu-perms-title">Grant Access (Multiple Allowed)</p>');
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
            '<label class="zsu-perm ' +
              (perm[3] ? perm[3] + ' ' : '') +
              (checked ? 'on' : '') +
              '">' +
              '<input type="checkbox" data-zsu-perm="' +
              esc(u.id) +
              ':' +
              key +
              '" ' +
              (checked ? 'checked' : '') +
              ' />' +
              '<span>' + esc(perm[1]) + '<small>' + esc(perm[2]) + '</small></span>' +
              '</label>'
          );
        });

        html.push('</div></div>');

        html.push('<div class="zsu-actions">');
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-primary" data-zsu-save="' +
            esc(u.id) +
            '" ' +
            (isSaving ? 'disabled' : '') +
            '>' +
            (isSaving ? 'Saving...' : isVerified ? 'Save Access' : 'Verify & Save Access') +
            '</button>'
        );
        if (isVerified) {
          html.push(
            '<button type="button" class="zsu-btn zsu-btn-amber" data-zsu-pending="' +
              esc(u.id) +
              '" ' +
              (isSaving ? 'disabled' : '') +
              '>Set Pending</button>'
          );
        }
        html.push(
          '<button type="button" class="zsu-btn zsu-btn-danger" data-zsu-delete="' +
            esc(u.id) +
            '" data-zsu-name="' +
            esc(u.name || u.email) +
            '" ' +
            (isSaving ? 'disabled' : '') +
            '>Delete</button>'
        );
        html.push('</div>');
        html.push('</div>');
      });
      html.push('</div>');
    }

    html.push('</div>');
    root.innerHTML = html.join('');

    // Wire events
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
        var uid = parts[0];
        var key = parts[1];
        if (!state.drafts[uid]) state.drafts[uid] = {};
        state.drafts[uid][key] = cb.checked;
        var label = cb.closest('.zsu-perm');
        if (label) label.classList.toggle('on', cb.checked);
      });
    });

    root.querySelectorAll('[data-zsu-save]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveUserAccess(btn.getAttribute('data-zsu-save'));
      });
    });

    root.querySelectorAll('[data-zsu-pending]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveUserAccess(btn.getAttribute('data-zsu-pending'), 'pending');
      });
    });

    root.querySelectorAll('[data-zsu-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        deleteUser(btn.getAttribute('data-zsu-delete'), btn.getAttribute('data-zsu-name'));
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
