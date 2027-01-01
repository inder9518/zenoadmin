(function () {
  if (window.__zenoAboutCropperLoaded) return;
  window.__zenoAboutCropperLoaded = true;

  var OUT_W = 800;
  var OUT_H = 1000;
  var FRAME_W = 264;
  var FRAME_H = 330; // exact 4:5 portrait ratio matching AboutPage.tsx (320x400)

  var STYLES = [
    '.zpc-backdrop { position: fixed; inset: 0; z-index: 99999; background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px; font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif; }',
    '.zpc-modal { background: #ffffff; border-radius: 24px; width: 100%; max-width: 440px; border: 1px solid #e2e8f0; box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.45); overflow: hidden; display: flex; flex-direction: column; }',
    '.zpc-head { padding: 16px 20px; border-bottom: 1px solid #f1f5f9; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }',
    '.zpc-title { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }',
    '.zpc-sub { margin: 3px 0 0; font-size: 12px; font-weight: 500; color: #64748b; }',
    '.zpc-x { width: 32px; height: 32px; border-radius: 999px; border: none; background: #f1f5f9; color: #475569; font-size: 16px; font-weight: 700; cursor: pointer; flex-shrink: 0; }',
    '.zpc-x:hover { background: #e2e8f0; }',
    '.zpc-body { padding: 18px 20px; background: #f8fafc; display: flex; flex-direction: column; align-items: center; gap: 14px; }',
    '.zpc-frame { position: relative; width: ' + FRAME_W + 'px; height: ' + FRAME_H + 'px; overflow: hidden; border-radius: 22px; background: #0f172a; border: 1px solid #cbd5e1; box-shadow: 0 0 0 4px #ffffff, inset 0 2px 6px rgba(0,0,0,0.25); cursor: grab; touch-action: none; user-select: none; }',
    '.zpc-frame.grabbing { cursor: grabbing; }',
    '.zpc-img { position: absolute; max-width: none !important; max-height: none !important; pointer-events: none; }',
    '.zpc-grid { position: absolute; inset: 0; pointer-events: none; opacity: 0.22; transition: opacity 0.15s; }',
    '.zpc-frame.grabbing .zpc-grid { opacity: 0.65; }',
    '.zpc-grid div { position: absolute; background: rgba(255,255,255,0.8); }',
    '.zpc-hint { font-size: 11px; font-weight: 600; color: #64748b; text-align: center; }',
    '.zpc-zoom { width: 100%; max-width: 300px; display: flex; align-items: center; gap: 8px; }',
    '.zpc-zbtn { width: 32px; height: 32px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 16px; font-weight: 800; cursor: pointer; line-height: 1; }',
    '.zpc-zbtn:hover:not(:disabled) { background: #f1f5f9; }',
    '.zpc-zbtn:disabled { opacity: 0.4; cursor: not-allowed; }',
    '.zpc-slider { flex: 1; accent-color: #2563eb; cursor: pointer; }',
    '.zpc-pct { width: 44px; text-align: right; font-size: 11px; font-weight: 700; color: #475569; font-family: ui-monospace, SFMono-Regular, monospace; }',
    '.zpc-err { margin: 0; font-size: 12px; font-weight: 600; color: #e11d48; text-align: center; }',
    '.zpc-foot { padding: 14px 20px; border-top: 1px solid #f1f5f9; background: #fff; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
    '.zpc-btn { padding: 8px 13px; border-radius: 11px; font-size: 12px; font-weight: 700; cursor: pointer; border: 1px solid #cbd5e1; background: #fff; color: #334155; }',
    '.zpc-btn:hover:not(:disabled) { background: #f1f5f9; }',
    '.zpc-btn:disabled { opacity: 0.5; cursor: not-allowed; }',
    '.zpc-btn-pri { border-color: #2563eb; background: #2563eb; color: #fff; box-shadow: 0 4px 12px -2px rgba(37,99,235,0.35); }',
    '.zpc-btn-pri:hover:not(:disabled) { background: #1d4ed8; }',
    '.zpc-adj-inline { margin-top: 6px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px; border-radius: 12px; border: 1px solid #bfdbfe; background: #eff6ff; color: #1d4ed8; font-size: 11px; font-weight: 700; cursor: pointer; transition: background 0.15s; }',
    '.zpc-adj-inline:hover { background: #dbeafe; }',
  ].join('\n');

  function ensureStyles() {
    if (document.getElementById('zeno-photo-cropper-style')) return;
    var style = document.createElement('style');
    style.id = 'zeno-photo-cropper-style';
    style.textContent = STYLES;
    document.head.appendChild(style);
  }

  function findAboutPortraitSection(el) {
    var cur = el;
    for (var i = 0; i < 8 && cur && cur !== document.body; i++) {
      var txt = (cur.textContent || '');
      if (txt.indexOf('Artist / Studio Portrait Photo') !== -1 && txt.length < 1800) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function isAboutPortraitInput(input) {
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return false;
    if (input.multiple) return false;
    if (input.__zenoBypassCrop) return false;
    var label = input.closest('label');
    if (!label || (label.textContent || '').indexOf('Choose Photo from Device') === -1) return false;
    return Boolean(findAboutPortraitSection(input));
  }

  function feedFileToReactInput(input, file) {
    try {
      var dt = new DataTransfer();
      dt.items.add(file);
      input.__zenoBypassCrop = true;
      var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'files');
      if (setter && setter.set) {
        setter.set.call(input, dt.files);
      } else {
        input.files = dt.files;
      }
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) {
      console.error('Could not dispatch adjusted photo:', err);
    } finally {
      setTimeout(function () {
        input.__zenoBypassCrop = false;
      }, 150);
    }
  }

  function openCropModal(file, opts) {
    ensureStyles();
    var onApply = opts.onApply;
    var onSkipOriginal = opts.onSkipOriginal;
    var onCancel = opts.onCancel;

    var objectUrl = URL.createObjectURL(file);
    var natW = 0;
    var natH = 0;
    var zoom = 1;
    var offX = 0;
    var offY = 0;
    var dragging = false;
    var dragStart = null;
    var saving = false;

    var backdrop = document.createElement('div');
    backdrop.className = 'zpc-backdrop';
    backdrop.setAttribute('data-zeno-about-cropper', '1');

    backdrop.innerHTML =
      '<div class="zpc-modal">' +
        '<div class="zpc-head">' +
          '<div>' +
            '<h3 class="zpc-title">Adjust About Portrait Photo</h3>' +
            '<p class="zpc-sub">Drag &amp; zoom to choose how much of the photo shows (4:5 About page frame).</p>' +
          '</div>' +
          '<button type="button" class="zpc-x" aria-label="Close">×</button>' +
        '</div>' +
        '<div class="zpc-body">' +
          '<div class="zpc-frame">' +
            '<img class="zpc-img" alt="About portrait preview" draggable="false" />' +
            '<div class="zpc-grid">' +
              '<div style="left:33.33%;top:0;bottom:0;width:1px;"></div>' +
              '<div style="left:66.66%;top:0;bottom:0;width:1px;"></div>' +
              '<div style="top:33.33%;left:0;right:0;height:1px;"></div>' +
              '<div style="top:66.66%;left:0;right:0;height:1px;"></div>' +
            '</div>' +
          '</div>' +
          '<div class="zpc-hint">Drag to reposition · Scroll or slide to zoom · Click "Save Profile" afterwards</div>' +
          '<div class="zpc-zoom">' +
            '<button type="button" class="zpc-zbtn" data-zpc-zout="1">−</button>' +
            '<input type="range" class="zpc-slider" min="1" max="3.5" step="0.01" value="1" />' +
            '<button type="button" class="zpc-zbtn" data-zpc-zin="1">+</button>' +
            '<span class="zpc-pct">100%</span>' +
          '</div>' +
          '<p class="zpc-err" style="display:none;"></p>' +
        '</div>' +
        '<div class="zpc-foot">' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="zpc-btn" data-zpc-reset="1">Reset</button>' +
            (onSkipOriginal ? '<button type="button" class="zpc-btn" data-zpc-orig="1">Use Original</button>' : '') +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="zpc-btn" data-zpc-cancel="1">Cancel</button>' +
            '<button type="button" class="zpc-btn zpc-btn-pri" data-zpc-apply="1">Apply Photo</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var frame = backdrop.querySelector('.zpc-frame');
    var img = backdrop.querySelector('.zpc-img');
    var slider = backdrop.querySelector('.zpc-slider');
    var pct = backdrop.querySelector('.zpc-pct');
    var errEl = backdrop.querySelector('.zpc-err');
    var zOutBtn = backdrop.querySelector('[data-zpc-zout]');
    var zInBtn = backdrop.querySelector('[data-zpc-zin]');
    var resetBtn = backdrop.querySelector('[data-zpc-reset]');
    var origBtn = backdrop.querySelector('[data-zpc-orig]');
    var cancelBtn = backdrop.querySelector('[data-zpc-cancel]');
    var applyBtn = backdrop.querySelector('[data-zpc-apply]');
    var xBtn = backdrop.querySelector('.zpc-x');

    function getMetrics() {
      if (!natW || !natH) {
        return { dispW: FRAME_W, dispH: FRAME_H, maxX: 0, maxY: 0, left: 0, top: 0 };
      }
      var baseScale = Math.max(FRAME_W / natW, FRAME_H / natH);
      var totalScale = baseScale * zoom;
      var dispW = natW * totalScale;
      var dispH = natH * totalScale;
      var maxX = Math.max(0, (dispW - FRAME_W) / 2);
      var maxY = Math.max(0, (dispH - FRAME_H) / 2);
      offX = Math.max(-maxX, Math.min(maxX, offX));
      offY = Math.max(-maxY, Math.min(maxY, offY));
      return {
        dispW: dispW,
        dispH: dispH,
        maxX: maxX,
        maxY: maxY,
        left: (FRAME_W - dispW) / 2 + offX,
        top: (FRAME_H - dispH) / 2 + offY,
      };
    }

    function updateView() {
      var m = getMetrics();
      img.style.left = m.left + 'px';
      img.style.top = m.top + 'px';
      img.style.width = m.dispW + 'px';
      img.style.height = m.dispH + 'px';
      slider.value = String(zoom);
      pct.textContent = Math.round(zoom * 100) + '%';
      zOutBtn.disabled = !natW || saving || zoom <= 1;
      zInBtn.disabled = !natW || saving || zoom >= 3.5;
    }

    function showErr(msg) {
      errEl.textContent = msg;
      errEl.style.display = msg ? 'block' : 'none';
    }

    function cleanup() {
      window.removeEventListener('keydown', onKeyDown, true);
      URL.revokeObjectURL(objectUrl);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    }

    function cancel() {
      if (saving) return;
      cleanup();
      if (onCancel) onCancel();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    }

    window.addEventListener('keydown', onKeyDown, true);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) cancel();
    });
    xBtn.addEventListener('click', cancel);
    cancelBtn.addEventListener('click', cancel);
    if (origBtn) {
      origBtn.addEventListener('click', function () {
        if (saving) return;
        cleanup();
        onSkipOriginal();
      });
    }

    frame.addEventListener('pointerdown', function (e) {
      if (!natW || saving) return;
      e.preventDefault();
      if (frame.setPointerCapture) frame.setPointerCapture(e.pointerId);
      dragging = true;
      frame.classList.add('grabbing');
      dragStart = { px: e.clientX, py: e.clientY, sx: offX, sy: offY };
    });
    frame.addEventListener('pointermove', function (e) {
      if (!dragging || !dragStart) return;
      offX = dragStart.sx + (e.clientX - dragStart.px);
      offY = dragStart.sy + (e.clientY - dragStart.py);
      updateView();
    });
    function endDrag() {
      dragging = false;
      dragStart = null;
      frame.classList.remove('grabbing');
    }
    frame.addEventListener('pointerup', endDrag);
    frame.addEventListener('pointercancel', endDrag);
    frame.addEventListener('wheel', function (e) {
      if (!natW || saving) return;
      e.preventDefault();
      zoom = Math.max(1, Math.min(3.5, Number((zoom + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2))));
      updateView();
    }, { passive: false });

    slider.addEventListener('input', function () {
      zoom = Math.max(1, Math.min(3.5, parseFloat(slider.value) || 1));
      updateView();
    });
    zOutBtn.addEventListener('click', function () {
      zoom = Math.max(1, Number((zoom - 0.15).toFixed(2)));
      updateView();
    });
    zInBtn.addEventListener('click', function () {
      zoom = Math.min(3.5, Number((zoom + 0.15).toFixed(2)));
      updateView();
    });
    resetBtn.addEventListener('click', function () {
      zoom = 1;
      offX = 0;
      offY = 0;
      updateView();
    });

    applyBtn.addEventListener('click', function () {
      if (!natW || saving) return;
      saving = true;
      applyBtn.disabled = true;
      applyBtn.textContent = 'Applying...';
      showErr('');
      try {
        var m = getMetrics();
        var canvas = document.createElement('canvas');
        canvas.width = OUT_W;
        canvas.height = OUT_H;
        var ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        var ratio = OUT_W / FRAME_W;
        ctx.drawImage(img, m.left * ratio, m.top * ratio, m.dispW * ratio, m.dispH * ratio);

        function finishWith(blob, mime, ext) {
          if (!blob || blob.size === 0) {
            saving = false;
            applyBtn.disabled = false;
            applyBtn.textContent = 'Apply Photo';
            showErr('Could not export adjusted photo.');
            return;
          }
          var base = (file.name || 'about-portrait').replace(/\.[^/.]+$/, '');
          var outFile = new File([blob], base + '-adjusted.' + ext, {
            type: mime,
            lastModified: Date.now(),
          });
          cleanup();
          onApply(outFile);
        }

        canvas.toBlob(function (webpBlob) {
          if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
            finishWith(webpBlob, 'image/webp', 'webp');
          } else {
            canvas.toBlob(function (jpgBlob) {
              finishWith(jpgBlob, 'image/jpeg', 'jpg');
            }, 'image/jpeg', 0.9);
          }
        }, 'image/webp', 0.9);
      } catch (err) {
        saving = false;
        applyBtn.disabled = false;
        applyBtn.textContent = 'Apply Photo';
        showErr(err && err.message ? err.message : 'Failed to adjust photo.');
      }
    });

    img.addEventListener('load', function () {
      natW = img.naturalWidth || img.width || 1;
      natH = img.naturalHeight || img.height || 1;
      updateView();
    });
    img.addEventListener('error', function () {
      showErr('Could not load the selected image.');
    });
    img.src = objectUrl;
    document.body.appendChild(backdrop);
  }

  // Intercept About Portrait file selection before React processes it
  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!isAboutPortraitInput(input)) return;
    if (!input.files || !input.files.length) return;
    var chosenFile = input.files[0];
    if (!chosenFile || !String(chosenFile.type || '').startsWith('image/')) return;

    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();

    openCropModal(chosenFile, {
      onApply: function (croppedFile) {
        feedFileToReactInput(input, croppedFile);
      },
      onSkipOriginal: function () {
        feedFileToReactInput(input, chosenFile);
      },
      onCancel: function () {
        input.value = '';
      },
    });
  }, true);

  // Inject an "Adjust Current Photo" button beside the About portrait upload control
  function injectAdjustCurrentButton() {
    var labels = document.querySelectorAll('label');
    for (var i = 0; i < labels.length; i++) {
      var label = labels[i];
      if ((label.textContent || '').indexOf('Choose Photo from Device') === -1) continue;
      var input = label.querySelector('input[type="file"]');
      if (!input || input.multiple) continue;
      var section = findAboutPortraitSection(label);
      if (!section) continue;
      if (label.parentNode && label.parentNode.querySelector('[data-zeno-adjust-current="1"]')) continue;

      var previewImg = section.querySelector('img[alt="Portrait Preview"]');
      if (!previewImg || !previewImg.getAttribute('src')) continue;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zpc-adj-inline';
      btn.setAttribute('data-zeno-adjust-current', '1');
      btn.textContent = 'Adjust Current Photo Framing';
      btn.addEventListener('click', function () {
        var curSection = findAboutPortraitSection(btn);
        var curImg = curSection ? curSection.querySelector('img[alt="Portrait Preview"]') : null;
        var curInput = curSection ? curSection.querySelector('input[type="file"]') : null;
        var src = curImg ? curImg.getAttribute('src') : '';
        if (!src || !curInput) return;

        var origLabel = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Loading photo...';
        fetch(src, { mode: 'cors' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not fetch photo');
            return r.blob();
          })
          .then(function (blob) {
            var ext = (blob.type || '').indexOf('png') !== -1 ? 'png' : (blob.type || '').indexOf('webp') !== -1 ? 'webp' : 'jpg';
            var existingFile = new File([blob], 'about-portrait.' + ext, { type: blob.type || 'image/jpeg' });
            openCropModal(existingFile, {
              onApply: function (croppedFile) {
                feedFileToReactInput(curInput, croppedFile);
              },
            });
          })
          .catch(function () {
            window.alert('Could not load the existing photo for editing (CORS blocked). Please upload the photo again using "Choose Photo from Device" to adjust its framing.');
          })
          .finally(function () {
            btn.disabled = false;
            btn.textContent = origLabel;
          });
      });

      if (label.nextSibling) {
        label.parentNode.insertBefore(btn, label.nextSibling);
      } else {
        label.parentNode.appendChild(btn);
      }
    }
  }

  var observerTimer = null;
  function scheduleInject() {
    if (observerTimer) return;
    observerTimer = setTimeout(function () {
      observerTimer = null;
      injectAdjustCurrentButton();
    }, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleInject);
  } else {
    scheduleInject();
  }
  var mo = new MutationObserver(scheduleInject);
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
