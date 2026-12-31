/* GM Coach — coach dashboard */
(function () {
  'use strict';
  // بلا زوم بإصبعين على الموبايل (Safari بيتجاهل user-scalable=no)
  ['gesturestart', 'gesturechange'].forEach(function (e) { document.addEventListener(e, function (ev) { ev.preventDefault(); }, { passive: false }); });
  document.addEventListener('touchmove', function (ev) { if (ev.touches && ev.touches.length > 1) ev.preventDefault(); }, { passive: false });
  var G = window.GM, $ = G.$, $$ = G.$$, esc = G.esc;
  var S = new G.Session('gmc_coach');
  var APP_URL = 'https://coach.georgemousa.com';
  var PKG = { m1: 'شهري 49$', m3: '3 أشهر 99$', m6: '6 أشهر 149$', apex: 'برايفت APEX (6 أسابيع)', apex_duo: 'برايفت APEX ثنائي', free: 'مجاني' };
  var PKG_DAYS = { m1: 30, m3: 91, m6: 182, apex: 42, apex_duo: 42 };
  var MUSCLES = ['صدر', 'ظهر', 'أكتاف', 'باي', 'تراي', 'سواعد', 'أرجل', 'أرداف', 'بطن', 'ترابيس', 'سمانة', 'كارديو', 'جسم كامل'];
  var EX = null;            // all exercises [{...}]
  var dirty = false;
  var NATIVE = window.GMNative || null;   // Android dashboard APK bridge: polls coach_inbox natively
  function nativeOn() { try { return !!(NATIVE && NATIVE.hasSession && NATIVE.hasSession()); } catch (e) { return false; } }
  window.GMA = { render: function () { G.toast('الإشعارات تفعّلت ✓'); try { NATIVE.notify('إشعار تجربة ✅', 'إشعارات لوحة التحكم شغالة عالتابلت.'); } catch (e) {} route(); }, fail: function () { G.toast('ما زبط، تأكد من كلمة المرور'); } };

  function exById(id) { if (!EX) return null; for (var i = 0; i < EX.length; i++) if (EX[i].id === id) return EX[i]; return null; }
  function loadEx(force) {
    if (EX && !force) return Promise.resolve(EX);
    return S.rest('coach_exercises', 'select=*&order=muscle.asc,name_ar.asc').then(function (r) { EX = r || []; return EX; });
  }
  function thumb(e, g) { if (!e) return ''; var p = g === 'female' ? (e.image_female || e.image_male) : (e.image_male || e.image_female); return p ? '<img loading="lazy" src="' + esc(G.media(p)) + '" alt="">' : 'بدون صورة'; }

  /* ---------- auth ---------- */
  function renderLogin(msg) {
    $('#app').innerHTML = '<form class="login" id="lf"><img class="logo" src="../assets/img/logo.png" alt="GM"><h1 class="h1" style="text-align:center">لوحة التحكم</h1><div class="sub">GM COACH</div>' +
      '<label class="field"><span>اسم المستخدم</span><input class="input" name="u" dir="ltr" autocapitalize="none" autocomplete="username" required></label>' +
      '<label class="field"><span>كلمة المرور</span><input class="input" name="p" type="password" dir="ltr" autocomplete="current-password" required></label>' +
      '<button class="btn gold block">دخول</button>' + (msg ? '<p class="red" style="text-align:center">' + esc(msg) + '</p>' : '') + '</form>';
    $('#lf').onsubmit = function (e) {
      e.preventDefault(); var f = e.target;
      var nu = f.u.value, np = f.p.value;
      S.login(nu, np).then(function () { if (NATIVE && NATIVE.login) try { NATIVE.login(nu, np); } catch (e) {} }).then(checkCoach).catch(function (er) { G.toast(G.errText(er)); });
    };
  }
  function checkCoach() {
    return S.rest('coaches', 'select=user_id&user_id=eq.' + S.a.uid).then(function (r) {
      if (!r || !r.length) { S.clear(); renderLogin('هالحساب مو حساب مدرب'); return; }
      route();
      if ('Notification' in window && Notification.permission === 'granted') coachPush(false);
    });
  }

  /* ---------- router ---------- */
  function route() {
    if (!S.a) return renderLogin();
    var h = location.hash.replace(/^#\/?/, '').split('/');
    var page = h[0] || 'clients';
    if (page === 'client' && h[1]) return clientPage(h[1], h[2] || 'overview');
    if (page === 'ex') return exPage();
    if (page === 'dishes') return dishPage();
    if (page === 'm3d') return m3dPage();
    if (page === 'tpl' && h[1]) return tplEdit(+h[1]);
    if (page === 'tpl') return tplPage();
    if (page === 'inbox') return inboxPage(h[1] || 'me');
    if (page === 'gym') return gymPage(h[1]);
    return clientsPage();
  }
  window.addEventListener('hashchange', function () {
    if (dirty && !confirm('في تعديلات ما انحفظت. بدك تطلع بدون حفظ؟')) { dirty = false; return; }
    dirty = false; route();
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  function shell(active, body) {
    $('#app').innerHTML = '<div class="wrap wide"><div class="top"><div class="brand"><img src="../assets/img/logo.png" alt="GM"><div><b>لوحة التحكم</b><small>GM COACH</small></div></div>' +
      '<div style="display:flex;gap:6px">' + (NATIVE ? '<button class="btn sm' + (nativeOn() ? ' gold' : ' ghost') + '" id="ntf-n">🔔 ' + (nativeOn() ? 'مفعّلة' : 'فعّل الإشعارات') + '</button>' : 'Notification' in window && 'PushManager' in window ? '<button class="btn sm' + (Notification.permission === 'granted' ? ' gold' : ' ghost') + '" id="ntf" title="الإشعارات">🔔 ' + (Notification.permission === 'granted' ? 'مفعّلة' : 'فعّل الإشعارات') + '</button>' : '<button class="btn sm ghost" id="ntf-x">🔔 الإشعارات</button>') +
      '<button class="btn sm ghost" id="bk" title="تنزيل آخر نسخة احتياطية">💾 نسخة</button><button class="btn sm ghost" id="lo">خروج</button></div></div><nav class="nav">' +
      [['clients', 'المشتركين'], ['gym', '🏋️ الجيم'], ['ex', 'مكتبة التمارين'], ['dishes', '🍽️ مكتبة الأكلات'], ['m3d', '🧍 مكتبة الـ3D'], ['tpl', 'القوالب'], ['inbox', 'الإشعارات <span class="nbadge" id="nbadge"></span>']].map(function (n) { return '<a href="#' + n[0] + '" class="' + (active === n[0] ? 'on' : '') + '">' + n[1] + '</a>'; }).join('') +
      '</nav><div id="main">' + body + '</div></div>';
    $('#bk').onclick = function () {
      G.toast('لحظة...');
      S.rest('coach_backups', 'select=taken_at,data&order=taken_at.desc&limit=1').then(function (r) {
        if (!r || !r[0]) return G.toast('ما في نسخة بعد');
        var d = new Date(r[0].taken_at), name = 'gm-coach-backup-' + d.toISOString().slice(0, 10) + '.json';
        var url = URL.createObjectURL(new Blob([JSON.stringify(r[0].data)], { type: 'application/json' }));
        var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        G.toast('نزلت نسخة ' + d.toLocaleDateString('ar-SY') + ' ✓ خليها بمكان آمن');
      }, function () { G.toast('ما زبط التنزيل، جرّب كمان مرة'); });
    };
    $('#lo').onclick = function () { S.clear(); if (NATIVE && NATIVE.logout) try { NATIVE.logout(); } catch (e) {} renderLogin(); };
    var nn = $('#ntf-n'); if (nn) nn.onclick = function () {
      if (nativeOn()) { try { NATIVE.requestPermission(); NATIVE.notify('إشعار تجربة ✅', 'إشعارات لوحة التحكم شغالة عالتابلت.'); } catch (e) {} return G.toast('مفعّلة ✓ بيوصلك الملخص الليلي وتنبيهات التجديد (ممكن يتأخر لربع ساعة)'); }
      G.sheet('<h3 class="h3">فعّل إشعارات التابلت</h3><p class="muted" style="font-size:13.5px">دخّل كلمة مرور حساب المدرب مرة وحدة، فالتطبيق بيفحص إشعاراتك لحاله كل ربع ساعة تقريباً حتى لو كان مسكّر.</p>' +
        '<form id="nlf"><label class="field"><span>اسم المستخدم</span><input class="input" name="u" dir="ltr" autocapitalize="none" value="coach" required></label><label class="field"><span>كلمة المرور</span><input class="input" name="p" type="password" dir="ltr" required></label><button class="btn gold block">فعّل</button></form>', function () {
        $('#nlf').onsubmit = function (e) { e.preventDefault(); try { NATIVE.login(e.target.u.value, e.target.p.value); } catch (x) {} G.closeSheet(); G.toast('لحظة...'); };
      });
    };
    unread();
    var nx = $('#ntf-x'); if (nx) nx.onclick = function () { G.toast(/iPhone|iPad/.test(navigator.userAgent) ? 'عالآيفون: افتح اللوحة من Safari، كبسة المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»، وافتحها من الأيقونة الجديدة وكبس هالزر' : 'هالمتصفح ما بيدعم الإشعارات. افتح coach.georgemousa.com/admin من Chrome (مو من تطبيق APK)'); };
    var nb = $('#ntf'); if (nb) nb.onclick = function () {
      if (Notification.permission === 'denied') return G.toast('الإشعارات ممنوعة من إعدادات المتصفح لهالموقع، فعّلها من هنيك');
      Notification.requestPermission().then(function (p) {
        if (p !== 'granted') return G.toast('ما انسمح بالإشعارات');
        nb.disabled = true;
        return coachPush(true).then(function (ok) { nb.disabled = false; G.toast(ok ? 'تفعّلت ✓ رح يوصلك إشعار تجربة' : 'ما زبط التفعيل، جرّب من Chrome'); route(); });
      });
    };
  }
  function b64u(k) { var p = '='.repeat((4 - k.length % 4) % 4), r = atob((k + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function coachPush(test) {
    if (!('PushManager' in window) || !navigator.serviceWorker || Notification.permission !== 'granted' || !S.a) return Promise.resolve(false);
    return Promise.all([navigator.serviceWorker.register('sw.js', { scope: './' }).then(function () { return navigator.serviceWorker.ready; }), S.api('/functions/v1/coach-push')]).then(function (r) {
      var reg = r[0], key = r[1] && r[1].publicKey; if (!key) return false;
      return reg.pushManager.getSubscription().then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }); })
        .then(function (sub) { var j = sub.toJSON(); return S.upsert('coach_coach_subs', { endpoint: j.endpoint, coach_id: S.a.uid, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 200) }, 'endpoint'); })
        .then(function () { return test ? S.api('/functions/v1/coach-push', { method: 'POST', body: { kind: 'coach_test' } }) : null; }).then(function () { return true; });
    }).catch(function () { return false; });
  }
  function loading(active) { shell(active, '<div class="spinner"></div>'); }
  function fail(e) { $('#main').innerHTML = '<div class="empty">' + esc(G.errText(e)) + '</div>'; }

  /* ---------- gym mode: George trains a private client on the tablet and logs for them ---------- */
  var GYM = null, gymTm = null, gymSave = {}, GYMS = {}, PAIR = [], gymPick = null;
  function gN(x) { return parseFloat(String(x == null ? '' : x).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; }).replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).replace(/[٫,]/, '.')) || 0; }
  function gTimed(it, e) { return !!(e && e.hold) || /\d\s*ث|ثاني|ثوان|دقيق|sec|min/i.test(String(it.reps || '')); }
  function gRest(it) { var s = String(it.rest || ''), m = s.match(/\d+(\.\d+)?/); if (!m) return 90; var v = parseFloat(m[0]); return /د|min/i.test(s) && v < 10 ? Math.round(v * 60) : v; }
  function isBW(e) { return e && (e.bw === true || (e.bw == null && e.muscle === 'بطن' && /وزن الجسم/.test(e.equipment || ''))); }
  function gScore(s, timed) { if (!s) return 0; var w = gN(s.w), r = gN(s.r), t = gN(s.t); return timed ? t : w > 0 ? w * (1 + r / 30) : r; }
  function gSet(s, timed) { if (!s) return ''; return timed ? (s.t ? gN(s.t) + 'ث' : '') : (s.w || s.r ? (gN(s.w) ? gN(s.w) + '×' : '') + (gN(s.r) || '-') : ''); }
  function gPh(v, d) { return v && gN(v) ? String(gN(v)) : (v || d); }
  function gDays(P) { return (P && P.data && P.data.days) || []; }
  function gIdx(P, ck, t) {
    var ds = gDays(P), d = P && P.data, r = d && d.rotation && d.rotation.start && (d.rotation.weekdays || []).length ? d.rotation : null;
    var y = ck[G.addDays(t, -1)], c = ck[t] || {};
    if (y && y.postpone != null && ds[+y.postpone] && !c.useOrig) return +y.postpone;
    var wd = G.parseD(t).getDay();
    if (r) { if (t < r.start || r.weekdays.indexOf(wd) < 0) return -1; var n = 0, dd = r.start; for (var k = 0; k < 4000 && dd < t; k++) { if (r.weekdays.indexOf(G.parseD(dd).getDay()) >= 0) n++; dd = G.addDays(dd, 1); } return n % ds.length; }
    for (var i = 0; i < ds.length; i++) if ((ds[i].weekdays || []).indexOf(wd) >= 0) return i;
    return -1;
  }
  function gLoad(uid, t) {
    return Promise.all([S.rest('coach_clients', 'select=*&user_id=eq.' + uid), S.rest('coach_programs', 'select=*&kind=eq.training&client_id=eq.' + uid),
      S.rest('coach_checkins', 'select=day,data&client_id=eq.' + uid + '&day=gte.' + G.addDays(t, -1)),
      S.rest('coach_logs', 'select=day,exercise_id,sets&client_id=eq.' + uid + '&order=day.desc&limit=800')]).then(function (r) {
      var c = (r[0] || [])[0]; if (!c) throw new Error('المشترك مو موجود');
      var ck = {}; (r[2] || []).forEach(function (x) { ck[x.day] = x.data || {}; });
      var P = (r[1] || [])[0] || null, di = gIdx(P, ck, t);
      var st = { c: c, P: P, ck: ck, logs: r[3] || [], di: di, swaps: ((ck[t] || {}).swaps) || {}, done: {}, day: t, tm: null, note: '' };
      if (st.di < 0 && gDays(P).length) st.di = 0, st.rest = true;
      return st;
    });
  }
  function gymPage(arg) {
    var t = G.today(), ids = String(arg || '').split(',').filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 2);
    var keep = {}; ids.forEach(function (u) { if (PAIR.indexOf(u) >= 0 && GYMS[u] && GYMS[u].day === t) keep[u] = GYMS[u]; });
    if (!Object.keys(keep).length && gymTm) { clearInterval(gymTm); gymTm = null; }
    GYMS = keep; PAIR = ids;
    loading('gym');
    if (!ids.length) { GYM = null; return gymList(); }
    Promise.all([loadEx()].concat(ids.map(function (u) { return GYMS[u] ? Promise.resolve(GYMS[u]) : gLoad(u, t); }))).then(function (r) {
      ids.forEach(function (u, i) { GYMS[u] = r[i + 1]; });
      GYM = (GYM && GYMS[GYM.c.user_id]) || GYMS[ids[0]];
      gymRender(); gTick();
    }).catch(fail);
  }
  function gymList() {
    var t = G.today();
    Promise.all([S.rest('coach_clients', 'select=user_id,name,package,active,gender&active=eq.true&order=name.asc'), S.rest('coach_programs', 'select=client_id,data&kind=eq.training&client_id=not.is.null'),
      S.rest('coach_checkins', 'select=client_id,day,data&day=gte.' + G.addDays(t, -1))]).then(function (r) {
      var pr = {}, ck = {}; (r[1] || []).forEach(function (p) { pr[p.client_id] = p; });
      (r[2] || []).forEach(function (x) { (ck[x.client_id] = ck[x.client_id] || {})[x.day] = x.data || {}; });
      var row = function (c) { var P = pr[c.user_id], i = P ? gIdx(P, ck[c.user_id] || {}, t) : -1, d = gDays(P)[i];
        var on = gymPick && gymPick.indexOf(c.user_id) >= 0;
        return '<a class="cl' + (on ? ' gpick' : '') + '" href="#gym/' + c.user_id + '" data-gu="' + c.user_id + '"><div><div class="nm">' + esc(c.name) + '</div><div class="sub">' + (!P ? 'ما في خطة تدريب' : d ? 'اليوم: ' + esc(d.title || ('اليوم ' + (i + 1))) : 'اليوم راحة حسب الخطة') + '</div></div>' +
          (gymPick ? '<span class="btn sm ' + (on ? 'gold' : 'ghost') + '">' + (on ? '✓ ' + (gymPick.indexOf(c.user_id) + 1) : 'اختار') + '</span>' : '<span class="btn sm gold">ابدأ ▶</span>') + '</a>'; };
      var cl = r[0] || [], pv = cl.filter(isPriv), ot = cl.filter(function (c) { return !isPriv(c); });
      $('#main').innerHTML = '<div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h2 class="h2" style="margin:0;flex:1">🏋️ وضع الجيم</h2><button class="btn sm ' + (gymPick ? 'gold' : 'ghost') + '" id="gpair">' + (gymPick ? '✕ إلغاء الثنائي' : '👥 تدريب ثنائي') + '</button></div>' +
        (gymPick ? '<p class="muted" style="margin-top:6px">اختار المشتركين اللي عم تمرّنهم مع بعض (2)، وبعدها اكبس «ابدأ».</p><button class="btn gold block" id="gpgo" style="margin-bottom:6px"' + (gymPick.length === 2 ? '' : ' disabled') + '>ابدأ مع الاتنين ▶ (' + gymPick.length + '/2)</button>'
          : '<p class="muted" style="margin-top:6px">اختار المشترك اللي معك هلق. بتسجّل أوزانه عنه وبتنحفظ بسجلّه وبيشوفها بتطبيقه.</p>') +
        '<h3 class="h3" style="margin:14px 0 8px">البرايفت</h3><div style="display:grid;gap:8px">' + (pv.length ? pv.map(row).join('') : '<div class="empty">ما في مشتركين برايفت فعّالين.</div>') + '</div>' +
        (ot.length ? '<details style="margin-top:16px"' + (gymPick && gymPick.some(function (u) { return ot.some(function (c) { return c.user_id === u; }); }) ? ' open' : '') + '><summary class="muted" style="cursor:pointer">باقي المشتركين (' + ot.length + ')</summary><div style="display:grid;gap:8px;margin-top:8px">' + ot.map(row).join('') + '</div></details>' : '');
      $('#gpair').onclick = function () { gymPick = gymPick ? null : []; gymList(); };
      var go = $('#gpgo'); if (go) go.onclick = function () { var p = gymPick; gymPick = null; location.hash = '#gym/' + p.join(','); };
      if (gymPick) $$('[data-gu]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var u = a.getAttribute('data-gu'), k = gymPick.indexOf(u);
        if (k >= 0) gymPick.splice(k, 1); else if (gymPick.length < 2) gymPick.push(u); else { G.toast('اخترت تنين. شيل واحد لتختار غيره'); return; } gymList(); }; });
    }).catch(fail);
  }
  function gLast(exId) { var t = G.today(); for (var i = 0; i < GYM.logs.length; i++) { var l = GYM.logs[i]; if (l.exercise_id === exId && l.day < t && (l.sets || []).some(function (s) { return s && (s.w || s.r || s.t); })) return l; } return null; }
  function gToday(exId) { var t = G.today(); for (var i = 0; i < GYM.logs.length; i++) { var l = GYM.logs[i]; if (l.exercise_id === exId && l.day === t) return l.sets || []; } return []; }
  function gBest(exId, timed, st) { var t = G.today(), b = 0; (st || GYM).logs.forEach(function (l) { if (l.exercise_id === exId && l.day < t) (l.sets || []).forEach(function (s) { var v = gScore(s, timed); if (v > b) b = v; }); }); return b; }
  function gEx(it, i) { var sw = GYM.swaps[GYM.di + '-' + i]; return (sw && exById(+sw)) || exById(it.ex) || { id: it.ex, name_ar: it.name || 'تمرين' }; }
  function gymRender() {
    var c = GYM.c, ds = gDays(GYM.P), d = ds[GYM.di], g = c.gender === 'female' ? 'female' : 'male';
    var h = '<div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><a class="btn sm ghost" href="#gym">→ المشتركين</a><h2 class="h2" style="margin:0;flex:1">' + esc(c.name) + '</h2><a class="btn sm ghost" href="#client/' + c.user_id + '/training">الخطة</a></div>';
    if (PAIR.length > 1) h = '<div class="gpair">' + PAIR.map(function (u) { var x = GYMS[u]; if (!x) return ''; var xd = gDays(x.P)[x.di];
      return '<button class="gpt' + (x === GYM ? ' on' : '') + '" data-gp="' + u + '"><b>' + esc(x.c.name.split(' ')[0]) + '</b><small>' + esc(xd ? (xd.title || '') : 'ما في خطة') + '</small><span class="gptm" id="gptm-' + u + '" dir="ltr"></span></button>'; }).join('') + '</div>' + h;
    if (!ds.length) { $('#main').innerHTML = h + '<div class="empty">ما في خطة تدريب لهالمشترك.</div>'; gBindPair(); return; }
    h += (GYM.rest ? '<p class="muted">اليوم مو يوم تمرين حسب خطته. اختار اليوم اللي بدك ياه:</p>' : '') +
      '<div class="chips" style="margin-top:10px">' + ds.map(function (x, i) { return '<button class="chip' + (i === GYM.di ? ' on' : '') + '" data-gd="' + i + '">' + esc(x.title || ('اليوم ' + (i + 1))) + '</button>'; }).join('') + '</div>';
    if (d.notes) h += '<p class="muted" style="font-size:13.5px">' + esc(d.notes) + '</p>';
    (d.items || []).forEach(function (it, i) {
      var e = gEx(it, i), timed = gTimed(it, e), bwm = !timed && isBW(e), last = gLast(e.id), tod = gToday(e.id), n = Math.max(parseInt(it.sets, 10) || 3, tod.length), img = g === 'female' ? (e.image_female || e.image_male) : (e.image_male || e.image_female);
      var ls = last ? last.sets.filter(function (s) { return s && (s.w || s.r || s.t); }) : [];
      h += '<div class="gx" data-gi="' + i + '" data-ex="' + e.id + '" data-timed="' + (timed ? 1 : 0) + '" data-rest="' + gRest(it) + '">' +
        '<div class="gh">' + (img ? '<img src="' + esc(G.media(img)) + '" alt="" loading="lazy">' : '<div class="gimg0">' + (i + 1) + '</div>') +
        '<div style="flex:1;min-width:0"><div class="gnm">' + (i + 1) + '. ' + esc(e.name_ar) + (GYM.swaps[GYM.di + '-' + i] ? ' <small class="gold">(بديل)</small>' : '') + '</div>' +
        '<div class="muted" style="font-size:13px">' + esc((it.sets || '-') + ' × ' + (it.reps || '-')) + ' · راحة ' + esc(it.rest || gRest(it) + 'ث') + (it.note ? ' · ' + esc(it.note) : '') + '</div>' +
        '<div class="glast">' + (ls.length ? 'آخر مرة (' + esc(last.day.slice(5).replace('-', '/')) + '): <b dir="ltr">' + ls.map(function (s) { return gSet(s, timed); }).join(' · ') + '</b>' : 'أول مرة بهالتمرين') + '</div></div>' +
        (window.GM_3D && GM_3D.has(e) ? '<button class="btn sm gold" data-g3d="' + esc(e.m3d) + '" data-nm="' + esc(e.name_ar) + '" title="شرح 3D">🧍 3D</button>' : '') +
        '<button class="btn sm ghost" data-gsw="' + i + '" title="بدّل التمرين">🔄</button></div><div class="gsets">';
      for (var k = 0; k < n; k++) {
        var s = tod[k] || {}, p = ls[k] || ls[ls.length - 1] || {}, ok = !!(s.w || s.r || s.t);
        h += '<div class="gs' + (ok ? ' ok' : '') + '" data-k="' + k + '"><span class="gk">' + (k + 1) + '</span>' +
          (timed ? '<input class="input" inputmode="decimal" data-f="t" value="' + esc(s.t || '') + '" placeholder="' + esc(gPh(p.t, 'ثواني')) + '"><span class="muted">ث</span>'
            : bwm ? '<input class="input" inputmode="numeric" data-f="r" value="' + esc(s.r || '') + '" placeholder="' + esc(gPh(p.r, 'عدّات')) + '"><span class="muted">عدّة</span>'
            : '<input class="input" inputmode="decimal" data-f="w" value="' + esc(s.w || '') + '" placeholder="' + esc(gPh(p.w, 'كغ')) + '"><span class="muted">×</span><input class="input" inputmode="numeric" data-f="r" value="' + esc(s.r || '') + '" placeholder="' + esc(gPh(p.r, 'عدّات')) + '">') +
          '<button class="gok" data-gok aria-label="خلصت الجولة">✓</button></div>';
      }
      h += '</div><button class="btn sm ghost" data-gadd style="margin-top:6px">+ جولة</button></div>';
    });
    h += '<label class="field" style="margin-top:14px"><span>ملاحظة عن الجلسة (بتنحفظ بملاحظاتك الخاصة عن المشترك)</span><textarea class="input" id="gnote" placeholder="مثلاً: ركبته وجعته بالسكوات، خففنا الوزن">' + esc(GYM.note || '') + '</textarea></label>' +
      '<button class="btn gold block" id="gend" style="margin-top:10px">✓ خلّصت ' + (PAIR.length > 1 ? 'جلسة ' + esc(c.name.split(' ')[0]) : 'الجلسة') + '</button><div style="height:90px"></div>' +
      '<div class="gtm" id="gtm" hidden><b id="gtv">0:00</b><span class="muted" id="gtl"></span><button class="btn sm ghost" id="gt15">+15ث</button><button class="btn sm ghost" id="gtx">✕</button></div>';
    $('#main').innerHTML = h;
    $$('[data-gd]').forEach(function (b) { b.onclick = function () { GYM.di = +b.getAttribute('data-gd'); GYM.rest = false; gymRender(); }; });
    $$('.gx').forEach(function (box) {
      $$('input', box).forEach(function (inp) { inp.oninput = function () { gQueue(box); }; });
      $$('[data-gok]', box).forEach(function (b) { b.onclick = function () {
        var row = b.closest('.gs'); if (gUndo(box, row)) return; $$('input', row).forEach(function (inp) { if (!inp.value.trim() && inp.placeholder && /\d/.test(inp.placeholder)) inp.value = inp.placeholder; });
        row.classList.add('ok'); gSaveNow(box); gTimer(+box.getAttribute('data-rest'), $('.gnm', box).textContent);
        var nx = row.nextElementSibling && $('input', row.nextElementSibling); if (nx) nx.focus({ preventScroll: true });
      }; });
      $('[data-gadd]', box).onclick = function () { var sets = $('.gsets', box), last = sets.lastElementChild, cl = last.cloneNode(true), k = sets.children.length; cl.setAttribute('data-k', k); cl.classList.remove('ok'); $('.gk', cl).textContent = k + 1; $$('input', cl).forEach(function (x) { x.value = ''; }); sets.appendChild(cl); gymRender.bindRow(box, cl); };
      $('[data-gsw]', box).onclick = function () { gSwap(+box.getAttribute('data-gi'), +box.getAttribute('data-ex')); };
      var b3 = $('[data-g3d]', box); if (b3) b3.onclick = function () { GM_3D.open({ m3d: b3.getAttribute('data-g3d'), name_ar: b3.getAttribute('data-nm') }, g); };
    });
    $('#gend').onclick = gEnd;
    $('#gnote').oninput = function () { GYM.note = this.value; };
    $('#gt15').onclick = function () { if (GYM.tm) { GYM.tm.end += 15000; GYM.tm.fired = false; } gTick(); };
    $('#gtx').onclick = function () { GYM.tm = null; gTick(); };
    gBindPair(); gTick();
  }
  function gBindPair() {
    $$('[data-gp]').forEach(function (b) { b.onclick = function () { var x = GYMS[b.getAttribute('data-gp')]; if (!x || x === GYM) return; gFlush(); GYM = x; gymRender(); window.scrollTo(0, 0); }; });
  }
  function gFlush() { /* save anything typed but not yet saved before switching client */
    $$('.gx').forEach(function (box) { var k = GYM.c.user_id + ':' + box.getAttribute('data-ex'); if (gymSave[k]) gSaveNow(box, true, GYM); });
  }
  gymRender.bindRow = function (box, row) {
    $$('input', row).forEach(function (inp) { inp.oninput = function () { gQueue(box); }; });
    $('[data-gok]', row).onclick = function () { if (gUndo(box, row)) return; $$('input', row).forEach(function (inp) { if (!inp.value.trim() && inp.placeholder && /\d/.test(inp.placeholder)) inp.value = inp.placeholder; }); row.classList.add('ok'); gSaveNow(box); gTimer(+box.getAttribute('data-rest'), $('.gnm', box).textContent); };
  };
  function gQueue(box) { var st = GYM, k = st.c.user_id + ':' + box.getAttribute('data-ex'); clearTimeout(gymSave[k]); gymSave[k] = setTimeout(function () { gSaveNow(box, true, st); }, 900); }
  function gSaveNow(box, quiet, st) {
    st = st || GYM;
    var id = +box.getAttribute('data-ex'), timed = box.getAttribute('data-timed') === '1', t = G.today(), k = st.c.user_id + ':' + id; clearTimeout(gymSave[k]); delete gymSave[k];
    var sets = $$('.gs', box).map(function (row) { var s = {}; $$('input', row).forEach(function (inp) { var v = inp.value.trim(); if (v) s[inp.getAttribute('data-f')] = v; }); return s; });
    while (sets.length && !Object.keys(sets[sets.length - 1]).length) sets.pop();
    var prev = gBest(id, timed, st), now = 0; sets.forEach(function (s) { var v = gScore(s, timed); if (v > now) now = v; });
    st.logs = st.logs.filter(function (l) { return !(l.day === t && l.exercise_id === id); }); st.logs.unshift({ day: t, exercise_id: id, sets: sets });
    S.upsert('coach_logs', { client_id: st.c.user_id, day: t, exercise_id: id, sets: sets, updated_at: new Date().toISOString() }, 'client_id,day,exercise_id')
      .then(function () { if (!quiet) G.toast('انحفظ ✓'); }).catch(function () { G.toast('ما انحفظ، تأكد من الإنترنت'); });
    if (!quiet && prev > 0 && now > prev * 1.001 && !st.done[id]) { st.done[id] = 1; setTimeout(function () { G.toast('🏆 رقم قياسي جديد لـ ' + st.c.name.split(' ')[0] + '!'); }, 900); }
  }
  // George 2026-12-22: tapping a green ✓ again cancels that set (numbers kept as grey hints)
  function gUndo(box, row) {
    if (!row.classList.contains('ok')) return false;
    $$('input', row).forEach(function (inp) { if (inp.value.trim()) inp.placeholder = inp.value.trim(); inp.value = ''; });
    row.classList.toggle('ok', false); gSaveNow(box); GYM.tm = null; gTick(); G.toast('انلغت الجولة ' + (+row.getAttribute('data-k') + 1)); return true;
  }
  function gTimer(sec, label) { GYM.tm = { end: Date.now() + sec * 1000, label: label.replace(/^\d+\.\s*/, ''), fired: false }; gTick(); }
  function gTick() {
    if (!/^#gym\//.test(location.hash)) { if (gymTm) clearInterval(gymTm); gymTm = null; return; }
    var any = false, now = Date.now();
    PAIR.forEach(function (u) { var x = GYMS[u]; if (!x || !x.tm) return;
      var l = Math.max(0, Math.round((x.tm.end - now) / 1000)), el = $('#gptm-' + u);
      if (el) { el.textContent = l ? Math.floor(l / 60) + ':' + G.pad(l % 60) : '✓ جاهز'; el.classList.toggle('end', l <= 5); }
      if (!l && !x.tm.fired) { x.tm.fired = true; x.tm.doneAt = now; gBeep(); if (navigator.vibrate) try { navigator.vibrate([300, 150, 300]); } catch (e) {}
        if (x !== GYM) G.toast('⏱️ خلصت راحة ' + x.c.name.split(' ')[0]); }
      if (x.tm.fired && now - x.tm.doneAt > 3000) { x.tm = null; if (el) el.textContent = ''; return; }
      any = true; });
    var box = $('#gtm');
    if (box) { var m = GYM && GYM.tm; box.hidden = !m;
      if (m) { var l = Math.max(0, Math.round((m.end - now) / 1000)); $('#gtv').textContent = Math.floor(l / 60) + ':' + G.pad(l % 60); box.classList.toggle('end', l <= 5);
        $('#gtl').textContent = 'راحة · ' + (PAIR.length > 1 ? GYM.c.name.split(' ')[0] + ' · ' : '') + m.label; } }
    if (any && !gymTm) gymTm = setInterval(gTick, 300);
    if (!any && gymTm) { clearInterval(gymTm); gymTm = null; }
  }
  function gBeep() { try { var A = window.AudioContext || window.webkitAudioContext, a = new A(); [0, .35, .7].forEach(function (d) { var o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.25, a.currentTime + d); o.start(a.currentTime + d); o.stop(a.currentTime + d + .2); }); } catch (e) {} }
  function gCheckin(patch) {
    var t = G.today(), uid = GYM.c.user_id;
    return S.rest('coach_checkins', 'select=data&client_id=eq.' + uid + '&day=eq.' + t).then(function (r) {
      var d = (r && r[0] && r[0].data) || {}; patch(d);
      return S.upsert('coach_checkins', { client_id: uid, day: t, data: d, updated_at: new Date().toISOString() }, 'client_id,day');
    });
  }
  function gSwap(i, cur) {
    var e = exById(cur) || {}, list = (EX || []).filter(function (x) { return x.id !== cur; });
    var same = e.pattern ? list.filter(function (x) { return x.pattern === e.pattern; }) : [];
    var draw = function (q) { var L = q ? list.filter(function (x) { return (x.name_ar + ' ' + (x.name_en || '')).toLowerCase().indexOf(q.toLowerCase()) >= 0; }) : same.length ? same : list.filter(function (x) { return x.muscle === e.muscle; }); L = L.slice(0, 40);
      return L.map(function (x) { return '<button class="btn ghost block" style="text-align:right;margin-bottom:6px" data-pick="' + x.id + '">' + esc(x.name_ar) + ' <small class="muted">' + esc(x.equipment || '') + '</small></button>'; }).join('') || '<div class="empty">ما في نتائج.</div>'; };
    G.sheet('<h3 class="h3">بدّل «' + esc(e.name_ar || 'التمرين') + '» لليوم بس</h3><p class="muted" style="font-size:13px">مثلاً إذا الجهاز مشغول. الخطة الأصلية ما بتتغيّر، والمشترك بيشوف البديل بتطبيقه اليوم.</p>' +
      (same.length ? '<p class="muted" style="font-size:12.5px;margin:0 0 8px">بدائل بنفس الحركة. بدك شي تاني؟ دوّر بالاسم.</p>' : '') + '<input class="input" id="gq" placeholder="دوّر على تمرين تاني..." style="margin-bottom:10px">' + (GYM.swaps[GYM.di + '-' + i] ? '<button class="btn sm danger" id="gsr" style="margin-bottom:10px">رجّع التمرين الأصلي</button>' : '') + '<div id="gl">' + draw('') + '</div>', function () {
      var bind = function () { $$('[data-pick]').forEach(function (b) { b.onclick = function () { set(+b.getAttribute('data-pick')); }; }); };
      var set = function (id) { if (id) GYM.swaps[GYM.di + '-' + i] = id; else delete GYM.swaps[GYM.di + '-' + i]; G.closeSheet(); gymRender();
        gCheckin(function (d) { d.swaps = d.swaps || {}; if (id) d.swaps[GYM.di + '-' + i] = id; else delete d.swaps[GYM.di + '-' + i]; }).catch(function () { G.toast('ما انحفظ التبديل'); }); };
      $('#gq').oninput = function () { $('#gl').innerHTML = draw($('#gq').value.trim()); bind(); };
      var r = $('#gsr'); if (r) r.onclick = function () { set(0); };
      bind();
    });
  }
  function gEnd() {
    $$('.gx').forEach(function (box) { if ($$('input', box).some(function (x) { return x.value.trim(); })) gSaveNow(box, true, GYM); });
    var note = $('#gnote').value.trim(), uid = GYM.c.user_id, me = GYM, t = G.today(), sets = 0, exs = 0;
    GYM.logs.forEach(function (l) { if (l.day === t) { var n = (l.sets || []).filter(function (s) { return s && (s.w || s.r || s.t); }).length; if (n) { exs++; sets += n; } } });
    var b = $('#gend'); b.disabled = true;
    var jobs = [gCheckin(function (d) { d.train = 'yes'; d.gym = { by: 'coach', day: GYM.di }; })];
    if (note) jobs.push(S.rest('coach_private_notes', 'select=note&client_id=eq.' + uid).then(function (r) {
      var old = (r && r[0] && r[0].note) || ''; return S.upsert('coach_private_notes', { client_id: uid, note: '🏋️ ' + t + ': ' + note + (old ? '\n' + old : ''), updated_at: new Date().toISOString() }, 'client_id');
    }));
    Promise.all(jobs).then(function () {
      G.toast('انحفظت جلسة ' + GYM.c.name.split(' ')[0] + ' ✓ ' + exs + ' تمارين، ' + sets + ' جولة');
      var rest = PAIR.filter(function (u) { return u !== uid; }); GYM.tm = null; delete GYMS[uid];
      GYM = rest.length ? GYMS[rest[0]] : null; location.hash = rest.length ? '#gym/' + rest.join(',') : '#gym'; })
      .catch(function (e) { b.disabled = false; G.toast(G.errText(e)); });
  }

  /* ---------- clients list ---------- */
  function score(c) {
    var s = 0, n = 0;
    if (c.train) { n++; s += c.train === 'no' ? 0 : 1; }
    if (c.food) { n++; s += (+c.food) / 100; }
    if (c.sleep) { n++; s += +c.sleep >= 7 ? 1 : +c.sleep >= 6 ? .5 : 0; }
    if (c.water) { n++; s += Math.min(1, (parseFloat(c.water) || 0) / 3); }
    return n ? Math.round(s / n * 100) : 0;
  }
  var CF = 'all', CQ = ''; // George 2026-12-22: search box + more filters on the clients list
  function normAr(x) { return String(x || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim(); }
  function isPriv(c) { return /^apex/.test(c.package || ''); }
  function isFree(c) { return !!c.is_free || c.package === 'free'; }
  /* ---------- today's private sessions (George 2026-12-02: "who do I have today and at what time") ----------
     time = coach_clients.pt_times[weekday] || pt_time (George 2026-12-20: different hour on some days), days = coach_clients.pt_days or, when empty, the training plan days (same logic as gym mode). */
  var PTD = 0;
  function t12(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return ''; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'ص' : 'م'); }
  function ptCard() {
    var box = $('#ptday'); if (!box) return;
    var t = G.today(), day = G.addDays(t, PTD), wd = G.parseD(day).getDay();
    Promise.all([S.rest('coach_clients', 'select=user_id,name,package,start_date,end_date,pt_time,pt_days,pt_times&active=eq.true&package=like.apex*'),
      S.rest('coach_programs', 'select=client_id,data&kind=eq.training&client_id=not.is.null'),
      S.rest('coach_checkins', 'select=client_id,day,data&day=gte.' + G.addDays(t, -1))]).then(function (r) {
      if (!$('#ptday')) return;
      var pr = {}, ck = {};
      (r[1] || []).forEach(function (p) { pr[p.client_id] = p; });
      (r[2] || []).forEach(function (x) { (ck[x.client_id] = ck[x.client_id] || {})[x.day] = x.data || {}; });
      var rows = (r[0] || []).filter(function (c) { return (!c.start_date || c.start_date <= day) && (!c.end_date || c.end_date >= day); }).map(function (c) {
        var P = pr[c.user_id], cks = ck[c.user_id] || {}, i = P ? gIdx(P, cks, day) : -1;
        var yd = cks[G.addDays(day, -1)] || {}, movedIn = yd.postpone != null && i >= 0 && i === +yd.postpone && !(cks[day] || {}).useOrig;
        if (!movedIn && (c.pt_days && c.pt_days.length ? c.pt_days.indexOf(wd) < 0 : i < 0)) return null;
        var x = cks[day] || {}, d = gDays(P)[i];
        return { c: c, i: i, pp: x.postpone != null, done: !!(x.gym || x.train === 'yes'), t: (c.pt_times && c.pt_times[wd]) || c.pt_time || '', w: d ? (d.title || 'اليوم ' + (i + 1)) + (movedIn ? ' (مأجّل من مبارح)' : '') : '',
          st: x.gym ? 'تمرّن ✓' : x.postpone != null ? 'تأجّل لبكرا ⏭' : x.train === 'yes' ? 'سجّل تمرين ✓' : '' };
      }).filter(Boolean).sort(function (a, b) { return (a.t || '99').localeCompare(b.t || '99'); });
      var slots = [], by = {};
      rows.forEach(function (x) { var k = x.t || '-'; if (!by[k]) { by[k] = []; slots.push(k); } by[k].push(x); });
      $('#ptday').innerHTML = '<div class="card" style="border-color:rgba(255,184,0,.45);margin-bottom:14px"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:17px;flex:1">🏋️ البرايفت ' + (PTD ? 'بكرا' : 'اليوم') + ' <span class="muted" style="font-size:13px;font-weight:400">' + G.WD[wd] + ' <span dir="ltr">' + day.slice(8) + '/' + day.slice(5, 7) + '</span></span></b>' +
        '<div class="chips" style="margin:0;padding:0"><button class="chip' + (PTD ? '' : ' on') + '" data-ptd="0">اليوم</button><button class="chip' + (PTD ? ' on' : '') + '" data-ptd="1">بكرا</button></div></div>' +
        (slots.length ? '<div style="display:grid;gap:8px;margin-top:10px">' + slots.map(function (k) {
          var xs = by[k], ids = xs.map(function (x) { return x.c.user_id; }).join(',');
          return '<div class="row" style="align-items:center;gap:10px;padding:8px 10px;border:1px solid #2a2a2a;border-radius:12px"><span class="pill y" style="flex:0 0 auto;min-width:74px;text-align:center">' + (k === '-' ? 'بدون وقت' : t12(k)) + '</span>' +
            '<div style="flex:1;min-width:0">' + xs.map(function (x) { return '<div><a href="#client/' + x.c.user_id + '" style="color:inherit;text-decoration:none"><b>' + esc(x.c.name.split(' ')[0]) + '</b></a> <span class="muted" style="font-size:12.5px">' + esc(x.w) + '</span>' + (x.st ? ' <span class="tg pd">' + x.st + '</span>' : '') +
              (!PTD && x.i >= 0 && !x.done ? ' <button class="lnk" style="font-size:12.5px" data-pp="' + x.c.user_id + '" data-pi="' + (x.pp ? -1 : x.i) + '" data-pn="' + esc(x.c.name.split(' ')[0]) + '">' + (x.pp ? '↩ إلغاء التأجيل' : '⏭ أجّل لبكرا') + '</button>' : '') + '</div>'; }).join('') + '</div>' +
            (PTD ? '' : '<a class="btn sm gold" style="flex:0 0 auto;text-decoration:none" href="#gym/' + ids + '">ابدأ ▶</a>') + '</div>';
        }).join('') + '</div>' : '<div class="muted" style="margin-top:8px">ما عندك برايفت ' + (PTD ? 'بكرا' : 'اليوم') + ' 😌</div>') +
        (rows.some(function (x) { return !x.t; }) ? '<div class="muted" style="font-size:12.5px;margin-top:8px">«بدون وقت»: افتح المشترك ← تعديل البيانات وحطّ وقت البرايفت.</div>' : '') + '</div>';
      $$('[data-ptd]').forEach(function (b) { b.onclick = function () { PTD = +b.getAttribute('data-ptd'); ptCard(); }; });
      /* coach postpones a client's workout to tomorrow (George 2026-12-02): same checkin field the client app uses (checkins[today].postpone = day index) */
      $$('[data-pp]').forEach(function (b) { b.onclick = function () {
        var uid = b.getAttribute('data-pp'), pi = +b.getAttribute('data-pi'), nm = b.getAttribute('data-pn');
        if (pi >= 0 && !confirm('تأجيل تمرين ' + nm + ' اليوم لبكرا؟ بيطلعله بالتطبيق إنه مأجّل.')) return;
        b.disabled = true;
        S.rest('coach_checkins', 'select=data&client_id=eq.' + uid + '&day=eq.' + t).then(function (r) {
          var d = (r && r[0] && r[0].data) || {};
          if (pi >= 0) { d.postpone = pi; delete d.useOrig; } else delete d.postpone;
          return S.upsert('coach_checkins', { client_id: uid, day: t, data: d, updated_at: new Date().toISOString() }, 'client_id,day');
        }).then(function () { G.toast(pi >= 0 ? 'تأجّل تمرين ' + nm + ' لبكرا ✓' : 'رجع تمرين ' + nm + ' لليوم ✓'); ptCard(); })
          .catch(function (e) { b.disabled = false; G.toast(G.errText(e)); });
      }; });
    }).catch(function () { var b = $('#ptday'); if (b) b.innerHTML = ''; });
  }
  function clientsPage() {
    loading('clients');
    var since = G.addDays(G.today(), -13);
    Promise.all([S.rest('coach_clients', 'select=*&order=active.desc,name.asc'), S.rest('coach_checkins', 'select=client_id,day,data&day=gte.' + since)]).then(function (r) {
      var cl = r[0] || [], ck = {}, t = G.today();
      (r[1] || []).forEach(function (c) { (ck[c.client_id] = ck[c.client_id] || {})[c.day] = c.data || {}; });
      var act = cl.filter(function (c) { return c.active; }), soon = 0, quiet = 0, sum = 0;
      var rows = act.map(function (c) {
        var m = ck[c.user_id] || {}, days7 = 0, sc = 0, dots = '', lastDay = null;
        for (var i = 13; i >= 0; i--) {
          var d = G.addDays(t, -i), x = m[d];
          if (x) { lastDay = d; var s = score(x); if (i < 7) { days7++; sc += s; } dots += '<i class="' + (s >= 75 ? 'g' : s >= 50 ? 'y' : 'r') + '"></i>'; } else dots += '<i></i>';
        }
        var adh = Math.round(days7 / 7 * (days7 ? sc / days7 : 0)), left = c.end_date ? G.diffDays(t, c.end_date) : null;
        var gap = lastDay ? G.diffDays(lastDay, t) : 99, lvl = gap >= 3 ? 'alert' : gap >= 2 || (left !== null && left <= 5) ? 'warn' : '';
        if (left !== null && left <= 7) soon++; if (gap >= 2) quiet++; sum += adh;
        return { c: c, left: left, gap: gap, html: '<a class="cl ' + lvl + '" href="#client/' + c.user_id + '"><div><div class="nm">' + esc(c.name) + ' <span class="tg ' + (isPriv(c) ? 'pv' : 'on') + '">' + (isPriv(c) ? 'برايفت' : 'أونلاين') + '</span><span class="tg ' + (isFree(c) ? 'fr' : 'pd') + '">' + (isFree(c) ? 'مجاني' : 'مدفوع') + '</span></div><div class="sub">' + esc(PKG[c.package] || c.package || '') +
          (left !== null ? ' · ' + (left < 0 ? '<span class="red">منتهي</span>' : 'باقي ' + left + ' يوم') : '') + ' · ' + (lastDay ? 'آخر تشيك ' + (gap === 0 ? 'اليوم' : 'من ' + gap + ' يوم') : 'ما في تشيكات') + '</div><div class="dots">' + dots + '</div></div>' +
          '<div class="sc ' + (adh >= 75 ? 'green' : adh >= 50 ? 'gold' : 'red') + '">' + adh + '%<small>التزام 7 أيام</small></div></a>' };
      });
      var inactive = cl.filter(function (c) { return !c.active; });
      $('#main').innerHTML = '<div id="ptday"></div><div class="kpis"><div class="kpi"><b>' + act.length + '</b><span>مشترك فعّال</span></div><div class="kpi"><b>' + (act.length ? Math.round(sum / act.length) : 0) + '%</b><span>متوسط الالتزام</span></div>' +
        '<div class="kpi"><b class="gold">' + soon + '</b><span>بينتهي خلال 7 أيام</span></div><div class="kpi"><b class="red">' + quiet + '</b><span>غايب يومين أو أكتر</span></div></div>' +
        '<div class="row" style="margin-bottom:12px"><button class="btn gold" id="add" style="flex:none">+ مشترك جديد</button><span></span></div>' +
        '<input class="input" id="cq" type="search" placeholder="🔍 ابحث بالاسم أو اسم المستخدم" autocomplete="off" style="margin-bottom:10px">' +
        '<div class="chips" id="cfil" style="flex-wrap:wrap"></div><div class="list" id="clist"></div>' +
        (inactive.length ? '<h3 class="muted" style="margin-top:20px">غير فعّالين</h3><div class="list">' + inactive.map(function (c) { return '<a class="cl" href="#client/' + c.user_id + '"><div class="nm muted">' + esc(c.name) + '</div></a>'; }).join('') + '</div>' : '');
      var FIL = [['all', 'الكل', function () { return true; }], ['priv', 'برايفت', isPriv], ['online', 'أونلاين', function (c) { return !isPriv(c); }], ['paid', 'مدفوع', function (c) { return !isFree(c); }], ['free', 'مجاني', isFree],
        ['soon', 'بينتهي قريباً', function (c, x) { return x.left !== null && x.left <= 7; }], ['quiet', 'غايب يومين+', function (c, x) { return x.gap >= 2; }], ['men', 'شباب', function (c) { return c.gender !== 'female'; }], ['women', 'بنات', function (c) { return c.gender === 'female'; }]];
      var inactRows = inactive.map(function (c) { return { c: c, left: null, gap: 0, html: '<a class="cl" href="#client/' + c.user_id + '"><div class="nm muted">' + esc(c.name) + ' <span class="muted" style="font-size:12px">(غير فعّال)</span></div></a>' }; });
      function hit(x) { if (!CQ) return true; var q = normAr(CQ); return normAr(x.c.name).indexOf(q) >= 0 || normAr(x.c.username).indexOf(q) >= 0 || String(x.c.phone || '').indexOf(CQ.replace(/\D/g, '') || '~') >= 0; }
      function draw() {
        var cur = FIL.filter(function (f) { return f[0] === CF; })[0] || FIL[0];
        $('#cfil').innerHTML = FIL.map(function (f) { return '<button class="chip' + (f[0] === cur[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + ' (' + rows.filter(function (x) { return hit(x) && f[2](x.c, x); }).length + ')</button>'; }).join('');
        var vis = rows.filter(function (x) { return hit(x) && cur[2](x.c, x); });
        if (CQ) vis = vis.concat(inactRows.filter(hit));
        $('#clist').innerHTML = vis.length ? vis.map(function (x) { return x.html; }).join('') : '<div class="empty">' + (CQ ? 'ما لقيت حدا بهالاسم.' : rows.length ? 'ما في مشتركين بهالتصنيف.' : 'ما في مشتركين بعد. ضيف أول مشترك.') + '</div>';
        [].forEach.call($('#cfil').querySelectorAll('button'), function (b) { b.onclick = function () { CF = b.getAttribute('data-f'); draw(); }; });
      }
      var qi = $('#cq'); qi.value = CQ;
      qi.oninput = function () { CQ = qi.value.trim(); draw(); };
      qi.onkeydown = function (e) { if (e.key === 'Enter') { var a = $('#clist a.cl'); if (a && $$('#clist a.cl').length === 1) location.hash = a.getAttribute('href'); } };
      draw(); ptCard();
      $('#add').onclick = function () { clientForm(null); };
    }).catch(fail);
  }

  function clientForm(c) {
    var isNew = !c; c = c || { gender: 'male', package: 'm3', start_date: G.today() };
    G.sheet('<div class="h2">' + (isNew ? 'مشترك جديد' : 'تعديل البيانات') + '</div><form id="cf">' +
      '<label class="field"><span>الاسم الكامل</span><input class="input" name="name" required value="' + esc(c.name || '') + '"></label>' +
      (isNew ? '<div class="grid2"><label class="field"><span>اسم المستخدم (إنكليزي)</span><input class="input" name="username" dir="ltr" autocapitalize="none" required pattern="[a-z0-9._-]{3,24}" placeholder="ryan"></label>' +
        '<label class="field"><span>كلمة المرور</span><input class="input" name="password" dir="ltr" required minlength="6" value="' + genPw() + '"></label></div>' : '') +
      '<div class="grid2"><label class="field"><span>الجنس</span><select class="input" name="gender"><option value="male">ذكر</option><option value="female">أنثى</option></select></label>' +
      '<label class="field"><span>الباقة</span><select class="input" name="package">' + Object.keys(PKG).map(function (k) { return '<option value="' + k + '">' + PKG[k] + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="grid2"><label class="field"><span>البداية</span><input class="input" type="date" name="start_date" value="' + esc(c.start_date || '') + '"></label>' +
      '<label class="field"><span>الانتهاء</span><input class="input" type="date" name="end_date" value="' + esc(c.end_date || '') + '"></label></div>' +
      '<div class="grid2"><label class="field"><span>واتساب (مع رمز الدولة)</span><input class="input" name="phone" dir="ltr" inputmode="tel" placeholder="9639..." value="' + esc(c.phone || '') + '"></label>' +
      '<label class="field"><span>الهدف</span><input class="input" name="goal" value="' + esc(c.goal || '') + '"></label></div>' +
      '<div id="ptbox"><div class="grid2"><label class="field"><span>وقت البرايفت</span><input class="input" type="time" name="pt_time" value="' + esc(c.pt_time || '') + '"></label>' +
        '<div class="field"><span>أيام البرايفت <small class="muted">(فاضي = حسب الخطة)</small></span><div class="chips" style="flex-wrap:wrap;margin:4px 0 0">' + [6, 0, 1, 2, 3, 4, 5].map(function (k) { return '<label class="chip' + ((c.pt_days || []).indexOf(k) >= 0 ? ' on' : '') + '" style="cursor:pointer"><input type="checkbox" name="ptd" value="' + k + '" hidden' + ((c.pt_days || []).indexOf(k) >= 0 ? ' checked' : '') + '>' + G.WD[k].replace('ال', '') + '</label>'; }).join('') + '</div></div></div>' +
        '<div class="field"><span>ساعة مختلفة لأيام معيّنة <small class="muted">(فاضي = نفس وقت البرايفت)</small></span><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px;margin-top:4px">' + [6, 0, 1, 2, 3, 4, 5].map(function (k) { var pt = c.pt_times || {}; return '<label style="display:flex;align-items:center;gap:6px;font-size:13px"><span style="min-width:44px">' + G.WD[k].replace('ال', '') + '</span><input class="input" type="time" name="ptt" data-k="' + k + '" value="' + esc(pt[k] || '') + '" style="padding:6px;min-width:0"></label>'; }).join('') + '</div></div></div>' +
      '<label class="field"><span><input type="checkbox" name="is_free"' + (c.is_free ? ' checked' : '') + '> مشترك مجاني (ما بيدفع)</span></label>' +
      (isNew ? '' : '<label class="field"><span><input type="checkbox" name="active"' + (c.active ? ' checked' : '') + '> فعّال</span></label>') +
      '<button class="btn gold block">' + (isNew ? 'إنشاء الحساب' : 'حفظ') + '</button></form>', function (b) {
      var f = $('#cf', b); f.gender.value = c.gender || 'male'; f.package.value = c.package || 'm3';
      function autoEnd() { var d = PKG_DAYS[f.package.value]; if (d && f.start_date.value) f.end_date.value = G.addDays(f.start_date.value, d); }
      function ptShow() { $('#ptbox', b).hidden = !/^apex/.test(f.package.value); }
      ptShow(); f.package.addEventListener('change', ptShow);
      [].forEach.call(f.querySelectorAll('[name=ptd]'), function (x) { x.onchange = function () { x.parentNode.classList.toggle('on', x.checked); }; });
      if (isNew) { autoEnd(); f.package.addEventListener('change', autoEnd); f.start_date.onchange = autoEnd; }
      f.onsubmit = function (e) {
        e.preventDefault(); var btn = f.querySelector('button'); btn.disabled = true;
        var v = { name: f.name.value.trim(), gender: f.gender.value, package: f.package.value, start_date: f.start_date.value || null, end_date: f.end_date.value || null, phone: f.phone.value.replace(/\D/g, '') || null, goal: f.goal.value.trim() || null };
        if (/^apex/.test(v.package)) { var pd = [].filter.call(f.querySelectorAll('[name=ptd]'), function (x) { return x.checked; }).map(function (x) { return +x.value; }); v.pt_time = f.pt_time.value || null; v.pt_days = pd.length ? pd : null; var tm = {}; [].forEach.call(f.querySelectorAll('[name=ptt]'), function (x) { if (x.value) tm[x.dataset.k] = x.value; }); v.pt_times = Object.keys(tm).length ? tm : null; }
        var p, fr = f.is_free.checked, ptv = { pt_time: v.pt_time, pt_days: v.pt_days, pt_times: v.pt_times };
        if (isNew) { delete v.pt_time; delete v.pt_days; delete v.pt_times; v.action = 'create_client'; v.username = f.username.value.trim().toLowerCase(); v.password = f.password.value; p = S.fn('coach-admin', v).then(function (r) { var done = function () { creds(v, r.user_id, v.password, r.existed); }; var pb = {}; if (fr) pb.is_free = true; if (ptv.pt_time) pb.pt_time = ptv.pt_time; if (ptv.pt_days) pb.pt_days = ptv.pt_days; if (ptv.pt_times) pb.pt_times = ptv.pt_times; return Object.keys(pb).length ? S.rest('coach_clients', 'user_id=eq.' + r.user_id, { method: 'PATCH', body: pb }).then(done, done) : done(); }); }
        else { v.active = f.active.checked; v.is_free = fr; p = S.rest('coach_clients', 'user_id=eq.' + c.user_id, { method: 'PATCH', body: v }).then(function () { G.closeSheet(); route(); }); }
        p.catch(function (er) { btn.disabled = false; G.toast(G.errText(er.body && er.body.error || er)); });
      };
    });
  }
  // George 2026-12-22: one-tap renewal. Still active -> the new period starts the day after the current end (start_date kept,
  // so private/PT lists don't hide the client); expired or no end -> starts today. Also un-archives (active = true).
  function renewSheet(c) {
    var t = G.today(), live = c.end_date && c.end_date >= t;
    var apx = /^apex/.test(c.package || '');
    var OPTS = [[30, '30 يوم', apx ? c.package : 'm1'], [42, '6 أسابيع', c.package === 'apex_duo' ? 'apex_duo' : 'apex'], [91, '3 شهور', 'm3'], [182, '6 شهور', 'm6']];
    var pick = null;
    G.sheet('<div class="h2">تجديد اشتراك ' + esc(String(c.name).split(' ')[0]) + '</div>' +
      '<div class="muted" style="font-size:13px;margin-bottom:10px">' + (c.end_date ? (live ? 'الاشتراك الحالي بينتهي ' + esc(c.end_date) + '، والتجديد بيبلّش بعده.' : 'الاشتراك انتهى ' + esc(c.end_date) + '، والتجديد بيبلّش من اليوم.') : 'ما في تاريخ انتهاء، التجديد بيبلّش من اليوم.') + '</div>' +
      '<div class="grid2" id="rnb">' + OPTS.map(function (o, i) { return '<button class="btn" data-i="' + i + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<label class="field" style="margin-top:12px"><span>يبلّش من</span><input class="input" type="date" id="rns" value="' + (live ? c.end_date : t) + '"></label>' +
      '<div id="rnp" class="muted" style="font-size:13.5px;margin:6px 0 12px">اختار مدة التجديد.</div>' +
      '<button class="btn gold block" id="rnok" disabled>جدّد</button>', function (b) {
      var st = $('#rns', b), pv = $('#rnp', b), ok = $('#rnok', b);
      function end() { return G.addDays(st.value, OPTS[pick][0]); }
      function show() {
        [].forEach.call(b.querySelectorAll('#rnb .btn'), function (x) { x.classList.toggle('gold', +x.dataset.i === pick); });
        if (pick == null || !st.value) return;
        pv.innerHTML = 'من <b>' + esc(st.value) + '</b> لـ <b class="gold">' + esc(end()) + '</b> (' + OPTS[pick][1] + ')';
        ok.disabled = false;
      }
      [].forEach.call(b.querySelectorAll('#rnb .btn'), function (x) { x.onclick = function () { pick = +x.dataset.i; show(); }; });
      st.onchange = show;
      ok.onclick = function () {
        ok.disabled = true;
        var v = { end_date: end(), package: OPTS[pick][2], active: true };
        if (!live) v.start_date = st.value;
        S.rest('coach_clients', 'user_id=eq.' + c.user_id, { method: 'PATCH', body: v }).then(function () {
          G.closeSheet(); G.toast('تجدّد ✓ لحد ' + v.end_date); route();
        }).catch(function (er) { ok.disabled = false; G.toast(G.errText(er.body && er.body.error || er)); });
      };
    });
  }
  function genPw() { var a = 'abcdefghjkmnpqrstuvwxyz23456789', s = ''; for (var i = 0; i < 8; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
  function creds(c, uid, pw, existed) {
    var msg = 'أهلاً ' + String(c.name).split(' ')[0] + ' 💪\nهاد تطبيق خطتك مع الكوتش جورج موسى:\n' + APP_URL + '\n\nاسم المستخدم: ' + c.username + '\nكلمة المرور: ' + pw +
      '\n\nضيفه عالشاشة الرئيسية: آيفون من Safari زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، أندرويد من Chrome ⋮ ← «إضافة إلى الشاشة الرئيسية».';
    G.sheet('<div class="h2">الحساب جاهز ✓</div>' + (existed ? '<p class="gold" style="font-size:13px">اسم المستخدم كان موجود بتطبيق التتبع، ربطناه وتغيّرت كلمة المرور للجديدة.</p>' : '') +
      '<textarea class="input" rows="8" readonly id="cm">' + esc(msg) + '</textarea><div class="row" style="margin-top:10px">' +
      (c.phone ? '<a class="btn gold" target="_blank" rel="noopener" href="https://wa.me/' + esc(c.phone) + '?text=' + encodeURIComponent(msg) + '">بعت على واتساب</a>' : '') +
      '<button class="btn" id="cp">نسخ</button><a class="btn" href="#client/' + uid + '" id="go">افتح المشترك</a></div>', function (b) {
      $('#cp', b).onclick = function () { copy(msg); };
      $('#go', b).onclick = function () { G.closeSheet(); };
    });
  }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { G.toast('انتسخ ✓'); }, function () { G.toast('انسخ يدوياً'); }); }

  /* ---------- client page ---------- */
  function clientPage(uid, sub) {
    loading('clients');
    Promise.all([S.rest('coach_clients', 'select=*&user_id=eq.' + uid), loadEx()]).then(function (r) {
      var c = r[0] && r[0][0]; if (!c) return fail('المشترك مو موجود');
      var left = c.end_date ? G.diffDays(G.today(), c.end_date) : null;
      $('#main').innerHTML = '<div class="card"><div class="row" style="align-items:flex-start"><div><div class="h1">' + esc(c.name) + '</div><div class="muted" style="font-size:13px"><span dir="ltr">@' + esc(c.username) + '</span> · ' + (c.gender === 'female' ? 'أنثى' : 'ذكر') + ' · ' + esc(PKG[c.package] || c.package || '') +
        (c.end_date ? ' · ينتهي ' + esc(c.end_date) + ' (' + (left < 0 ? 'منتهي' : 'باقي ' + left + ' يوم') + ')' : '') + (c.goal ? ' · ' + esc(c.goal) : '') + '</div></div>' +
        '<div class="row" style="flex:none;flex-wrap:wrap;justify-content:flex-end"><a class="btn sm gold" target="_blank" rel="noopener" href="../?as=' + esc(c.user_id) + '" title="بيفتح التطبيق متل ما بيشوفه المشترك، بدون ما ينحفظ شي">👁️ شوف تطبيقه</a><button class="btn sm gold" id="rn">🔄 تجديد</button><button class="btn sm" id="ed">تعديل</button><button class="btn sm" id="pw">كلمة مرور جديدة</button><button class="btn sm" id="rs" style="color:#ff6b6b;border-color:rgba(255,107,107,.45)">تصفير التقدم</button>' + (c.phone ? '<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/' + esc(c.phone) + '">واتساب</a>' : '') + '</div></div></div>' +
        '<div class="sub-tabs">' + [['overview', '📊 نظرة عامة'], ['training', 'التدريب'], ['nutrition', 'التغذية'], ['progress', 'المتابعة'], ['photos', 'الصور'], ['notes', 'ملاحظاتي']].map(function (t) {
          return '<a class="chip' + (sub === t[0] ? ' on' : '') + '" style="text-decoration:none;color:inherit" href="#client/' + uid + '/' + t[0] + '">' + t[1] + '</a>';
        }).join('') + '</div><div id="sub"><div class="spinner"></div></div>';
      $('#ed').onclick = function () { clientForm(c); };
      $('#rn').onclick = function () { renewSheet(c); };
      $('#rs').onclick = function () {
        if (!confirm('تصفير تقدم ' + c.name + '؟\n\nرح ينحذف كل شي سجّله: التشيكات اليومية، الأوزان المسجلة بالتمارين، والوزن والخصر.\nالحساب والخطط بيضلوا متل ما هنن.\n\nهالخطوة ما بتتراجع.')) return;
        var ph = confirm('بدك تحذف صور التقدم تبعه كمان؟\n\nموافق = احذف الصور\nإلغاء = خلّي الصور');
        var btn = $('#rs'); btn.disabled = true;
        var jobs = [S.rest('coach_checkins', 'client_id=eq.' + uid, { method: 'DELETE' }), S.rest('coach_logs', 'client_id=eq.' + uid, { method: 'DELETE' })];
        if (ph) jobs.push(S.rest('coach_photos', 'select=path&client_id=eq.' + uid).then(function (rows) {
          return Promise.all((rows || []).map(function (x) { return S.api('/storage/v1/object/coach-photos/' + x.path, { method: 'DELETE' }).catch(function () {}); }));
        }).then(function () { return S.rest('coach_photos', 'client_id=eq.' + uid, { method: 'DELETE' }); }));
        Promise.all(jobs).then(function () { G.toast('تصفّر تقدم ' + c.name + ' ✓'); route(); })
          .catch(function (e) { btn.disabled = false; G.toast(G.errText(e)); });
      };
      $('#pw').onclick = function () {
        var pw = genPw();
        if (!confirm('تغيير كلمة مرور ' + c.name + ' إلى: ' + pw + ' ؟')) return;
        S.fn('coach-admin', { action: 'reset_password', user_id: uid, password: pw }).then(function () { creds(c, uid, pw); }).catch(function (e) { G.toast(G.errText(e)); });
      };
      if (sub === 'training' || sub === 'nutrition') loadProgram(uid, sub, c);
      else if (sub === 'overview') overviewTab(c);
      else if (sub === 'progress') progressTab(c);
      else if (sub === 'photos') { $('#sub').innerHTML = '<div class="card"><b>صور التقدم</b><div id="photos" style="margin-top:10px"></div></div>'; G.photosUI(S, uid, $('#photos'), { coach: true }); }
      else notesTab(c);
    }).catch(fail);
  }

  function loadProgram(uid, kind, c) {
    S.rest('coach_programs', 'select=*&kind=eq.' + kind + '&client_id=eq.' + uid).then(function (r) {
      var p = r && r[0];
      if (!p) {
        $('#sub').innerHTML = '<div class="card" style="text-align:center"><p class="muted">ما في ' + (kind === 'training' ? 'خطة تدريب' : 'خطة تغذية') + ' لهالمشترك بعد.</p><div class="row" style="justify-content:center"><button class="btn gold" style="flex:none" id="fromTpl">نسخ من قالب</button><button class="btn" style="flex:none" id="blank">ابدأ فاضية</button></div></div>';
        $('#blank').onclick = function () { editor({ client_id: uid, kind: kind, title: '', data: kind === 'training' ? { days: [] } : { meals: [] } }, c.gender, $('#sub')); };
        $('#fromTpl').onclick = function () { pickTemplate(kind, function (t) { editor({ client_id: uid, kind: kind, title: t.title, data: JSON.parse(JSON.stringify(t.data)) }, c.gender, $('#sub')); dirty = true; }); };
        return;
      }
      editor(p, c.gender, $('#sub'));
    }).catch(fail);
  }
  function pickTemplate(kind, cb) {
    S.rest('coach_programs', 'select=id,title,data&kind=eq.' + kind + '&client_id=is.null&order=title.asc').then(function (r) {
      if (!r || !r.length) return G.toast('ما في قوالب. اعمل قالب من صفحة «القوالب».');
      G.sheet('<div class="h2">اختار قالب</div><div class="pick">' + r.map(function (t, i) { return '<button data-i="' + i + '" style="grid-template-columns:1fr"><b>' + esc(t.title || 'بدون اسم') + '</b></button>'; }).join('') + '</div>', function (b) {
        $$('[data-i]', b).forEach(function (x) { x.onclick = function () { G.closeSheet(); cb(r[+x.getAttribute('data-i')]); }; });
      });
    });
  }

  /* ---------- program editor (training + nutrition, client or template) ---------- */
  function editor(p, gender, host) {
    var P = JSON.parse(JSON.stringify(p));
    var isT = P.kind === 'training';
    function save() {
      var btn = $('#sv'); btn.disabled = true;
      var body = { kind: P.kind, title: P.title || '', data: P.data, client_id: P.client_id || null };
      var q = P.id ? S.rest('coach_programs', 'id=eq.' + P.id, { method: 'PATCH', body: body, headers: { Prefer: 'return=representation' } }) : S.rest('coach_programs', '', { method: 'POST', body: body, headers: { Prefer: 'return=representation' } });
      q.then(function (r) { var x = r && r[0]; if (x) { P.id = x.id; P.version = x.version; } dirty = false; btn.disabled = false; G.toast('انحفظت ✓ (نسخة ' + (P.version || 1) + ') ووصلت للمشترك'); draw(); })
        .catch(function (e) { btn.disabled = false; G.toast(G.errText(e)); });
    }
    function draw() {
      var h = '<label class="field"><span>' + (P.client_id ? 'عنوان الخطة' : 'اسم القالب') + '</span><input class="input" data-k="title" value="' + esc(P.title || '') + '"></label>';
      h += isT ? trainingHtml(P.data, gender) : nutritionHtml(P.data);
      h += '<div class="savebar"><button class="btn gold" id="sv">حفظ' + (P.version ? ' (حالياً نسخة ' + P.version + ')' : '') + '</button>' + (P.id ? '<button class="btn" id="hist" style="flex:none">النسخ السابقة</button>' : '') + '</div>';
      host.innerHTML = h;
      bindEditor();
    }
    function bindEditor() {
      $$('[data-k]', host).forEach(function (inp) {
        inp.oninput = function () {
          var path = inp.getAttribute('data-k').split('.'), o = path[0] === 'title' ? P : P.data, last = path.pop();
          if (path[0] === 'title') { P.title = inp.value; dirty = true; return; }
          path.forEach(function (k) { if (o[k] == null) o[k] = {}; o = o[k]; }); o[last] = inp.value; dirty = true;
        };
      });
      $$('select.cxt', host).forEach(function (sel) { sel.onchange = function () {
        var day = P.data.days[+sel.getAttribute('data-d')], cx = day.cx || (day.cx = {});
        if (sel.value && !cx.note && day.cardio) cx.note = day.cardio; /* keep the old text as the note */
        cx.type = sel.value; if (!sel.value) delete day.cx; dirty = true; draw(); }; });
      $$('select.spd', host).forEach(function (sel) { sel.onchange = function () { var x = P.data.supps[+sel.getAttribute('data-i')]; x.days = sel.value; if (sel.value !== 'split') { delete x.rest_when; delete x.rest_t; } dirty = true; draw(); }; });
      $$('[data-act]', host).forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-act'), b); }; });
      $('#sv').onclick = save;
      var hb = $('#hist'); if (hb) hb.onclick = function () { history(P, function (data) { P.data = data; dirty = true; draw(); }); };
    }
    function act(a, b) {
      var d = +b.getAttribute('data-d'), i = +b.getAttribute('data-i'), D = P.data;
      dirty = true;
      if (a === 'add-day') { D.days = D.days || []; D.days.push({ title: 'اليوم ' + (D.days.length + 1), title_en: '', weekdays: [], items: [] }); }
      else if (a === 'day-up' && d > 0) swap(D.days, d, d - 1);
      else if (a === 'day-down' && d < D.days.length - 1) swap(D.days, d, d + 1);
      else if (a === 'day-copy') D.days.splice(d + 1, 0, JSON.parse(JSON.stringify(D.days[d])));
      else if (a === 'day-del') { if (!confirm('حذف «' + (D.days[d].title || 'اليوم') + '»؟')) return; D.days.splice(d, 1); }
      else if (a === 'wd') { var w = +b.getAttribute('data-w'), arr = D.days[d].weekdays = D.days[d].weekdays || [], k = arr.indexOf(w); if (k >= 0) arr.splice(k, 1); else arr.push(w); arr.sort(); }
      else if (a === 'add-ex') return pickExercise(gender, function (e) { D.days[d].items.push({ ex: e.id, sets: '3', reps: '10-12', rest: '90 ث', note: '' }); dirty = true; draw(); });
      else if (a === 'swap-ex') return pickExercise(gender, function (e) { D.days[d].items[i].ex = e.id; dirty = true; draw(); });
      else if (a === 'it-up' && i > 0) swap(D.days[d].items, i, i - 1);
      else if (a === 'it-down' && i < D.days[d].items.length - 1) swap(D.days[d].items, i, i + 1);
      else if (a === 'it-del') D.days[d].items.splice(i, 1);
      else if (a === 'fb-on') D.fb = { match: [], team: [], varies: true };
      else if (a === 'fb-off') { if (!confirm('إيقاف وضع كرة القدم؟ تسجيلات اللاعب بتضل محفوظة.')) return; delete D.fb; }
      else if (a === 'fb-wd') { var fk = b.getAttribute('data-f'), fw = +b.getAttribute('data-w'), fa = D.fb[fk] = D.fb[fk] || [], fi = fa.indexOf(fw); if (fi >= 0) fa.splice(fi, 1); else fa.push(fw); fa.sort(); D.fb.varies = !(D.fb.match || []).length; }
      else if (a === 'add-meal') { D.meals = D.meals || []; D.meals.push({ time: '', title: 'وجبة ' + (D.meals.length + 1), kcal: '', items: '', alts: '' }); }
      else if (a === 'meal-up' && i > 0) swap(D.meals, i, i - 1);
      else if (a === 'meal-down' && i < D.meals.length - 1) swap(D.meals, i, i + 1);
      else if (a === 'meal-copy') D.meals.splice(i + 1, 0, JSON.parse(JSON.stringify(D.meals[i])));
      else if (a === 'meal-del') { if (!confirm('حذف الوجبة؟')) return; D.meals.splice(i, 1); }
      else if (a === 'add-supp') { D.supps = D.supps || []; D.supps.push({ name: '', dose: '', when: '', t: '', days: 'all', note: '' }); }
      else if (a === 'sp-up' && i > 0) swap(D.supps, i, i - 1);
      else if (a === 'add-hb') { D.habits = D.habits || []; D.habits.push(b.getAttribute('data-kind') === 'quit' ? { name: 'يوم بدون دخان', kind: 'quit', tip: '' } : { name: '', kind: 'build', tip: '' }); }
      else if (a === 'hb-del') { if (!confirm('حذف العادة؟ تسجيلات المشترك القديمة بتضل محفوظة.')) return; D.habits.splice(i, 1); if (!D.habits.length) delete D.habits; }
      else if (a === 'sp-del') { if (!confirm('حذف المكمل؟')) return; D.supps.splice(i, 1); if (!D.supps.length) delete D.supps; }
      draw();
    }
    draw();
  }
  function swap(a, i, j) { var t = a[i]; a[i] = a[j]; a[j] = t; }
  /* cardio after weights (George 2026-12-16): machine type + minutes / speed / incline / level; the client sees an icon + how-to */
  var CXT = [['', 'نوع الكارديو: حسب النص'], ['treadmill', 'تريدميل'], ['bike', 'بسكليت ثابت'], ['elliptical', 'أوروبيك (إليبتيكال)'], ['stairs', 'جهاز الدرج'], ['walk', 'مشي بالخارج'], ['rope', 'نط الحبل'], ['none', 'بدون كارديو']];
  function cardioEd(day, d) {
    var x = day.cx || {}, t = x.type || '', k = 'days.' + d + '.cx.';
    var f = function (n, ph, show) { return show ? '<label><span class="muted" style="font-size:11px">' + ph + '</span><input class="input" dir="ltr" data-k="' + k + n + '" value="' + esc(x[n] || '') + '"></label>' : ''; };
    return '<div class="cxed" style="margin-top:10px;padding:10px;border:1px dashed #3a3a3a;border-radius:12px"><b class="gold" style="font-size:13px">🏃 كارديو بعد الحديد</b>' +
      '<select class="input cxt" style="margin-top:6px" data-k="' + k + 'type" data-d="' + d + '">' + CXT.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === t ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      (t && t !== 'none' ? '<div class="f4" style="margin-top:6px">' + f('min', 'دقائق', 1) + f('speed', 'سرعة كم/س', t === 'treadmill') + f('incline', 'ميول %', t === 'treadmill') + f('level', 'مستوى المقاومة', t === 'bike' || t === 'elliptical' || t === 'stairs') + '</div>' : '') +
      (t ? '<textarea class="input" rows="2" style="margin-top:6px" placeholder="ملاحظة (إحماء، تدرّج بالأسابيع…)" data-k="' + k + 'note">' + esc(x.note || '') + '</textarea>'
        : '<input class="input" style="margin-top:6px" placeholder="كارديو (مثلاً: مشي مايل على التريدميل 15 دقيقة)" data-k="days.' + d + '.cardio" value="' + esc(day.cardio || '') + '">' +
          '<div class="muted" style="font-size:11.5px;margin-top:4px">اختار نوع الجهاز فوق لتكتب الدقائق والسرعة والميول بخانات واضحة. بدون نوع، التطبيق بيتعرّف عالجهاز من النص.</div>') + '</div>';
  }
  function trainingHtml(D, gender) {
    D.days = D.days || [];
    var h = '';
    D.days.forEach(function (day, d) {
      day.items = day.items || [];
      h += '<div class="day"><div class="row" style="margin-bottom:8px"><b class="gold" style="flex:none">اليوم ' + (d + 1) + '</b><span></span>' +
        '<div class="row" style="flex:none;gap:4px"><button class="btn sm" data-act="day-up" data-d="' + d + '">↑</button><button class="btn sm" data-act="day-down" data-d="' + d + '">↓</button><button class="btn sm" data-act="day-copy" data-d="' + d + '">نسخ</button><button class="btn sm danger" data-act="day-del" data-d="' + d + '">حذف</button></div></div>' +
        '<div class="dh"><input class="input" placeholder="العنوان بالعربي: صدر + باي" data-k="days.' + d + '.title" value="' + esc(day.title || '') + '"><input class="input" dir="ltr" placeholder="CHEST & BICEPS" data-k="days.' + d + '.title_en" value="' + esc(day.title_en || '') + '"></div>' +
        '<div class="wds">' + [1, 2, 3, 4, 5, 6, 0].map(function (w) { return '<button data-act="wd" data-d="' + d + '" data-w="' + w + '" class="' + ((day.weekdays || []).indexOf(w) >= 0 ? 'on' : '') + '">' + G.WD[w] + '</button>'; }).join('') + '</div>';
      day.items.forEach(function (it, i) {
        var e = exById(it.ex);
        h += '<div class="it"><button class="th" data-act="swap-ex" data-d="' + d + '" data-i="' + i + '" title="تغيير التمرين">' + thumb(e, gender) + '</button><div><b style="font-size:14px">' + (i + 1) + '. ' + esc(e ? e.name_ar : 'تمرين محذوف') + '</b>' + (e && e.name_en ? '<div class="gold" style="font-size:10.5px;direction:ltr;text-align:right">' + esc(e.name_en) + '</div>' : '') +
          '<div class="f4"><label><span class="muted" style="font-size:11px">جولات</span><input class="input" placeholder="جولات" data-k="days.' + d + '.items.' + i + '.sets" value="' + esc(it.sets || '') + '"></label><label><span class="muted" style="font-size:11px">عدّات</span><input class="input" placeholder="عدّات" data-k="days.' + d + '.items.' + i + '.reps" value="' + esc(it.reps || '') + '"></label><label><span class="muted" style="font-size:11px">راحة</span><input class="input" placeholder="راحة" data-k="days.' + d + '.items.' + i + '.rest" value="' + esc(it.rest || '') + '"></label></div>' +
          '<input class="input" style="margin-top:6px" placeholder="ملاحظة للمشترك (اختياري)" data-k="days.' + d + '.items.' + i + '.note" value="' + esc(it.note || '') + '">' +
          '<input class="input" style="margin-top:6px" dir="ltr" placeholder="رابط شرح خاص بهالخطة (اختياري، بيغلب على رابط التمرين)" data-k="days.' + d + '.items.' + i + '.video" value="' + esc(it.video || '') + '"></div>' +
          '<div class="ctl"><button data-act="it-up" data-d="' + d + '" data-i="' + i + '">↑</button><button data-act="it-down" data-d="' + d + '" data-i="' + i + '">↓</button><button data-act="it-del" data-d="' + d + '" data-i="' + i + '" class="red">✕</button></div></div>';
      });
      h += '<button class="btn sm gold" data-act="add-ex" data-d="' + d + '">+ تمرين</button>' +
        cardioEd(day, d) + '<input class="input" style="margin-top:6px" placeholder="ملاحظة لليوم" data-k="days.' + d + '.notes" value="' + esc(day.notes || '') + '"></div>';
    });
    h += '<button class="btn block" data-act="add-day">+ يوم تمرين</button>' +
      '<label class="field" style="margin-top:12px"><span>ملاحظات عامة للخطة</span><textarea class="input" data-k="notes">' + esc(D.notes || '') + '</textarea></label>' + fbEd(D);
    return h;
  }
  /* football mode (George 2026-12-19): data.fb turns on the player's match-week card, readiness and training load in the client app */
  function fbEd(D) {
    var f = D.fb;
    if (!f) return '<div class="card" style="margin-top:12px"><b>⚽ وضع لاعب كرة القدم</b><p class="muted" style="font-size:13px;margin:4px 0 8px">للاعبين بس: بيضيف عند المشترك أسبوع المباراة (قبلها وبعدها)، الجاهزية اليومية، وحِمل التمرين.</p><button class="btn sm gold" data-act="fb-on">فعّل وضع كرة القدم</button></div>';
    var wds = function (key) { return '<div class="wds">' + [1, 2, 3, 4, 5, 6, 0].map(function (w) { return '<button data-act="fb-wd" data-f="' + key + '" data-w="' + w + '" class="' + ((f[key] || []).indexOf(w) >= 0 ? 'on' : '') + '">' + G.WD[w] + '</button>'; }).join('') + '</div>'; };
    return '<div class="card" style="margin-top:12px;border-color:rgba(255,184,0,.5)"><div class="row"><b>⚽ وضع لاعب كرة القدم (مفعّل)</b><button class="btn sm danger" style="flex:none" data-act="fb-off">إيقاف</button></div>' +
      '<div class="muted" style="font-size:12.5px;margin:8px 0 4px">يوم المباراة الثابت (فاضي = متغير، اللاعب بيحدده من التطبيق)</div>' + wds('match') +
      '<div class="muted" style="font-size:12.5px;margin:10px 0 4px">أيام تمرين الفريق</div>' + wds('team') + '</div>';
  }
  function nutritionHtml(D) {
    D.meals = D.meals || [];
    var h = '<div class="card"><div class="grid2" style="grid-template-columns:repeat(5,1fr)">' + [['kcal', 'سعرات'], ['p', 'بروتين غ'], ['c', 'كارب غ'], ['f', 'دهون غ'], ['water', 'المي']].map(function (x) {
      return '<label class="field"><span>' + x[1] + '</span><input class="input" data-k="' + x[0] + '" value="' + esc(D[x[0]] || '') + '"></label>';
    }).join('') + '</div>' +
      '<div class="grid2" style="margin-top:8px"><label class="field"><span>هدف الخطة (لخط السعرات عند المشترك)</span><select class="input" data-k="goal">' +
      [['', 'تلقائي من عنوان الخطة'], ['cut', 'تنشيف'], ['recomp', 'إعادة تشكيل'], ['maint', 'ثبات'], ['bulk', 'تضخيم']].map(function (o) { return '<option value="' + o[0] + '"' + ((D.goal || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>سعرات الثبات (اختياري)</span><input class="input" data-k="maint" inputmode="numeric" placeholder="تلقائي" value="' + esc(D.maint || '') + '"></label>' +
      '<label class="field"><span>حد التنشيف (اختياري)</span><input class="input" data-k="cut" inputmode="numeric" placeholder="الثبات −20%" value="' + esc(D.cut || '') + '"></label>' +
      '<label class="field"><span>حد التضخيم (اختياري)</span><input class="input" data-k="bulk" inputmode="numeric" placeholder="الثبات +10%" value="' + esc(D.bulk || '') + '"></label></div></div>';
    D.meals.forEach(function (m, i) {
      h += '<div class="meal-ed"><div class="row" style="margin-bottom:6px"><input class="input" style="flex:0 0 90px" dir="ltr" placeholder="9:00" data-k="meals.' + i + '.time" value="' + esc(m.time || '') + '">' +
        '<input class="input" placeholder="اسم الوجبة" data-k="meals.' + i + '.title" value="' + esc(m.title || '') + '"><input class="input" style="flex:0 0 90px" placeholder="سعرات" data-k="meals.' + i + '.kcal" value="' + esc(m.kcal || '') + '">' +
        '<div class="row" style="flex:none;gap:4px"><button class="btn sm" data-act="meal-up" data-i="' + i + '">↑</button><button class="btn sm" data-act="meal-down" data-i="' + i + '">↓</button><button class="btn sm" data-act="meal-copy" data-i="' + i + '">نسخ</button><button class="btn sm danger" data-act="meal-del" data-i="' + i + '">✕</button></div></div>' +
        '<div class="grid2"><textarea class="input" placeholder="المكونات (كل سطر عنصر)" data-k="meals.' + i + '.items">' + esc(m.items || '') + '</textarea><textarea class="input" placeholder="البدائل" data-k="meals.' + i + '.alts">' + esc(m.alts || '') + '</textarea></div></div>';
    });
    h += '<button class="btn block" data-act="add-meal">+ وجبة</button>' + suppEd(D) + habitsEd(D) + '<label class="field" style="margin-top:12px"><span>قواعد وملاحظات</span><textarea class="input" rows="5" data-k="rules">' + esc(D.rules || '') + '</textarea></label>' +
      '<details class="card" style="margin-top:12px"' + (D.fbn ? ' open' : '') + '><summary style="cursor:pointer"><b>⚽ أكل أيام المباراة</b> <span class="muted" style="font-size:12.5px">(للاعبين، بيطلع بكرت اليوم عند المشترك)</span></summary>' +
      [['md', 'يوم المباراة'], ['md1', 'قبل المباراة بيوم'], ['post', 'بعد المباراة بيوم']].map(function (x) { return '<label class="field" style="margin-top:8px"><span>' + x[1] + '</span><textarea class="input" rows="2" data-k="fbn.' + x[0] + '">' + esc((D.fbn && D.fbn[x[0]]) || '') + '</textarea></label>'; }).join('') + '</details>';
    return h;
  }
  /* supplement plan (George 2026-12-17): each supplement + dose + when, shown to the client with a tick and a reminder push at t (24h) */
  var SPD = [['all', 'كل يوم'], ['train', 'أيام التمرين بس'], ['split', 'كل يوم، بس بيوم الراحة بوقت تاني']];
  function suppEd(D) {
    var L = D.supps || [];
    var h = '<div class="card" style="margin-top:12px"><b>💊 خطة المكملات</b><div class="muted" style="font-size:12.5px;margin:2px 0 8px">بتطلع للمشترك بتبويب «أكلي» مع ✓، وبيوصله تذكير بالوقت المكتوب (إذا مفعّل الإشعارات). كل مكمل بيوصله إشعار لحالو.</div>';
    L.forEach(function (x, i) {
      var k = 'supps.' + i + '.', dd = x.days || 'all';
      h += '<div class="meal-ed"><div class="row" style="margin-bottom:6px"><input class="input" placeholder="المكمل (كرياتين)" data-k="' + k + 'name" value="' + esc(x.name || '') + '"><input class="input" style="flex:0 0 110px" placeholder="الجرعة (5 غ)" data-k="' + k + 'dose" value="' + esc(x.dose || '') + '">' +
        '<div class="row" style="flex:none;gap:4px"><button class="btn sm" data-act="sp-up" data-i="' + i + '">↑</button><button class="btn sm danger" data-act="sp-del" data-i="' + i + '">✕</button></div></div>' +
        '<div class="row" style="margin-bottom:6px"><input class="input" placeholder="إمتى؟ (مع الفطور، قبل التمرين بنص ساعة)" data-k="' + k + 'when" value="' + esc(x.when || '') + '"><label style="flex:0 0 130px"><span class="muted" style="font-size:11px">وقت التذكير</span><input class="input" type="time" dir="ltr" data-k="' + k + 't" value="' + esc(x.t || '') + '"></label></div>' +
        '<select class="input spd" data-i="' + i + '">' + SPD.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === dd ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
        (dd === 'split' ? '<div class="row" style="margin-top:6px"><input class="input" placeholder="بيوم الراحة إمتى؟ (بعد الغدا)" data-k="' + k + 'rest_when" value="' + esc(x.rest_when || '') + '"><label style="flex:0 0 130px"><span class="muted" style="font-size:11px">وقت يوم الراحة</span><input class="input" type="time" dir="ltr" data-k="' + k + 'rest_t" value="' + esc(x.rest_t || '') + '"></label></div>' : '') +
        '<input class="input" style="margin-top:6px" placeholder="ملاحظة (اختياري): مع كاسة مي، بعيد عن الشاي…" data-k="' + k + 'note" value="' + esc(x.note || '') + '"></div>';
    });
    return h + '<button class="btn block" data-act="add-supp">+ مكمل</button></div>';
  }
  /* habits (George 2026-12-18, simplified the same day): 1 to 3 per client, plain daily ✓ (no counts, no prices) */
  function habitsEd(D) {
    var L = D.habits || [];
    var h = '<div class="card" style="margin-top:12px"><b>🎯 تتبع العادات</b><div class="muted" style="font-size:12.5px;margin:2px 0 8px">من 1 لـ3 عادات بس. المشترك بيعلّم ✓ كل يوم بتبويب «تقدّمي» وبيشوف عدّاد الأيام، وبتنضاف للتشيك الأسبوعي.</div>';
    L.forEach(function (x, i) {
      var k = 'habits.' + i + '.', q = x.kind === 'quit';
      h += '<div class="meal-ed"><div class="row" style="margin-bottom:6px"><span class="pill ' + (q ? 'r' : 'g') + '" style="flex:0 0 auto">' + (q ? 'بدو يتركها' : 'بدو يبنيها') + '</span>' +
        '<input class="input" placeholder="' + (q ? 'يوم بدون دخان' : 'نمت قبل الساعة 1') + '" data-k="' + k + 'name" value="' + esc(x.name || '') + '">' +
        '<button class="btn sm danger" style="flex:none" data-act="hb-del" data-i="' + i + '">✕</button></div>' +
        '<input class="input" placeholder="نصيحة «يوم صعب؟» (اختياري' + (q ? '، بدونها بتطلع نصايح جاهزة' : '') + ')" data-k="' + k + 'tip" value="' + esc(x.tip || '') + '"></div>';
    });
    if (L.length < 3) h += '<div class="row"><button class="btn" data-act="add-hb" data-kind="build">+ عادة يبنيها</button><button class="btn" data-act="add-hb" data-kind="quit">+ عادة يتركها (دخان…)</button></div>';
    return h + '</div>';
  }
  function history(P, restore) {
    S.rest('coach_program_history', 'select=id,version,saved_at,data&program_id=eq.' + P.id + '&order=version.desc&limit=30').then(function (r) {
      G.sheet('<div class="h2">النسخ السابقة</div>' + (r && r.length ? '<div class="pick">' + r.map(function (x, i) { return '<button data-i="' + i + '" style="grid-template-columns:1fr"><b>نسخة ' + x.version + '</b><span class="muted" style="font-size:12px">' + esc(String(x.saved_at).replace('T', ' ').slice(0, 16)) + '</span></button>'; }).join('') + '</div><p class="muted" style="font-size:12.5px">الاختيار بيرجّع النسخة للمحرر، وما بتوصل للمشترك إلا لما تضغط حفظ.</p>' : '<p class="muted">ما في نسخ سابقة.</p>'), function (b) {
        $$('[data-i]', b).forEach(function (x) { x.onclick = function () { G.closeSheet(); restore(r[+x.getAttribute('data-i')].data); }; });
      });
    });
  }

  /* ---------- exercise picker ---------- */
  function pickExercise(gender, cb) {
    loadEx().then(function () {
      G.sheet('<div class="h2">اختار تمرين</div><div class="row"><input class="input" id="q" placeholder="ابحث بالعربي أو الإنكليزي"><select class="input" id="mf" style="flex:0 0 120px"><option value="">كل العضلات</option>' + MUSCLES.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select></div>' +
        '<div class="pick" id="pl"></div><button class="btn block" style="margin-top:10px" id="nw">+ تمرين جديد بالمكتبة</button>', function (b) {
        function list() {
          var q = $('#q', b).value.trim().toLowerCase(), m = $('#mf', b).value;
          var r = EX.filter(function (e) { return (!m || e.muscle === m) && (!q || (e.name_ar + ' ' + (e.name_en || '')).toLowerCase().indexOf(q) >= 0); }).slice(0, 80);
          $('#pl', b).innerHTML = r.length ? r.map(function (e) { return '<button data-id="' + e.id + '"><span class="th">' + thumb(e, gender) + '</span><span><b>' + esc(e.name_ar) + '</b><br><small class="gold" dir="ltr">' + esc(e.name_en || '') + '</small> <small class="muted">' + esc(e.muscle || '') + '</small></span></button>'; }).join('') : '<p class="muted">ما في نتائج.</p>';
          $$('[data-id]', b).forEach(function (x) { x.onclick = function () { G.closeSheet(); cb(exById(+x.getAttribute('data-id'))); }; });
        }
        $('#q', b).oninput = list; $('#mf', b).onchange = list; list(); $('#q', b).focus();
        $('#nw', b).onclick = function () { exForm({ name_ar: $('#q', b).value, muscle: $('#mf', b).value }, function (e) { cb(e); }); };
      });
    });
  }

  /* ---------- exercise library ---------- */
  var exFilter = { q: '', m: '', miss: '' };
  function exPage() {
    loading('ex');
    loadEx(true).then(function () {
      var noImg = EX.filter(function (e) { return !e.image_male || !e.image_female; }).length, noVid = EX.filter(function (e) { return !e.video_male || !e.video_female; }).length;
      $('#main').innerHTML = '<div class="row wrapx" style="margin-bottom:12px"><button class="btn gold" style="flex:none" id="nw">+ تمرين جديد</button><input class="input" id="q" placeholder="ابحث" value="' + esc(exFilter.q) + '">' +
        '<select class="input" id="mf" style="flex:0 0 130px"><option value="">كل العضلات</option>' + MUSCLES.map(function (m) { return '<option' + (exFilter.m === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
        '<select class="input" id="ms" style="flex:0 0 170px"><option value="">الكل (' + EX.length + ')</option><option value="img"' + (exFilter.miss === 'img' ? ' selected' : '') + '>ناقص صورة (' + noImg + ')</option><option value="vid"' + (exFilter.miss === 'vid' ? ' selected' : '') + '>ناقص فيديو (' + noVid + ')</option></select></div>' +
        '<p class="muted" style="font-size:12.5px;margin-top:0">كل تمرين إله صورة وفيديو للرجال، وصورة وفيديو للسيدات. المشترك بيشوف نسخة جنسه، وإذا ناقصة بيشوف التانية.</p><div class="exl" id="exl"></div>';
      function list() {
        exFilter.q = $('#q').value.trim().toLowerCase(); exFilter.m = $('#mf').value; exFilter.miss = $('#ms').value;
        var r = EX.filter(function (e) {
          if (exFilter.m && e.muscle !== exFilter.m) return false;
          if (exFilter.miss === 'img' && e.image_male && e.image_female) return false;
          if (exFilter.miss === 'vid' && e.video_male && e.video_female) return false;
          return !exFilter.q || (e.name_ar + ' ' + (e.name_en || '')).toLowerCase().indexOf(exFilter.q) >= 0;
        });
        $('#exl').innerHTML = r.length ? r.map(function (e) {
          return '<div class="exc" data-id="' + e.id + '"><div class="pp"><div>' + (e.image_male ? '<img loading="lazy" src="' + esc(G.media(e.image_male)) + '">' : 'رجال') + '</div><div>' + (e.image_female ? '<img loading="lazy" src="' + esc(G.media(e.image_female)) + '">' : 'سيدات') + '</div></div>' +
            '<div class="b"><b>' + esc(e.name_ar) + '</b><small>' + esc(e.name_en || '') + '</small><div class="flags">' + (e.muscle ? '<span class="pill">' + esc(e.muscle) + '</span>' : '') +
            '<span class="pill ' + (e.video_male ? 'g' : 'r') + '">فيديو ♂</span><span class="pill ' + (e.video_female ? 'g' : 'r') + '">فيديو ♀</span></div></div></div>';
        }).join('') : '<div class="empty">ما في تمارين' + (EX.length ? ' بهالفلتر' : ' بعد. ضيف أول تمرين.') + '</div>';
        $$('.exc').forEach(function (x) { x.onclick = function () { exForm(exById(+x.getAttribute('data-id')), function () { list(); }); }; });
      }
      $('#q').oninput = list; $('#mf').onchange = list; $('#ms').onchange = list; list();
      $('#nw').onclick = function () { exForm({}, function () { list(); }); };
    }).catch(fail);
  }
  /* alternatives group: exercises with the same "pattern" replace each other when a machine is busy */
  function patOpts(e) {
    var by = {}; (EX || []).forEach(function (x) { if (x.pattern) (by[x.pattern] = by[x.pattern] || []).push(x); });
    var keys = Object.keys(by).sort(function (a, b) { var ma = by[a][0].muscle || '', mb = by[b][0].muscle || ''; return ma === mb ? a.localeCompare(b) : ma.localeCompare(mb); });
    return '<option value="">بدون مجموعة (بيطلعله كل تمارين العضلة)</option>' + keys.map(function (k) {
      var n = by[k].filter(function (x) { return x.id !== e.id; }).map(function (x) { return x.name_ar; });
      return '<option value="' + esc(k) + '"' + (e.pattern === k ? ' selected' : '') + '>' + esc((by[k][0].muscle || '') + ': ' + n.slice(0, 3).join('، ') + (n.length > 3 ? ' +' + (n.length - 3) : '')) + '</option>';
    }).join('') + '<option value="+">+ مجموعة جديدة</option>';
  }
  function exForm(e, done) {
    var isNew = !e.id, img = { image_male: e.image_male || '', image_female: e.image_female || '' };
    G.sheet('<div class="h2">' + (isNew ? 'تمرين جديد' : 'تعديل التمرين') + '</div><form id="xf">' +
      '<div class="grid2"><label class="field"><span>الاسم بالعربي</span><input class="input" name="name_ar" required value="' + esc(e.name_ar || '') + '"></label>' +
      '<label class="field"><span>الاسم بالإنكليزي</span><input class="input" name="name_en" dir="ltr" value="' + esc(e.name_en || '') + '"></label></div>' +
      '<div class="grid2"><label class="field"><span>العضلة</span><select class="input" name="muscle"><option value="">—</option>' + MUSCLES.map(function (m) { return '<option' + (e.muscle === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>الأداة</span><input class="input" name="equipment" placeholder="دمبل، بار، جهاز، كيبل…" value="' + esc(e.equipment || '') + '"></label></div>' +
      '<div class="upl">' + [['male', 'رجال'], ['female', 'سيدات']].map(function (g) {
        return '<div class="box"><b>' + g[1] + '</b><div class="pv" id="pv-' + g[0] + '">' + (img['image_' + g[0]] ? '<img src="' + esc(G.media(img['image_' + g[0]])) + '">' : 'بدون صورة') + '</div>' +
          '<label class="btn sm block">رفع صورة من الجهاز<input type="file" accept="image/*" data-up="' + g[0] + '" hidden></label>' +
          '<input class="input" style="margin-top:6px" dir="ltr" name="video_' + g[0] + '" placeholder="رابط فيديو الشرح (يوتيوب)" value="' + esc(e['video_' + g[0]] || '') + '"></div>';
      }).join('') + '</div>' +
      '<label class="check" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="bw"' + (isBW(e) ? ' checked' : '') + '> بوزن الجسم: المشترك بيسجّل عدّات بس (بلا خانة وزن)</label>' +
      '<label class="check" style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="hold"' + (e.hold ? ' checked' : '') + '> تمرين ثبات (متل البلانك): المشترك بيسجّل ثواني بس</label>' +
      '<label class="field" style="margin-top:10px"><span>مجموعة البدائل (التمارين اللي بتطلع كبديل إذا الجهاز مشغول)</span><select class="input" name="pattern">' + patOpts(e) + '</select></label>' +
      '<label class="field" style="margin-top:10px"><span>نصائح الأداء (بتظهر تحت التمرين، اختياري)</span><textarea class="input" name="tips" rows="2">' + esc(e.tips || '') + '</textarea></label>' +
      '<div class="row"><button class="btn gold">حفظ</button>' + (isNew ? '' : '<button type="button" class="btn danger" style="flex:none" id="xd">حذف</button>') + '</div></form>', function (b) {
      var f = $('#xf', b), pending = {};
      $$('[data-up]', b).forEach(function (inp) {
        inp.onchange = function () {
          var g = inp.getAttribute('data-up'), file = inp.files[0]; if (!file) return;
          $('#pv-' + g, b).innerHTML = '<div class="spinner" style="margin:0"></div>';
          G.shrink(file, 1200).then(function (blob) { pending[g] = blob; $('#pv-' + g, b).innerHTML = '<img src="' + URL.createObjectURL(blob) + '">'; })
            .catch(function () { $('#pv-' + g, b).textContent = 'ما قدرت إقرا الصورة'; });
        };
      });
      f.onsubmit = function (ev) {
        ev.preventDefault(); var btn = f.querySelector('button.gold'); btn.disabled = true; btn.textContent = 'عم يحفظ…';
        var row = { name_ar: f.name_ar.value.trim(), name_en: f.name_en.value.trim() || null, muscle: f.muscle.value || null, equipment: f.equipment.value.trim() || null,
          video_male: f.video_male.value.trim() || null, video_female: f.video_female.value.trim() || null, tips: f.tips.value.trim() || null, bw: f.bw.checked, hold: f.hold.checked, pattern: f.pattern.value === '+' ? 'p' + Date.now().toString(36) : (f.pattern.value || null), updated_at: new Date().toISOString() };
        var first = isNew ? S.rest('coach_exercises', '', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }).then(function (r) { return r[0]; }) : Promise.resolve(e);
        first.then(function (saved) {
          var ups = Object.keys(pending).map(function (g) {
            return S.upload('ex/' + saved.id + '-' + g + '-' + Date.now() + '.webp', pending[g]).then(function (path) { row['image_' + g] = path; });
          });
          return Promise.all(ups).then(function () { return S.rest('coach_exercises', 'id=eq.' + saved.id, { method: 'PATCH', body: row, headers: { Prefer: 'return=representation' } }); });
        }).then(function (r) {
          var x = r[0]; if (EX) { var k = EX.findIndex(function (y) { return y.id === x.id; }); if (k >= 0) EX[k] = x; else EX.push(x); }
          G.closeSheet(); G.toast('انحفظ ✓ والتعديل وصل لكل المشتركين'); if (done) done(x);
        }).catch(function (er) { btn.disabled = false; btn.textContent = 'حفظ'; G.toast(G.errText(er)); });
      };
      var xd = $('#xd', b); if (xd) xd.onclick = function () {
        if (!confirm('حذف «' + e.name_ar + '» من المكتبة؟ رح ينشال من كل الخطط اللي فيها.')) return;
        S.rest('coach_exercises', 'id=eq.' + e.id, { method: 'DELETE' }).then(function () { EX = EX.filter(function (y) { return y.id !== e.id; }); G.closeSheet(); if (done) done(); });
      };
    });
  }

  /* ---------- meal library (George 2026-12-16): dish photo + how to prepare + optional video, matched to plan meal lines by keywords ---------- */
  /* ---------- 3D library (George 2026-12-30): which 3D motion each exercise shows (coach_exercises.m3d) ---------- */
  function m3dPage() {
    loading('m3d');
    if (!window.GM_3D) { $('#main').innerHTML = '<div class="empty">ما تحمّل ملف الـ3D. حدّث الصفحة.</div>'; return; }
    Promise.all([loadEx(), GM_3D.catalog()]).then(function (r) {
      var C = r[1], ex = EX, has = ex.filter(function (e) { return e.m3d; }).length;
      $('#main').innerHTML = '<div class="row wrapx" style="margin-bottom:12px"><input class="input" id="q" placeholder="ابحث باسم التمرين">' +
        '<select class="input" id="ms" style="flex:0 0 190px"><option value="">الكل (' + ex.length + ')</option><option value="y">عنده 3D (' + has + ')</option><option value="n">بدون 3D (' + (ex.length - has) + ')</option></select></div>' +
        '<p class="muted" style="font-size:12.5px;margin-top:0">كل تمرين عنده حركة 3D بيطلع للمشترك زر «🧍 الشرح 3D» بدل زر اليوتيوب، والفيديو بيضل تحته كخيار. كبسة على أي تمرين لتشوف الحركة أو تغيّرها. المكتبة فيها ' + C.list.length + ' حركة، رجل للشباب وسيدة للبنات.</p><div class="exl" id="exl"></div>';
      function list() {
        var q = $('#q').value.trim().toLowerCase(), f = $('#ms').value;
        var rows = ex.filter(function (e) { return (!f || (f === 'y') === !!e.m3d) && (!q || ((e.name_ar || '') + ' ' + (e.name_en || '')).toLowerCase().indexOf(q) >= 0); });
        $('#exl').innerHTML = rows.length ? rows.map(function (e) {
          var m = e.m3d && C.byId[e.m3d];
          return '<div class="exc" data-id="' + e.id + '"><div class="b"><b>' + esc(e.name_ar) + '</b><small dir="ltr">' + esc(e.name_en || '') + '</small>' +
            '<div class="flags"><span class="pill ' + (m ? 'g' : 'r') + '">' + (m ? '🧍 ' + esc(m.name) : 'بدون 3D') + '</span></div></div></div>';
        }).join('') : '<div class="empty">ما في تمارين بهالفلتر.</div>';
        $$('.exc').forEach(function (x) { x.onclick = function () { m3dForm(ex.find(function (e) { return e.id === +x.getAttribute('data-id'); }), C, list); }; });
      }
      $('#q').oninput = list; $('#ms').onchange = list; list();
    }).catch(fail);
  }
  function m3dGuess(e, C) {
    var t = String(e.name_en || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 1 && w !== 'the'; });
    return C.list.map(function (x) { var n = x.id.split('-'), s = t.filter(function (w) { return n.indexOf(w) >= 0 || n.indexOf(w.replace(/s$/, '')) >= 0; }).length; return { x: x, s: s / Math.sqrt(n.length + t.length) }; })
      .filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 6).map(function (o) { return o.x; });
  }
  function m3dForm(e, C, done) {
    var cur = e.m3d || '', sex = 'male';
    G.sheet('<div class="h2">' + esc(e.name_ar) + '</div><div class="muted" dir="ltr" style="text-align:right;margin-top:-6px">' + esc(e.name_en || '') + '</div>' +
      '<div class="chips" style="margin:10px 0"><button class="chip on" data-sx="male">رجل</button><button class="chip" data-sx="female">سيدة</button></div>' +
      '<div id="m3pv"></div>' +
      '<div class="x3dt">الحركة المختارة: <span id="m3cur"></span></div>' +
      '<div class="x3dt">اقتراحات</div><div class="x3dmis" id="m3sug"></div>' +
      '<label class="field" style="margin-top:12px"><span>ابحث بكل المكتبة (بالإنكليزي)</span><input class="input" id="m3q" dir="ltr" placeholder="curl, press, squat..."></label><div class="x3dmis" id="m3res"></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn gold" id="m3save">حفظ</button><button class="btn ghost" style="flex:none" id="m3none">بلا 3D</button></div>', function (b) {
      function chip(x) { return '<button class="chip' + (x.id === cur ? ' on' : '') + '" data-m="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }
      function preview() {
        $('#m3cur', b).textContent = cur ? (C.byId[cur] || {}).name || cur : 'بلا 3D (بيضل زر اليوتيوب)';
        $$('[data-m]', b).forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-m') === cur); });
        if (!cur) { GM_3D.stop(); $('#m3pv', b).innerHTML = '<div class="empty">هالتمرين بلا 3D.</div>'; return; }
        $('#m3pv', b).innerHTML = GM_3D.panelHtml('', '', true);
        GM_3D.run($('#m3pv', b), cur, sex);
      }
      function wire() { $$('[data-m]', b).forEach(function (x) { x.onclick = function () { cur = x.getAttribute('data-m'); preview(); }; }); }
      var sug = m3dGuess(e, C); if (cur && C.byId[cur] && !sug.some(function (x) { return x.id === cur; })) sug.unshift(C.byId[cur]);
      $('#m3sug', b).innerHTML = sug.map(chip).join('') || '<span class="muted">ما في اقتراحات، استعمل البحث.</span>';
      $('#m3q', b).oninput = function () {
        var q = this.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        $('#m3res', b).innerHTML = q.length ? C.list.filter(function (x) { var s = (x.id + ' ' + x.name).toLowerCase(); return q.every(function (w) { return s.indexOf(w) >= 0; }); }).slice(0, 30).map(chip).join('') : '';
        wire();
      };
      $$('[data-sx]', b).forEach(function (x) { x.onclick = function () { sex = x.getAttribute('data-sx'); $$('[data-sx]', b).forEach(function (y) { y.classList.toggle('on', y === x); }); preview(); }; });
      $('#m3none', b).onclick = function () { cur = ''; preview(); };
      $('#m3save', b).onclick = function () {
        var btn = this; btn.disabled = true;
        S.rest('coach_exercises', 'id=eq.' + e.id, { method: 'PATCH', body: { m3d: cur || null } }).then(function () {
          e.m3d = cur || null; GM_3D.stop(); G.closeSheet(); G.toast('انحفظ ✓ بيبين للمشتركين من أول فتحة'); if (done) done();
        }).catch(function (er) { btn.disabled = false; G.toast(G.errText(er)); });
      };
      wire(); preview();
    });
  }
  var DISHES = null;
  function dishPage() {
    loading('dishes');
    S.rest('coach_dishes', 'select=*&order=sort,id').then(function (r) {
      DISHES = r || [];
      var noImg = DISHES.filter(function (d) { return !d.image; }).length;
      $('#main').innerHTML = '<div class="row wrapx" style="margin-bottom:12px"><button class="btn gold" style="flex:none" id="nw">+ أكلة جديدة</button><input class="input" id="q" placeholder="ابحث">' +
        '<select class="input" id="ms" style="flex:0 0 170px"><option value="">الكل (' + DISHES.length + ')</option><option value="img">ناقص صورة (' + noImg + ')</option></select></div>' +
        '<p class="muted" style="font-size:12.5px;margin-top:0">كل أكلة إلها صورة وطريقة تحضير وفيديو (اختياري). التطبيق بيدوّر على «كلمات التعرّف» بسطور الوجبة، وإذا لقاها بيحط صورة صغيرة تحت الوجبة، والمشترك بيكبس عليها ليشوف الصورة كبيرة وطريقة التحضير.</p><div class="exl" id="exl"></div>';
      function list() {
        var q = $('#q').value.trim(), miss = $('#ms').value;
        var r = DISHES.filter(function (d) { return (!miss || !d.image) && (!q || (d.name_ar + ' ' + (d.keywords || '') + ' ' + d.slug).indexOf(q) >= 0); });
        $('#exl').innerHTML = r.length ? r.map(function (d) {
          return '<div class="exc" data-id="' + d.id + '"><div class="pp" style="grid-template-columns:1fr"><div>' + (d.image ? '<img loading="lazy" src="' + esc(G.media(d.image)) + '">' : 'بدون صورة') + '</div></div>' +
            '<div class="b"><b>' + esc(d.name_ar) + '</b><small dir="ltr">' + esc(d.slug) + '</small><div class="flags"><span class="pill ' + (d.image ? 'g' : 'r') + '">صورة</span><span class="pill ' + (d.recipe ? 'g' : 'r') + '">تحضير</span><span class="pill' + (d.video ? ' g' : '') + '">فيديو</span></div></div></div>';
        }).join('') : '<div class="empty">ما في أكلات بهالفلتر.</div>';
        $$('.exc').forEach(function (x) { x.onclick = function () { dishForm(DISHES.find(function (d) { return d.id === +x.getAttribute('data-id'); }), list); }; });
      }
      $('#q').oninput = list; $('#ms').onchange = list; list();
      $('#nw').onclick = function () { dishForm({}, list); };
    }).catch(fail);
  }
  function dishForm(d, done) {
    var isNew = !d.id;
    G.sheet('<div class="h2">' + (isNew ? 'أكلة جديدة' : 'تعديل الأكلة') + '</div><form id="df">' +
      '<div class="grid2"><label class="field"><span>الاسم</span><input class="input" name="name_ar" required value="' + esc(d.name_ar || '') + '"></label>' +
      '<label class="field"><span>رمز بالإنكليزي (اسم ملف الصورة)</span><input class="input" name="slug" dir="ltr" required placeholder="chicken-rice" value="' + esc(d.slug || '') + '"></label></div>' +
      '<div class="upl" style="grid-template-columns:1fr"><div class="box"><b>الصورة</b><div class="pv" id="pv-d">' + (d.image ? '<img src="' + esc(G.media(d.image)) + '">' : 'بدون صورة') + '</div>' +
      '<label class="btn sm block">رفع صورة من الجهاز<input type="file" accept="image/*" id="dup" hidden></label></div></div>' +
      '<label class="field" style="margin-top:10px"><span>كلمات التعرّف (بينهن | ، مثلاً: كفتة|كباب)</span><input class="input" name="keywords" value="' + esc(d.keywords || '') + '"></label>' +
      '<label class="field"><span>طريقة التحضير</span><textarea class="input" name="recipe" rows="6">' + esc(d.recipe || '') + '</textarea></label>' +
      '<label class="field"><span>رابط فيديو التحضير (اختياري)</span><input class="input" name="video" dir="ltr" placeholder="https://youtube.com/..." value="' + esc(d.video || '') + '"></label>' +
      '<label class="field"><span>الترتيب</span><input class="input" name="sort" type="number" dir="ltr" value="' + esc(d.sort == null ? '' : d.sort) + '"></label>' +
      '<div class="row"><button class="btn gold">حفظ</button>' + (isNew ? '' : '<button type="button" class="btn danger" style="flex:none" id="dd">حذف</button>') + '</div></form>', function (b) {
      var f = $('#df', b), pending = null;
      $('#dup', b).onchange = function () {
        var file = this.files[0]; if (!file) return;
        $('#pv-d', b).innerHTML = '<div class="spinner" style="margin:0"></div>';
        G.shrink(file, 1000).then(function (blob) { pending = blob; $('#pv-d', b).innerHTML = '<img src="' + URL.createObjectURL(blob) + '">'; })
          .catch(function () { $('#pv-d', b).textContent = 'ما قدرت إقرا الصورة'; });
      };
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var kw = f.keywords.value.trim();
        if (kw) try { new RegExp(kw); } catch (er) { return G.toast('كلمات التعرّف فيها رمز غلط'); }
        var btn = f.querySelector('button.gold'); btn.disabled = true; btn.textContent = 'عم يحفظ…';
        var row = { name_ar: f.name_ar.value.trim(), slug: f.slug.value.trim().toLowerCase(), keywords: kw || null, recipe: f.recipe.value.trim() || null, video: f.video.value.trim() || null,
          sort: f.sort.value === '' ? 0 : +f.sort.value, updated_at: new Date().toISOString() };
        var first = isNew ? S.rest('coach_dishes', '', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }).then(function (r) { return r[0]; }) : Promise.resolve(d);
        first.then(function (saved) {
          var up = pending ? S.upload('dishes/' + saved.id + '-' + Date.now() + '.webp', pending).then(function (path) { row.image = path; }) : Promise.resolve();
          return up.then(function () { return S.rest('coach_dishes', 'id=eq.' + saved.id, { method: 'PATCH', body: row, headers: { Prefer: 'return=representation' } }); });
        }).then(function (r) {
          var x = r[0], k = DISHES.findIndex(function (y) { return y.id === x.id; }); if (k >= 0) DISHES[k] = x; else DISHES.push(x);
          G.closeSheet(); G.toast('انحفظ ✓ وبيبيّن عند كل المشتركين'); if (done) done();
        }).catch(function (er) { btn.disabled = false; btn.textContent = 'حفظ'; G.toast(G.errText(er)); });
      };
      var dd = $('#dd', b); if (dd) dd.onclick = function () {
        if (!confirm('حذف «' + d.name_ar + '» من مكتبة الأكلات؟')) return;
        S.rest('coach_dishes', 'id=eq.' + d.id, { method: 'DELETE' }).then(function () { DISHES = DISHES.filter(function (y) { return y.id !== d.id; }); G.closeSheet(); if (done) done(); });
      };
    });
  }

  /* ---------- notifications inbox ---------- */
  function unread() {
    S.rest('coach_inbox', 'select=id&read=eq.false&limit=99').then(function (r) { var b = $('#nbadge'); if (b) b.textContent = r && r.length ? r.length : ''; }).catch(function () {});
  }
  function dmTime(ts) {
    var d = new Date(Date.parse(ts) + 3 * 3600e3), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + ' · ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  var NK = { morning: 'تذكير تمرين', photos: 'صور التقدّم', night: 'تذكير التقرير', test: 'تجربة', coach_daily: 'ملخّص اليوم', coach_weekly: 'ملخّص الأسبوع', fix_notice: 'حل مشكلة', plan_update: 'تحديث الخطة' };
  var NST = { sent: ['وصل ✓', 'green'], failed: ['فشل', 'red'], expired: ['الجهاز لغى الاشتراك', 'red'], no_device: ['ما مفعّل إشعارات', 'muted'] };
  function nKind(r) { return r.kind === 'morning' && /صور/.test(r.title || '') ? 'photos' : r.kind; }
  function inboxPage(tab) {
    loading('inbox');
    var tabs = '<div class="chips">' + [['me', 'إشعاراتي'], ['clients', 'المرسلة للمشتركين'], ['devices', 'مين مفعّل'], ['fix', '📣 تم حل مشكلة']].map(function (t) { return '<a class="chip' + (t[0] === tab ? ' on' : '') + '" href="#inbox/' + t[0] + '">' + t[1] + '</a>'; }).join('') + '</div>';
    if (tab === 'fix') {
      /* 2026-12-15 (George): announce a fixed app problem to ALL active clients (coach-push kind fix_notice) */
      $('#main').innerHTML = tabs + '<p class="muted" style="margin-top:0">بيوصل إشعار لكل المشتركين الفعّالين بعنوان «✅ تم حل مشكلة بالتطبيق»، وبآخره «سكّر التطبيق وافتحه ليوصلك التحديث».</p>' +
        '<div class="card"><label class="muted">شو كانت المشكلة؟</label><input id="fx-p" class="input" maxlength="200" placeholder="مثلاً: خط السعرات بصفحة اليوم ما كان يتحرك بأول اليوم">' +
        '<label class="muted" style="display:block;margin-top:10px">شو تغيّر؟ (اختياري)</label><input id="fx-f" class="input" maxlength="300" placeholder="مثلاً: هلق بيتحرك من أول وجبة بتسجلها">' +
        '<div id="fx-prev" class="cl" style="display:block;margin-top:12px"></div><button class="btn gold" id="fx-send" style="margin-top:12px;width:100%">📣 ابعت لكل المشتركين</button></div>';
      var prev = function () { var p = $('#fx-p').value.trim(), f = $('#fx-f').value.trim(); $('#fx-prev').innerHTML = '<div class="nm">✅ تم حل مشكلة بالتطبيق</div><div class="sub" style="white-space:pre-line;margin-top:4px">' + esc((p || '...') + (f ? '\n' + f : '') + '\nسكّر التطبيق وافتحه ليوصلك التحديث.') + '</div>'; };
      $('#fx-p').oninput = prev; $('#fx-f').oninput = prev; prev();
      $('#fx-send').onclick = function () {
        var p = $('#fx-p').value.trim(), f = $('#fx-f').value.trim(), b = this;
        if (!p) return G.toast('اكتب شو كانت المشكلة');
        if (!confirm('أكيد بدك تبعت هالإشعار لكل المشتركين؟')) return;
        b.disabled = true; b.textContent = 'عم يبعت...';
        S.api('/functions/v1/coach-push', { method: 'POST', body: { kind: 'fix_notice', problem: p, fix: f } }).then(function (r) {
          G.toast('انبعت ✓ ' + (r && r.clientMsgs != null ? r.clientMsgs + ' مشترك · وصل لـ ' + r.sent + ' جهاز' : ''));
          location.hash = '#inbox/clients';
        }).catch(function () { b.disabled = false; b.textContent = '📣 ابعت لكل المشتركين'; G.toast('ما زبط الإرسال، جرّب كمان مرة'); });
      };
      return;
    }
    if (tab === 'me') return S.rest('coach_inbox', 'select=*&order=created_at.desc&limit=100').then(function (r) {
      r = r || [];
      $('#main').innerHTML = tabs + '<p class="muted" style="margin-top:0">كل الملخّصات يلي بتوصلك: ملخّص كل ليلة 11، الأسبوعي الأحد 10 الصبح، وتنبيهات التجديد. للمدفوعين بس.</p><div class="list">' +
        (r.length ? r.map(function (x) {
          return '<div class="cl' + (x.read ? '' : ' warn') + '" style="display:block"><div class="nm">' + (x.read ? '' : '<span class="tg pd">جديد</span> ') + esc(x.title) + '</div><div class="sub" style="white-space:pre-line;margin-top:4px">' + esc(x.body) + '</div><div class="muted" style="font-size:12px;margin-top:6px">' + dmTime(x.created_at) + '</div></div>';
        }).join('') : '<div class="empty">ما وصل شي لهلق. أول ملخّص الليلة الساعة 11:05.</div>') + '</div>';
      var ids = r.filter(function (x) { return !x.read; }).map(function (x) { return x.id; });
      if (ids.length) S.rest('coach_inbox', 'id=in.(' + ids.join(',') + ')', { method: 'PATCH', body: { read: true } }).then(function () { var b = $('#nbadge'); if (b) b.textContent = ''; }).catch(function () {});
    }).catch(fail);
    return Promise.all([S.rest('coach_clients', 'select=user_id,name,active,package,is_free,end_date&order=name.asc'), S.rest('coach_push_subs', 'select=client_id,ua,created_at'),
      tab === 'clients' ? S.rest('coach_push_sent', 'select=*&order=created_at.desc&limit=400') : Promise.resolve([])]).then(function (r) {
      var cl = r[0] || [], subs = r[1] || [], byId = {}; cl.forEach(function (c) { byId[c.user_id] = c; });
      if (tab === 'devices') {
        var act = cl.filter(function (c) { return c.active; }), has = {};
        subs.forEach(function (x) { (has[x.client_id] = has[x.client_id] || []).push(x); });
        var on = act.filter(function (c) { return has[c.user_id]; }), off = act.filter(function (c) { return !has[c.user_id]; });
        var dev = function (u) { u = u || ''; return /iPhone|iPad/.test(u) ? 'آيفون' : /Android/.test(u) ? 'أندرويد' : /Windows|Mac/.test(u) ? 'كمبيوتر' : 'جهاز'; };
        var row = function (c, ok) { return '<a class="cl" href="#client/' + c.user_id + '"><div><div class="nm">' + esc(c.name) + ' <span class="tg ' + (isFree(c) ? 'fr' : 'pd') + '">' + (isFree(c) ? 'مجاني' : 'مدفوع') + '</span></div><div class="sub">' +
          (ok ? has[c.user_id].map(function (x) { return dev(x.ua) + ' من ' + String(x.created_at).slice(0, 10); }).join('، ') : 'ما فعّل الإشعارات') + '</div></div><div class="sc ' + (ok ? 'green' : 'red') + '">' + (ok ? '✓' : '✗') + '</div></a>'; };
        $('#main').innerHTML = tabs + '<div class="kpis"><div class="kpi"><b class="green">' + on.length + '</b><span>مفعّلين</span></div><div class="kpi"><b class="red">' + off.length + '</b><span>مو مفعّلين</span></div></div>' +
          '<p class="muted">يلي مو مفعّل ما بيوصله ولا تذكير. لازم يفتح التطبيق من المتصفح (عالآيفون: Safari ثم «إضافة إلى الشاشة الرئيسية») ويقبل الإشعارات. تطبيق الـ APK عالأندرويد ما بيستقبل إشعارات، الأحسن يفتحوا الرابط من Chrome.</p>' +
          (off.length ? '<h3>مو مفعّلين</h3><div class="list">' + off.map(function (c) { return row(c, false); }).join('') + '</div>' : '') +
          (on.length ? '<h3>مفعّلين</h3><div class="list">' + on.map(function (c) { return row(c, true); }).join('') + '</div>' : '');
        return;
      }
      var all = r[2] || [], fc = '', fk = '';
      $('#main').innerHTML = tabs + '<div class="row" style="margin-bottom:10px;gap:8px"><select id="fc" class="input" style="flex:1"><option value="">كل المشتركين</option>' +
        cl.map(function (c) { return '<option value="' + c.user_id + '">' + esc(c.name) + '</option>'; }).join('') + '</select><select id="fk" class="input" style="flex:1"><option value="">كل الأنواع</option>' +
        ['morning', 'photos', 'night', 'fix_notice', 'test'].map(function (k) { return '<option value="' + k + '">' + NK[k] + '</option>'; }).join('') + '</select></div><div id="sstat" class="muted" style="margin-bottom:8px"></div><div class="list" id="slist"></div>';
      function draw() {
        var v = all.filter(function (x) { return (!fc || x.client_id === fc) && (!fk || nKind(x) === fk); });
        var ok = v.filter(function (x) { return x.status === 'sent'; }).length;
        $('#sstat').textContent = v.length ? v.length + ' إشعار · وصل ' + ok + ' · ما وصل ' + (v.length - ok) : '';
        $('#slist').innerHTML = v.length ? v.map(function (x) {
          var st = NST[x.status] || [x.status, 'muted'], c = byId[x.client_id];
          return '<div class="cl" style="display:block"><div class="row" style="justify-content:space-between;align-items:center"><div class="nm">' + esc(c ? c.name : 'مشترك محذوف') + ' <span class="tg on">' + (NK[nKind(x)] || esc(x.kind)) + '</span></div><b class="' + st[1] + '" style="font-size:12px;flex:none">' + st[0] + '</b></div>' +
            '<div class="sub" style="margin-top:4px">' + esc(x.title) + ' — ' + esc(x.body) + '</div><div class="muted" style="font-size:12px;margin-top:4px">' + dmTime(x.created_at) + '</div></div>';
        }).join('') : '<div class="empty">' + (all.length ? 'ما في إشعارات بهالفلتر.' : 'ما انبعت شي من وقت ما فعّلنا السجل. أول دفعة بكرا 7 الصبح.') + '</div>';
      }
      $('#fc').onchange = function () { fc = this.value; draw(); }; $('#fk').onchange = function () { fk = this.value; draw(); };
      draw();
    }).catch(fail);
  }

  /* ---------- templates ---------- */
  function tplPage() {
    loading('tpl');
    S.rest('coach_programs', 'select=id,kind,title,updated_at&client_id=is.null&order=kind.asc,title.asc').then(function (r) {
      r = r || [];
      function block(kind, label) {
        var x = r.filter(function (t) { return t.kind === kind; });
        return '<h3>' + label + '</h3><div class="list">' + (x.length ? x.map(function (t) { return '<a class="cl" href="#tpl/' + t.id + '"><div class="nm">' + esc(t.title || 'بدون اسم') + '</div><span class="muted" style="font-size:12px">' + esc(String(t.updated_at).slice(0, 10)) + '</span></a>'; }).join('') : '<div class="muted">ما في قوالب.</div>') + '</div>';
      }
      $('#main').innerHTML = '<p class="muted" style="margin-top:0">القالب خطة جاهزة (مثل Pro Split 4) بتنسخها لأي مشترك جديد وبتعدّل الفروقات بس.</p><div class="row" style="margin-bottom:6px"><button class="btn gold" style="flex:none" id="nt">+ قالب تدريب</button><button class="btn" style="flex:none" id="nn">+ قالب تغذية</button><span></span></div>' +
        block('training', 'قوالب التدريب') + block('nutrition', 'قوالب التغذية');
      $('#nt').onclick = function () { newTpl('training'); }; $('#nn').onclick = function () { newTpl('nutrition'); };
    }).catch(fail);
  }
  function newTpl(kind) {
    var title = prompt('اسم القالب'); if (!title) return;
    S.rest('coach_programs', '', { method: 'POST', body: { kind: kind, title: title, data: kind === 'training' ? { days: [] } : { meals: [] } }, headers: { Prefer: 'return=representation' } })
      .then(function (r) { location.hash = '#tpl/' + r[0].id; }).catch(function (e) { G.toast(G.errText(e)); });
  }
  function tplEdit(id) {
    loading('tpl');
    Promise.all([S.rest('coach_programs', 'select=*&id=eq.' + id), loadEx()]).then(function (r) {
      var p = r[0] && r[0][0]; if (!p) return fail('القالب مو موجود');
      $('#main').innerHTML = '<div class="row" style="margin-bottom:10px"><a class="btn sm" style="flex:none" href="#tpl">← القوالب</a><span></span><button class="btn sm danger" style="flex:none" id="dl">حذف القالب</button></div>' +
        (p.kind === 'training' ? '<div class="row" style="margin-bottom:10px"><span class="muted" style="font-size:13px">معاينة الصور:</span><button class="btn sm" id="gm" style="flex:none">رجال</button><button class="btn sm" id="gf" style="flex:none">سيدات</button></div>' : '') + '<div id="ed"></div>';
      editor(p, 'male', $('#ed'));
      if (p.kind === 'training') { $('#gm').onclick = function () { editor(p, 'male', $('#ed')); }; $('#gf').onclick = function () { editor(p, 'female', $('#ed')); }; }
      $('#dl').onclick = function () { if (confirm('حذف القالب؟ خطط المشتركين المنسوخة منه ما بتتأثر.')) S.rest('coach_programs', 'id=eq.' + id, { method: 'DELETE' }).then(function () { location.hash = '#tpl'; }); };
    }).catch(fail);
  }

  /* ---------- progress ---------- */
  var LBL = { train: { yes: '✓', rest: 'راحة', no: '✗' }, cardio: { yes: '✓', no: '✗' }, energy: { high: 'عالية', mid: 'متوسطة', low: 'منخفضة' } };
  function progressTab(c) {
    var since = G.addDays(G.today(), -45);
    Promise.all([S.rest('coach_checkins', 'select=day,data&client_id=eq.' + c.user_id + '&day=gte.' + since + '&order=day.desc'),
      S.rest('coach_logs', 'select=day,exercise_id,sets&client_id=eq.' + c.user_id + '&order=day.desc&limit=300'),
      S.rest('coach_programs', 'select=data&kind=eq.nutrition&client_id=eq.' + c.user_id)]).then(function (r) {
      var ck = r[0] || [], logs = r[1] || [];
      var ws = ck.filter(function (x) { return parseFloat(x.data.weight); }).map(function (x) { return [x.day, parseFloat(x.data.weight)]; }).reverse();
      var h = fbProg(ck) + habitsProg(r[2], ck) + '<div class="card"><b>الوزن</b>' + (ws.length ? ' <span class="muted">' + ws[0][1] + ' ← ' + ws[ws.length - 1][1] + ' كغ</span>' + spark(ws) : '<p class="muted">ما سجّل وزن بعد.</p>') + '</div>';
      h += '<div class="card" style="overflow-x:auto"><b>التشيكات اليومية</b>' + (ck.length ? '<table class="t"><tr><th>اليوم</th><th>تمرين</th><th>كارديو</th><th>أكل</th><th>نوم</th><th>مي</th><th>طاقة</th><th>وزن</th><th>ملاحظة</th></tr>' + ck.map(function (x) {
        var d = x.data || {};
        return '<tr><td dir="ltr">' + esc(x.day.slice(5)) + '</td><td>' + esc((LBL.train[d.train] || '-')) + '</td><td>' + esc((LBL.cardio[d.cardio] || '-') + (d.cardio === 'yes' && d.cardio_min ? ' ' + d.cardio_min + ' د' : '')) + '</td><td>' + esc(d.food ? d.food + '%' : '-') + '</td><td>' + esc(d.sleep ? d.sleep + ' س' : '-') + '</td><td>' + esc(d.water ? d.water + ' ل' : '-') + '</td><td>' + esc(LBL.energy[d.energy] || '-') + '</td><td>' + esc(d.weight || '-') + '</td><td style="text-align:right">' + esc(d.note || '') + '</td></tr>';
      }).join('') + '</table>' : '<p class="muted">ما في تشيكات بعد.</p>') + '</div>';
      var by = {}; logs.forEach(function (l) { (by[l.exercise_id] = by[l.exercise_id] || []).push(l); });
      var ids = Object.keys(by);
      h += '<div class="card"><b>الأوزان بالتمارين</b>' + (ids.length ? ids.map(function (id) {
        var e = exById(+id), a = by[id].slice(0, 6);
        return '<div style="margin-top:10px"><b style="font-size:14px">' + esc(e ? e.name_ar : '#' + id) + '</b>' + a.map(function (l) { return '<div class="muted" style="font-size:12.5px"><span dir="ltr">' + esc(l.day.slice(5)) + '</span>: ' + (l.sets || []).filter(Boolean).map(function (s) { return s.t ? s.t + ' ث' : (s.w || '-') + '×' + (s.r || '-'); }).join(' · ') + '</div>'; }).join('') + '</div>';
      }).join('') : '<p class="muted">ما سجّل أوزان بعد.</p>') + '</div>';
      $('#sub').innerHTML = h;
    }).catch(fail);
  }
  /* football (2026-12-19): readiness (4 questions 1-5) + session load (minutes x RPE) the player logs from his Today screen */
  function fbProg(ck) {
    var by = {}; ck.forEach(function (x) { if (x.data && x.data.fb) by[x.day] = x.data.fb; });
    if (!Object.keys(by).length) return '';
    var t = G.today(), LK = { match: 'مباراة', team: 'فريق', gym: 'جيم', field: 'ملعب' };
    var ld = function (d) { return ((by[d] || {}).load || []).reduce(function (a, x) { return a + gN(x.min) * gN(x.rpe); }, 0); };
    var rs = function (d) { var r = (by[d] || {}).rd; if (!r || !r.sl || !r.so || !r.fa || !r.mo) return null; return Math.round((+r.sl + +r.so + +r.fa + +r.mo) / 20 * 100); };
    var wk = [3, 2, 1, 0].map(function (k) { var s = 0; for (var j = 0; j < 7; j++) s += ld(G.addDays(t, -7 * k - j)); return s; });
    var prev = (wk[0] + wk[1] + wk[2]) / 3, ratio = prev ? Math.round(wk[3] / prev * 100) : null;
    var rows = ''; for (var j = 0; j < 14; j++) { var d = G.addDays(t, -j), f = by[d]; if (!f) continue; var sc = rs(d);
      rows += '<tr><td dir="ltr">' + esc(d.slice(5)) + '</td><td>' + (f.md ? '⚽' : '') + '</td><td>' + (sc == null ? '-' : '<b style="color:' + (sc >= 75 ? '#22c55e' : sc >= 50 ? '#ffb800' : '#ef4444') + '">' + sc + '%</b>') + '</td><td style="text-align:right">' + ((f.load || []).map(function (x) { return esc((LK[x.k] || x.k) + ' ' + gN(x.min) + 'د×' + gN(x.rpe)); }).join('، ') || '-') + '</td><td>' + (ld(d) || '-') + '</td></tr>'; }
    return '<div class="card" style="overflow-x:auto"><b>⚽ الجاهزية والحِمل</b><div class="muted" style="font-size:13px;margin-top:4px">الحِمل الأسبوعي (آخر 4 أسابيع): <b dir="ltr">' + wk.join(' · ') + '</b>' +
      (ratio != null ? ' · هالأسبوع <b style="color:' + (ratio > 150 ? '#ef4444' : ratio > 130 ? '#f59e0b' : '#22c55e') + '">' + ratio + '%</b> من معدله' + (ratio > 130 ? ' ⚠️' : '') : '') + '</div>' +
      (rows ? '<table class="t"><tr><th>اليوم</th><th>مباراة</th><th>الجاهزية</th><th>الجلسات</th><th>الحِمل</th></tr>' + rows + '</table>' : '') + '</div>';
  }
  function habitsProg(pr, ck) {
    var n = pr && pr[0] && pr[0].data, L = (n && n.habits) || []; if (!L.length) return '';
    var by = {}; (ck || []).forEach(function (x) { by[x.day] = x.data || {}; });
    var t = G.today(), h = '<div class="card"><b>🎯 العادات (آخر 14 يوم)</b>';
    L.forEach(function (x, i) {
      if (!String(x.name || '').trim()) return;
      var cells = '', ok = 0;
      for (var j = 13; j >= 0; j--) {
        var d = G.addDays(t, -j), on = !!(by[d] && by[d].habits && by[d].habits[i] === true); if (on) ok++;
        cells += '<div title="' + d + '" style="flex:1;text-align:center;font-size:11px;padding:4px 0;border-radius:5px;background:' + (on ? 'rgba(47,210,122,.25)' : '#1c1c1c') + '">' + (on ? '✓' : '·') + '</div>';
      }
      h += '<div style="margin-top:10px"><b style="font-size:14px">' + esc(x.name) + '</b> <span class="muted" style="font-size:12.5px">التزم ' + ok + ' من 14 يوم</span><div style="display:flex;gap:2px;direction:ltr;margin-top:4px">' + cells + '</div></div>';
    });
    return h + '</div>';
  }
  function spark(ws) {
    if (ws.length < 2) return '';
    var W = 600, H = 120, vals = ws.map(function (x) { return x[1]; }), min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max === min) { max += 1; min -= 1; }
    var pts = ws.map(function (x, i) { return [12 + i * (W - 24) / (ws.length - 1), 12 + (max - x[1]) * (H - 24) / (max - min)]; });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:120px;margin-top:8px;direction:ltr"><polyline fill="none" stroke="#ffb800" stroke-width="2.5" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>' + pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="#ffb800"/>'; }).join('') + '</svg>';
  }
  /* George 2026-12-27: «نظرة عامة» = everything about one client on one screen: adherence KPIs, 30-day heat strip,
     daily calorie log (checkin.kcal snapshot, fallback recomputed from ticks) with weekly + monthly deficit/surplus,
     weight chart, automatic «وين التقصير» list, and the plan summary. */
  var OVN = 7;
  var GOAL_AR = { cut: 'تنشيف', recomp: 'إعادة تشكيل', maint: 'ثبات', bulk: 'تضخيم' };
  function ovGoal(n, c) {
    if (n && GOAL_AR[n.goal]) return n.goal;
    var g = String((c && c.goal) || '');
    if (/إعادة تشكيل|اعادة تشكيل|recomp/i.test(g)) return 'recomp';
    if (/تضخيم|زيادة|زياده|ضخام|bulk|gain/i.test(g)) return 'bulk';
    if (/تنشيف|خسار|نزول|تنزيل|حرق|cut|loss/i.test(g)) return 'cut';
    return 'maint';
  }
  function ovKcal(d, n, c) {
    if (d.kcal && d.kcal.in) return d.kcal;
    if (!n || !gN(n.kcal)) return null;
    var rep = {}, off = d.offplan || [], tot = 0, k = 0, ms = n.meals || [];
    off.forEach(function (o) { if (o.for != null && o.for !== '') rep[o.for] = 1; tot += Math.round(((+o.min || 0) + (+o.max || 0)) / 2); });
    ms.forEach(function (m, i) { if (d.meals && d.meals[i]) { k++; if (!rep[i]) tot += gN(m.kcal); } });
    if (!tot) return null;
    var plan = gN(n.kcal), goal = ovGoal(n, c);
    return { in: Math.round(tot), plan: plan, maint: gN(n.maint) || Math.round(plan * (goal === 'cut' ? 1.22 : goal === 'recomp' ? 1.08 : goal === 'bulk' ? 0.9 : 1) / 50) * 50, goal: goal, meals: k, of: ms.length, est: 1 };
  }
  function overviewTab(c) {
    var t = G.today();
    Promise.all([S.rest('coach_checkins', 'select=day,data&client_id=eq.' + c.user_id + '&day=gte.' + G.addDays(t, -75) + '&order=day.asc'),
      S.rest('coach_programs', 'select=kind,title,data&client_id=eq.' + c.user_id),
      S.rest('coach_logs', 'select=day&client_id=eq.' + c.user_id + '&day=gte.' + G.addDays(t, -40))]).then(function (r) {
      var ck = {}; (r[0] || []).forEach(function (x) { ck[x.day] = x.data || {}; });
      var P = null, N = null; (r[1] || []).forEach(function (p) { if (p.kind === 'training') P = p; else N = p; });
      var lg = {}; (r[2] || []).forEach(function (x) { lg[x.day] = 1; });
      var draw = function () { $('#sub').innerHTML = ovHtml(c, ck, P, N, lg, t); $$('[data-ovn]').forEach(function (b) { b.onclick = function () { OVN = +b.getAttribute('data-ovn'); draw(); }; }); };
      draw();
    }).catch(fail);
  }
  function ovStats(c, ck, P, n, lg, t, len) {
    var s = { len: len, plan: 0, done: 0, ck: 0, food: [], sleep: [], water: [], cardioY: 0, kd: 0, kin: 0, kplan: 0, kmaint: 0, over: 0, under: 0, nolog: 0, supT: 0, supN: 0, est: 0 };
    var sup = (n && n.supps) || [];
    for (var j = len; j >= 1; j--) {
      var d = G.addDays(t, -j), x = ck[d];
      var di = P ? gIdx(P, ck, d) : -1, did = !!(x && (x.train === 'yes')) || !!lg[d];
      if (di >= 0) { s.plan++; if (did) s.done++; } else if (did) s.done++, s.plan++;
      if (!x) { s.nolog++; continue; }
      s.ck++;
      if (x.food !== undefined && x.food !== '') s.food.push(+x.food);
      if (x.sleep) s.sleep.push(+x.sleep);
      if (x.water) s.water.push(parseFloat(x.water) || 0);
      if (x.cardio === 'yes') s.cardioY++;
      var k = ovKcal(x, n, c);
      if (k) { s.kd++; s.kin += k.in; s.kplan += k.plan; s.kmaint += k.maint; if (k.in > k.plan * 1.1) s.over++; if (k.in < k.plan * 0.75) s.under++; if (k.est) s.est++; }
      else s.nolog++;
      if (sup.length) sup.forEach(function (sp, i) { s.supT++; if (x.supps && x.supps[i]) s.supN++; });
    }
    var avg = function (a) { return a.length ? a.reduce(function (p, q) { return p + q; }, 0) / a.length : null; };
    s.foodA = avg(s.food); s.sleepA = avg(s.sleep); s.waterA = avg(s.water);
    s.trainP = s.plan ? Math.round(s.done / s.plan * 100) : null;
    return s;
  }
  function ovHtml(c, ck, P, NP, lg, t) {
    var n = NP && NP.data, goal = ovGoal(n, c), len = OVN, st = ovStats(c, ck, P, n, lg, t, len);
    var wt = (n && gN(n.water)) || 3, ws = [];
    Object.keys(ck).sort().forEach(function (d) { var w = parseFloat(ck[d].weight); if (w) ws.push([d, w]); });
    var wd = ws.length >= 2 ? Math.round((ws[ws.length - 1][1] - ws[0][1]) * 10) / 10 : null;
    var lv = function (v) { return v == null ? 'na' : v >= 80 ? 'ok' : v >= 60 ? 'mid' : 'bad'; };
    var G_ = ovGaps(c, st, ck, n, goal, wd, wt, t);
    /* hero: the coach's verdict in one sentence + one score */
    var parts = [st.trainP, st.foodA == null ? null : Math.round(st.foodA), Math.round(st.ck / len * 100)].filter(function (x) { return x != null; });
    var sc = parts.length ? Math.round(parts.reduce(function (a, b) { return a + b; }, 0) / parts.length) : null;
    var first = String(c.name || '').split(' ')[0], fem = c.gender === 'female';
    var red = G_.L.filter(function (x) { return x[0] === 'r'; }), pick = (red.length ? red : G_.L).slice(0, 2).map(function (x) { return x[1]; });
    var verdict = pick.length ? pick.join('، و') : (fem ? 'ملتزمة' : 'ملتزم') + ' بهالفترة، ما في تقصير واضح';
    var h = '<section class="ovhero ' + lv(sc) + '"><div class="ovv"><div class="ovper">' + [[7, 'آخر 7 أيام'], [30, 'آخر 30 يوم']].map(function (x) { return '<button class="' + (len === x[0] ? 'on' : '') + '" data-ovn="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<h2>' + esc(first) + ': ' + esc(verdict) + '</h2>' + (G_.good.length ? '<p class="ovok">' + G_.good.join('، ') + '</p>' : '') + '</div>' +
      '<div class="ovscore"><b>' + (sc == null ? '-' : sc) + '<i>%</i></b><span>الالتزام العام</span></div></section>';
    /* scoreboard: one band, not a pile of cards */
    var cell = function (lbl, num, unit, pct, cls, sub) { return '<div class="ovs ' + cls + '"><span>' + lbl + '</span><b>' + num + (unit ? '<i>' + unit + '</i>' : '') + '</b><em><u style="width:' + Math.max(0, Math.min(100, pct || 0)) + '%"></u></em><small>' + sub + '</small></div>'; };
    var sp = st.supT ? Math.round(st.supN / st.supT * 100) : null, ckp = Math.round(st.ck / len * 100);
    h += '<section class="ovboard">' +
      cell('التمرين', st.trainP == null ? '-' : st.trainP, st.trainP == null ? '' : '%', st.trainP, lv(st.trainP), st.plan ? st.done + ' من ' + st.plan + ' تمرين' : 'ما في أيام تمرين') +
      cell('الأكل', st.foodA == null ? '-' : Math.round(st.foodA), st.foodA == null ? '' : '%', st.foodA, lv(st.foodA), st.food.length + ' يوم مسجّل') +
      cell('التشيك', st.ck + '/' + len, '', ckp, lv(ckp), st.ck < len ? 'غاب ' + (len - st.ck) + ' يوم' : 'كل الأيام') +
      cell('النوم', st.sleepA == null ? '-' : Math.round(st.sleepA * 10) / 10, st.sleepA == null ? '' : 'س', st.sleepA == null ? 0 : st.sleepA / 8 * 100, st.sleepA == null ? 'na' : st.sleepA >= 7 ? 'ok' : st.sleepA >= 6 ? 'mid' : 'bad', 'الهدف 7 لـ 9') +
      cell('المي', st.waterA == null ? '-' : Math.round(st.waterA * 10) / 10, st.waterA == null ? '' : 'ل', st.waterA == null ? 0 : st.waterA / wt * 100, st.waterA == null ? 'na' : st.waterA >= wt * 0.9 ? 'ok' : st.waterA >= wt * 0.6 ? 'mid' : 'bad', 'الهدف ' + wt + ' لتر') +
      (sp != null ? cell('المكملات', sp, '%', sp, lv(sp), st.supN + ' من ' + st.supT + ' جرعة') : '') +
      cell('الوزن', wd == null ? '-' : (wd > 0 ? '+' : '') + wd, wd == null ? '' : 'كغ', wd == null ? 0 : 100, wd == null ? 'na' : ((goal === 'bulk' ? wd > 0 : wd < 0) ? 'ok' : wd === 0 ? 'mid' : 'bad'), ws.length ? ws[0][1] + ' إلى ' + ws[ws.length - 1][1] : 'ما سجّل وزن') +
      '</section>';
    /* 30-day strip */
    var cells = '';
    for (var j = 29; j >= 0; j--) {
      var d = G.addDays(t, -j), x = ck[d], s2 = x ? score(x) : -1, di = P ? gIdx(P, ck, d) : -1, did = !!(x && x.train === 'yes') || !!lg[d];
      var tip = d + (x ? ' · التزام ' + s2 + '%' : ' · ما سجّل') + (di >= 0 ? (did ? ' · تمرّن' : ' · فوّت التمرين') : did ? ' · تمرّن' : '');
      cells += '<div class="hc ' + (s2 < 0 ? 'e' : s2 >= 75 ? 'g' : s2 >= 50 ? 'y' : 'r') + (j === 0 ? ' td' : '') + '" title="' + tip + '"><i>' + (di >= 0 || did ? (did ? '●' : '○') : '') + '</i><small>' + +d.slice(8) + '</small></div>';
    }
    h += '<section class="ovsec"><header><h3>آخر 30 يوم</h3><span class="ovleg"><i class="g"></i>ممتاز <i class="y"></i>وسط <i class="r"></i>ضعيف <i class="e"></i>ما سجّل، ● تمرّن ○ فوّت</span></header><div class="heat">' + cells + '</div></section>';
    h += ovKcalCard(c, ck, n, goal, t);
    h += '<div class="ov2">' + G_.html + '<section class="ovsec"><header><h3>الوزن</h3>' + (ws.length ? '<span class="muted">' + ws.length + ' قياس</span>' : '') + '</header>' + (ws.length >= 2 ? lineChart(ws) : '<p class="muted">' + (ws.length ? 'قياس واحد بس: ' + ws[0][1] + ' كغ' : 'ما سجّل وزن بعد.') + '</p>') + '</section></div>';
    h += ovPlan(c, P, NP, goal);
    return h;
  }
  function ring(p, cls) {
    var R = 17, C = 2 * Math.PI * R, v = Math.max(0, Math.min(100, p || 0));
    return '<svg class="ovring ' + cls + '" viewBox="0 0 42 42"><circle cx="21" cy="21" r="' + R + '" class="bg"/><circle cx="21" cy="21" r="' + R + '" class="fg" stroke-dasharray="' + (C * v / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 21 21)"/></svg>';
  }
  function ovSum(ck, n, c, t, from, to) {
    var s = { d: 0, inn: 0, plan: 0, maint: 0 };
    for (var j = from; j >= to; j--) { var x = ck[G.addDays(t, -j)], k = x && ovKcal(x, n, c); if (k) { s.d++; s.inn += k.in; s.plan += k.plan; s.maint += k.maint; } }
    return s;
  }
  function ovKcalCard(c, ck, n, goal, t) {
    var plan = n ? gN(n.kcal) : 0;
    if (!plan) return '<section class="ovsec"><header><h3>سجل السعرات</h3></header><p class="muted">ما في خطة تغذية فيها سعرات لهالمشترك.</p></section>';
    var maint0 = gN(n.maint) || Math.round(plan * (goal === 'cut' ? 1.22 : goal === 'recomp' ? 1.08 : goal === 'bulk' ? 0.9 : 1) / 50) * 50;
    var box = function (lbl, s, len) {
      if (!s.d) return '<div class="ovkc"><div class="ovkt">' + lbl + '</div><p class="muted" style="margin:6px 0 0">ما سجّل أكل بهالفترة.</p></div>';
      var avg = Math.round(s.inn / s.d), vm = s.maint - s.inn, vp = s.inn - s.plan, kg = Math.round(Math.abs(vm) / 7700 * 100) / 100;
      var gt = goal === 'bulk' ? (vm < 0 ? 'good' : 'bad') : goal === 'maint' ? (Math.abs(vm) < s.d * 200 ? 'good' : 'mid') : (vm > 0 ? 'good' : 'bad');
      return '<div class="ovkc"><div class="ovkt">' + lbl + '<span class="muted">، سجّل ' + s.d + ' من ' + len + ' يوم</span></div>' +
        '<div class="ovkbig ' + gt + '">' + (vm >= 0 ? 'عجز ' : 'زيادة ') + Math.abs(vm).toLocaleString('en') + ' <small>سعرة</small></div>' +
        '<div class="muted" style="font-size:12.5px">مقارنة بسعرات الثبات (' + maint0 + ' × ' + s.d + ' يوم) ≈ ' + (vm >= 0 ? 'نزول' : 'زيادة') + ' ' + kg + ' كغ</div>' +
        '<div class="ovkrow"><span>معدل اليوم <b>' + avg + '</b></span><span>هدفه <b>' + plan + '</b></span><span>' + (vp > 0 ? 'فوق الخطة' : 'تحت الخطة') + ' <b class="' + (Math.abs(vp) <= s.plan * 0.1 ? 'green' : 'red') + '">' + Math.abs(vp).toLocaleString('en') + '</b></span></div></div>';
    };
    var w = ovSum(ck, n, c, t, 7, 1), m = ovSum(ck, n, c, t, 30, 1);
    /* 30-day bar chart */
    var W = 900, H = 200, pad = 24, bars = '', mx = Math.max(maint0, plan) * 1.35, vals = [];
    for (var j = 29; j >= 0; j--) { var d = G.addDays(t, -j), x = ck[d], k = x && ovKcal(x, n, c); vals.push([d, k]); if (k && k.in > mx) mx = k.in * 1.05; }
    var y = function (v) { return H - pad - v / mx * (H - pad - 8); }, bw = (W - 104) / 30;
    vals.forEach(function (v, i) {
      var x0 = 8 + i * bw, k = v[1];
      if (!k) { bars += '<rect x="' + (x0 + 2) + '" y="' + (H - pad - 3) + '" width="' + (bw - 4) + '" height="3" rx="1.5" fill="#2a2a2a"><title>' + v[0] + ': ما سجّل</title></rect>'; return; }
      var col = k.in > k.plan * 1.1 ? '#ff5b5b' : k.in < k.plan * 0.75 ? '#6b7280' : '#2fd27a';
      bars += '<rect x="' + (x0 + 2) + '" y="' + y(k.in).toFixed(1) + '" width="' + (bw - 4) + '" height="' + (H - pad - y(k.in)).toFixed(1) + '" rx="3" fill="' + col + '"' + (k.est ? ' fill-opacity=".6"' : '') + '><title>' + v[0] + ': ' + k.in + ' سعرة (' + k.meals + '/' + k.of + ' وجبات)</title></rect>';
      if (i % 5 === 4 || i === 29) bars += '<text x="' + (x0 + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="12" fill="#8c8c8c">' + +v[0].slice(8) + '/' + +v[0].slice(5, 7) + '</text>';
    });
    var line = function (v, col, lbl) { return '<line x1="8" x2="' + (W - 92) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="' + col + '" stroke-width="1.5" stroke-dasharray="5 4"/><text x="' + (W - 4) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="13" fill="' + col + '">' + lbl + ' ' + v + '</text>'; };
    var chart = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="ovchart">' + bars + line(plan, '#ffb800', 'هدفه') + (Math.abs(maint0 - plan) > 30 ? line(maint0, '#9ca3af', 'ثبات') : '') + '</svg>';
    return '<section class="ovsec"><header><h3>سجل السعرات</h3><span class="ovgoal">' + GOAL_AR[goal] + '، هدفه ' + plan + ' سعرة باليوم</span></header>' +
      '<div class="ovk2">' + box('هالأسبوع', w, 7) + box('آخر 30 يوم', m, 30) + '</div>' + chart +
      '<div class="ovleg" style="margin-top:6px"><i class="g"></i>ضمن الخطة <i class="r"></i>فوق الخطة +10% <i style="background:#6b7280"></i>أقل بكتير من الخطة <i class="e"></i>ما سجّل أكل</div>' +
      '<p class="ovnote">الأرقام من الوجبات اللي علّم عليها مع تقدير الصور والكتابة. اليوم يلي ما علّم فيه ولا وجبة ما بينحسب، وبيطلع بقائمة التقصير.</p></section>';
  }
  function ovGaps(c, st, ck, n, goal, wd, wt, t) {
    var L = [], len = st.len;
    var last = null; Object.keys(ck).sort().forEach(function (d) { last = d; });
    var gap = last ? G.diffDays(last, t) : null;
    if (gap == null) L.push(['r', 'ما عمل ولا تشيك من 75 يوم']);
    else if (gap >= 2) L.push(['r', 'آخر تشيك من ' + gap + ' يوم']);
    if (st.trainP != null && st.trainP < 80) L.push([st.trainP < 50 ? 'r' : 'y', 'فوّت ' + (st.plan - st.done) + ' تمرين من ' + st.plan]);
    if (len - st.kd >= Math.max(2, Math.round(len * 0.3))) L.push(['r', 'ما سجّل أكله ' + (len - st.kd) + ' يوم من ' + len + ' (ما منعرف شو أكل)']);
    if (st.foodA != null && st.foodA < 70) L.push([st.foodA < 50 ? 'r' : 'y', 'التزام الأكل ' + Math.round(st.foodA) + '% بس']);
    if (st.over) L.push([st.over >= 3 ? 'r' : 'y', 'أكل فوق خطته بأكتر من 10% بـ ' + st.over + ' يوم']);
    if (st.kd >= 3) {
      var avg = st.kin / st.kd, mt = st.kmaint / st.kd;
      if ((goal === 'cut' || goal === 'recomp') && avg >= mt) L.push(['r', 'هدفه ' + GOAL_AR[goal] + ' بس معدل أكله ' + Math.round(avg) + ' = فوق سعرات الثبات (' + Math.round(mt) + ')']);
      if (goal === 'bulk' && avg <= mt) L.push(['r', 'هدفه تضخيم بس معدل أكله ' + Math.round(avg) + ' = تحت سعرات الثبات (' + Math.round(mt) + ')']);
      if (goal === 'bulk' && st.under >= 2) L.push(['y', 'أكل أقل بكتير من خطته بـ ' + st.under + ' يوم']);
    }
    if (st.sleepA != null && st.sleepA < 6.5) L.push([st.sleepA < 6 ? 'r' : 'y', 'معدل نومه ' + Math.round(st.sleepA * 10) / 10 + ' ساعات']);
    if (st.waterA != null && st.waterA < wt * 0.7) L.push(['y', 'معدل المي ' + Math.round(st.waterA * 10) / 10 + ' من ' + wt + ' لتر']);
    if (st.supT && st.supN / st.supT < 0.6) L.push(['y', 'المكملات: علّم ' + st.supN + ' من ' + st.supT + ' جرعة']);
    if (wd != null && Math.abs(wd) >= 0.3) { if ((goal === 'cut' && wd > 0) || (goal === 'bulk' && wd < 0)) L.push(['r', 'الوزن ماشي عكس الهدف (' + (wd > 0 ? '+' : '') + wd + ' كغ)']); }
    var good = [];
    if (st.trainP != null && st.trainP >= 90 && st.plan) good.push('ما فوّت تمارين');
    if (st.foodA != null && st.foodA >= 85) good.push('أكله ملتزم');
    if (st.ck === len) good.push('سجّل كل يوم');
    return { L: L, good: good, html: '<section class="ovsec"><header><h3>وين التقصير</h3><span class="muted">' + (len === 7 ? 'آخر 7 أيام' : 'آخر 30 يوم') + '</span></header>' +
      (L.length ? '<div class="ovgaps">' + L.map(function (x) { return '<div class="ovg ' + x[0] + '">' + esc(x[1]) + '</div>'; }).join('') + '</div>' : '<div class="ovg ok">ما في تقصير واضح بهالفترة</div>') +
      '</section>' };
  }
  function lineChart(ws) {
    var W = 480, H = 190, vals = ws.map(function (x) { return x[1]; }), min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1) { max += 0.5; min -= 0.5; }
    var X = function (i) { return 34 + i * (W - 50) / Math.max(1, ws.length - 1); }, Y = function (v) { return 26 + (max - v) * (H - 52) / (max - min); };
    var pts = ws.map(function (x, i) { return [X(i).toFixed(1), Y(x[1]).toFixed(1)]; });
    var area = 'M' + pts[0][0] + ',' + (H - 26) + ' L' + pts.map(function (p) { return p.join(','); }).join(' L') + ' L' + pts[pts.length - 1][0] + ',' + (H - 26) + ' Z';
    var lab = ws.map(function (x, i) { return (i === 0 || i === ws.length - 1 || ws.length <= 8) ? '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="#777">' + +x[0].slice(8) + '/' + +x[0].slice(5, 7) + '</text><text x="' + X(i).toFixed(1) + '" y="' + (Y(x[1]) - 8).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#eee">' + x[1] + '</text>' : ''; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="ovchart"><defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb800" stop-opacity=".35"/><stop offset="1" stop-color="#ffb800" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#wg)"/><polyline fill="none" stroke="#ffb800" stroke-width="2.5" stroke-linejoin="round" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>' +
      pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="#0b0b0b" stroke="#ffb800" stroke-width="2"/>'; }).join('') + lab + '</svg>';
  }
  function ovPlan(c, P, NP, goal) {
    var h = '<div class="ov2">';
    var ds = gDays(P);
    h += '<section class="ovsec"><header><h3>خطة التدريب</h3><a class="btn sm ghost" href="#client/' + c.user_id + '/training">عدّل خطة التدريب</a></header>' +
      (ds.length ? '<div class="muted" style="font-size:13px;margin-bottom:6px">' + esc((P && P.title) || '') + '، ' + ds.length + ' أيام' + (P.data.rotation ? '، بالتناوب' : '') + '</div>' + ds.map(function (d) {
        return '<div class="ovday"><b>' + esc(d.title || '') + '</b><span>' + ((d.weekdays || []).map(function (w) { return G.WD[w]; }).join('، ') || '-') + '، ' + (d.items || []).length + ' تمارين</span></div>';
      }).join('') : '<p class="muted">ما في خطة تدريب.</p>') + '</section>';
    var n = NP && NP.data;
    h += '<section class="ovsec"><header><h3>خطة التغذية</h3><a class="btn sm ghost" href="#client/' + c.user_id + '/nutrition">عدّل خطة التغذية</a></header>' +
      (n ? '<div class="ovmac"><div><b>' + (gN(n.kcal) || '-') + '</b><span>سعرة</span></div><div><b>' + (gN(n.p) || '-') + '</b><span>بروتين</span></div><div><b>' + (gN(n.c) || '-') + '</b><span>كارب</span></div><div><b>' + (gN(n.f) || '-') + '</b><span>دهون</span></div></div>' +
        '<div class="muted" style="font-size:13px;margin-top:8px">الهدف: <b style="color:var(--text)">' + GOAL_AR[goal] + '</b>، ' + (n.meals || []).length + ' وجبات' + ((n.supps || []).length ? '، ' + n.supps.length + ' مكملات' : '') + ((n.habits || []).length ? '، ' + n.habits.length + ' عادات' : '') + '</div>' +
        (n.meals || []).map(function (m) { return '<div class="ovday"><b>' + esc(m.title || '') + '</b><span>' + esc(m.time || '') + (gN(m.kcal) ? '، ' + gN(m.kcal) + ' سعرة' : '') + '</span></div>'; }).join('')
        : '<p class="muted">ما في خطة تغذية.</p>') + '</section>';
    return h + '</div>';
  }
  function notesTab(c) {
    S.rest('coach_private_notes', 'select=note&client_id=eq.' + c.user_id).then(function (r) {
      $('#sub').innerHTML = '<div class="card"><p class="muted" style="margin-top:0;font-size:13px">ملاحظات خاصة إلك بس (إصابات، أدوية، أكلات ما بيحبها…). المشترك ما بيشوفها.</p><textarea class="input" id="nt" rows="10">' + esc(r && r[0] ? r[0].note : '') + '</textarea><button class="btn gold block" style="margin-top:10px" id="ns">حفظ</button></div>';
      $('#ns').onclick = function () { S.upsert('coach_private_notes', { client_id: c.user_id, note: $('#nt').value, updated_at: new Date().toISOString() }, 'client_id').then(function () { G.toast('انحفظ ✓'); }).catch(function (e) { G.toast(G.errText(e)); }); };
    }).catch(fail);
  }

  if (S.a) checkCoach().catch(function () { renderLogin(); }); else renderLogin();
})();
