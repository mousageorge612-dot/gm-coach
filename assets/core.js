/* GM Coach — shared helpers (client app + coach dashboard). No build step, no libraries. */
(function () {
  'use strict';
  var URL_ = 'https://lwnjdcwlxbanjbkmbvoc.supabase.co';
  var KEY_ = 'sb_publishable_noH86NX1wSd4t6--8_cMbA_AqYIMub1';
  var DOMAIN = '@clients.georgemousa.com';
  var BUCKET = 'coach-media';

  function Session(storeKey) {
    var s = this; s.key = storeKey; s.a = null;
    try { s.a = JSON.parse(localStorage.getItem(storeKey)); } catch (e) {}
  }
  Session.prototype.save = function (j, user) {
    this.a = { token: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 - 60000,
      uid: j.user ? j.user.id : (this.a && this.a.uid), user: user || (this.a && this.a.user) };
    try { localStorage.setItem(this.key, JSON.stringify(this.a)); } catch (e) {}
  };
  Session.prototype.clear = function () { this.a = null; try { localStorage.removeItem(this.key); } catch (e) {} };
  Session.prototype.token = function () {
    var s = this;
    if (!s.a) return Promise.reject(new Error('no session'));
    if (Date.now() < s.a.exp) return Promise.resolve(s.a.token);
    return raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.a.refresh } })
      .then(function (j) { s.save(j); return s.a.token; }, function (e) { if (e.status === 400 || e.status === 401) s.clear(); throw e; });
  };
  Session.prototype.login = function (username, password) {
    var s = this, u = String(username || '').trim().toLowerCase();
    var email = u.indexOf('@') > 0 ? u : u + DOMAIN;
    return raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } })
      .then(function (j) { s.save(j, u); return s.a; });
  };
  Session.prototype.api = function (path, o) {
    var s = this; o = o || {};
    return s.token().then(function (t) { o.token = t; return raw(path, o); });
  };
  Session.prototype.rest = function (table, query, o) { return this.api('/rest/v1/' + table + (query ? '?' + query : ''), o); };
  Session.prototype.upsert = function (table, rows, conflict) {
    return this.rest(table, conflict ? 'on_conflict=' + conflict : '', { method: 'POST', body: rows,
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
  };
  Session.prototype.fn = function (name, body) { return this.api('/functions/v1/' + name, { method: 'POST', body: body }); };
  Session.prototype.upload = function (path, blob, bucket) {
    var s = this;
    return s.token().then(function (t) {
      return fetch(URL_ + '/storage/v1/object/' + (bucket || BUCKET) + '/' + path, { method: 'POST',
        headers: { apikey: KEY_, Authorization: 'Bearer ' + t, 'Content-Type': blob.type || 'image/webp', 'x-upsert': 'true' }, body: blob })
        .then(function (r) { if (!r.ok) return r.text().then(function (x) { throw new Error('upload ' + r.status + ' ' + x); }); return path; });
    });
  };

  /* Private file -> object URL (needs the user's token). */
  var BLOBS = {};
  Session.prototype.blobUrl = function (bucket, path, fresh) {
    var k = bucket + '/' + path; if (BLOBS[k] && !fresh) return Promise.resolve(BLOBS[k]);
    return this.token().then(function (t) {
      return fetch(URL_ + '/storage/v1/object/authenticated/' + k, { headers: { apikey: KEY_, Authorization: 'Bearer ' + t }, cache: 'no-store' });
    }).then(function (r) { if (!r.ok) throw new Error('img ' + r.status); return r.blob(); }).then(function (b) { return (BLOBS[k] = URL.createObjectURL(b)); });
  };

  function raw(path, o) {
    o = o || {};
    var h = { apikey: KEY_, 'Content-Type': 'application/json' };
    if (o.token) h.Authorization = 'Bearer ' + o.token;
    if (o.headers) for (var k in o.headers) h[k] = o.headers[k];
    return fetch(URL_ + path, { method: o.method || 'GET', headers: h, body: o.body != null ? JSON.stringify(o.body) : undefined, cache: 'no-store' })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) { var er = new Error((j && (j.error_description || j.msg || j.message || j.error)) || 'HTTP ' + r.status); er.status = r.status; er.body = j; throw er; }
          return j;
        });
      });
  }

  function media(path) {
    if (!path) return '';
    if (/^https?:/.test(path)) return path;
    return URL_ + '/storage/v1/object/public/' + BUCKET + '/' + path;
  }

  /* Resize an image File to webp (max side px) before upload. */
  function shrink(file, max) {
    max = max || 1100;
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        /* iPhone Safari can't encode webp and silently returns a huge PNG (1-2.5 MB): fall back to JPEG (~0.2 MB) */
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp') return res(b);
          c.toBlob(function (j) { j ? res(j) : b ? res(b) : rej(new Error('encode')); }, 'image/jpeg', 0.82);
        }, 'image/webp', 0.84);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dstr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseD(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); }
  function today() { return dstr(new Date()); }
  function diffDays(a, b) { return Math.round((parseD(b) - parseD(a)) / 864e5); }
  var WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  function toast(m) {
    var t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function errText(e) {
    var m = String((e && e.message) || e || '');
    if (/invalid login|invalid_grant|credentials/i.test(m)) return 'اسم المستخدم أو كلمة المرور غلط';
    if (/failed to fetch|network/i.test(m)) return 'ما في اتصال بالإنترنت';
    if (/taken|already/i.test(m)) return 'اسم المستخدم مستعمل';
    if (/weak_password/.test(m)) return 'كلمة المرور لازم تكون 6 أحرف أو أكثر';
    if (/bad_username/.test(m)) return 'اسم المستخدم: أحرف إنكليزية صغيرة وأرقام فقط (3 إلى 24)';
    if (/not_coach/.test(m)) return 'هالحساب مو حساب مدرب';
    return m || 'صار خطأ';
  }
  /* Bottom sheet */
  function sheet(html, onOpen) {
    var sh = $('#sheet');
    if (!sh) {
      sh = document.createElement('div'); sh.id = 'sheet'; sh.className = 'sheet';
      sh.innerHTML = '<div class="sheet-bg" data-close></div><div class="sheet-panel" role="dialog" aria-modal="true"><button class="sheet-x" data-close aria-label="إغلاق">✕</button><div id="sheet-body"></div></div>';
      document.body.appendChild(sh);
      sh.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) closeSheet(); });
    }
    $('#sheet-body').innerHTML = html; sh.hidden = false; document.body.classList.add('noscroll');
    if (onOpen) onOpen($('#sheet-body'));
  }
  function closeSheet() { var sh = $('#sheet'); if (sh) sh.hidden = true; document.body.classList.remove('noscroll'); }
  function ytId(u) {
    var m = String(u || '').match(/(?:shorts\/|youtu\.be\/|v=|embed\/)([\w-]{11})/); return m ? m[1] : '';
  }

  /* ---------- progress photos (client app + coach dashboard) ---------- */
  var PB = 'coach-photos', POSES = [['front', 'أمامية'], ['side', 'جانبية'], ['back', 'خلفية']];
  function photosUI(S, uid, el, o) {
    o = o || {};
    function rmObj(path) { return S.api('/storage/v1/object/' + PB + '/' + path, { method: 'DELETE' }).catch(function () {}); }
    var upDate = null;
    function load() {
      return S.rest('coach_photos', 'select=taken,pose,path&client_id=eq.' + uid + '&order=taken.desc').then(draw)
        .catch(function () { el.innerHTML = '<div class="muted" style="font-size:13px">ما قدرنا نحمّل الصور، تأكد من الإنترنت.</div>'; });
    }
    function draw(rows) {
      var sets = {}, t = today();
      (rows || []).forEach(function (r) { (sets[r.taken] = sets[r.taken] || {})[r.pose] = r.path; });
      var dates = Object.keys(sets).sort().reverse(), last = dates[0], first = dates[dates.length - 1];
      var since = last ? diffDays(last, t) : null;
      if (!upDate) upDate = o.coach ? t : (last && since < 7 ? last : t);
      var cur = sets[upDate] || {};
      var canUp = o.coach || !last || since < 7 || since >= 28;
      var h = '';
      if (!o.coach) {
        h += '<p class="muted" style="font-size:13px;margin:6px 0 10px">3 صور: أمامية، جانبية، خلفية. بنفس المكان والإضاءة والوقفة كل مرة، وبتتجدد كل 4 إلى 6 أسابيع. ما حدا بيشوفها غير الكوتش.</p>';
        h += '<div class="phst ' + (!last || since >= 28 ? 'due' : '') + '">' + (!last ? 'ارفع صور البداية هلق' : since >= 28 ? 'صار وقت الصور الجديدة (آخر صور من ' + since + ' يوم)' : 'الصور الجاية بعد ' + (28 - since) + ' يوم') + '</div>';
      } else {
        h += '<label class="field"><span>تاريخ الصور يلي بدك ترفعها</span><input class="input" type="date" id="ph-date" value="' + upDate + '"></label>';
      }
      if (canUp) {
        h += '<div class="phg">' + POSES.map(function (p) {
          return '<button class="ph up' + (cur[p[0]] ? ' has' : '') + '" data-up="' + p[0] + '"' + (cur[p[0]] ? ' data-p="' + esc(cur[p[0]]) + '"' : '') + '><b>' + (cur[p[0]] ? '↻' : '+') + '</b><span>' + p[1] + '</span></button>';
        }).join('') + '</div><input type="file" accept="image/*" id="ph-file" hidden>';
      }
      if (dates.length) h += '<div class="phh">' + dates.map(function (d) {
        var wk = Math.round(diffDays(first, d) / 7);
        return '<div class="phd"><b dir="ltr">' + d + '</b> <span class="muted">' + (d === first ? 'البداية' : 'بعد ' + wk + ' أسبوع') + '</span></div><div class="phg">' + POSES.map(function (p) {
          var x = sets[d][p[0]]; return x ? '<button class="ph has" data-p="' + esc(x) + '" data-d="' + d + '" data-pose="' + p[0] + '"><span>' + p[1] + '</span></button>' : '<div class="ph"><span>' + p[1] + '</span></div>';
        }).join('') + '</div>';
      }).join('') + '</div>';
      else if (o.coach) h += '<div class="empty">المشترك ما رفع صور لسا.</div>';
      el.innerHTML = h;
      $$('[data-p]', el).forEach(function (b) {
        S.blobUrl(PB, b.getAttribute('data-p')).then(function (u) { b.style.backgroundImage = 'url(' + u + ')'; }).catch(function () {});
        if (b.hasAttribute('data-d') && o.coach) b.onclick = function () { manage(b.getAttribute('data-d'), b.getAttribute('data-pose')); };
        else if (b.hasAttribute('data-d')) b.onclick = function () {
          var d = b.getAttribute('data-d'), pose = b.getAttribute('data-pose'), a = sets[first] && sets[first][pose], two = a && d !== first;
          sheet('<div class="h2">' + (two ? 'مقارنة مع البداية' : d) + '</div><div class="' + (two ? 'grid2' : '') + '">' +
            (two ? '<div><div class="muted" style="font-size:12px;text-align:center" dir="ltr">' + first + '</div><img class="phbig" id="pb1"></div>' : '') +
            '<div>' + (two ? '<div class="muted" style="font-size:12px;text-align:center" dir="ltr">' + d + '</div>' : '') + '<img class="phbig" id="pb2"></div></div>', function (bd) {
            S.blobUrl(PB, sets[d][pose]).then(function (u) { $('#pb2', bd).src = u; });
            if (two) S.blobUrl(PB, a).then(function (u) { $('#pb1', bd).src = u; });
          });
        };
      });
      /* coach only: replace / move (date or pose) / delete one photo, for photos added by mistake */
      function manage(d, ps) {
        var x = sets[d][ps], lbl = function (k) { return POSES.filter(function (p) { return p[0] === k; })[0][1]; };
        sheet('<div class="h2">' + lbl(ps) + ' · <span dir="ltr">' + d + '</span></div><img class="phbig" id="pbm">' +
          '<div class="grid2" style="margin-top:10px"><button class="btn ghost block" id="pm-rep">↻ استبدال الصورة</button><button class="btn ghost block" id="pm-del" style="color:var(--red)">🗑 حذف</button></div>' +
          '<div class="card" style="margin-top:10px"><b style="font-size:14px">نقل لتاريخ أو وضعية تانية</b><div class="grid2" style="margin-top:8px">' +
          '<label class="field"><span>التاريخ</span><input class="input" type="date" id="pm-d" value="' + d + '"></label>' +
          '<label class="field"><span>الوضعية</span><select class="input" id="pm-p">' + POSES.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === ps ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label></div>' +
          '<button class="btn gold block" id="pm-mv">نقل</button></div><input type="file" accept="image/*" id="pm-f" hidden>', function (bd) {
          S.blobUrl(PB, x).then(function (u) { $('#pbm', bd).src = u; }).catch(function () {});
          var row = 'client_id=eq.' + uid + '&taken=eq.' + d + '&pose=eq.' + ps, fail = function () { toast('ما زبط، جرب مرة تانية'); };
          $('#pm-del', bd).onclick = function () {
            if (!confirm('حذف الصورة ال' + lbl(ps) + ' تبع ' + d + '؟ ما بترجع.')) return;
            S.rest('coach_photos', row, { method: 'DELETE' }).then(function () { return rmObj(x); })
              .then(function () { closeSheet(); toast('انحذفت ✓'); load(); }, fail);
          };
          var pf = $('#pm-f', bd);
          $('#pm-rep', bd).onclick = function () { pf.value = ''; pf.click(); };
          pf.onchange = function () {
            var f = pf.files && pf.files[0]; if (!f) return;
            var np = uid + '/' + d + '-' + ps + '-' + Date.now().toString(36) + '.webp'; toast('عم ترتفع...');
            shrink(f, 1400).then(function (b) { return S.upload(np, b, PB); })
              .then(function () { return S.rest('coach_photos', row, { method: 'PATCH', body: { path: np } }); })
              .then(function () { return rmObj(x); })
              .then(function () { closeSheet(); toast('تبدّلت الصورة ✓'); load(); }, fail);
          };
          $('#pm-mv', bd).onclick = function () {
            var nd = $('#pm-d', bd).value, npo = $('#pm-p', bd).value; if (!nd || (nd === d && npo === ps)) return closeSheet();
            var other = sets[nd] && sets[nd][npo];
            if (other && !confirm('في صورة ' + lbl(npo) + ' بتاريخ ' + nd + '. رح تنحذف وتحل محلها هالصورة. موافق؟')) return;
            (other ? S.rest('coach_photos', 'client_id=eq.' + uid + '&taken=eq.' + nd + '&pose=eq.' + npo, { method: 'DELETE' }).then(function () { return rmObj(other); }) : Promise.resolve())
              .then(function () { return S.rest('coach_photos', row, { method: 'PATCH', body: { taken: nd, pose: npo } }); })
              .then(function () { closeSheet(); toast('انتقلت ✓'); load(); }, fail);
          };
        });
      }
      var di = $('#ph-date', el); if (di) di.onchange = function () { if (di.value) { upDate = di.value; draw(rows); } };
      var fi = $('#ph-file', el), pose = null;
      $$('[data-up]', el).forEach(function (b) { b.onclick = function () { pose = b.getAttribute('data-up'); fi.value = ''; fi.click(); }; });
      if (fi) fi.onchange = function () {
        var f = fi.files && fi.files[0]; if (!f || !pose) return;
        var old = (sets[upDate] || {})[pose], path = uid + '/' + upDate + '-' + pose + '-' + Date.now().toString(36) + '.webp', btn = $('[data-up="' + pose + '"]', el);
        btn.classList.add('busy'); btn.disabled = true;
        shrink(f, 1400).then(function (b) { return S.upload(path, b, PB); })
          .then(function () { return S.upsert('coach_photos', { client_id: uid, taken: upDate, pose: pose, path: path }, 'client_id,taken,pose'); })
          .then(function () { if (old && old !== path) return rmObj(old); })
          .then(function () { return S.blobUrl(PB, path, true); })
          .then(function () { toast('انرفعت الصورة ✓'); return load(); })
          .catch(function () { btn.classList.remove('busy'); btn.disabled = false; toast('ما انرفعت الصورة، جرب مرة تانية'); });
      };
    }
    el.innerHTML = '<div class="spinner"></div>';
    return load();
  }

  window.GM = { photosUI: photosUI, Session: Session, media: media, shrink: shrink, $: $, $$: $$, esc: esc, dstr: dstr, parseD: parseD, addDays: addDays,
    today: today, diffDays: diffDays, WD: WD, toast: toast, errText: errText, sheet: sheet, closeSheet: closeSheet, ytId: ytId, pad: pad };
})();
