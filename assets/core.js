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
      var baOk = dates.length >= 2 && diffDays(first, last) >= 21;
      if (baOk) h += '<button class="btn gold block babtn" id="ba-open"><b>✨ قبل وبعد</b><small>قارن صور البداية بآخر صور، وشارك صورة التحوّل</small></button>';
      else if (dates.length && !o.coach) h += '<div class="balock">🔒 قبل وبعد: بيفتح لما ترفع صورك الجديدة بعد 4 أسابيع من صور البداية</div>';
      if (dates.length) h += '<div class="phh">' + dates.map(function (d) {
        var wk = Math.round(diffDays(first, d) / 7);
        return '<div class="phd"><b dir="ltr">' + d + '</b> <span class="muted">' + (d === first ? 'البداية' : 'بعد ' + wk + ' أسبوع') + '</span></div><div class="phg">' + POSES.map(function (p) {
          var x = sets[d][p[0]]; return x ? '<button class="ph has" data-p="' + esc(x) + '" data-d="' + d + '" data-pose="' + p[0] + '"><span>' + p[1] + '</span></button>' : '<div class="ph"><span>' + p[1] + '</span></div>';
        }).join('') + '</div>';
      }).join('') + '</div>';
      else if (o.coach) h += '<div class="empty">المشترك ما رفع صور بعد.</div>';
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
      var bo = $('#ba-open', el); if (bo) bo.onclick = function () { beforeAfter(S, uid, sets, dates.slice().reverse(), o); };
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

  /* George 2027-01-01: «قبل وبعد» after the first 4 weeks of photos. Full screen: drag slider or side by side,
     pose + dates pickers, weeks and weight change (nearest check-in weight within 10 days), and a branded 1080x1350 image to save/share.
     قبل is on the RIGHT (Arabic reading order). dates = oldest first. */
  function beforeAfter(S, uid, sets, dates, o) {
    var A = dates[0], B = dates[dates.length - 1], pose = 'front', mode = 'slide', pos = 50, W = [], url = {};
    var ov = document.createElement('div'); ov.className = 'ba'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    document.body.appendChild(ov); document.body.classList.add('noscroll');
    function close() { ov.remove(); document.body.classList.remove('noscroll'); }
    function common() { return POSES.filter(function (p) { return sets[A][p[0]] && sets[B][p[0]]; }); }
    function wAt(d) {
      var best = null; W.forEach(function (r) { var w = parseFloat(r.w != null ? r.w : r.data && r.data.weight), k = Math.abs(diffDays(d, r.day)); if (w && k <= 10 && (!best || k < best.k)) best = { k: k, w: w }; });
      return best && best.w;
    }
    function lbl(d) { return d === dates[0] ? 'البداية' : 'بعد ' + Math.round(diffDays(dates[0], d) / 7) + ' أسبوع'; }
    function weeks() { var n = Math.round(diffDays(A, B) / 7); return n === 1 ? 'أسبوع' : n === 2 ? 'أسبوعين' : n + (n <= 10 ? ' أسابيع' : ' أسبوع'); }
    function img(path) { return url[path] ? Promise.resolve(url[path]) : S.blobUrl(PB, path).then(function (u) { url[path] = u; return u; }); }
    function opts(sel) { return dates.map(function (d) { return '<option value="' + d + '"' + (d === sel ? ' selected' : '') + '>' + d + ' · ' + lbl(d) + '</option>'; }).join(''); }
    function draw(first) {
      var cp = common(); if (cp.length && !cp.some(function (p) { return p[0] === pose; })) pose = cp[0][0];
      var wa = wAt(A), wb = wAt(B), dw = wa && wb ? Math.round((wb - wa) * 10) / 10 : null;
      ov.innerHTML = '<div class="ba-top"><button class="ba-x" aria-label="إغلاق">✕</button><b>قبل وبعد</b><span class="en">GM COACH</span></div><div class="ba-body">' +
        (cp.length ? '<div class="chips ba-poses">' + cp.map(function (p) { return '<button class="chip' + (p[0] === pose ? ' on' : '') + '" data-pose="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
          (mode === 'slide'
            ? '<div class="ba-stage" dir="ltr" style="--p:' + pos + '%"><img class="ba-im" data-k="b" alt="بعد"><div class="ba-clip"><img class="ba-im" data-k="a" alt="قبل"></div><div class="ba-h"><i>⟷</i></div>' +
              '<span class="ba-l r">قبل <small dir="ltr">' + A + '</small></span><span class="ba-l l">بعد <small dir="ltr">' + B + '</small></span></div><p class="ba-tip">اسحب الخط يمين وشمال</p>'
            : '<div class="ba-sbs"><figure><img class="ba-im" data-k="a" alt="قبل"><figcaption>قبل <small dir="ltr">' + A + '</small></figcaption></figure><figure><img class="ba-im" data-k="b" alt="بعد"><figcaption>بعد <small dir="ltr">' + B + '</small></figcaption></figure></div>')
          : '<div class="empty">ما في وضعية مشتركة بين هالتاريخين. اختار تواريخ تانية.</div>') +
        '<div class="ba-seg"><button data-mode="slide" class="' + (mode === 'slide' ? 'on' : '') + '">سلايدر</button><button data-mode="sbs" class="' + (mode === 'sbs' ? 'on' : '') + '">جنب بعض</button></div>' +
        '<div class="ba-stats"><div><small>المدة</small><b>' + weeks() + '</b></div>' +
          (dw !== null ? '<div><small>الوزن</small><b dir="ltr">' + wa + ' → ' + wb + '</b></div><div class="' + (dw < 0 ? 'dn' : dw > 0 ? 'up' : '') + '"><small>الفرق</small><b dir="ltr">' + (dw > 0 ? '+' : '') + dw + ' كغ</b></div>' : '<div><small>الوزن</small><b class="muted" style="font-size:13px">سجّل وزنك بالمتابعة ليبيّن هون</b></div>') + '</div>' +
        '<div class="grid2"><label class="field"><span>قبل</span><select class="input" id="ba-a">' + opts(A) + '</select></label><label class="field"><span>بعد</span><select class="input" id="ba-b">' + opts(B) + '</select></label></div>' +
        (cp.length ? '<button class="btn gold block" id="ba-save">📤 احفظ صورة المقارنة</button>' : '') +
        (o.coach ? '' : '<p class="muted" style="font-size:12px;text-align:center;margin:8px 0 0">الصورة بتنحفظ عندك بس، وإنت بتقرر إذا بدك تشاركها.</p>') + '</div>';
      $('.ba-x', ov).onclick = close;
      $$('[data-pose]', ov).forEach(function (b) { b.onclick = function () { pose = b.getAttribute('data-pose'); draw(); }; });
      $$('[data-mode]', ov).forEach(function (b) { b.onclick = function () { mode = b.getAttribute('data-mode'); draw(); }; });
      $('#ba-a', ov).onchange = function () { A = this.value; if (A > B) { var t = A; A = B; B = t; } draw(); };
      $('#ba-b', ov).onchange = function () { B = this.value; if (A > B) { var t = A; A = B; B = t; } draw(); };
      if (!cp.length) return;
      $$('.ba-im', ov).forEach(function (im) { img(sets[im.getAttribute('data-k') === 'a' ? A : B][pose]).then(function (u) { im.src = u; }).catch(function () {}); });
      var st = $('.ba-stage', ov);
      if (st) {
        var set = function (x) { pos = Math.max(0, Math.min(100, x)); st.style.setProperty('--p', pos + '%'); }, down = false;
        var at = function (e) { var r = st.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 100); };
        st.addEventListener('pointerdown', function (e) { down = true; st.setPointerCapture && st.setPointerCapture(e.pointerId); at(e); });
        st.addEventListener('pointermove', function (e) { if (down) at(e); });
        st.addEventListener('pointerup', function () { down = false; }); st.addEventListener('pointercancel', function () { down = false; });
        /* one sweep on open so the client sees it moves */
        if (first && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
          var t0 = null, k = [50, 78, 22, 50];
          var step = function (ts) { if (!t0) t0 = ts; var f = (ts - t0) / 1400; if (f >= 1 || down) { if (!down) set(50); return; } var i = Math.min(2, Math.floor(f * 3)), g = f * 3 - i; g = g < .5 ? 2 * g * g : 1 - Math.pow(-2 * g + 2, 2) / 2; set(k[i] + (k[i + 1] - k[i]) * g); requestAnimationFrame(step); };
          setTimeout(function () { requestAnimationFrame(step); }, 450);
        }
      }
      $('#ba-save', ov).onclick = function () { save(wa, wb, dw); };
    }
    function load(u) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = u; }); }
    function cover(c, im, x, y, w, h) {
      var s = Math.max(w / im.width, h / im.height), sw = w / s, sh = h / s;
      c.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
    }
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function save(wa, wb, dw) {
      var b = $('#ba-save', ov); b.disabled = true; b.textContent = 'عم تتجهّز الصورة...';
      var fonts = document.fonts && document.fonts.load ? Promise.all(['900 64px Cairo, -apple-system, "Segoe UI", sans-serif', '700 34px Cairo, -apple-system, "Segoe UI", sans-serif', '40px "SF Sports Night"'].map(function (f) { return document.fonts.load(f, 'قبل GM'); })).catch(function () {}) : Promise.resolve();
      Promise.all([img(sets[A][pose]).then(load), img(sets[B][pose]).then(load), load('/assets/img/logo.png').catch(function () { return null; }), fonts]).then(function (r) {
        var cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350; var c = cv.getContext('2d'), G = '#ffb800';
        c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, 1080, 1350);
        var g = c.createRadialGradient(540, 1350, 50, 540, 1350, 900); g.addColorStop(0, 'rgba(255,184,0,.16)'); g.addColorStop(1, 'rgba(255,184,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 1080, 1350);
        if (r[2]) { var lh = 74, lw = r[2].width * lh / r[2].height; c.drawImage(r[2], 60, 48, lw, lh); }
        c.direction = 'rtl'; c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = '900 52px Cairo, -apple-system, "Segoe UI", sans-serif'; c.fillText('رحلة التحوّل', 1020, 104);
        var PW = 474, PH = 632, PY = 170, XR = 1080 - 60 - PW, XL = 60;
        [[r[0], XR, 'قبل', A], [r[1], XL, 'بعد', B]].forEach(function (q, i) {
          c.save(); rr(c, q[1], PY, PW, PH, 28); c.clip(); cover(c, q[0], q[1], PY, PW, PH);
          var sh = c.createLinearGradient(0, PY + PH - 170, 0, PY + PH); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.78)'); c.fillStyle = sh; c.fillRect(q[1], PY + PH - 170, PW, 170); c.restore();
          c.lineWidth = 4; c.strokeStyle = i ? G : 'rgba(255,255,255,.25)'; rr(c, q[1], PY, PW, PH, 28); c.stroke();
          c.textAlign = 'center'; c.direction = 'rtl'; c.fillStyle = i ? G : '#fff'; c.font = '900 56px Cairo, -apple-system, "Segoe UI", sans-serif'; c.fillText(q[2], q[1] + PW / 2, PY + PH - 62);
          c.direction = 'ltr'; c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '700 26px Cairo, sans-serif'; c.fillText(q[3], q[1] + PW / 2, PY + PH - 24);
        });
        /* arrow between the two photos, pointing from قبل (right) to بعد (left) */
        c.fillStyle = G; c.beginPath(); c.arc(540, PY + PH / 2, 38, 0, 7); c.fill();
        c.fillStyle = '#000'; c.beginPath(); c.moveTo(522, PY + PH / 2); c.lineTo(552, PY + PH / 2 - 18); c.lineTo(552, PY + PH / 2 + 18); c.closePath(); c.fill();
        c.direction = 'rtl'; c.textAlign = 'center';
        if (dw !== null) {
          c.fillStyle = '#fff'; c.font = '700 40px Cairo, -apple-system, "Segoe UI", sans-serif'; c.fillText('خلال ' + weeks(), 540, 900);
          c.fillStyle = G; c.font = '900 120px Cairo, sans-serif'; c.direction = 'ltr'; c.fillText((dw > 0 ? '+' : '') + dw + ' kg', 540, 1040);
          c.fillStyle = 'rgba(255,255,255,.7)'; c.font = '700 34px Cairo, sans-serif'; c.fillText(wa + '  →  ' + wb, 540, 1100);
        } else {
          c.fillStyle = G; c.font = '900 96px Cairo, -apple-system, "Segoe UI", sans-serif'; c.fillText(weeks(), 540, 980);
          c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '700 38px Cairo, -apple-system, "Segoe UI", sans-serif'; c.fillText('من الالتزام', 540, 1045);
        }
        c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(60, 1180, 960, 2);
        c.direction = 'ltr'; c.textAlign = 'center'; c.fillStyle = G; c.font = '40px "SF Sports Night", sans-serif'; c.fillText('GM COACH', 540, 1262);
        c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '700 26px Cairo, sans-serif'; c.fillText('ONLINE COACHING · GEORGE MOUSA', 540, 1306);
        cv.toBlob(function (bl) {
          b.disabled = false; b.textContent = '📤 احفظ صورة المقارنة';
          if (!bl) return toast('ما زبطت الصورة، جرب مرة تانية');
          var u = URL.createObjectURL(bl), f = null, name = 'GM-قبل-وبعد-' + B + '.jpg';
          try { f = new File([bl], name, { type: 'image/jpeg' }); } catch (e) {}
          var can = f && navigator.canShare && navigator.canShare({ files: [f] });
          sheet('<div class="h2">صورة المقارنة</div><img class="phbig" src="' + u + '" alt="قبل وبعد">' +
            '<div class="grid2" style="margin-top:10px">' + (can ? '<button class="btn gold block" id="ba-sh">مشاركة / حفظ</button>' : '') + '<a class="btn block' + (can ? '' : ' gold') + '" href="' + u + '" download="' + name + '">تحميل</a></div>' +
            '<p class="muted" style="font-size:12px;text-align:center;margin:8px 0 0">إذا ما زبط التحميل: اضغط مطوّل على الصورة واختار حفظ.</p>', function (bd) {
            var s = $('#ba-sh', bd); if (s) s.onclick = function () { navigator.share({ files: [f], title: 'قبل وبعد' }).catch(function () {}); };
          });
        }, 'image/jpeg', .92);
      }).catch(function () { b.disabled = false; b.textContent = '📤 احفظ صورة المقارنة'; toast('ما قدرنا نحمّل الصور، تأكد من الإنترنت'); });
    }
    ov.innerHTML = '<div class="ba-top"><button class="ba-x" aria-label="إغلاق">✕</button><b>قبل وبعد</b><span></span></div><div class="spinner"></div>'; $('.ba-x', ov).onclick = close;
    S.rest('coach_checkins', 'select=day,w:data->>weight&client_id=eq.' + uid + '&day=gte.' + addDays(dates[0], -10) + '&order=day').catch(function () { return []; })
      .then(function (r) { W = r || []; draw(true); });
  }

  window.GM = { photosUI: photosUI, Session: Session, media: media, shrink: shrink, $: $, $$: $$, esc: esc, dstr: dstr, parseD: parseD, addDays: addDays,
    today: today, diffDays: diffDays, WD: WD, toast: toast, errText: errText, sheet: sheet, closeSheet: closeSheet, ytId: ytId, pad: pad };
})();
