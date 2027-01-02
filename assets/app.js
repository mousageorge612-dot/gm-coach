/* GM Coach — client app (v10: ported from the beta that George approved on 2026-11-24).
   New vs live: Today screen, personal records, streak + never-miss-twice, weekly summary + weekly check-in,
   weekly average weight, off-plan food log (AI estimate or quick list), exercise swap, Android APK notifications bridge. */
(function () {
  'use strict';
  // بلا زوم بإصبعين على الآيفون (Safari بيتجاهل user-scalable=no)
  ['gesturestart', 'gesturechange'].forEach(function (e) { document.addEventListener(e, function (ev) { ev.preventDefault(); }, { passive: false }); });
  document.addEventListener('touchmove', function (ev) { if (ev.touches && ev.touches.length > 1) ev.preventDefault(); }, { passive: false });
  var G = window.GM, $ = G.$, $$ = G.$$, esc = G.esc;
  var WA = '963987461750', IMG = 'assets/img/';
  var S = new G.Session('gmc_client');
  var D = null;            // {me, training, nutrition, ex:{id:row}, checkins:{day:data}, logs:[...]}
  var tab = 'today', dayIdx = null, openLog = {};
  var NATIVE = window.GMNative || null;   // Android APK bridge (beta APK only)
  /* coach preview (George 2026-12-18): /?as=<client uid>, opened from the dashboard, shows the client's app exactly as they see it.
     It uses the coach's own login (RLS lets the coach read every client), and nothing is saved: every write is dropped. */
  var AS = (/[?&]as=([0-9a-f-]{36})(?:&|$)/i.exec(location.search) || [])[1] || null;
  if (AS) {
    S = new G.Session('gmc_coach'); NATIVE = null;
    if (S.a) S.a.uid = AS;
    var save0 = S.save, api0 = S.api, pvT = 0;
    var pvNote = function () { if (Date.now() - pvT > 4000) { pvT = Date.now(); G.toast('معاينة: التعديلات ما بتنحفظ عند المشترك'); } };
    S.save = function (j, u) { save0.call(this, j, u); this.a.uid = AS; };
    S.api = function (path, o) { if (o && o.method && o.method !== 'GET') { pvNote(); return Promise.resolve([]); } return api0.call(this, path, o); };
    S.upload = function () { pvNote(); return Promise.reject(new Error('preview')); };
    S.clear = function () { location.href = 'admin/'; };
  }

  function cacheKey() { return (AS ? 'gmc_pvcache_' : 'gmc_cache_') + (S.a && S.a.uid); }
  function saveCache() { try { localStorage.setItem(cacheKey(), JSON.stringify(D)); } catch (e) {} }
  function loadCache() { try { return JSON.parse(localStorage.getItem(cacheKey())); } catch (e) { return null; } }

  /* ---------- boot ---------- */
  function boot() {
    try { var t = localStorage.getItem('gmc_tab'); if (t) tab = t; } catch (e) {}
    /* a push can open a tab directly: ./#food (supplement reminder), ./#prog, ./#today */
    var hs = String(location.hash || '').slice(1); if (['today', 'train', 'food', 'prog', 'me'].indexOf(hs) >= 0) { tab = hs; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
    if (AS && !S.a) { $('#app').innerHTML = '<div class="login"><img class="logo" src="' + IMG + 'logo.png" alt="GM"><p class="empty">للمعاينة لازم تكون مسجّل دخول بالداشبورد على نفس الجهاز والمتصفح.</p><a class="btn gold" href="admin/">افتح الداشبورد</a></div>'; return; }
    if (!S.a) return renderLogin();
    D = loadCache();
    if (D) render(); else $('#app').innerHTML = '<div class="spinner"></div>';
    refresh();
    if (AS) return;
    if (!NATIVE) pushSub(false);
    S.upsert('coach_beta_users', { client_id: S.a.uid, last_seen: new Date().toISOString(), native: !!NATIVE }, 'client_id').catch(function () {});
  }

  function refresh() {
    var uid = S.a.uid, since = G.addDays(G.today(), -70);
    return Promise.all([
      S.rest('coach_clients', 'select=*&user_id=eq.' + uid),
      S.rest('coach_programs', 'select=kind,title,data,version,updated_at&client_id=eq.' + uid),
      S.rest('coach_checkins', 'select=day,data&client_id=eq.' + uid + '&day=gte.' + since + '&order=day.desc'),
      S.rest('coach_logs', 'select=day,exercise_id,sets&client_id=eq.' + uid + '&order=day.desc&limit=600'),
      S.rest('coach_dishes', 'select=slug,name_ar,keywords,image,recipe,video&order=sort').catch(function () { return D && D.dishes || []; }),
      S.rest('coach_push_sent', 'select=created_at,kind,title,body&client_id=eq.' + uid + '&created_at=gte.' + G.addDays(G.today(), -30) + '&order=created_at.desc&limit=300').catch(function () { return D && D.notifs || []; }),
      S.rest('coach_meal_reminders', 'select=enabled&client_id=eq.' + uid).catch(function () { return null; })
    ]).then(function (r) {
      var me = r[0] && r[0][0];
      if (!me) { $('#app').innerHTML = '<div class="login"><img class="logo" src="' + IMG + 'logo.png" alt="GM"><p class="empty">حسابك مو مفعّل بالتطبيق بعد. تواصل مع الكوتش جورج.</p><button class="btn" id="lo">تسجيل خروج</button></div>'; $('#lo').onclick = logout; return; }
      var n = { me: me, training: null, nutrition: null, ex: {}, checkins: {}, logs: r[3] || [], dishes: r[4] || [], notifs: nfDedup(r[5] || []), mealRem: r[6] ? !!(r[6][0] && r[6][0].enabled) : !!(D && D.mealRem) }; dishRx = null;
      (r[1] || []).forEach(function (p) { n[p.kind] = p; });
      (r[2] || []).forEach(function (c) { n.checkins[c.day] = c.data || {}; });
      // keep today's unsaved local edits (autosave may still be pending)
      if (D && D.checkins && D.checkins[G.today()] && wTimer) n.checkins[G.today()] = D.checkins[G.today()];
      if (D && D.checkins && ckDay && D.checkins[ckDay] && wTimer) n.checkins[ckDay] = D.checkins[ckDay];
      var ids = [], tc = n.checkins[G.today()] || {};
      if (n.training && n.training.data && n.training.data.days) n.training.data.days.forEach(function (d) { (d.items || []).forEach(function (it) { if (it.ex && ids.indexOf(it.ex) < 0) ids.push(it.ex); }); });
      Object.keys(tc.swaps || {}).forEach(function (k) { var v = tc.swaps[k]; if (v && ids.indexOf(v) < 0) ids.push(v); });
      n.logs.forEach(function (l) { if (ids.indexOf(l.exercise_id) < 0) ids.push(l.exercise_id); });
      var q = ids.length ? S.rest('coach_exercises', 'select=*&id=in.(' + ids.join(',') + ')') : Promise.resolve([]);
      return q.then(function (ex) { (ex || []).forEach(function (e) { n.ex[e.id] = e; }); D = n; saveCache(); render(); });
    }).catch(function (e) {
      if (!S.a) return renderLogin();
      if (!D) $('#app').innerHTML = '<div class="login"><p class="empty">' + esc(G.errText(e)) + '</p><button class="btn gold" id="rt">حاول مرة تانية</button></div>', $('#rt').onclick = refresh;
      else G.toast('أنت بدون إنترنت، عم نعرض آخر نسخة محفوظة');
    });
  }

  function renderLogin() {
    $('#app').innerHTML = '<form class="login" id="lf"><img class="logo" src="' + IMG + 'logo.png" alt="GM"><h1 class="h1">أهلاً فيك</h1><div class="sub">GM COACH</div>' +
      '<label class="field"><span>اسم المستخدم</span><input class="input" name="u" autocomplete="username" autocapitalize="none" dir="ltr" required></label>' +
      '<label class="field"><span>كلمة المرور</span><input class="input" name="p" type="password" autocomplete="current-password" dir="ltr" required></label>' +
      '<button class="btn gold block" type="submit">دخول</button><p class="muted" style="text-align:center;font-size:13px;margin-top:14px">اسم المستخدم وكلمة المرور بيبعتلك ياهن الكوتش.</p></form>';
    $('#lf').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, b = f.querySelector('button'); b.disabled = true;
      var u = f.u.value.trim().toLowerCase(), p = f.p.value;
      S.login(u, p).then(function () { nativeLogin(u, p); boot(); }).catch(function (er) { b.disabled = false; G.toast(G.errText(er)); });
    };
  }
  function logout() { S.clear(); D = null; if (NATIVE && NATIVE.logout) try { NATIVE.logout(); } catch (e) {} renderLogin(); }

  /* Android APK: the native side keeps its OWN session (separate refresh token) and checks every ~15 min for new notifications. */
  function nativeLogin(u, p) { if (NATIVE && NATIVE.login) try { NATIVE.login(u, p); } catch (e) {} }
  function nativeOn() { try { return !!(NATIVE && NATIVE.hasSession && NATIVE.hasSession()); } catch (e) { return false; } }

  /* ---------- shell ---------- */
  var ICONS = {
    today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>',
    food: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M3 3v8a2 2 0 0 0 2 2M17 3c-2 0-3 3-3 6s1 4 3 4v8"/></svg>',
    prog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 20h18M6 16l4-5 3 3 5-7"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>'
  };
  function render() {
    if (!D) return;
    var html = (AS ? '<div class="pvbar">👁️ معاينة: هيك بيشوف <b>' + esc(D.me.name || '') + '</b> التطبيق · ما في شي بينحفظ <a href="admin/#client/' + AS + '">رجوع للداشبورد</a></div>' : '') + '<div class="wrap"><div class="top"><div class="brand"><img src="' + IMG + 'logo.png" alt="GM"><div><b>' + esc(firstName()) + '</b><small>GM COACH</small></div></div><div class="topr">' + bellBtn() + expiryPill() + '</div></div>';
    if (expired()) html += expiredView();
    else if (tab === 'today') html += todayView();
    else if (tab === 'train') html += trainView();
    else if (tab === 'food') html += foodView();
    else if (tab === 'prog') html += progView();
    else html += meView();
    if (tab === 'train') planSeen('training'); else if (tab === 'food') planSeen('nutrition');
    var pnow = expired() ? [] : planNew();
    html += '</div><nav class="tabs">' + [['today', 'اليوم'], ['train', 'تمريني'], ['food', 'أكلي'], ['prog', 'تقدّمي'], ['me', 'حسابي']].map(function (t) {
      var dot = (t[0] === 'train' && pnow.indexOf('training') >= 0) || (t[0] === 'food' && pnow.indexOf('nutrition') >= 0);
      return '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '" style="position:relative">' + ICONS[t[0]] + t[1] + (dot ? '<span style="position:absolute;top:6px;inset-inline-end:22%;width:8px;height:8px;border-radius:50%;background:var(--gold)"></span>' : '') + '</button>';
    }).join('') + '</nav>';
    $('#app').innerHTML = html;
    $$('[data-tab]').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-tab')); }; });
    bind();
  }
  function go(t) { if (t !== 'prog') ckDay = null; if (t === 'train') planSeen('training'); if (t === 'food') planSeen('nutrition'); tab = t; try { localStorage.setItem('gmc_tab', tab); } catch (e) {} render(); window.scrollTo(0, 0); }
  function firstName() { return String(D.me.name || '').split(' ')[0]; }
  /* "your plan was updated" banner (George 2026-12-01). Remembers the last plan version the client opened, per device.
     First load on a device only records the versions (no banner). Opening the tab marks it seen. */
  function pvKey() { return 'gmc_pv_' + (S.a && S.a.uid); }
  function pvGet() { try { return JSON.parse(localStorage.getItem(pvKey()) || 'null'); } catch (e) { return null; } }
  function pvSet(o) { try { localStorage.setItem(pvKey(), JSON.stringify(o)); } catch (e) {} }
  function planNew() {
    var seen = pvGet(), out = [], cur = {};
    ['training', 'nutrition'].forEach(function (k) { if (D[k]) cur[k] = D[k].version || 1; });
    if (!seen) { pvSet(cur); return out; }
    ['training', 'nutrition'].forEach(function (k) { if (cur[k] && seen[k] != null && cur[k] > seen[k]) out.push(k); else if (cur[k] && seen[k] == null) { seen[k] = cur[k]; pvSet(seen); } });
    return out;
  }
  function planSeen(k) { var s = pvGet() || {}; if (D && D[k]) { s[k] = D[k].version || 1; pvSet(s); } }
  function daysLeft() { return D.me.end_date ? G.diffDays(G.today(), D.me.end_date) : null; }
  function expired() { var d = daysLeft(); return d !== null && d < 0; }
  function expiryPill() {
    var d = daysLeft(); if (d === null) return '';
    if (d < 0) return '<span class="pill r">منتهي</span>';
    return '<span class="pill ' + (d <= 5 ? 'r' : d <= 10 ? 'y' : 'g') + '">باقي ' + d + ' يوم</span>';
  }
  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }
  function expiredView() {
    return '<div class="card" style="text-align:center"><h2 class="h2">انتهى اشتراكك</h2><p class="muted">جدّد اشتراكك لترجع تشوف خطتك وتكمّل تقدّمك.</p>' +
      '<a class="btn gold block" target="_blank" rel="noopener" href="' + waLink('مرحبا كوتش جورج، بدي جدّد اشتراكي (' + D.me.name + ')') + '">جدّد على واتساب</a></div>';
  }
  function todayC() { var t = G.today(); return (D.checkins[t] = D.checkins[t] || {}); }
  /* daily check-in can be filled for today or up to 3 days back (George 2026-12-01: client forgot yesterday) */
  var ckDay = null;
  function ckD() { var t = G.today(); if (!ckDay || ckDay > t || ckDay < G.addDays(t, -3)) ckDay = t; return ckDay; }
  function ckC() { var d = ckD(); return (D.checkins[d] = D.checkins[d] || {}); }

  /* ---------- streak / logged days ---------- */
  function logged(day) {
    var c = D.checkins[day]; if (!c) return false;
    return !!(c.train || c.food || c.sleep || c.energy || parseFloat(c.water) || c.weight || (c.meals && Object.keys(c.meals).some(function (k) { return c.meals[k]; })));
  }
  function streak() {
    var t = G.today(), d = logged(t) ? t : G.addDays(t, -1), n = 0;
    while (n < 400 && logged(d)) { n++; d = G.addDays(d, -1); }
    return n;
  }
  function missedTwiceRisk() { var t = G.today(), y = G.addDays(t, -1); return !logged(t) && !logged(y) && (D.checkins[y] || {}).postpone == null && Object.keys(D.checkins).length > 0; }

  /* ---------- TODAY ---------- */
  function greet() { var h = new Date().getHours(); return h < 12 ? 'صباح الخير' : h < 18 ? 'نهارك سعيد' : 'مسا الخير'; }
  function todayView() {
    var t = G.today(), c = D.checkins[t] || {}, st = streak();
    var h = '<div class="dayhead"><div class="en">TODAY</div><div class="h1">' + greet() + ' ' + esc(firstName()) + '</div>' +
      '<div class="row" style="justify-content:flex-start;gap:8px;margin-top:6px;flex-wrap:wrap">' +
      '<span class="pill y">🔥 ' + st + ' ' + (st === 1 ? 'يوم' : 'يوم متتالي') + '</span>' +
      '<span class="pill">' + G.WD[new Date().getDay()] + ' <span dir="ltr">' + t + '</span></span></div></div>';
    var pn = planNew();
    if (pn.length) {
      var both = pn.length > 1, isFood = pn[0] === 'nutrition';
      h += '<div class="card" style="border-color:var(--gold);background:linear-gradient(135deg,rgba(255,184,0,.14),rgba(255,184,0,.03))"><div class="row" style="align-items:flex-start"><div><b style="font-size:16px">خطتك تحدّثت ✨</b>' +
        '<div class="muted" style="font-size:13.5px;margin-top:2px">الكوتش جورج عدّل ' + (both ? 'خطتك التدريبية والغذائية' : isFood ? 'خطتك الغذائية' : 'خطتك التدريبية') + '. شوف التعديلات قبل ما تبلّش.</div></div>' +
        '<button class="lnk" id="pv-x" aria-label="سكّر" style="flex:0 0 auto;font-size:18px">✕</button></div>' +
        '<div class="row" style="gap:8px;margin-top:10px">' + pn.map(function (k) { return '<button class="btn gold" data-pv="' + k + '">' + (k === 'nutrition' ? (both ? 'شوف أكلي' : 'شوف شو تغيّر') : (both ? 'شوف تمريني' : 'شوف شو تغيّر')) + '</button>'; }).join('') + '</div></div>';
    }
    h += fbCard();
    if (missedTwiceRisk()) h += '<div class="card warnc"><b>فوّتت مبارح، لا تفوّت اليوم كمان 💪</b><div class="muted" style="font-size:13px;margin-top:2px">يوم واحد غلطة، يومين بيصيروا عادة. سجّل أي شي اليوم، حتى لو بسيط.</div></div>';

    // workout
    var ds = days(), ti = ds.length ? todayIdx() : -1;
    if (ds.length) {
      var mi = movedIn(), si = schedIdx();
      if (c.postpone != null && ds[+c.postpone]) {
        h += '<div class="card"><div class="muted" style="font-size:12.5px">تمرين اليوم</div><b style="font-size:17px">أجّلت ' + esc(ds[+c.postpone].title || 'التمرين') + ' لبكرا ⏭</b>' +
          '<div class="muted" style="font-size:13px;margin-top:2px">ولا يهمك، بكرا بيطلعلك أول شي. ارتاح منيح واشرب مي.</div>' +
          '<button class="btn block" style="margin-top:10px" id="pp-undo">↩ لا، رح اتمرّن اليوم</button></div>';
      } else if (ti >= 0) {
        var d = ds[ti], items = d.items || [], lg = logsOn(t), done = 0;
        items.forEach(function (it, i) { var e = effEx(it, ti, i); if ((lg[e.id] || []).some(function (s) { return s && (s.w || s.r || s.t); })) done++; });
        var pct = items.length ? Math.round(done / items.length * 100) : 0;
        h += '<div class="card"><div class="row"><div><div class="muted" style="font-size:12.5px">تمرين اليوم' + (ti === mi && !c.useOrig ? ' • مأجّل من مبارح' : '') + '</div><b style="font-size:17px">' + esc(d.title || '') + '</b></div>' +
          '<span class="pill ' + (pct === 100 ? 'g' : 'y') + '" style="flex:0 0 auto">' + done + ' / ' + items.length + '</span></div>' + bar(pct) +
          (mi >= 0 && si >= 0 && si !== mi && !done ? '<div class="muted" style="font-size:13px;margin-top:8px">' + (c.useOrig ? 'رجعت لتمرين اليوم الأصلي بدل يلي أجّلته مبارح.' : 'كان عندك اليوم ' + esc(ds[si].title || '') + '.') +
            ' <button class="lnk" id="pp-orig">' + (c.useOrig ? 'رجّعني للمأجّل' : 'بدّي اعمل الأصلي') + '</button></div>' : '') +
          '<button class="btn gold block" style="margin-top:10px" data-go="train" data-di="' + ti + '">' + (pct === 100 ? 'خلصت تمرين اليوم ✓ شوفه' : done ? 'كمّل التمرين' : 'ابدأ التمرين') + '</button>' +
          (!done ? '<button class="swapb" id="pp-do" data-pi="' + ti + '">⏭ ما بقدر اليوم؟ أجّل التمرين لبكرا</button>' : '') + '</div>';
      } else {
        var r = rotation(), ni = r ? nextIdx() : -1;
        h += '<div class="card"><b>اليوم يوم راحة 😌</b><div class="muted" style="font-size:13.5px;margin-top:2px">' + (ni >= 0 && ds[ni] ? 'تمرينك الجاي: ' + esc(ds[ni].title || '') + '. ' : '') + 'امشي شوي، اشرب مي، ونام منيح.</div></div>';
      }
    }
    // next meal
    var n = D.nutrition && D.nutrition.data;
    if (n && (n.meals || []).length) {
      var mdone = c.meals || {}, nx = -1;
      for (var i = 0; i < n.meals.length; i++) if (!mdone[i]) { nx = i; break; }
      if (nx >= 0) {
        var m = n.meals[nx];
        h += '<div class="meal"><div class="muted" style="font-size:12.5px;margin-bottom:4px">وجبتك الجاية (' + (nx + 1) + ' من ' + n.meals.length + ')</div><div class="mh"><div class="row" style="flex:1;justify-content:flex-start;gap:10px">' + (m.time ? '<span class="time">' + esc(m.time) + '</span>' : '') + '<span class="t">' + esc(m.title || ('وجبة ' + (nx + 1))) + '</span></div>' +
          '</div>' + lines(m.items) + dishStrip(m, true) + mealBtns(c, nx, n) + '</div>';
      } else h += '<div class="card"><b class="green">أكلت كل وجبات اليوم ✓</b></div>';
    }
    if (n) h += suppCard(c, true);
    h += energyCard(c) + kcalCard(c, true);
    // water
    /* water back on Today (buttons, as before) by clients' request, George 2026-12-02; progress tab keeps the slider */
    h += '<div class="card" style="padding:10px 12px">' + waterBox(c) + '</div>';
    // check-in status
    var ans = CHK.filter(function (q) { return c[q[0]]; }).length;
    h += '<div class="card"><div class="row"><div><b>تشيك اليوم</b><div class="muted" style="font-size:13px">' + (ans === CHK.length ? 'مكتمل ✓ شكراً' : 'جاوبت ' + ans + ' من ' + CHK.length + ' أسئلة') + '</div></div>' +
      '<button class="btn sm ' + (ans === CHK.length ? '' : 'gold') + '" style="flex:0 0 auto" data-go="prog">' + (ans === CHK.length ? 'عدّل' : 'كمّل') + '</button></div></div>';
    // weekly
    h += weekCard(new Date().getDay() === 0);
    return h;
  }
  function bar(p) { return '<div class="bar"><i style="width:' + p + '%"></i></div>'; }

  /* ---------- kcal / off-plan ---------- */
  function num(x) { var m = String(x || '').match(/\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : 0; }
  function offList(c) { return (c && c.offplan) || []; }
  function offMid(o) { return Math.round(((+o.min || 0) + (+o.max || 0)) / 2); }
  /* George 2026-12-09: a photo/text meal can REPLACE a plan meal (o.for = meal index): the meal counts as done, with the photo's kcal instead of the plan's. */
  function replacedSet(c) { var r = {}; offList(c).forEach(function (o) { if (o.for != null && o.for !== '') r[o.for] = 1; }); return r; }
  function planEaten(c, n) { var r = replacedSet(c), e = 0; ((n && n.meals) || []).forEach(function (m, i) { if (c.meals && c.meals[i] && !r[i]) e += num(m.kcal); }); return e; }
  function recalcFood(c) {
    var n = D.nutrition && D.nutrition.data, ms = (n && n.meals) || []; if (!ms.length) return;
    var k = 0; for (var j = 0; j < ms.length; j++) if (c.meals && c.meals[j]) k++;
    var sc = k / ms.length * 100, plan = num(n.kcal);
    if (plan) { var tot = planEaten(c, n); offList(c).forEach(function (o) { tot += offMid(o); }); var over = tot / plan - 1.1; if (over > 0) sc -= over * 200; }
    c.food = String(Math.max(0, Math.round(sc / 10) * 10));
  }
  /* George 2026-12-27: each meal card gets two buttons: «أكلتها» and «أكلت شي بدالها» (opens the photo / AI sheet tied to this meal) */
  function mealBtns(c, i, n) {
    var st = c.meals && c.meals[i], rep_ = st === 'rep', o = null;
    if (rep_) offList(c).forEach(function (x) { if (String(x.for) === String(i)) o = x; });
    if (rep_) return '<div class="mbtns"><div class="mrep">🔄 أكلت بدالها: <b>' + esc((o && o.desc) || 'وجبة تانية') + '</b>' + (o ? ' <span class="muted">~' + offMid(o) + ' سعرة</span>' : '') + '</div><button class="mb" data-mundo="' + i + '">تراجع</button></div>';
    return '<div class="mbtns"><button class="mb ok' + (st ? ' on' : '') + '" data-meal="' + i + '">' + (st ? '✓ أكلتها' : 'أكلتها') + '</button>' +
      (st ? '' : '<button class="mb" data-msub="' + i + '">🔄 أكلت شي بدالها</button>') + '</div>';
  }
  /* daily kcal snapshot saved with the check-in, so the dashboard can sum weekly / monthly deficit or surplus */
  function kcalSnap(c) {
    var n = D.nutrition && D.nutrition.data; if (!n) return;
    var plan = num(n.kcal); if (!plan) return;
    var tot = planEaten(c, n); offList(c).forEach(function (o) { tot += offMid(o); }); tot = Math.round(tot);
    if (!tot) { delete c.kcal; return; }
    var goal = goalOf(n), maint = num(n.maint) || Math.round(plan * (goal === 'cut' ? 1.22 : goal === 'recomp' ? 1.08 : goal === 'bulk' ? 0.9 : 1) / 50) * 50;
    var k = 0, ms = n.meals || []; for (var j = 0; j < ms.length; j++) if (c.meals && c.meals[j]) k++;
    c.kcal = { in: tot, plan: plan, maint: maint, goal: goal, meals: k, of: ms.length };
  }
  function kcalCard(c, compact) {
    var n = D.nutrition && D.nutrition.data, ol = offList(c);
    var plan = n ? num(n.kcal) : 0, eaten = 0;
    if (n) eaten = planEaten(c, n);
    var off = 0, offMin = 0, offMax = 0; ol.forEach(function (o) { off += offMid(o); offMin += +o.min || 0; offMax += +o.max || 0; });
    var h = '<div class="card"><div class="row"><div><b>أكلت شي برّا النظام؟</b><div class="muted" style="font-size:12.5px">صوّر أو اكتب، والتطبيق بيعطيك تقدير للسعرات.</div></div><button class="btn sm gold" style="flex:0 0 auto" id="op-add">+ سجّل</button></div>';
    if (ol.length) {
      h += '<div class="offl">' + ol.map(function (o, i) {
        return '<div class="offi"><div><b>' + esc(o.desc) + '</b><div class="muted" style="font-size:12px">' + (o.for != null && o.for !== '' && n && n.meals && n.meals[o.for] ? '<span class="green">بدل ' + esc(n.meals[o.for].title || ('وجبة ' + (+o.for + 1))) + ' ✓</span> · ' : '') + o.min + '–' + o.max + ' سعرة' + (o.p ? ' · بروتين ' + Math.round(o.p) + 'غ' : '') + '</div></div><button class="btn sm ghost" data-opdel="' + i + '" aria-label="حذف">✕</button></div>';
      }).join('') + '</div><div class="muted" style="font-size:13px;margin-top:6px">مجموع برّا النظام اليوم: تقريباً <b class="gold">' + offMin + '–' + offMax + '</b> سعرة</div>';
    } else if (!compact) h += '<div class="muted" style="font-size:12.5px;margin-top:6px">عادي إذا صار، المهم تكون صريح. هيك الكوتش بيعرف شو عم يصير وبيعدّل معك.</div>';
    return h + '</div>';
  }
  function offplanSheet(preFor) {
    var mode = 'ai', photo = null, size = 'mid', res = null, qty = 1;
    var NM = (D.nutrition && D.nutrition.data && D.nutrition.data.meals) || [], C0 = todayC(), RS = replacedSet(C0), forI = '';
    if (typeof preFor === 'number' && NM[preFor]) forI = preFor;
    else for (var q0 = 0; q0 < NM.length; q0++) if (!(C0.meals && C0.meals[q0]) && !RS[q0]) { forI = q0; break; }
    function forChips() {
      if (!NM.length) return '';
      return '<div style="font-weight:700;margin:10px 0 6px">هالأكلة كانت:</div><div class="chips" style="flex-wrap:wrap">' + NM.map(function (m, i) {
        if ((C0.meals && C0.meals[i]) || RS[i]) return '';
        return '<button class="chip' + (forI === i ? ' on' : '') + '" data-for="' + i + '">بدل ' + esc(m.title || ('وجبة ' + (i + 1))) + '</button>';
      }).join('') + '<button class="chip' + (forI === '' ? ' on' : '') + '" data-for="">أكلة زيادة</button></div>' +
        '<div class="muted" style="font-size:12px;margin-bottom:8px">إذا أكلتها بدل وجبة من خطتك، بتنحسب الوجبة إنك التزمت فيها.</div>';
    }
    function draw() {
      var h = (typeof preFor === 'number' && NM[preFor] ? '<div class="h2">شو أكلت بدل ' + esc(NM[preFor].title || ('وجبة ' + (preFor + 1))) + '؟</div>' : '<div class="h2">أكلت شي برّا النظام؟</div>') + '<p class="muted" style="font-size:13px;margin:0 0 10px">عادي، المهم تكون صريح. هالرقم تقدير، مو رقم دقيق.</p>' +
        '<div class="chips"><button class="chip' + (mode === 'ai' ? ' on' : '') + '" data-m="ai">📷 صوّر أو اكتب</button><button class="chip' + (mode === 'list' ? ' on' : '') + '" data-m="list">📋 اختار من القائمة</button></div>';
      if (res) {
        h += '<div class="card"><b>' + esc(res.desc) + '</b>' + (res.items && res.items.length > 1 ? '<ul style="margin:6px 0 0;padding-inline-start:18px">' + res.items.map(function (x) { return '<li>' + esc(x.name) + (x.kcal ? ' <span class="muted">~' + Math.round(x.kcal) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '') +
          '<div class="macros" style="margin-top:10px"><div><b>' + res.min + '–' + res.max + '</b><span>سعرة</span></div><div><b>' + Math.round(res.p || 0) + '</b><span>بروتين غ</span></div><div><b>' + Math.round(res.c || 0) + '</b><span>كارب غ</span></div><div><b>' + Math.round(res.f || 0) + '</b><span>دهون غ</span></div></div>' +
          (res.note ? '<div class="muted" style="font-size:13px;margin-top:8px">' + esc(res.note) + '</div>' : '') + '</div>' +
          forChips() + '<div class="row"><button class="btn" id="op-back">رجوع</button><button class="btn gold" id="op-save">سجّلها</button></div>';
      } else if (mode === 'ai') {
        h += '<label class="field"><span>شو أكلت؟ (اكتب، أو صوّر، أو الاتنين بيعطوا أدق نتيجة)</span><textarea class="input" id="op-t" rows="2" placeholder="مثال: سندويشة شاورما فراريج وسط وعلبة بيبسي"></textarea></label>' +
          '<div class="row" style="margin-bottom:10px"><button class="btn" id="op-ph">' + (photo ? '📷 صوّر من جديد' : '📷 صوّر الوجبة') + '</button><button class="btn" id="op-gal">🖼️ ' + (photo ? 'غيّر الصورة' : 'من الصور') + '</button></div>' +
          (photo ? '<img id="op-prev" style="max-height:180px;border-radius:12px;margin:0 auto 10px">' : '') +
          '<input type="file" accept="image/*" capture="environment" id="op-file" hidden><input type="file" accept="image/*" id="op-gfile" hidden>' +
          '<div style="font-weight:700;margin-bottom:6px">الكمية</div><div class="chips">' + [['small', 'صغيرة'], ['mid', 'عادية'], ['big', 'كبيرة']].map(function (x) { return '<button class="chip' + (size === x[0] ? ' on' : '') + '" data-sz="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
          '<button class="btn gold block" id="op-go">احسب التقدير</button>';
      } else {
        h += '<input class="input" id="op-q" placeholder="دوّر… (شاورما، كنافة، فلافل)" style="margin-bottom:8px">' +
          '<div style="font-weight:700;margin:4px 0 6px">الكمية</div><div class="chips">' + [[0.5, 'نص'], [1, 'وحدة'], [1.5, 'وحدة ونص'], [2, 'اتنين'], [3, 'تلاتة']].map(function (x) { return '<button class="chip' + (qty === x[0] ? ' on' : '') + '" data-qt="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
          '<div class="flist" id="op-list"></div>';
      }
      G.sheet(h, bindS);
    }
    function listHtml(q) {
      q = String(q || '').trim();
      return (window.GM_FOODS || []).filter(function (f) { return !q || f[0].indexOf(q) >= 0; }).map(function (f, i) {
        return '<button class="fi" data-f="' + (window.GM_FOODS.indexOf(f)) + '"><span>' + esc(f[0]) + '</span><small class="muted">' + Math.round(f[1] * qty) + '–' + Math.round(f[2] * qty) + '</small></button>';
      }).join('') || '<div class="muted" style="padding:10px">ما لقينا. جرّب «صوّر أو اكتب».</div>';
    }
    function bindS(b) {
      $$('[data-m]', b).forEach(function (x) { x.onclick = function () { mode = x.getAttribute('data-m'); res = null; draw(); }; });
      $$('[data-sz]', b).forEach(function (x) { x.onclick = function () { var tv = $('#op-t', b); keepT = tv ? tv.value : keepT; size = x.getAttribute('data-sz'); draw(); }; });
      $$('[data-qt]', b).forEach(function (x) { x.onclick = function () { qty = +x.getAttribute('data-qt'); var qv = $('#op-q', b).value; draw(); var qi = $('#op-q'); qi.value = qv; $('#op-list').innerHTML = listHtml(qv); bindList(); }; });
      var tv = $('#op-t', b); if (tv) tv.value = keepT || '';
      var pv = $('#op-prev', b); if (pv && photo) pv.src = URL.createObjectURL(photo);
      var fi = $('#op-file', b), ph = $('#op-ph', b);
      if (ph) ph.onclick = function () { keepT = $('#op-t', b).value; fi.value = ''; fi.click(); };
      /* George 2026-12-16: also pick an existing photo from the gallery (no capture attribute) */
      var gi = $('#op-gfile', b), gb = $('#op-gal', b);
      if (gb) gb.onclick = function () { keepT = $('#op-t', b).value; gi.value = ''; gi.click(); };
      [fi, gi].forEach(function (inp) { if (inp) inp.onchange = function () { var f = inp.files && inp.files[0]; if (!f) return; G.shrink(f, 1024).then(function (bl) { photo = bl; draw(); }).catch(function () { G.toast('ما قدرنا نقرا الصورة'); }); }; });
      var gob = $('#op-go', b); if (gob) gob.onclick = function () {
        var text = $('#op-t', b).value.trim(); keepT = text;
        if (!text && !photo) return G.toast('اكتب شو أكلت أو صوّرها');
        /* live seconds on the button + hard 45 s limit so the client never waits forever (George 2026-12-01: "slow") */
        var t0 = Date.now(), tick = setInterval(function () { var s = Math.round((Date.now() - t0) / 1000); gob.textContent = 'عم نحسب… ' + s + ' ث' + (s >= 12 ? ' (لحظات)' : ''); }, 1000);
        gob.disabled = true; gob.textContent = 'عم نحسب…';
        (photo ? b64(photo) : Promise.resolve(null)).then(function (img) {
          return Promise.race([S.fn('coach-food', { text: text, size: size, image: img ? { media_type: photo.type || 'image/webp', data: img } : null }),
            new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, 45000); })]);
        }).then(function (j) {
          clearInterval(tick);
          if (!j || j.error) throw new Error((j && j.error) || 'x');
          res = { desc: j.title || text || 'وجبة', items: j.items || [], min: Math.round(j.kcal_min), max: Math.round(j.kcal_max), p: j.protein, pa: j.protein_animal, c: j.carbs, f: j.fat, note: j.note, src: photo ? 'ai-photo' : 'ai-text' };
          draw();
        }).catch(function (e) {
          clearInterval(tick); gob.disabled = false; gob.textContent = 'جرّب مرة تانية';
          var m = String((e && e.message) || '');
          G.toast(/not_configured/.test(m) ? 'الحساب بالذكاء الاصطناعي مو مفعّل بعد. اختار من القائمة هلق.' : /limit/.test(m) ? 'وصلت للحد اليومي للتقديرات، اختار من القائمة' : /not_food/.test(m) ? 'ما بيّن أكل بالصورة، جرّب تكتب شو أكلت' : /busy|timeout/.test(m) ? 'خدمة الحساب مضغوطة هلق. جرّب كمان شوي، أو اكتب الأكلة بكلمتين بدل الصورة (أسرع)، أو اختار من القائمة.' : 'ما زبط الحساب، تأكد من الإنترنت أو اختار من القائمة');
        });
      };
      var oq = $('#op-q', b); if (oq) { $('#op-list', b).innerHTML = listHtml(''); oq.oninput = function () { $('#op-list').innerHTML = listHtml(oq.value); bindList(); }; bindList(); }
      $$('[data-for]', b).forEach(function (x) { x.onclick = function () { var v = x.getAttribute('data-for'); forI = v === '' ? '' : +v; draw(); }; });
      var bk = $('#op-back', b); if (bk) bk.onclick = function () { res = null; draw(); };
      var sv = $('#op-save', b); if (sv) sv.onclick = function () {
        var c = todayC(), it = { desc: res.desc, min: res.min, max: res.max, p: res.p || 0, c: res.c || 0, f: res.f || 0, src: res.src, at: new Date().toISOString().slice(11, 16) };
        if (res.pa != null && res.p) it.pa = Math.round(Math.min(res.p, +res.pa || 0));
        if (forI !== '') { it.for = forI; c.meals = c.meals || {}; c.meals[forI] = 'rep'; }
        c.offplan = offList(c).concat([it]); recalcFood(c);
        saveCheckin(G.today(), true); G.closeSheet(); G.toast(forI !== '' ? 'انسجلت بدل الوجبة ✓' : 'انسجلت ✓ كمّل عادي بالوجبة الجاية'); render();
      };
    }
    function bindList() {
      $$('[data-f]').forEach(function (x) { x.onclick = function () {
        var f = window.GM_FOODS[+x.getAttribute('data-f')];
        res = { desc: (qty !== 1 ? qty + ' × ' : '') + f[0], items: [], min: Math.round(f[1] * qty), max: Math.round(f[2] * qty), p: f[3] * qty, c: f[4] * qty, f: f[5] * qty, src: 'list', note: 'تقدير تقريبي لحصة عادية.' };
        draw();
      }; });
    }
    var keepT = '';
    draw();
  }
  function b64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1]); }; r.onerror = rej; r.readAsDataURL(blob); }); }

  /* ---------- weekly summary + weekly check-in ---------- */
  function trainingDaysIn(from, to) {
    var r = rotation(), ds = days(), wds = [];
    if (r) wds = r.weekdays; else ds.forEach(function (d) { (d.weekdays || []).forEach(function (w) { if (wds.indexOf(w) < 0) wds.push(w); }); });
    var n = 0; for (var d = from; d <= to; d = G.addDays(d, 1)) if (wds.indexOf(G.parseD(d).getDay()) >= 0) n++;
    return n;
  }
  function avgW(from, to) { var s = 0, k = 0; for (var d = from; d <= to; d = G.addDays(d, 1)) { var w = parseFloat((D.checkins[d] || {}).weight); if (w) { s += w; k++; } } return k ? s / k : 0; }
  function weekStats() {
    var t = G.today(), from = G.addDays(t, -6), tr = 0, food = [], water = 0, wl = [], logs = 0, prs = 0, off = 0, tg = waterTarget();
    var logDays = {}; D.logs.forEach(function (l) { if (l.day >= from) logDays[l.day] = 1; });
    for (var d = from; d <= t; d = G.addDays(d, 1)) {
      var c = D.checkins[d] || {};
      if (c.train === 'yes' || logDays[d]) tr++;
      if (c.food) food.push(+c.food);
      var wv = parseFloat(c.water) || 0; if (wv > 0) wl.push(wv); if (wv >= tg * 0.9) water++; // v25: 90% of target counts
      if (logged(d)) logs++;
      prs += (c.prs || []).length; off += offList(c).length;
    }
    var w1 = avgW(from, t), w0 = avgW(G.addDays(t, -13), G.addDays(t, -7));
    return { trained: tr, planned: trainingDaysIn(from, t), food: food.length ? Math.round(food.reduce(function (a, b) { return a + b; }, 0) / food.length) : null,
      water: water, wavg: wl.length ? Math.round(wl.reduce(function (a, b) { return a + b; }, 0) / wl.length * 10) / 10 : null, wdays: wl.length, wtg: tg, logged: logs, prs: prs, off: off, w1: w1, w0: w0, streak: streak() };
  }
  function habitsWeekLines() { return habitsOn().map(function (o) { return o.x.name + ': التزم ' + hWeek(o) + ' من 7 أيام'; }); }
  function weekCard(sunday) {
    var w = weekStats();
    var h = '<div class="card"><div class="row"><b>أسبوعك (آخر 7 أيام)</b>' + (sunday ? '<span class="pill y" style="flex:0 0 auto">يوم التشيك الأسبوعي</span>' : '') + '</div><div class="wk">' +
      '<div><b>' + w.trained + (w.planned ? '/' + w.planned : '') + '</b><span>تمارين</span></div>' +
      '<div><b>' + (w.food === null ? '-' : w.food + '%') + '</b><span>التزام أكل</span></div>' +
      '<div><b>' + (w.wavg === null ? '-' : w.wavg + ' ل') + '</b><span>معدل المي من ' + w.wtg + ' ل</span></div>' +
      '<div><b>' + (w.w1 && w.w0 ? fmtDiff(w.w1 - w.w0).replace(' كغ', '') : '-') + '</b><span>تغيّر المتوسط كغ</span></div></div>' +
      (w.prs ? '<div class="muted" style="font-size:13px;margin-top:8px">🏆 ' + w.prs + ' رقم قياسي جديد هالأسبوع</div>' : '') +
      '<button class="btn block' + (sunday ? ' gold' : '') + '" style="margin-top:10px" id="wk-open">التشيك الأسبوعي (دقيقة وحدة)</button></div>';
    return h;
  }
  var WQ = [
    ['hunger', 'الجوع هالأسبوع', [['low', 'قليل'], ['ok', 'طبيعي'], ['high', 'كتير']]],
    ['energy', 'طاقتك بالتمرين', [['high', 'عالية'], ['mid', 'متوسطة'], ['low', 'منخفضة']]],
    ['sleep', 'نومك', [['good', 'منيح'], ['ok', 'مقبول'], ['bad', 'سيء']]],
    ['stress', 'الضغط والتعب', [['low', 'قليل'], ['mid', 'متوسط'], ['high', 'عالي']]]
  ];
  function weeklySheet() {
    var t = G.today(), c = todayC(), wq = c.weekly = c.weekly || {}, w = weekStats();
    var h = '<div class="h2">التشيك الأسبوعي</div><p class="muted" style="font-size:13px;margin:0 0 10px">جاوب بسرعة، وبعدها ابعت الملخص للكوتش على واتساب.</p>';
    WQ.forEach(function (q) {
      h += '<div style="margin-bottom:10px"><div style="font-weight:700;margin-bottom:6px">' + q[1] + '</div><div class="chips" style="margin:0;flex-wrap:wrap">' +
        q[2].map(function (o) { return '<button class="chip' + (wq[q[0]] === o[0] ? ' on' : '') + '" data-wq="' + q[0] + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    });
    h += '<div class="grid2"><label class="field"><span>وزنك اليوم (كغ)</span><input class="input" id="wq-w" inputmode="decimal" value="' + esc(c.weight || '') + '"></label><label class="field"><span>الخصر (سم)</span><input class="input" id="wq-waist" inputmode="decimal" value="' + esc(c.waist || '') + '"></label></div>' +
      '<label class="field"><span>شو أحسن شي صار هالأسبوع؟</span><input class="input" id="wq-win" value="' + esc(wq.win || '') + '"></label>' +
      '<label class="field"><span>شو أصعب شي؟</span><input class="input" id="wq-hard" value="' + esc(wq.hard || '') + '"></label>' +
      '<label class="field"><span>سؤال للكوتش (اختياري)</span><input class="input" id="wq-q" value="' + esc(wq.q || '') + '"></label>' +
      '<button class="btn gold block" id="wq-send">احفظ وابعت للكوتش على واتساب</button>';
    G.sheet(h, function (b) {
      $$('[data-wq]', b).forEach(function (x) { x.onclick = function () { wq[x.getAttribute('data-wq')] = x.getAttribute('data-v'); $$('[data-wq="' + x.getAttribute('data-wq') + '"]', b).forEach(function (y) { y.classList.toggle('on', y === x); }); autoSave(); }; });
      $('#wq-send', b).onclick = function () {
        wq.win = $('#wq-win', b).value.trim(); wq.hard = $('#wq-hard', b).value.trim(); wq.q = $('#wq-q', b).value.trim();
        var wv = $('#wq-w', b).value.trim(), wa = $('#wq-waist', b).value.trim(); if (wv) c.weight = wv; if (wa) c.waist = wa;
        wq.at = t; saveCheckin(t, true);
        var L = function (q) { var o = q[2].filter(function (x) { return x[0] === wq[q[0]]; })[0]; return o ? q[1] + ': ' + o[1] : ''; };
        var w2 = weekStats();
        var msg = ['📋 التشيك الأسبوعي — ' + D.me.name, 'التمارين: ' + w2.trained + (w2.planned ? ' من ' + w2.planned : ''), w2.food !== null ? 'التزام الأكل: ' + w2.food + '%' : '', (w2.wavg === null ? 'المي: ما انسجلت هالأسبوع' : 'المي: معدل ' + w2.wavg + ' لتر باليوم من هدف ' + w2.wtg + ' (سجّلت ' + w2.wdays + ' أيام، وصلت الهدف ' + w2.water + ' منهن)'),
          w2.w1 ? 'متوسط الوزن: ' + (Math.round(w2.w1 * 10) / 10) + ' كغ' + (w2.w0 ? ' (' + fmtDiff(w2.w1 - w2.w0) + ')' : '') : '', c.waist ? 'الخصر: ' + c.waist + ' سم' : '',
          w2.off ? 'أكل برّا النظام: ' + w2.off + ' مرة' : '', w2.prs ? 'أرقام قياسية: ' + w2.prs : ''].concat(habitsWeekLines()).concat(WQ.map(L))
          .concat([wq.win ? 'أحسن شي: ' + wq.win : '', wq.hard ? 'أصعب شي: ' + wq.hard : '', wq.q ? 'سؤال: ' + wq.q : '']).filter(Boolean).join('\n');
        G.closeSheet(); render();
        window.open(waLink(msg), '_blank');
      };
    });
    void w;
  }

  /* ---------- training ---------- */
  function days() { return (D.training && D.training.data && D.training.data.days) || []; }
  function rotation() { var r = D.training && D.training.data && D.training.data.rotation; return r && r.start && (r.weekdays || []).length ? r : null; }
  function sessionsBefore(r, day) {
    var n = 0, d = r.start;
    for (var k = 0; k < 4000 && d < day; k++) { if (r.weekdays.indexOf(G.parseD(d).getDay()) >= 0) n++; d = G.addDays(d, 1); }
    return n;
  }
  function nextIdx() { var r = rotation(), t = G.today(); if (!r || t < r.start) return r ? 0 : -1; return sessionsBefore(r, G.addDays(t, 1)) % days().length; }
  /* postpone: checkins[day].postpone = index of the workout moved to the next day.
     Tomorrow that workout becomes "today's" workout; useOrig switches back to the scheduled one. */
  function movedIn() { var y = D.checkins[G.addDays(G.today(), -1)], ds = days(); return y && y.postpone != null && ds[+y.postpone] ? +y.postpone : -1; }
  function todayIdx() {
    var mi = movedIn(), c = D.checkins[G.today()] || {};
    if (mi >= 0 && !c.useOrig) return mi;
    return schedIdx();
  }
  function schedIdx() {
    var wd = new Date().getDay(), ds = days(), r = rotation();
    if (r) { var t = G.today(); return (t >= r.start && r.weekdays.indexOf(wd) >= 0) ? sessionsBefore(r, t) % ds.length : -1; }
    for (var i = 0; i < ds.length; i++) if ((ds[i].weekdays || []).indexOf(wd) >= 0) return i;
    return -1;
  }
  /* exercise swap: today only, stored in today's check-in as swaps["day-item"] = exercise id */
  function effEx(it, di, i) {
    var c = D.checkins[G.today()] || {}, sw = c.swaps && c.swaps[di + '-' + i];
    if (sw && D.ex[sw]) return D.ex[sw];
    return D.ex[it.ex] || { name_ar: it.name || 'تمرين', id: it.ex };
  }
  /* ---------- cardio card (George 2026-12-16): machine icon + type + minutes / speed / incline / level ---------- */
  var CXI = {
    treadmill: '<path d="M6 50h38l10-7"/><circle cx="11" cy="54" r="3"/><circle cx="41" cy="54" r="3"/><path d="M47 43 41 15"/><path d="M33 11h13l2 6H37z"/><path d="M42 23H29"/>',
    bike: '<path d="M14 54h34"/><path d="M22 54l7-20h13l-5 20"/><circle cx="35" cy="42" r="5"/><path d="M27 29h-9"/><path d="M42 34l6-18"/><path d="M44 16h9"/>',
    elliptical: '<path d="M8 54h46"/><ellipse cx="22" cy="47" rx="11" ry="5"/><path d="M48 54 43 14"/><path d="M43 14 31 36M43 14l9 16"/><path d="M37 10h10"/>',
    stairs: '<path d="M8 54h12V44h12V34h12V24h12"/><path d="M50 24V10"/>',
    walk: '<circle cx="35" cy="10" r="5"/><path d="M33 18l-4 16 8 8 2 14M29 34l-8 20M31 22l-10 8M35 22l10 6"/>',
    rope: '<circle cx="32" cy="10" r="5"/><path d="M32 16v18l-6 16M32 34l6 16M32 22l-10 8M32 22l10 8"/><path d="M22 30c-16 12-10 28 10 28s26-16 10-28"/>'
  };
  var CXN = { treadmill: 'تريدميل', bike: 'بسكليت ثابت', elliptical: 'أوروبيك (إليبتيكال)', stairs: 'جهاز الدرج', walk: 'مشي', rope: 'نط الحبل', none: 'بدون كارديو' };
  var CXR = [['none', /بدون كارديو|لا كارديو/], ['treadmill', /مشي[^\n،.]{0,30}(تريدميل|مائل|مايل|منحدر|ميل)|تريدميل|treadmill/i], ['elliptical', /إليبتيكال|اليبتيكال|أوروبيك|اوروبيك|elliptical/i],
    ['bike', /بسكليت|دراجة|عجلة ثابتة|bike/i], ['stairs', /جهاز الدرج|درج|ستيربر|stair/i], ['rope', /نط الحبل|حبل/], ['walk', /مشي/]];
  function cxType(t) {
    var best = '', bi = 1e9, bl = 0; t = String(t || '');
    CXR.forEach(function (r) { var m = r[1].exec(t); if (m && (m.index < bi || (m.index === bi && m[0].length > bl))) { best = r[0]; bi = m.index; bl = m[0].length; } });
    return best;
  }
  function cxGuess(t) {
    t = String(t || ''); if (/\n/.test(t)) return {}; // weekly progressions stay as written text
    var n = '(\\d+(?:\\.\\d+)?(?:\\s*[-–]\\s*\\d+(?:\\.\\d+)?)?)', g = function (re) { var m = new RegExp(re).exec(t); return m ? m[1].replace(/\s/g, '') : ''; };
    return { min: g(n + '\\s*(?:دقيقة|دقايق|دقائق|د(?![\\u0600-\\u06FF]))'), speed: g('سرعة\\s*' + n), incline: g('(?:^|[\\s(،ب])(?:ميلان|ميول|ميل)(?![\\u0600-\\u06FF])\\s*[(:]?\\s*(?:%\\s*)?' + n) };
  }
  /* cx.alts = [{type, min, speed, incline, level, note}]: shown when the main machine is busy (George 2026-12-16, APEX: treadmill first, bike / elliptical if busy) */
  var cxAlt = {};
  function cardioCard(d) {
    var x0 = d.cx || {}, alts = x0.type && x0.alts || [], ai = cxAlt[dayIdx], wk = '';
    /* cx.steps = [{min,speed,incline,level}] every cx.every days (default 14) from cx.from (default package start): weekly progression */
    if (x0.type && (x0.steps || []).length) {
      var ev = +x0.every || 14, from = x0.from || D.me.start_date || G.today(), si = Math.max(0, Math.min(x0.steps.length - 1, Math.floor(G.diffDays(from, G.today()) / ev)));
      x0 = Object.assign({}, x0, x0.steps[si]); var w1 = si * ev / 7 + 1, w2 = (si + 1) * ev / 7;
      wk = 'أسبوع ' + (w1 === w2 ? w1 : w1 + ' و ' + w2) + (si === x0.steps.length - 1 ? ' وبعده' : '');
    }
    var x = alts[ai] ? Object.assign({ alts: [], min: x0.min }, alts[ai]) : x0, text = d.cardio || '', type = x.type || cxType(text);
    if (!type && !text) return '';
    if (type === 'none') return '<div class="card cxc none"><div class="cxh"><span class="cxi">😌</span><div><b>' + CXN.none + '</b>' + (text ? '<div class="muted" style="font-size:13px">' + esc(text) + '</div>' : '') + '</div></div></div>';
    var g = x.type ? x : cxGuess(text), st = [];
    if (g.min) st.push(['⏱', g.min, 'دقيقة']);
    if (g.speed) st.push(['⚡', g.speed, 'كم/س سرعة']);
    if (g.incline) st.push(['📐', String(g.incline).replace('%', '') + '%', 'ميول']);
    if (g.level) st.push(['🎚', g.level, 'مستوى المقاومة']);
    return '<div class="card cxc"><div class="cxh">' + (CXI[type] ? '<svg class="cxi" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + CXI[type] + '</svg>' : '<span class="cxi">🏃</span>') +
      '<div><div class="en" style="font-size:11px">CARDIO · ' + (alts[ai] ? 'بديل عن ' + esc(CXN[x0.type] || '') : 'بعد الحديد') + '</div><b style="font-size:17px">' + esc(CXN[type] || 'كارديو') + '</b>' + (wk && !alts[ai] ? ' <span class="pill" style="font-size:11px">' + wk + '</span>' : '') + '</div></div>' +
      (st.length ? '<div class="cxs">' + st.map(function (s) { return '<div><b>' + esc(s[1]) + '</b><span>' + s[2] + '</span></div>'; }).join('') + '</div>' : '') +
      (x.type && x.note ? '<div style="white-space:pre-line;font-size:13.5px;margin-top:8px">' + esc(x.note) + '</div>' : text ? '<div style="white-space:pre-line;font-size:13.5px;margin-top:8px">' + esc(text) + '</div>' : '') +
      (alts.length ? '<div class="cxalt">' + (alts[ai] ? '<button class="chip" data-cxalt="">↩ رجوع لل' + esc(CXN[x0.type] || 'أساسي') + '</button>' :
        '<span class="muted" style="font-size:12.5px">' + esc(CXN[x0.type] || 'الجهاز') + ' مشغول؟</span>' + alts.map(function (a, j) { return '<button class="chip" data-cxalt="' + j + '">' + esc(CXN[a.type] || a.type) + '</button>'; }).join('')) + '</div>' : '') +
      cxDoneBtn(g.min) +
      (CXHOW[type] ? '<details class="cxhow"><summary>كيف بشغّل ' + (type === 'walk' || type === 'rope' ? 'هالكارديو' : 'الجهاز') + '؟</summary><div>' + esc(CXHOW[type]) + '</div></details>' : '') + '</div>';
  }
  /* George 2027-01-02: «خلّصت الجلسة» at the bottom of the train tab (like the dashboard gym button). Sets and weights save
     as they are typed, so nothing is lost if the client forgets it. Marks today's check-in train=yes + sess summary. */
  function sessStats() {
    var L = logsOn(G.today()), ex = 0, sets = 0, vol = 0;
    Object.keys(L).forEach(function (k) {
      var n = (L[k] || []).filter(function (s) { return s && (s.w || s.r || s.t); });
      if (n.length) { ex++; sets += n.length; n.forEach(function (s) { vol += (parseFloat(s.w) || 0) * (parseFloat(s.r) || 0); }); }
    });
    return { ex: ex, sets: sets, vol: Math.round(vol) };
  }
  function sessLine(s) { return 'تمارين: ' + s.ex + ' · جولات: ' + s.sets + (s.vol ? ' · الحجم الكلي: ' + s.vol.toLocaleString('en') + ' كغ' : ''); }
  function sessCard(d) {
    var c = D.checkins[G.today()] || {}, f = D.me.gender === 'female';
    if (c.sess) return '<div class="card sessd"><div class="sessh"><span>✅</span><div><b>' + (f ? 'خلّصتي' : 'خلّصت') + ' جلسة اليوم</b><div class="muted" style="font-size:13px">' + esc(sessLine(c.sess)) + '</div></div></div>' +
      '<button class="lnk" id="sess-undo">تراجع</button></div>';
    return '<button class="btn gold block sessb" id="sess-done">🏁 ' + (f ? 'خلّصتي' : 'خلّصت') + ' الجلسة</button>' +
      '<p class="muted sessn">أوزانك وجولاتك بتنحفظ أول بأول، حتى لو ما ' + (f ? 'كبستي' : 'كبست') + ' هالزر.</p>';
  }
  function sessDone() {
    flushSets();
    var s = sessStats(), c = todayC(), f = D.me.gender === 'female';
    if (!s.sets && !confirm((f ? 'ما سجّلتي' : 'ما سجّلت') + ' ولا جولة اليوم. ' + (f ? 'بدك تعلّمي إنك خلّصتي' : 'بدك تعلّم إنك خلّصت') + ' الجلسة؟')) return;
    c.sess = { at: new Date().toISOString(), ex: s.ex, sets: s.sets, vol: s.vol, day: (days()[dayIdx] || {}).title || '', prev: c.train || null };
    c.train = 'yes'; saveCheckin(G.today(), true); render();
    celebrate('💪 برافو، ' + (f ? 'خلّصتي' : 'خلّصت') + ' الجلسة!', sessLine(s));
  }
  function sessUndo() {
    var c = todayC(); if (!c.sess) return;
    if (c.sess.prev) c.train = c.sess.prev; else delete c.train;
    delete c.sess; saveCheckin(G.today(), true); render();
  }
  /* George 2027-01-02: cardio tick on the train tab -> today's check-in cardio=yes (+ minutes from the plan if none logged) */
  function cxDoneBtn(min) {
    var c = D.checkins[G.today()] || {}, on = c.cardio === 'yes', f = D.me.gender === 'female';
    return '<button class="cxdone' + (on ? ' on' : '') + '" data-cxdone="' + (parseInt(min, 10) || '') + '" aria-pressed="' + on + '"><span class="cxbox">' + (on ? '✓' : '') + '</span>' +
      (on ? (f ? 'عملتي' : 'عملت') + ' الكارديو اليوم' + (c.cardio_min ? ' (' + c.cardio_min + ' دقيقة)' : '') : (f ? 'علّمي إذا عملتي' : 'علّم إذا عملت') + ' الكارديو') + '</button>';
  }
  var CXHOW = {
    treadmill: '1- اوقف على الأطراف (مو عالحزام) واكبس Start.\n2- ارفع السرعة بزر Speed + للرقم المكتوب فوق.\n3- ارفع الميول بزر Incline + للرقم المكتوب فوق.\n4- امشي بنص الحزام وظهرك مستقيم، ولا تمسك المقابض.\n5- آخر دقيقتين نزّل السرعة والميول شوي، وبعدين Stop.\nلازم تقدر تحكي وإنت ماشي. إذا لهثت كتير، نزّل الميول أول.',
    bike: '1- ظبّط الكرسي: لما الدواسة تحت، ركبتك بتكون مثنية شوي.\n2- إذا في شاشة اكبس Start. بسكليت السبينينغ ما إله شاشة، بس ابدأ دوّر.\n3- ارفع المقاومة لحتى تحس بشد خفيف برجليك (من الشاشة Level، أو بالمقبض اللي تحت المقود بالسبينينغ).\n4- دوّر بإيقاع ثابت وإنت قاعد، ولازم تقدر تحكي.\n5- آخر دقيقتين نزّل المقاومة.',
    elliptical: '1- اطلع عالدواسات وامسك المقابض اللي بتتحرك.\n2- ابدأ دوّر لقدّام لحتى تشتغل الشاشة.\n3- ارفع المقاومة (Level) لمستوى بتقدر فيه تحكي.\n4- ظهرك مستقيم، ورجليك كاملة عالدواسة.\n5- آخر دقيقتين نزّل المقاومة.',
    stairs: '1- اكبس Start واختار المستوى.\n2- اطلع بكامل رجلك على الدرجة.\n3- لا تتكي على المقابض، بس امسكها خفيف للتوازن.\n4- آخر دقيقتين نزّل المستوى.',
    walk: 'امشي بسرعة بتقدر فيها تحكي بس ما تغني. ظهرك مستقيم وإيديك بتتحرك معك.',
    rope: 'نط على أطراف رجليك نطات زغيرة، وإيديك جنبك وبيدوروا الحبل من الرسغ. ارتاح 30 ثانية كل دقيقة إذا لزم.'
  };
  function trainView() {
    var ds = days();
    if (!ds.length) return '<div class="empty">خطتك التدريبية رح تنزل هون قريباً.</div>';
    var ti = todayIdx(), rot = rotation(), ni = rot && ti < 0 ? nextIdx() : -1;
    if (dayIdx === null) dayIdx = ti >= 0 ? ti : (ni >= 0 ? ni : 0);
    var h = '<div class="chips">' + ds.map(function (d, i) {
      var wd = rot ? (i === ti ? 'تمرين اليوم' : i === ni ? 'التمرين الجاي' : 'تمرين ' + (i + 1)) : (d.weekdays || []).map(function (w) { return G.WD[w]; }).join(' / ');
      return '<button class="chip' + (i === dayIdx ? ' on' : '') + '" data-day="' + i + '">' + esc(d.title || ('اليوم ' + (i + 1))) + (wd ? '<small>' + esc(wd) + (i === ti && !rot ? ' • اليوم' : '') + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    var d = ds[dayIdx];
    h += '<div class="dayhead">' + (d.title_en ? '<div class="en">' + esc(d.title_en) + '</div>' : '') + '<div class="h1">' + esc(d.title || '') + '</div>' +
      (d.notes ? '<div class="muted" style="margin-top:4px;font-size:13.5px;white-space:pre-line">' + esc(d.notes) + '</div>' : '') + '</div>';
    // George 2026-12-27: day muscle card removed (too busy); per-exercise badge stays
    var dayLogs = logsOn(G.today()), prs = (D.checkins[G.today()] || {}).prs || [];
    (d.items || []).forEach(function (it, i) { h += exCard(it, i, dayLogs, prs); });
    h += cardioCard(d);
    h += sessCard(d);
    if (D.training.data.notes) h += '<div class="card"><b class="gold">ملاحظات الكوتش</b><div style="white-space:pre-line">' + esc(D.training.data.notes) + '</div></div>';
    return h;
  }
  /* George 2026-12-27: body map of the day's muscles (yellow = main, faded = helping) */
  var MUSN = { chest: 'صدر', fdelt: 'كتف أمامي', sdelt: 'كتف جانبي', rdelt: 'كتف خلفي', biceps: 'باي', triceps: 'تراي', forearm: 'سواعد', abs: 'بطن', oblique: 'جوانب البطن',
    traps: 'ترابيس', lats: 'ظهر عريض (لاتس)', midback: 'وسط الظهر', lowback: 'أسفل الظهر', glutes: 'مؤخرة', quads: 'فخذ أمامي', hams: 'فخذ خلفي', calves: 'سمانة', adductor: 'فخذ داخلي', neck: 'رقبة' };
  function dayBody(d) {
    if (!window.GM_BODY) return '';
    var P = {}, Sx = {};
    (d.items || []).forEach(function (it, i) { var r = GM_BODY.of(effEx(it, dayIdx, i)); r.p.forEach(function (k) { P[k] = 1; }); r.s.forEach(function (k) { Sx[k] = 1; }); });
    var p = Object.keys(P), sx = Object.keys(Sx).filter(function (k) { return !P[k]; });
    if (!p.length) return '';
    return '<div class="card bodyday"><div class="bd-fig">' + GM_BODY.svg(p, sx) + '</div><div class="bd-txt"><b>العضلات اليوم</b>' +
      '<div class="bd-ch">' + p.map(function (k) { return '<span class="on">' + MUSN[k] + '</span>'; }).join('') + '</div>' +
      (sx.length ? '<div class="muted" style="font-size:12px;margin:8px 0 4px">وبيساعدوا كمان:</div><div class="bd-ch">' + sx.map(function (k) { return '<span>' + MUSN[k] + '</span>'; }).join('') + '</div>' : '') +
      '<div class="bd-key"><i class="k2"></i>أساسي <i class="k1"></i>مساعد</div></div></div>';
  }
  function logsOn(day) { var o = {}; D.logs.forEach(function (l) { if (l.day === day) o[l.exercise_id] = l.sets || []; }); return o; }
  function lastLog(exId) { var t = G.today(); for (var i = 0; i < D.logs.length; i++) if (D.logs[i].exercise_id === exId && D.logs[i].day !== t) return D.logs[i]; return null; }
  function exImg(e) { var f = D.me.gender === 'female'; return G.media(f ? (e.image_female || e.image_male) : (e.image_male || e.image_female)); }
  function exVid(e) { var f = D.me.gender === 'female'; return f ? (e.video_female || e.video_male) : (e.video_male || e.video_female); }
  function exCard(it, i, dayLogs, prs) {
    var e = effEx(it, dayIdx, i), swapped = e.id !== it.ex;
    var img = exImg(e), vid = (!swapped && it.video) || exVid(e), logged_ = (dayLogs[e.id] || []).some(function (s) { return s && (s.w || s.r || s.t); });
    var best = bestBefore(e.id, isTimed(it, e)), pr = prs.indexOf(e.id) >= 0;
    var h = '<div class="ex' + (logged_ ? ' done' : '') + '" data-ex="' + e.id + '">' +
      '<div class="pic">' + (img ? '<img loading="lazy" src="' + esc(img) + '" alt="' + esc(e.name_ar) + '">' : '<span class="no">بدون صورة</span>') + '<span class="num">' + (i + 1) + '</span>' + (window.GM_BODY && GM_BODY.has(e) ? (function () { var r = GM_BODY.of(e); return '<span class="exbody" title="' + esc(r.p.map(function (k) { return MUSN[k]; }).join('، ')) + '">' + GM_BODY.svg(r.p, r.s, { h: 64 }) + '</span>'; })() : '') + (pr ? '<span class="prb">🏆 رقم قياسي</span>' : '') + '</div>' +
      '<div class="body"><div class="nm">' + esc(e.name_ar) + '</div>' + (e.name_en ? '<div class="nmen">' + esc(e.name_en) + '</div>' : '') +
      (swapped ? '<div class="note">بديل لليوم عن: ' + esc((D.ex[it.ex] || {}).name_ar || '') + '</div>' : '') +
      '<div class="specs"><div class="spec"><b>' + esc(it.sets || '-') + '</b><span>جولات</span></div><div class="spec"><b>' + esc(it.reps || '-') + '</b><span>عدّات</span></div><div class="spec"><b>' + esc(it.rest || '-') + '</b><span>راحة</span></div></div>' +
      (it.note ? '<div class="note">' + esc(it.note) + '</div>' : '') + (e.tips ? '<div class="muted" style="font-size:13px;margin-bottom:10px;white-space:pre-line">' + esc(e.tips) + '</div>' : '') +
      '<div class="acts">' + (window.GM_3D && GM_3D.has(e) ? '<button class="btn gold" data-x3d="' + esc(e.m3d) + '" data-nm="' + esc(e.name_ar) + '" data-vid="' + esc(vid || '') + '">🧍 الشرح 3D</button>' : vid ? '<a class="btn gold" target="_blank" rel="noopener" href="' + esc(vid) + '">▶ الشرح</a>' : '') +
      '<button class="btn" data-log="' + e.id + '">' + (logged_ ? '✓ مسجّل' : isTimed(it, e) ? 'سجّل المدة' : isBW(e) ? 'سجّل العدّات' : 'سجّل أوزانك') + '</button>' +
      (restSecs(it.rest) ? '<button class="btn tm" data-rest="' + restSecs(it.rest) + '" aria-label="مؤقت الراحة">⏱</button>' : '') + '</div>' +
      (histOf(e.id).length ? '<button class="swapb" data-hist="' + e.id + '">📈 أوزانك السابقة بهالتمرين</button>' : '') +
      '<button class="swapb" data-swap="' + dayIdx + '-' + i + '">↔ الجهاز مشغول؟ بدّل التمرين لليوم</button>';
    if (openLog[e.id]) h += setsForm(e.id, parseInt(it.sets, 10) || 3, dayLogs[e.id] || [], logMode(e, it), best, restSecs(it.rest));
    return h + '</div></div>';
  }
  function N(x) { return parseFloat(String(x == null ? '' : x).replace(/[\u0660-\u0669]/g, function (d) { return d.charCodeAt(0) - 0x660; }).replace(/[\u06F0-\u06F9]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).replace(/[٫,]/, '.')) || 0; }
  // George 2026-12-31: bodyweight ab exercises log reps only (no weight box). coach_exercises.bw overrides the default rule.
  function isBW(e) { return e && (e.bw === true || (e.bw == null && e.muscle === 'بطن' && /وزن الجسم/.test(e.equipment || ''))); }
  function logMode(e, it) { return isTimed(it, e) ? true : isBW(e) ? 'bw' : false; }
  // George 2026-12-31: hold exercises (plank...) always log seconds: coach_exercises.hold
  function isTimed(it, e) { return !!(e && e.hold) || /\d\s*ث|ثاني|ثوان|دقيق|sec|min/i.test(String(it.reps || '')); }
  function fmtSet(s) { if (!s) return '-'; return s.t ? s.t + ' ث' : !s.w && s.r ? s.r + ' عدّة' : (s.w || '-') + '×' + (s.r || '-'); }
  /* personal record: best estimated 1RM (Epley w*(1+r/30)); for weightless sets, most reps; for timed, longest hold */
  function setScore(s, timed) {
    if (!s) return 0; var w = N(s.w), r = N(s.r), t = N(s.t);
    if (timed) return t;
    if (w > 0 && r > 0) return w * (1 + r / 30);
    if (w > 0) return w; // weight logged without reps (e.g. wrist curls to failure)
    return r > 0 ? r / 1000 : 0; // bodyweight reps rank below any loaded set
  }
  function bestOf(sets, timed) { var b = 0, bs = null; (sets || []).forEach(function (s) { var v = setScore(s, timed); if (v > b) { b = v; bs = s; } }); return { v: b, s: bs }; }
  function bestBefore(exId, timed) { var t = G.today(), b = { v: 0, s: null, day: null }; D.logs.forEach(function (l) { if (l.exercise_id === exId && l.day < t) { var x = bestOf(l.sets, timed); if (x.v > b.v) { b = x; b.day = l.day; } } }); return b; }
  /* weight history per exercise: every logged session (oldest first) with its top set */
  function histOf(exId) {
    var rows = D.logs.filter(function (l) { return l.exercise_id === exId && (l.sets || []).some(function (x) { return x && (x.w || x.r || x.t); }); });
    var timed = rows.some(function (l) { return (l.sets || []).some(function (x) { return x && x.t; }); });
    return rows.map(function (l) { var b = bestOf(l.sets, timed); return { day: l.day, sets: (l.sets || []).filter(function (x) { return x && (x.w || x.r || x.t); }), top: b.s, v: b.v, timed: timed }; })
      .sort(function (a, b) { return a.day < b.day ? -1 : 1; });
  }
  function sd(st) { return st && st.t ? 'rtl' : 'ltr'; }
  function topVal(h) { return h.timed ? N(h.top && h.top.t) : N(h.top && h.top.w); }
  function histSheet(exId) {
    var e = D.ex[exId] || {}, hs = histOf(exId); if (!hs.length) return;
    var first = hs[0], last = hs[hs.length - 1], best = hs.reduce(function (a, b) { return b.v > a.v ? b : a; }, hs[0]);
    var unit = first.timed ? 'ث' : 'كغ', d = topVal(last) - topVal(first);
    var trend = hs.length < 2 ? 'أول مرة سجّلت هالتمرين. كمّل وبتشوف تطوّرك هون.' :
      d > 0 ? 'طلعت ' + (Math.round(d * 10) / 10) + ' ' + unit + ' من أول مرة 💪' : d < 0 ? 'نزلت ' + (Math.round(-d * 10) / 10) + ' ' + unit + ' عن أول مرة. عادي، ركّز عالتكنيك وارجع ارفع تدريجياً.' : 'نفس الوزن من أول مرة. جرّب تزيد شوي أو تزيد عدّة.';
    var h = '<div class="h2">' + esc(e.name_ar || 'التمرين') + '</div>' + (e.name_en ? '<div class="nmen" style="margin-top:-6px;margin-bottom:8px">' + esc(e.name_en) + '</div>' : '') +
      '<div class="wk" style="grid-template-columns:repeat(3,1fr)"><div><b dir="' + sd(first.top) + '">' + fmtSet(first.top) + '</b><span>أول مرة</span></div><div><b dir="' + sd(last.top) + '">' + fmtSet(last.top) + '</b><span>آخر مرة</span></div><div><b dir="' + sd(best.top) + '">' + fmtSet(best.top) + '</b><span>🏆 أفضل رقم</span></div></div>' +
      '<div class="muted" style="font-size:13.5px;margin:8px 0 2px">' + trend + '</div>' +
      spark(hs.map(function (x) { return [x.day, Math.round(x.v * 10) / 10]; })) +
      (hs.length > 1 ? '<div class="muted" style="font-size:11.5px">الخط = أقوى جولة بكل مرة (الوزن والعدّات مع بعض).</div>' : '') +
      '<div class="hl">' + hs.slice().reverse().map(function (x) {
        return '<div class="hi"><div class="row"><b dir="ltr">' + esc(x.day) + '</b>' + (x === best && hs.length > 1 ? '<span class="pill y" style="flex:0 0 auto">🏆 أفضل</span>' : '') + '</div>' +
          '<div class="hs">' + x.sets.map(function (st) { return '<span dir="' + sd(st) + '"' + (st === x.top ? ' class="top"' : '') + '>' + fmtSet(st) + '</span>'; }).join('') + '</div></div>';
      }).join('') + '</div>';
    G.sheet(h, function () {});
  }
  function liftsCard() {
    var ids = []; D.logs.forEach(function (l) { if (ids.indexOf(l.exercise_id) < 0 && D.ex[l.exercise_id]) ids.push(l.exercise_id); });
    var rows = ids.map(function (id) { return { id: id, hs: histOf(id) }; }).filter(function (r) { return r.hs.length; })
      .sort(function (a, b) { return a.hs[a.hs.length - 1].day < b.hs[b.hs.length - 1].day ? 1 : -1; });
    if (!rows.length) return '';
    return '<div class="card"><b>تطوّر أوزانك 🏋️</b><div class="muted" style="font-size:13px;margin:2px 0 8px">من أول مرة لآخر مرة بكل تمرين. اكبس على التمرين لتشوف كل أوزانك السابقة.</div>' +
      rows.map(function (r) {
        var f = r.hs[0], l = r.hs[r.hs.length - 1], d = topVal(l) - topVal(f), cls = d > 0 ? 'green' : d < 0 ? 'red' : '';
        return '<button class="li" data-hist="' + r.id + '"><span class="ln">' + esc(D.ex[r.id].name_ar) + '<small>' + r.hs.length + ' ' + (r.hs.length === 1 ? 'مرة' : 'مرات') + '</small></span>' +
          '<span class="lv"><span><bdi dir="' + sd(f.top) + '">' + fmtSet(f.top) + '</bdi> ← <bdi dir="' + sd(l.top) + '">' + fmtSet(l.top) + '</bdi></span>' + (r.hs.length > 1 && d ? '<b class="' + cls + '">' + (d > 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(d) * 10) / 10 + ' ' + (f.timed ? 'ث' : 'كغ') + '</b>' : '') + '</span></button>';
      }).join('') + '</div>';
  }
  /* v24 (George 2026-12-12): same as the dashboard gym page: weight × reps per set with last time as placeholder,
     a ✓ per set turns green, saves and starts the rest timer automatically; + جولة adds a set. */
  function setsForm(id, n, cur, timed, best, rest) {
    var last = lastLog(id), ls = last ? (last.sets || []).filter(Boolean) : [];
    var h = '<div class="sets" data-sets="' + id + '" data-timed="' + (timed === true ? 1 : timed === 'bw' ? 'bw' : 0) + '" data-rest="' + (rest || 0) + '">';
    n = Math.max(n, cur.length);
    for (var s = 0; s < n; s++) h += setRow(s, cur[s] || {}, ls[s] || ls[ls.length - 1] || {}, timed);
    h += '</div><button class="btn sm" data-addset="' + id + '" style="margin-top:6px">+ جولة</button>';
    if (last) h += '<div class="last">آخر مرة (' + esc(last.day) + '): ' + ls.map(fmtSet).join('  ·  ') + '</div>';
    if (best && best.s) h += '<div class="last">🏆 أفضل رقم إلك: ' + fmtSet(best.s) + ' <span dir="ltr">(' + esc(best.day) + ')</span>. اكسره اليوم!</div>';
    return h;
  }
  function setRow(s, v, p, timed) {
    var ph = function (x, d) { return x ? String(x) : d; }, ok = !!(v.w || v.r || v.t);
    return '<div class="gs' + (ok ? ' ok' : '') + '" data-k="' + s + '"><span class="gk">' + (s + 1) + '</span>' +
      (timed === true ? '<input class="input" inputmode="numeric" data-t="' + s + '" value="' + esc(v.t || '') + '" placeholder="' + esc(ph(p.t, 'ثواني')) + '"><span class="muted">ث</span>'
        : timed === 'bw' ? '<input class="input" inputmode="numeric" data-r="' + s + '" value="' + esc(v.r || '') + '" placeholder="' + esc(ph(p.r, 'عدّات')) + '"><span class="muted">عدّة</span>'
        : '<input class="input" inputmode="decimal" data-w="' + s + '" value="' + esc(v.w || '') + '" placeholder="' + esc(ph(p.w, 'كغ')) + '"><span class="muted">×</span><input class="input" inputmode="numeric" data-r="' + s + '" value="' + esc(v.r || '') + '" placeholder="' + esc(ph(p.r, 'عدّات')) + '">') +
      '<button class="gok" data-gok aria-label="خلصت الجولة (اكبس مرة تانية للإلغاء)">✓</button></div>';
  }
  function restSecs(r) {
    r = String(r || ''); var m;
    if ((m = r.match(/(\d+)\s*:\s*(\d+)/))) return +m[1] * 60 + +m[2];
    if ((m = r.match(/(\d+(?:\.\d+)?)\s*(د|دق|min|m)/i))) return Math.round(+m[1] * 60);
    if ((m = r.match(/(\d+)/))) return +m[1] > 10 ? +m[1] : +m[1] * 60;
    return 0;
  }
  var tmr = null, actx = null, beeps = [];
  function audio() {
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; }
    return actx;
  }
  function tone(at, freq, dur, vol) {
    var c = actx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = freq; o.connect(g); g.connect(c.destination);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.start(at); o.stop(at + dur + 0.05); beeps.push(o);
  }
  function cancelBeeps() { beeps.forEach(function (o) { try { o.stop(); } catch (e) {} }); beeps = []; }
  function scheduleBeeps(s) {
    cancelBeeps(); if (!soundOn() || !audio()) return;
    var t0 = actx.currentTime;
    [3, 2, 1].forEach(function (k) { if (s > k) tone(t0 + s - k, 660, 0.12, 0.25); });
    [0, 0.35, 0.7].forEach(function (d) { tone(t0 + s + d, 988, 0.28, 0.6); });
  }
  function soundOn() { return localStorage.getItem('gmc_sound') !== '0'; }
  function notifyDone() {
    if (NATIVE && NATIVE.notify && document.visibilityState !== 'visible') { try { NATIVE.notify('خلصت الراحة 💪', 'يلا عالجولة الجاية'); } catch (e) {} return; }
    if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    navigator.serviceWorker && navigator.serviceWorker.ready.then(function (r) {
      r.showNotification('خلصت الراحة 💪', { body: 'يلا عالجولة الجاية', icon: IMG + 'icon-192.png', badge: IMG + 'icon-192.png', tag: 'gmc-rest', renotify: true, vibrate: [300, 150, 300] });
    }).catch(function () {});
  }
  function b64u(k) { var p = '='.repeat((4 - k.length % 4) % 4), r = atob((k + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function pushSub(test) {
    if (!('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker || Notification.permission !== 'granted' || !S.a) return Promise.resolve(false);
    return Promise.all([navigator.serviceWorker.ready, S.api('/functions/v1/coach-push')]).then(function (r) {
      var reg = r[0], key = r[1] && r[1].publicKey; if (!key) return false;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub && sub.options && sub.options.applicationServerKey && btoa(String.fromCharCode.apply(null, new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) return sub.unsubscribe().then(function () { return null; });
        return sub;
      }).then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }); })
        .then(function (sub) {
          var j = sub.toJSON();
          return S.upsert('coach_push_subs', { endpoint: j.endpoint, client_id: S.a.uid, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: (navigator.userAgent).slice(0, 200) }, 'endpoint');
        }).then(function () { return test ? S.api('/functions/v1/coach-push', { method: 'POST', body: { kind: 'test' } }) : null; }).then(function () { return true; });
    }).catch(function () { return false; });
  }
  function startTimer(s) {
    clearInterval(tmr); var end = Date.now() + s * 1000, box = $('#timer'), done = false;
    scheduleBeeps(s);
    function tick() {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      $('#timer-s').textContent = Math.floor(left / 60) + ':' + G.pad(left % 60);
      if (!left && !done) { done = true; clearInterval(tmr); if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); notifyDone(); setTimeout(function () { box.hidden = true; }, 2500); }
    }
    box.hidden = false; tick(); tmr = setInterval(tick, 500);
    $('#timer-x').onclick = function () { clearInterval(tmr); cancelBeeps(); box.hidden = true; };
  }
  function bindSets(box) {
    var id = box.getAttribute('data-sets');
    $$('input', box).forEach(function (i) {
      i.onchange = function () { clearTimeout(setT[id]); delete setT[id]; saveSets(id); };
      // George 2027-01-02: save while typing too, so nothing is lost if the app is closed before leaving the field
      i.oninput = function () { clearTimeout(setT[id]); setT[id] = setTimeout(function () { delete setT[id]; saveSets(id); }, 1000); };
    });
    $$('[data-gok]', box).forEach(function (b) { b.onclick = function () {
      var row = b.closest('.gs');
      // George 2026-12-22: a green ✓ tapped again cancels that set (numbers kept as grey hints, so one more tap brings them back)
      if (row.classList.contains('ok')) {
        $$('input', row).forEach(function (inp) { if (inp.value.trim()) inp.placeholder = inp.value.trim(); inp.value = ''; });
        row.classList.remove('ok'); clearInterval(tmr); cancelBeeps(); var tb = $('#timer'); if (tb) tb.hidden = true;
        saveSets(id);
        return G.toast('انلغت الجولة ' + (+row.getAttribute('data-k') + 1));
      }
      $$('input', row).forEach(function (inp) { if (!inp.value.trim() && /\d/.test(inp.placeholder)) inp.value = inp.placeholder; });
      if (!$$('input', row).some(function (inp) { return inp.value.trim(); })) return G.toast(box.getAttribute('data-timed') === 'bw' ? 'اكتب العدّات أول' : 'اكتب الوزن والعدّات أول');
      row.classList.add('ok'); saveSets(id);
      var r = +box.getAttribute('data-rest'); if (r) startTimer(r);
      var nx = row.nextElementSibling && $('input', row.nextElementSibling); if (nx) nx.focus({ preventScroll: true });
    }; });
  }
  var setT = {};
  function flushSets() { Object.keys(setT).forEach(function (id) { clearTimeout(setT[id]); delete setT[id]; saveSets(id); }); }
  function saveSets(id) {
    var box = $('[data-sets="' + id + '"]'); if (!box) return;
    var sets = [], timed = box.getAttribute('data-timed') === '1', bwm = box.getAttribute('data-timed') === 'bw';
    $$('[data-w]', box).forEach(function (inp) { var s = +inp.getAttribute('data-w'); sets[s] = sets[s] || {}; sets[s].w = inp.value.trim(); });
    $$('[data-t]', box).forEach(function (inp) { var s = +inp.getAttribute('data-t'); sets[s] = sets[s] || {}; sets[s].t = inp.value.trim(); });
    $$('[data-r]', box).forEach(function (inp) { var s = +inp.getAttribute('data-r'); sets[s] = sets[s] || {}; sets[s].r = inp.value.trim(); });
    var t = G.today(), row = { client_id: S.a.uid, day: t, exercise_id: +id, sets: sets, updated_at: new Date().toISOString() };
    var prev = bestBefore(+id, timed);
    D.logs = D.logs.filter(function (l) { return !(l.day === t && l.exercise_id === +id); }); D.logs.unshift({ day: t, exercise_id: +id, sets: sets }); saveCache();
    S.upsert('coach_logs', row, 'client_id,day,exercise_id').catch(function () { G.toast('ما انحفظ، تأكد من الإنترنت'); });
    var card = $('.ex[data-ex="' + id + '"]'), on = sets.some(function (s) { return s && (s.w || s.r || s.t); });
    if (card) { card.classList.toggle('done', on); var b = $('[data-log="' + id + '"]', card); if (b) b.textContent = on ? '✓ مسجّل' : $('[data-t]', box) ? 'سجّل المدة' : bwm ? 'سجّل العدّات' : 'سجّل أوزانك'; }
    // personal record (only when there IS an earlier record to beat)
    var now = bestOf(sets, timed), c = todayC(); c.prs = c.prs || [];
    if (prev.v > 0 && now.v > prev.v * 1.001 && c.prs.indexOf(+id) < 0) {
      c.prs.push(+id); celebrate('🏆 رقم قياسي جديد!', fmtSet(now.s) + ' (كان ' + fmtSet(prev.s) + ')');
      if (card && !$('.prb', card)) { var p = $('.pic', card); if (p) p.insertAdjacentHTML('beforeend', '<span class="prb">🏆 رقم قياسي</span>'); }
    } else if (c.prs.indexOf(+id) >= 0 && !(now.v > prev.v * 1.001)) c.prs = c.prs.filter(function (x) { return x !== +id; });
    markTrained();
  }
  function celebrate(title, sub) {
    var el = document.createElement('div'); el.className = 'celebrate'; el.onclick = function () { el.remove(); }; el.innerHTML = '<b>' + esc(title) + '</b><span>' + esc(sub) + '</span>';
    document.body.appendChild(el); if (navigator.vibrate) try { navigator.vibrate([80, 60, 80, 60, 200]); } catch (e) {}
    if (soundOn() && audio()) { var t0 = actx.currentTime; [523, 659, 784, 1047].forEach(function (f, i) { tone(t0 + i * 0.12, f, 0.2, 0.4); }); }
    setTimeout(function () { el.classList.add('out'); }, 2600); setTimeout(function () { el.remove(); }, 3200);
  }
  function markTrained() {
    var t = G.today(), c = todayC();
    if (c.train) { saveCheckin(t, true); return; }
    c.train = 'yes'; saveCheckin(t, true);
  }
  function postponeSheet(di) {
    var d = days()[di] || {}, tm = G.parseD(G.addDays(G.today(), 1)).getDay();
    G.sheet('<div class="h2">أجّل ' + esc(d.title || 'التمرين') + ' لبكرا؟</div>' +
      '<p class="muted" style="font-size:13.5px;margin:0 0 10px">بكرا (' + G.WD[tm] + ') بيطلعلك هالتمرين أول شي. إذا كان عندك بكرا تمرين تاني، فيك تختار الأصلي من شاشة اليوم.<br>التأجيل مرة بالأسبوع طبيعي، المهم ما يصير عادة 💪</p>' +
      '<button class="btn gold block" id="pp-ok">أجّل لبكرا</button><button class="btn block" style="margin-top:8px" id="pp-no">لا، رح اتمرّن</button>', function (b) {
      $('#pp-ok', b).onclick = function () { var c = todayC(); c.postpone = di; delete c.useOrig; saveCheckin(G.today(), true); G.closeSheet(); G.toast('تأجّل لبكرا ✓'); render(); };
      $('#pp-no', b).onclick = G.closeSheet;
    });
  }
  function swapSheet(key) {
    var p = key.split('-'), di = +p[0], i = +p[1], it = days()[di].items[i], orig = D.ex[it.ex] || {}, c = todayC(), cur = c.swaps && c.swaps[key];
    G.sheet('<div class="h2">بديل لـ ' + esc(orig.name_ar || 'التمرين') + '</div><p class="muted" style="font-size:13px;margin:0 0 10px">بدائل بنفس الحركة. البديل لليوم بس، وبكرا بترجع الخطة متل ما هي.</p>' +
      (cur ? '<button class="btn block" id="sw-reset" style="margin-bottom:10px">↩ رجّع التمرين الأصلي</button>' : '') + '<div id="sw-list"><div class="spinner"></div></div>', function (b) {
      var rs = $('#sw-reset', b); if (rs) rs.onclick = function () { delete c.swaps[key]; saveCheckin(G.today(), true); G.closeSheet(); render(); };
      if (!orig.muscle && !orig.pattern) { $('#sw-list', b).innerHTML = '<div class="muted">ما في معلومات عن عضلة هالتمرين.</div>'; return; }
      /* same movement first (e.g. barbell bench -> dumbbell / machine press); the rest of the muscle only on demand */
      var load = function (all) {
        var q = !all && orig.pattern ? 'pattern=eq.' + encodeURIComponent(orig.pattern) : 'muscle=eq.' + encodeURIComponent(orig.muscle || '');
        $('#sw-list', b).innerHTML = '<div class="spinner"></div>';
        S.rest('coach_exercises', 'select=*&' + q + '&id=neq.' + orig.id + '&order=name_ar&limit=60').then(function (rows) {
          var f = D.me.gender === 'female';
          rows = (rows || []).filter(function (e) { return f ? (e.image_female || e.image_male) : (e.image_male || e.image_female); });
          if (!all && !rows.length && orig.muscle) return load(true);
          $('#sw-list', b).innerHTML = (all && orig.pattern ? '<p class="muted" style="font-size:12.5px;margin:0 0 8px">كل تمارين العضلة. الأفضل تختار شي قريب من حركة التمرين الأصلي.</p>' : '') + (rows.length ? rows.map(function (e) {
            return '<button class="swi" data-to="' + e.id + '"><img loading="lazy" src="' + esc(exImg(e)) + '" alt=""><span><b>' + esc(e.name_ar) + '</b><small>' + esc(e.equipment || '') + '</small></span></button>';
          }).join('') : '<div class="muted">ما لقينا بدائل لهالتمرين.</div>') +
            (!all && orig.pattern && orig.muscle ? '<button class="btn ghost block" id="sw-all" style="margin-top:8px">ما في شي فاضي منهن؟ شوف كل تمارين العضلة</button>' : '');
          var al = $('#sw-all', b); if (al) al.onclick = function () { load(true); };
          $$('[data-to]', b).forEach(function (x) { x.onclick = function () {
            var e = rows.filter(function (r) { return String(r.id) === x.getAttribute('data-to'); })[0]; D.ex[e.id] = e;
            c.swaps = c.swaps || {}; c.swaps[key] = e.id; saveCheckin(G.today(), true); G.closeSheet(); render(); G.toast('تبدّل لليوم ✓');
          }; });
        }).catch(function () { $('#sw-list', b).innerHTML = '<div class="muted">ما قدرنا نجيب البدائل، تأكد من الإنترنت.</div>'; });
      };
      load(false);
    });
  }

  /* ---------- nutrition ---------- */
  /* energy line (George 2026-12-06): after each logged meal / off-plan item show kcal eaten vs cut / maintenance / bulk levels.
     nutrition data may hold goal (cut|maint|bulk) + maint (maintenance kcal); otherwise guessed from client goal text + plan kcal. */
  /* v2 (George 2026-12-11 "الخط مو دقيق"): the client's TARGET is the plan kcal. Goal types cut | recomp | maint | bulk,
     set per plan in the dashboard (n.goal) with maintenance kcal (n.maint). Recomp is no longer read as a hard cut. */
  var GOALN = { cut: 'تنشيف', recomp: 'إعادة تشكيل', maint: 'ثبات', bulk: 'تضخيم' };
  function goalOf(n) {
    if (n && GOALN[n.goal]) return n.goal;
    var g = String((D.nutrition && D.nutrition.title) || '') + ' ' + String((D.me && D.me.goal) || '');
    if (/إعادة تشكيل|اعادة تشكيل|recomp/i.test(g)) return 'recomp';
    if (/تضخيم|زيادة|زياده|ضخام|bulk|gain/i.test(g)) return 'bulk';
    if (/تنشيف|خسار|نزول|تنزيل|حرق|cut|loss/i.test(g)) return 'cut';
    return 'maint';
  }
  /* ---------- protein ring (George 2026-12-19): how much of today's protein target is closed, animal vs plant.
     Target = nutrition data.p (g). A ticked plan meal counts its share of the plan protein (meal kcal / plan kcal x p),
     unless the meal has pa / pp (grams) set; the animal/plant split comes from the meal's foods (keyword weights).
     Photo / off-plan meals use their own estimate (o.p, and o.pa = animal grams when the AI gives it). ---------- */
  var PROT_A = [[/دجاج|فروج|صدر|شيش|طاووق|شاورما/, 30], [/لحم|لحمة|كفتة|كباب|ستيك|سجق|مرتديلا|بسطرمة/, 25], [/تونة|تونا|سمك|سردين|سلمون|قريدس/, 25], [/بيض|بيضة|بيضات|أومليت|اومليت|عجة/, 12],
    [/بروتين|ISO|whey|واي/i, 24], [/لبنة/, 6], [/لبن(?!ة)|زبادي|سكير|يوناني|شنينة|عيران/, 10], [/حليب/, 8], [/جبن|عكاوي|حلوم|قريش|شلل|موزاريلا/, 8]];
  var PROT_P = [[/خبز|رغيف|توست|صمون|كعك|منقوش/, 6], [/شوفان/, 5], [/برغل|فريكة|رز|أرز|معكرونة|باستا|شعيرية/, 4], [/عدس|مجدرة|شوربة عدس/, 9], [/حمص|فلافل|مسبحة|قضامة|فتة/, 7],
    [/فول/, 9], [/فاصولي|لوبي|بازلاء|بازيلا/, 7], [/لوز|جوز|مكسرات|كاجو|فستق|بزر/, 5], [/بطاطا|بطاطس/, 3], [/كينوا|صويا|توفو/, 10]];
  function animalShare(txt) {
    var a = 0, b = 0, t = String(txt || '');
    PROT_A.forEach(function (r) { if (r[0].test(t)) a += r[1]; }); PROT_P.forEach(function (r) { if (r[0].test(t)) b += r[1]; });
    return a + b ? a / (a + b) : 0.5;
  }
  function protToday(c, n) {
    var plan = num(n.kcal), P = num(n.p), r = replacedSet(c), A = 0, V = 0;
    ((n && n.meals) || []).forEach(function (m, i) {
      if (!(c.meals && c.meals[i]) || r[i]) return;
      if (m.pa != null || m.pp != null) { A += num(m.pa); V += num(m.pp); return; }
      var g = plan ? P * num(m.kcal) / plan : 0, sh = animalShare((m.title || '') + ' ' + (m.items || ''));
      A += g * sh; V += g * (1 - sh);
    });
    offList(c).forEach(function (o) {
      var g = +o.p || 0; if (!g) return;
      var a = o.pa != null ? Math.min(g, +o.pa || 0) : g * animalShare(o.desc);
      A += a; V += g - a;
    });
    return { a: Math.round(A), v: Math.round(V), t: P };
  }
  function protRing(c, n) {
    var q = protToday(c, n); if (!q.t) return '';
    var R = 34, C = 2 * Math.PI * R, tot = q.a + q.v, fa = Math.min(1, q.a / q.t), fv = Math.min(1 - fa, q.v / q.t);
    var arc = function (f, off, col) { return f > 0 ? '<circle cx="42" cy="42" r="' + R + '" fill="none" stroke="' + col + '" stroke-width="9" stroke-dasharray="' + (f * C).toFixed(1) + ' ' + C.toFixed(1) + '" stroke-dashoffset="' + (-off * C).toFixed(1) + '" transform="rotate(-90 42 42)"/>' : ''; };
    var done = tot >= q.t * 0.95;
    return '<div class="pring"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="' + R + '" fill="none" stroke="#262626" stroke-width="9"/>' +
      arc(fa, 0, 'var(--gold)') + arc(fv, fa, 'var(--green,#22c55e)') + '</svg>' +
      '<div class="pring-c"><b dir="ltr">' + tot + '</b><small>من ' + q.t + 'غ</small><span>' + (done ? 'بروتين ✓' : 'بروتين') + '</span></div>' +
      '<div class="pring-l"><span><i style="background:var(--gold)"></i>حيواني ' + q.a + 'غ</span><span><i style="background:var(--green,#22c55e)"></i>نباتي ' + q.v + 'غ</span></div></div>';
  }
  function energyCard(c) {
    var n = D.nutrition && D.nutrition.data; if (!n) return '';
    var plan = num(n.kcal); if (!plan) return '';
    var eaten = planEaten(c, n), off = 0;
    offList(c).forEach(function (o) { off += offMid(o); });
    var tot = Math.round(eaten + off); if (!tot) return '';
    var goal = goalOf(n), maint = num(n.maint) || Math.round(plan * (goal === 'cut' ? 1.22 : goal === 'recomp' ? 1.08 : goal === 'bulk' ? 0.9 : 1) / 50) * 50;
    /* v3 (George 2026-12-11): cut / maint / bulk limits per client (n.cut, n.bulk), else maint -20% / +10% */
    var cut = num(n.cut) || Math.round(maint * 0.8 / 50) * 50, bulk = num(n.bulk) || Math.round(maint * 1.1 / 50) * 50;
    var lo = Math.min(plan, cut) * 0.6, max = Math.max(plan, bulk) * 1.12; if (tot > max) max = tot * 1.04;
    /* 2026-12-15 (Farrouh: line didn't move): first 20% of the bar = 0..lo so it moves from the first meal; rest = lo..max */
    var P = function (v) { var r = v <= lo ? v / lo * 20 : 20 + (v - lo) / (max - lo) * 80; return Math.max(0, Math.min(100, r)).toFixed(1); };
    var left = plan - tot, d = tot - maint, near = Math.max(100, plan * 0.05);
    var col = goal === 'bulk' ? (tot < plan - near ? 'var(--gold)' : tot <= plan + near * 2 ? 'var(--green,#22c55e)' : '#f59e0b')
      : (tot < plan - near ? 'var(--gold)' : tot <= plan + near ? 'var(--green,#22c55e)' : tot <= maint ? '#f59e0b' : 'var(--red,#ef4444)');
    var gk = goal === 'recomp' ? 'cut' : goal;
    var mk = function (v, lab, on) { return '<div style="position:absolute;top:18px;height:20px;left:' + P(v) + '%;width:2px;background:' + (on ? 'var(--gold)' : '#666') + '"></div>' +
      '<div style="position:absolute;top:40px;left:' + P(v) + '%;transform:translateX(-50%);text-align:center;font-size:10.5px;line-height:1.25;white-space:nowrap;color:' + (on ? 'var(--gold)' : '#9a9a9a') + (on ? ';font-weight:900' : '') + '">' + lab + '<br><span dir="ltr">' + Math.round(v) + '</span></div>'; };
    var marks = mk(cut, 'تنشيف', gk === 'cut') + mk(maint, 'ثبات', gk === 'maint') + mk(bulk, 'تضخيم', gk === 'bulk');
    var gv = gk === 'cut' ? cut : gk === 'bulk' ? bulk : maint;
    var tgt = Math.abs(plan - gv) < 60 ? '' : '<div style="position:absolute;top:0;left:' + P(plan) + '%;transform:translateX(-50%);font-size:10.5px;font-weight:900;color:#fff;white-space:nowrap">▼ هدفك <span dir="ltr">' + plan + '</span></div>' +
      '<div style="position:absolute;top:18px;height:20px;left:' + P(plan) + '%;width:2px;background:#fff"></div>';
    var zone = tot < cut ? 'تحت حد التنشيف' : tot < maint - 50 ? 'بمنطقة التنشيف' : tot <= maint + 50 ? 'عالثبات' : tot < bulk ? 'بين الثبات والتضخيم' : 'بمنطقة التضخيم';
    var msg;
    if (left > near) msg = 'باقيلك حوالي <b>' + left + '</b> سعرة لتوصل لهدفك اليوم (' + plan + ').';
    else if (left >= -near) msg = 'إنت على هدفك اليوم ✓ كمّل هيك.';
    else if (goal === 'bulk') msg = 'زدت عن هدفك بحوالي ' + (-left) + '، ما في داعي تاكل أكتر اليوم.';
    else if (tot <= maint) msg = 'زدت عن هدفك بحوالي ' + (-left) + '، بس بعدك تحت الثبات' + (goal === 'maint' ? '.' : '، يعني اليوم كمان فيه عجز. خلي باقي اليوم خفيف 💪');
    else msg = 'صرت فوق الثبات بحوالي ' + d + '، يعني اليوم ما في عجز. عادي، بكرا ارجع عالخطة.';
    var st = d < -50 ? '<span style="color:var(--green,#22c55e)">عجز ~' + (-d) + '</span>' : d > 50 ? '<span style="color:#f59e0b">فائض ~' + d + '</span>' : '<span class="gold">ثبات</span>';
    var pr = protRing(c, n), pleft = '';
    if (pr) { var q = protToday(c, n), pl = q.t - q.a - q.v; pleft = pl > 5 ? ' باقيلك تقريباً <b>' + pl + 'غ</b> بروتين.' : ' وسكّرت البروتين ✓'; }
    return '<div class="card"><div style="display:flex;gap:10px;align-items:flex-start;justify-content:space-between"><div style="flex:1;min-width:0">' +
      '<div class="row"><b>سعرات اليوم</b><span style="font-size:13px">' + st + '</span></div>' +
      '<div style="font-size:28px;font-weight:900;margin:4px 0 2px">' + tot + ' <small class="muted" style="font-size:13px;font-weight:400">من ' + plan + ' سعرة' + (off ? ' (منها ~' + Math.round(off) + ' مصوّرة أو برّا النظام)' : '') + '</small></div></div>' + pr + '</div>' +
      '<div style="position:relative;height:72px;direction:ltr;margin-top:6px"><div style="position:absolute;top:22px;left:0;right:0;height:12px;border-radius:99px;background:#262626;overflow:hidden">' +
      '<i style="display:block;height:100%;width:' + P(tot) + '%;background:' + col + ';border-radius:99px;transition:width .4s"></i></div>' +
      marks + tgt + '</div>' +
      '<div style="font-size:13.5px;margin-top:4px">' + msg + pleft + '</div><div class="muted" style="font-size:11.5px;margin-top:4px">هدفك: ' + GOALN[goal] + ' · إنت هلق ' + zone + ' · الأرقام تقريبية' + (n.maint ? '' : '، الحدود تقدير') + '.</div></div>';
  }
  /* ---------- supplement plan (George 2026-12-17): nutrition data.supps = [{name, dose, when, t (24h reminder), days all|train|split, rest_when, rest_t, note}]
     ticks in today's check-in: supps[i] = true. The coach-push "supps" run reminds at t, grouped by time, and skips ticked ones. ---------- */
  function trainToday() { var c = D.checkins[G.today()] || {}; return days().length > 0 && todayIdx() >= 0 && c.postpone == null; }
  function t12(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return ''; var h = +m[1]; return ((h % 12) || 12) + ':' + m[2] + ' ' + (h < 12 ? 'ص' : 'م'); }
  function suppsToday() {
    var L = (D.nutrition && D.nutrition.data && D.nutrition.data.supps) || [], tr = trainToday(), out = [];
    L.forEach(function (x, i) {
      if (!x || !String(x.name || '').trim()) return;
      var e = { i: i, name: x.name, dose: x.dose || '', note: x.note || '', when: x.when || '', t: x.t || '' };
      if (x.days === 'train' && !tr) return;
      if (x.days === 'split' && !tr) { e.when = x.rest_when || e.when; e.t = x.rest_t || e.t; }
      out.push(e);
    });
    return out.sort(function (a, b) { return (a.t || '99') < (b.t || '99') ? -1 : (a.t || '99') > (b.t || '99') ? 1 : a.i - b.i; });
  }
  function suppRow(e, on) {
    return '<div class="sprow' + (on ? ' done' : '') + '"><div style="flex:1;min-width:0"><b>' + esc(e.name) + '</b>' + (e.dose ? ' <span class="gold">' + esc(e.dose) + '</span>' : '') +
      '<div class="muted" style="font-size:12.5px">' + esc(e.when) + (e.when && e.t ? ' · ' : '') + (e.t ? '<span style="unicode-bidi:isolate">' + t12(e.t) + '</span>' : '') + '</div>' +
      (e.note ? '<div class="muted" style="font-size:12px">' + esc(e.note) + '</div>' : '') + '</div>' +
      '<button class="check' + (on ? ' on' : '') + '" data-supp="' + e.i + '" aria-label="أخدته">' + (on ? '✓' : '') + '</button></div>';
  }
  function suppCard(c, compact) {
    var all = (D.nutrition && D.nutrition.data && D.nutrition.data.supps) || []; if (!all.length) return '';
    var L = suppsToday(), tk = c.supps || {}, done = L.filter(function (e) { return tk[e.i]; }).length;
    if (compact) {
      if (!L.length) return '';
      var nx = L.filter(function (e) { return !tk[e.i]; })[0];
      if (!nx) return '<div class="card" style="padding:10px 14px"><b class="green">💊 أخدت مكملات اليوم ✓</b></div>';
      return '<div class="card"><div class="muted" style="font-size:12.5px;margin-bottom:4px">💊 المكمل الجاي (' + (done + 1) + ' من ' + L.length + ')</div>' + suppRow(nx, false) + '</div>';
    }
    if (!L.length) return '<div class="card"><b>💊 مكملاتي اليوم</b><div class="muted" style="font-size:13px;margin-top:2px">اليوم راحة، ما في مكملات عليك.</div></div>';
    return '<div class="card"><div class="row"><b>💊 مكملاتي اليوم</b><span class="pill ' + (done === L.length ? 'g' : 'y') + '" style="flex:0 0 auto">' + done + ' / ' + L.length + '</span></div>' +
      L.map(function (e) { return suppRow(e, !!tk[e.i]); }).join('') + '<div class="muted" style="font-size:12px;margin-top:6px">علّم ✓ لما تاخده، وما بيوصلك تذكير فيه.</div></div>';
  }
  /* ---------- habits (George 2026-12-18, simplified the same day): nutrition data.habits = [{name, kind build|quit, tip}]
     Plain daily habit tracking: one ✓ a day for every habit, no counts or prices. kind only changes the wording and the tips.
     check-in: habits[i] = true. ---------- */
  var HTIPS = ['اشرب كاسة مي باردة وتنفّس بعمق 10 مرات، الرغبة بتخف خلال 3 إلى 5 دقايق.', 'قوم اتمشّى 5 دقايق أو اعمل 20 سكوات، الحركة بتكسر الرغبة.', 'غيّر المكان أو الروتين يلي بيذكّرك فيها، وشغّل إيدك بشي تاني.', 'تذكّر ليش بلّشت: لياقتك ونفسك بالتمرين عم يتحسّنوا كل يوم.', 'إذا زلّيت يوم، ولا يهمك. المهم ما يصيروا يومين ورا بعض.'];
  function habitsAll() { return (D.nutrition && D.nutrition.data && D.nutrition.data.habits) || []; }
  function habitsOn() { var o = []; habitsAll().forEach(function (x, i) { if (x && String(x.name || '').trim()) o.push({ x: x, i: i }); }); return o; }
  function hOk(h, day) { var c = D.checkins[day]; return !!(c && c.habits && c.habits[h.i] === true); }
  function hStreak(h) { var t = G.today(), d = hOk(h, t) ? t : G.addDays(t, -1), n = 0; while (n < 400 && hOk(h, d)) { n++; d = G.addDays(d, -1); } return n; }
  function hWeek(h) { var t = G.today(), ok = 0; for (var d = G.addDays(t, -6); d <= t; d = G.addDays(d, 1)) if (hOk(h, d)) ok++; return ok; }
  function habitsCard() {
    var L = habitsOn(); if (!L.length) return '';
    var day = ckD(), td = G.today();
    var h = '<div class="card"><div class="row"><b>🎯 عاداتي</b><span class="muted" style="font-size:12px;flex:0 0 auto">' + (day === td ? 'اليوم' : day) + '</span></div>';
    L.forEach(function (o) {
      var x = o.x, on = hOk(o, day), st = hStreak(o), dots = '';
      for (var k = 6; k >= 0; k--) { var d = G.addDays(td, -k); dots += '<i title="' + d + '" style="flex:1;height:8px;border-radius:3px;background:' + (hOk(o, d) ? 'var(--green)' : '#262626') + '"></i>'; }
      h += '<div class="hbrow"><div class="row"><div><b>' + esc(x.name) + '</b><div class="muted" style="font-size:12.5px">' + (x.kind === 'quit' ? 'علّم ✓ إذا التزمت اليوم' : 'علّم ✓ لما تعملها') + ' · 🔥 ' + st + ' يوم ورا بعض</div></div>' +
        '<button class="check' + (on ? ' on' : '') + '" data-hb="' + o.i + '" aria-label="التزمت">' + (on ? '✓' : '') + '</button></div>' +
        '<div style="display:flex;gap:3px;direction:ltr;margin-top:8px">' + dots + '</div>' +
        (x.kind === 'quit' || String(x.tip || '').trim() ? '<button class="btn sm ghost" style="margin-top:8px" data-htip="' + o.i + '">يوم صعب؟ 🤝</button>' : '') + '</div>';
    });
    return h + '<div class="muted" style="font-size:12px;margin-top:6px">كل مربع يوم من آخر 7 أيام. الأخضر يعني التزمت.</div></div>';
  }
  function habitTip(i) {
    var x = habitsAll()[i] || {}, own = String(x.tip || '').trim(), tips = own ? [own] : HTIPS;
    G.sheet('<div class="h2">يوم صعب؟ 🤝</div>' + tips.map(function (t) { return '<div class="card" style="font-size:14.5px">' + esc(t) + '</div>'; }).join('') +
      '<p class="muted" style="font-size:13px">الرغبة بتجي متل الموجة وبتروح. وإذا بدك تحكي مع الكوتش ابعتله على واتساب.</p>');
  }
  function foodView() {
    var n = D.nutrition && D.nutrition.data;
    if (!n || !(n.meals || []).length) return '<div class="empty">خطتك الغذائية رح تنزل هون قريباً.</div>' + (n ? suppCard(D.checkins[G.today()] || {}, false) : '') + kcalCard(D.checkins[G.today()] || {}, false);
    var c = D.checkins[G.today()] || {}, done = c.meals || {};
    var h = '<div class="dayhead"><div class="en">NUTRITION PLAN</div><div class="h1">' + esc(D.nutrition.title || 'خطتي الغذائية') + '</div></div>';
    if (n.kcal || n.p) h += '<div class="card"><div class="macros"><div><b>' + esc(n.kcal || '-') + '</b><span>سعرة</span></div><div><b>' + esc(n.p || '-') + '</b><span>بروتين غ</span></div><div><b>' + esc(n.c || '-') + '</b><span>كارب غ</span></div><div><b>' + esc(n.f || '-') + '</b><span>دهون غ</span></div></div>' +
      (n.water ? '<div class="muted" style="text-align:center;margin-top:8px">المي: ' + esc(n.water) + '</div>' : '') + '</div>';
    h += suppCard(c, false) + energyCard(c) + kcalCard(c, false);
    n.meals.forEach(function (m, i) {
      var on = !!done[i];
      h += '<div class="meal' + (on ? ' done' : '') + '"><div class="mh"><div class="row" style="flex:1;justify-content:flex-start;gap:10px">' + (m.time ? '<span class="time">' + esc(m.time) + '</span>' : '') + '<span class="t">' + esc(m.title || ('وجبة ' + (i + 1))) + '</span>' + (m.kcal ? '<span class="muted" style="font-size:12.5px">' + esc(m.kcal) + ' سعرة</span>' : '') + '</div>' +
        '</div>' +
        lines(m.items) + (m.alts ? '<div class="alt"><b class="gold">بدائل:</b> <span style="white-space:pre-line">' + esc(m.alts) + '</span></div>' : '') + dishStrip(m) + mealBtns(c, i, n) + '</div>';
    });
    if (n.rules) h += '<div class="card"><b class="gold">قواعد مهمة</b><div style="white-space:pre-line;margin-top:4px">' + esc(n.rules) + '</div></div>';
    return h;
  }
  /* ---------- meal library (George 2026-12-16): photo thumbnails per meal, tap = big photo + how to prepare ---------- */
  var dishRx = null;
  function dishList() {
    if (dishRx) return dishRx;
    dishRx = ((D && D.dishes) || []).map(function (d) { var rx = null; try { rx = d.keywords ? new RegExp(d.keywords) : null; } catch (e) {} return { d: d, rx: rx }; }).filter(function (x) { return x.rx; });
    return dishRx;
  }
  /* the dish named EARLIEST in a line wins (a line is "تونة مع خبز"), ties go to the longest match */
  function dishOf(line) {
    var best = null, bi = 1e9, bl = 0;
    dishList().forEach(function (x) { var m = x.rx.exec(line); if (m && (m.index < bi || (m.index === bi && m[0].length > bl))) { best = x.d; bi = m.index; bl = m[0].length; } });
    return best;
  }
  function mealDishes(m, mainOnly) {
    var out = [], seen = {};
    var ls = String(m.items || '').split('\n'); if (!mainOnly) ls = ls.concat(String(m.alts || '').split(/\n|،|\s+أو\s+/));
    ls.forEach(function (l) { l = l.trim(); if (!l) return; var d = dishOf(l); if (d && (d.image || d.recipe) && !seen[d.slug]) { seen[d.slug] = 1; out.push(d); } });
    return out;
  }
  function dishStrip(m, compact) {
    var ds = mealDishes(m, compact); if (!ds.length) return '';
    if (compact) ds = ds.slice(0, 3);
    return '<div class="dstrip">' + ds.map(function (d) {
      return '<button class="dth" data-dish="' + esc(d.slug) + '">' + (d.image ? '<img loading="lazy" src="' + esc(G.media(d.image)) + '" alt="">' : '<i>🍽️</i>') + '<span>' + esc(d.name_ar) + '</span></button>';
    }).join('') + '</div>';
  }
  function dishSheet(slug) {
    var d = ((D && D.dishes) || []).find(function (x) { return x.slug === slug; }); if (!d) return;
    G.sheet((d.image ? '<img class="dbig" src="' + esc(G.media(d.image)) + '" alt="">' : '') + '<div class="h2" style="margin-top:8px">' + esc(d.name_ar) + '</div>' +
      (d.recipe ? '<b class="gold">طريقة التحضير</b><div style="white-space:pre-line;margin:4px 0 10px;line-height:1.75">' + esc(d.recipe) + '</div>' : '') +
      (d.video ? '<a class="btn gold block" href="' + esc(d.video) + '" target="_blank" rel="noopener">▶ فيديو طريقة التحضير</a>' : '') +
      '<p class="muted" style="font-size:12.5px;margin:10px 0 0">الصورة للتوضيح، والكمية حسب خطتك.</p>', function () {});
  }
  function lines(t) { var a = String(t || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean); return a.length ? '<ul>' + a.map(function (s) { return '<li>' + esc(s.replace(/^[-•]\s*/, '')) + '</li>'; }).join('') + '</ul>' : ''; }

  /* ---------- football mode (George 2026-12-19): only when the training plan has data.fb = {match:[weekdays], team:[weekdays], varies}.
     Per day in the check-in: fb = {md: true|false (this day is / is not a match, overrides the weekday), rd: {sl,so,fa,mo} 1-5 (5 = best),
     load: [{k: match|team|gym|field, min, rpe 1-10}]}. Day type from the nearest match: md, md1 (day before), post (day after), md2, team. ---------- */
  function FB() { return (D.training && D.training.data && D.training.data.fb) || null; }
  function fbOf(day) { var c = D.checkins[day]; return (c && c.fb) || {}; }
  function fbSet(day) { var c = (D.checkins[day] = D.checkins[day] || {}); return (c.fb = c.fb || {}); }
  function isMatch(day) {
    var o = fbOf(day), f = FB(); if (o.md === true) return true; if (o.md === false) return false;
    return !!(f && (f.match || []).indexOf(G.parseD(day).getDay()) >= 0);
  }
  function fbType(day) {
    if (isMatch(day)) return 'md';
    if (isMatch(G.addDays(day, 1))) return 'md1';
    if (isMatch(G.addDays(day, -1))) return 'post';
    if (isMatch(G.addDays(day, 2))) return 'md2';
    var f = FB(); if (f && (f.team || []).indexOf(G.parseD(day).getDay()) >= 0) return 'team';
    return '';
  }
  function nextMatch() { var t = G.today(); for (var k = 0; k < 15; k++) { var d = G.addDays(t, k); if (isMatch(d)) return d; } return null; }
  var FBT = { md: ['⚽', 'يوم مباراة'], md1: ['⏳', 'قبل المباراة بيوم'], post: ['🧊', 'بعد المباراة بيوم'], md2: ['📅', 'قبل المباراة بيومين'], team: ['👟', 'عندك تمرين فريق'], '': ['📋', 'يوم عادي'] };
  var FBTIP = {
    md: 'لا جيم اليوم. وجبة رئيسية قبل المباراة بـ 3 ساعات، وموزة أو تمرات قبلها بساعة، ومي منيح. بعد المباراة سجّل الدقايق وقديش كانت صعبة.',
    md1: 'يوم خفيف: إذا عندك جيم اليوم اعمل نص الجولات، بلا نط وبلا وصول للفشل، أو أجّله. زيد كارب ونام بكّير.',
    post: 'يوم استشفاء: مشي خفيف وإطالة، بلا جيم تقيل. بروتين بكل وجبة واشرب مي منيح.',
    md2: 'آخر يوم مناسب لجيم قوي أو حصة ملعب قبل المباراة.',
    team: 'إذا عندك جيم كمان اليوم، خليه بعيد عن تمرين الفريق 3 ساعات أو أكتر، أو بعده بيوم.',
    '': 'يوم مناسب للجيم أو لحصة الملعب.'
  };
  var RDQ = [['sl', 'النوم مبارح', ['سيء كتير', 'ممتاز']], ['so', 'الشد العضلي', ['مشدود كتير', 'ما في شد']], ['fa', 'الطاقة', ['تعبان كتير', 'فل']], ['mo', 'المزاج', ['سيء', 'ممتاز']]];
  var LDK = { match: 'مباراة', team: 'تمرين فريق', gym: 'جيم', field: 'ملعب / ركض' };
  function rdScore(rd) { if (!rd) return null; var n = 0, s = 0; RDQ.forEach(function (q) { if (rd[q[0]]) { n++; s += +rd[q[0]]; } }); return n === RDQ.length ? Math.round(s / (n * 5) * 100) : null; }
  function dayLoad(day) { return (fbOf(day).load || []).reduce(function (a, x) { return a + (N(x.min) * N(x.rpe)); }, 0); }
  function sumLoad(from, to) { var s = 0, d = from; for (var k = 0; k < 60 && d <= to; k++) { s += dayLoad(d); d = G.addDays(d, 1); } return s; }
  function fbDay(d) { var p = G.parseD(d), k = G.diffDays(G.today(), d); return k === 0 ? 'اليوم' : k === 1 ? 'بكرا' : G.WD[p.getDay()] + ' ' + p.getDate() + '/' + (p.getMonth() + 1); }
  function fbCard() {
    if (!FB()) return '';
    var t = G.today(), ty = fbType(t), o = fbOf(t), nm = nextMatch(), rd = o.rd || {}, sc = rdScore(rd), ld = o.load || [];
    var fbn = D.nutrition && D.nutrition.data && D.nutrition.data.fbn, ntip = fbn && (ty === 'md' ? fbn.md : ty === 'md1' ? fbn.md1 : ty === 'post' ? fbn.post : '');
    var gymToday = days().length && todayIdx() >= 0 && o.postpone == null && (D.checkins[t] || {}).postpone == null;
    var h = '<div class="card fbc"><div class="row" style="align-items:flex-start"><div><div class="muted" style="font-size:12.5px">⚽ وضع لاعب كرة القدم</div><b style="font-size:17px">' + FBT[ty][0] + ' ' + FBT[ty][1] + '</b></div>' +
      '<button class="btn sm" style="flex:0 0 auto" id="fb-md">' + (nm ? '📅 ' + (nm === t ? 'المباراة اليوم' : 'المباراة ' + fbDay(nm)) : '📅 حدّد مباراتك') + '</button></div>' +
      '<div class="muted" style="font-size:13.5px;margin-top:6px">' + FBTIP[ty] + '</div>' +
      ((ty === 'md' || ty === 'md1') && gymToday ? '<div class="warnc" style="margin-top:8px;padding:8px 10px;border-radius:10px;font-size:13px"><b>عندك جيم اليوم و' + (ty === 'md' ? 'مباراة' : 'المباراة بكرا') + '.</b> ' + (ty === 'md' ? 'لا تعمل الجيم، أجّله.' : 'خففه للنص أو أجّله لبعد المباراة.') + '</div>' : '') +
      (ntip ? '<div style="font-size:13px;margin-top:6px">🍽️ ' + esc(ntip) + '</div>' : '');
    /* readiness */
    h += '<div class="fbsec"><div class="row"><b>جاهزيتك اليوم</b>' + (sc != null ? '<span class="pill ' + (sc >= 75 ? 'g' : sc >= 50 ? 'y' : 'r') + '" style="flex:0 0 auto">' + sc + '%</span>' : '<span class="muted" style="font-size:12px">4 أسئلة سريعة</span>') + '</div>' +
      RDQ.map(function (q) {
        return '<div class="rdq"><span>' + q[1] + '</span><div class="rdv">' + [1, 2, 3, 4, 5].map(function (v) { return '<button class="' + (+rd[q[0]] === v ? 'on' : '') + '" data-rd="' + q[0] + '" data-v="' + v + '" aria-label="' + q[1] + ' ' + v + '">' + v + '</button>'; }).join('') + '</div></div>';
      }).join('') + '<div class="muted" style="font-size:11.5px;display:flex;justify-content:space-between"><span>1 = سيء</span><span>5 = ممتاز</span></div>' +
      (sc != null ? '<div style="font-size:13.5px;margin-top:6px">' + (sc >= 75 ? 'جاهز 💪 اشتغل عالخطة متل ما هي.' : sc >= 50 ? 'متوسط: اعمل الخطة، بس بلا ما توصل للفشل.' : 'جسمك تعبان اليوم: خفف للنص أو بدّل بمشي وإطالة، وإذا استمر خبّرني.') + '</div>' : '') + '</div>';
    /* load */
    var tl = dayLoad(t);
    h += '<div class="fbsec"><div class="row"><b>حِمل اليوم</b>' + (tl ? '<span class="pill" style="flex:0 0 auto">الحِمل ' + tl + '</span>' : '') + '</div>' +
      (ld.length ? ld.map(function (x, i) { return '<div class="ldr"><span>' + esc(LDK[x.k] || x.k) + ' · ' + N(x.min) + ' د · صعوبة ' + N(x.rpe) + '/10</span><button class="lnk" data-ldel="' + i + '" aria-label="حذف">✕</button></div>'; }).join('') :
        '<div class="muted" style="font-size:13px">بعد كل تمرين أو مباراة سجّل كم دقيقة وقديش كانت صعبة. هيك منعرف إذا الحِمل زايد عليك قبل ما تتصاوب.</div>') +
      '<button class="btn block" style="margin-top:8px" id="fb-ld">+ سجّل جلسة (مباراة، تمرين، جيم، ملعب)</button></div>';
    return h + '</div>';
  }
  function matchSheet() {
    var t = G.today(), f = FB() || {};
    var list = []; for (var k = 0; k < 14; k++) list.push(G.addDays(t, k));
    G.sheet('<div class="h2">إمتى مباراتك؟</div><p class="muted" style="font-size:13px;margin:0 0 10px">علّم أيام المباريات بالأسبوعين الجايين. التطبيق بيرتّبلك اليوم يلي قبلها وبعدها.' + ((f.match || []).length ? ' (يوم مبارياتك الثابت: ' + f.match.map(function (w) { return G.WD[w]; }).join(' و') + ')' : '') + '</p>' +
      '<div class="mdl">' + list.map(function (d) { return '<button class="chip' + (isMatch(d) ? ' on' : '') + '" data-mdd="' + d + '">' + fbDay(d) + '</button>'; }).join('') + '</div>' +
      '<button class="btn gold block" style="margin-top:12px" data-close>تمام</button>', function (b) {
      $$('[data-mdd]', b).forEach(function (x) {
        x.onclick = function () {
          var d = x.getAttribute('data-mdd'), on = !isMatch(d), o = fbSet(d), wd = (f.match || []).indexOf(G.parseD(d).getDay()) >= 0;
          if (on === wd) delete o.md; else o.md = on;
          x.classList.toggle('on', on); saveCheckin(d, true); render();
        };
      });
    });
  }
  function loadSheet() {
    var st = { k: '', min: 0, rpe: 0 }, t = G.today();
    var rpeL = ['', 'خفيف كتير', 'خفيف', 'سهل', 'متوسط', 'متوسط', 'صعب', 'صعب', 'صعب كتير', 'تقريباً أقصى شي', 'أقصى شي'];
    G.sheet('<div class="h2">سجّل جلسة</div>' +
      '<b>شو كانت؟</b><div class="chips" style="flex-wrap:wrap;margin:6px 0 12px">' + Object.keys(LDK).map(function (k) { return '<button class="chip" data-lk="' + k + '">' + LDK[k] + '</button>'; }).join('') + '</div>' +
      '<b>كم دقيقة؟</b><div class="chips" style="flex-wrap:wrap;margin:6px 0 6px">' + [30, 45, 60, 75, 90, 120].map(function (m) { return '<button class="chip" data-lm="' + m + '">' + m + '</button>'; }).join('') + '</div>' +
      '<input class="input" id="lmin" type="number" inputmode="numeric" placeholder="أو اكتب الدقايق" style="margin-bottom:12px">' +
      '<b>قديش كانت صعبة؟ (1-10)</b><div class="rdv" style="margin:6px 0 2px">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (v) { return '<button data-lr="' + v + '">' + v + '</button>'; }).join('') + '</div>' +
      '<div class="muted" id="lrl" style="font-size:12.5px;min-height:18px"></div>' +
      '<button class="btn gold block" style="margin-top:12px" id="lsv">حفظ</button>', function (b) {
      var pick = function (sel, attr, key, num_) { $$(sel, b).forEach(function (x) { x.onclick = function () { st[key] = num_ ? +x.getAttribute(attr) : x.getAttribute(attr); $$(sel, b).forEach(function (y) { y.classList.toggle('on', y === x); }); if (key === 'min') $('#lmin', b).value = ''; if (key === 'rpe') $('#lrl', b).textContent = rpeL[st.rpe]; }; }); };
      pick('[data-lk]', 'data-lk', 'k'); pick('[data-lm]', 'data-lm', 'min', 1); pick('[data-lr]', 'data-lr', 'rpe', 1);
      $('#lmin', b).oninput = function () { st.min = N(this.value); $$('[data-lm]', b).forEach(function (y) { y.classList.remove('on'); }); };
      $('#lsv', b).onclick = function () {
        if (!st.k) return G.toast('اختار شو كانت الجلسة'); if (!st.min) return G.toast('كم دقيقة؟'); if (!st.rpe) return G.toast('قديش كانت صعبة؟');
        var o = fbSet(t); o.load = o.load || []; o.load.push({ k: st.k, min: st.min, rpe: st.rpe });
        if (st.k === 'match') o.md = true;
        saveCheckin(t, true); G.closeSheet(); G.toast('انسجّلت ✓'); render();
      };
    });
  }
  function fbLoadCard() {
    if (!FB()) return '';
    var t = G.today(), wk = [], i;
    for (i = 3; i >= 0; i--) { var to = G.addDays(t, -7 * i); wk.push(sumLoad(G.addDays(to, -6), to)); }
    /* average only the past weeks since the player started logging, so the first weeks don't look like a spike */
    var acute = wk[3], f0 = wk.findIndex(function (x) { return x > 0; }), past = f0 >= 0 && f0 < 3 ? wk.slice(f0, 3) : [], any = f0 >= 0;
    var prev = past.length ? past.reduce(function (a, b) { return a + b; }, 0) / past.length : 0;
    var max = Math.max.apply(null, wk.concat([1]));
    var h = '<div class="card"><b>حِمل التمرين الأسبوعي ⚽</b>';
    if (!any) return h + '<div class="muted" style="font-size:13px;margin-top:4px">سجّل كل تمرين ومباراة من «اليوم» (الدقايق وقديش كانت صعبة)، وهون بيطلعلك حِملك كل أسبوع ومتى لازم تخفف.</div></div>';
    h += '<div class="ldw">' + wk.map(function (v, k) { return '<div><i style="height:' + Math.max(4, Math.round(v / max * 70)) + 'px;background:' + (k === 3 ? 'var(--gold)' : '#555') + '"></i><b>' + v + '</b><span>' + ['قبل 3 أسابيع', 'قبل أسبوعين', 'الأسبوع الماضي', 'هالأسبوع'][k] + '</span></div>'; }).join('') + '</div>';
    var r = prev > 0 ? acute / prev : null, msg;
    if (r == null || past.length < 2) msg = 'كمّل سجّل أسبوعين كمان لنقدر نقارن حِملك بالعادي.';
    else if (r > 1.5) msg = '<b style="color:var(--red,#ef4444)">الحِمل طالع كتير فجأة (' + Math.round(r * 100) + '% من العادي).</b> هاد أكبر سبب للإصابات: خفف الجيم هالأسبوع ونام منيح.';
    else if (r > 1.3) msg = '<b style="color:#f59e0b">الحِمل أعلى من العادي (' + Math.round(r * 100) + '%).</b> انتبه للاستشفاء ولا تزيد شي هالأسبوع.';
    else if (r < 0.7) msg = 'الحِمل أقل من العادي هالأسبوع. إذا مو مقصود، ارجع تدريجياً.';
    else msg = '<b class="green">حِملك متوازن ✓</b> (' + Math.round(r * 100) + '% من معدلك).';
    var rs = []; for (i = 6; i >= 0; i--) { var s = rdScore(fbOf(G.addDays(t, -i)).rd); if (s != null) rs.push(s); }
    return h + '<div style="font-size:13.5px;margin-top:8px">' + msg + '</div>' +
      (rs.length ? '<div class="muted" style="font-size:12.5px;margin-top:6px">متوسط جاهزيتك آخر 7 أيام: <b>' + Math.round(rs.reduce(function (a, b) { return a + b; }, 0) / rs.length) + '%</b></div>' : '') +
      '<div class="muted" style="font-size:11.5px;margin-top:4px">الحِمل = الدقايق × الصعوبة (1-10).</div></div>';
  }

  /* ---------- progress / daily check-in ---------- */
  var CHK = [
    ['train', 'تمرّنت اليوم؟', [['yes', 'نعم'], ['rest', 'يوم راحة'], ['no', 'لا']]],
    ['cardio', 'كارديو؟', [['yes', 'نعم'], ['no', 'لا']]],
    ['food', 'التزامك بالأكل', [['100', '100%'], ['75', '75%'], ['50', '50%'], ['25', 'أقل']]],
    ['sleep', 'النوم', [['8', '+8 س'], ['7', '7 س'], ['6', '6 س'], ['5', '-5 س']]],
    ['energy', 'طاقتك', [['high', 'عالية'], ['mid', 'متوسطة'], ['low', 'منخفضة']]]
  ];
  /* sliders for sleep / food / cardio minutes (George 2026-12-01: "more practical" than fixed chips) */
  var RG = {
    sleep: { t: 'النوم', min: 3, max: 12, step: 0.5, def: 7, u: function (v) { return v + ' ساعات'; },
      hint: function (v) { return v < 6 ? 'قليل، حاول تنام أبكر 😴' : v < 7 ? 'مقبول' : v <= 9 ? 'ممتاز 💪' : 'كتير شوي'; }, ends: ['3', '12'] },
    food: { t: 'التزامك بالأكل', min: 0, max: 100, step: 10, def: 100, u: function (v) { return v + '%'; },
      hint: function (v) { return v >= 100 ? 'التزام كامل 🔥' : v >= 80 ? 'ممتاز' : v >= 60 ? 'منيح' : v >= 40 ? 'نص نص' : 'يوم صعب، بكرا أحسن'; }, ends: ['0%', '100%'] },
    cardio_min: { t: 'مدة الكارديو', min: 5, max: 120, step: 5, def: 20, u: function (v) { return v + ' دقيقة'; }, hint: function () { return ''; }, ends: ['5', '120'], quick: [10, 15, 20, 30, 45, 60] }
  };
  function rgBox(k, c) {
    var r = RG[k], has = c[k] != null && c[k] !== '', v = has ? Math.min(r.max, Math.max(r.min, parseFloat(c[k]) || r.min)) : r.def, p = Math.round((v - r.min) / (r.max - r.min) * 100);
    return '<div class="rgb" style="margin-bottom:12px;padding:10px;border:1px solid #2a2a2a;border-radius:12px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><b>' + r.t + '</b>' +
      '<span id="rv-' + k + '" style="font-weight:900;color:var(--gold)">' + (has ? r.u(v) + ' <small class="muted" style="font-weight:400">' + r.hint(v) + '</small>' : '<small class="muted" style="font-weight:400">اسحب وحدد</small>') + '</span></div>' +
      (r.quick ? '<div class="chips" style="margin:8px 0 0;flex-wrap:wrap">' + r.quick.map(function (q) { return '<button class="chip' + (has && v === q ? ' on' : '') + '" data-rq="' + k + '" data-v="' + q + '">' + q + ' د</button>'; }).join('') + '</div>' : '') +
      '<input type="range" class="wsl" data-rg="' + k + '" min="' + r.min + '" max="' + r.max + '" step="' + r.step + '" value="' + v + '" aria-label="' + r.t + '" style="--p:' + (has ? p : 0) + '%">' +
      '<div class="muted" style="display:flex;justify-content:space-between;font-size:12px;direction:ltr;margin-top:2px"><span>' + r.ends[0] + '</span><span>' + r.ends[1] + '</span></div></div>';
  }
  function setRg(k, v, el) {
    var r = RG[k], c = ckC(); v = Math.min(r.max, Math.max(r.min, v)); c[k] = String(v);
    var lab = $('#rv-' + k); if (lab) lab.innerHTML = r.u(v) + ' <small class="muted" style="font-weight:400">' + r.hint(v) + '</small>';
    var sl = el || $('[data-rg="' + k + '"]'); if (sl) { if (+sl.value !== v) sl.value = v; sl.style.setProperty('--p', Math.round((v - r.min) / (r.max - r.min) * 100) + '%'); }
    $$('[data-rq="' + k + '"]').forEach(function (x) { x.classList.toggle('on', +x.getAttribute('data-v') === v); });
    autoSave();
  }
  function progView() {
    var t = ckD(), td = G.today(), c = D.checkins[t] || {}, past = t !== td;
    var h = '<div class="dayhead"><div class="en">DAILY CHECK-IN</div><div class="h1">' + (past ? 'تشيك ' + G.WD[G.parseD(t).getDay()] : 'تشيك اليوم') + '</div><div class="muted" style="font-size:13px">' + G.WD[G.parseD(t).getDay()] + ' ' + t + ' · 🔥 ' + streak() + ' يوم متتالي</div></div>' +
      '<div class="chips" style="margin:0 0 10px;flex-wrap:wrap">' + [0, 1, 2, 3].map(function (k) {
        var d = G.addDays(td, -k), lb = k === 0 ? 'اليوم' : k === 1 ? 'مبارح' : G.WD[G.parseD(d).getDay()];
        return '<button class="chip' + (d === t ? ' on' : '') + '" data-ckday="' + d + '">' + lb + (k && !logged(d) ? ' <span style="color:var(--red)">•</span>' : '') + '</button>';
      }).join('') + '</div>' +
      (past ? '<div class="card" style="border-color:var(--gold);padding:10px 12px;font-size:13.5px;margin-bottom:10px">عم تسجّل ل<b>' + (t === G.addDays(td, -1) ? 'مبارح' : G.WD[G.parseD(t).getDay()]) + '</b> (' + t + '). كل شي بينحفظ لهاليوم. <button class="btn sm ghost" data-ckday="' + td + '" style="margin-top:6px">رجوع لليوم</button></div>' : '') +
      '<div class="card">';
    CHK.forEach(function (q) {
      if (RG[q[0]]) { h += rgBox(q[0], c); return; }
      h += '<div style="margin-bottom:10px"><div style="font-weight:700;margin-bottom:6px">' + (past && q[0] === 'train' ? 'تمرّنت هاليوم؟' : q[1]) + '</div><div class="chips" style="margin:0;flex-wrap:wrap">' +
        q[2].map(function (o) { return '<button class="chip' + (String(c[q[0]]) === o[0] ? ' on' : '') + '" data-ck="' + q[0] + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
      if (q[0] === 'cardio') h += '<div id="cmbox"' + (c.cardio === 'yes' ? '' : ' hidden') + '>' + rgBox('cardio_min', c) + '</div>';
    });
    h += waterSlider(c);
    /* daily weight/waist removed from the progress tab (George 2026-11-30); weight stays in the weekly check-in */
    h += '<label class="field"><span>ملاحظة للكوتش</span><textarea class="input" id="ck-note" rows="2">' + esc(c.note || '') + '</textarea></label>' +
      '<button class="btn gold block" id="ck-save">حفظ</button><div class="muted" style="font-size:12px;text-align:center;margin-top:6px">كل شي بينحفظ لحالو، الزر للتأكيد بس.</div></div>';
    h += fbLoadCard();
    h += habitsCard();
    h += weekCard(new Date().getDay() === 0);
    var dots = '';
    for (var i = 13; i >= 0; i--) { var d = G.addDays(t, -i), x = D.checkins[d]; dots += '<i title="' + d + '" style="width:18px;height:18px;border-radius:5px;display:block;background:' + (x && logged(d) ? score(x) >= 75 ? 'var(--green)' : score(x) >= 50 ? 'var(--gold)' : 'var(--red)' : '#222') + '"></i>'; }
    h += '<div class="card"><b>آخر 14 يوم</b><div style="display:flex;gap:4px;direction:ltr;justify-content:space-between;margin-top:8px">' + dots + '</div></div>';
    h += weightCard();
    h += liftsCard();
    h += '<div class="card"><b>صور التقدم</b><div id="photos"></div></div>';
    return h;
  }
  /* weekly average weight: daily weight jumps with water/salt, the 7-day average shows the real trend */
  function weightCard() {
    var t = G.today(), weeks = [];
    for (var k = 7; k >= 0; k--) { var to = G.addDays(t, -7 * k), a = avgW(G.addDays(to, -6), to); if (a) weeks.push([to, Math.round(a * 10) / 10]); }
    var last = null; Object.keys(D.checkins).sort().forEach(function (d) { var w = parseFloat(D.checkins[d].weight); if (w) last = [d, w]; });
    if (!last) return '<div class="card"><b>وزنك</b><div class="muted" style="font-size:13px;margin-top:4px">سجّل وزنك الصبح على الريق 2 إلى 3 مرات بالأسبوع، وهون بيطلعلك المتوسط الأسبوعي.</div></div>';
    var cur = weeks.length ? weeks[weeks.length - 1] : null, prev = weeks.length > 1 ? weeks[weeks.length - 2] : null, first = weeks[0];
    var h = '<div class="card"><b>وزنك</b> <span class="muted">آخر وزن ' + last[1] + ' كغ</span>';
    if (cur && cur[0] === t) h += '<div class="wavg"><div><b>' + cur[1] + '</b><span>متوسط هالأسبوع</span></div>' + (prev ? '<div><b class="' + (cur[1] - prev[1] <= 0 ? 'green' : 'gold') + '">' + fmtDiff(cur[1] - prev[1]) + '</b><span>عن الأسبوع الماضي</span></div>' : '') +
      (weeks.length > 2 ? '<div><b>' + fmtDiff(cur[1] - first[1]) + '</b><span>من ' + weeks.length + ' أسابيع</span></div>' : '') + '</div>';
    if (weeks.length > 1) h += spark(weeks) + '<div class="muted" style="font-size:12px">كل نقطة = متوسط أسبوع. الوزن اليومي بيطلع وبينزل بسبب المي والملح، المتوسط هو يلي بيهم.</div>';
    return h + '</div>';
  }
  function waterTarget() { var w = D.nutrition && D.nutrition.data && D.nutrition.data.water, m = String(w || '').match(/\d+(?:[.,]\d+)?/); var v = m ? parseFloat(m[0].replace(',', '.')) : 0; return v > 0 && v <= 8 ? v : 3; }
  function fmtL(v) { return String(Math.round(v * 100) / 100); }
  function waterInner(c) {
    var tg = waterTarget(), w = parseFloat(c.water) || 0, pct = Math.min(100, Math.round(w / tg * 100)), cups = Math.round(tg / .25), done = Math.round(w / .25), g = '';
    for (var i = 0; i < cups; i++) g += '<i style="flex:1;height:14px;border-radius:4px;background:' + (i < done ? 'var(--gold)' : '#262626') + '"></i>';
    return '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px"><b>المي</b><span><b class="gold" style="font-size:20px">' + fmtL(w) + '</b> <span class="muted">من ' + fmtL(tg) + ' لتر' + (w >= tg ? ' ✓' : '') + '</span></span></div>' +
      '<div style="display:flex;gap:3px;direction:ltr;margin-bottom:8px">' + g + '</div>' +
      '<div class="muted" style="font-size:12.5px;margin-bottom:8px">' + (w >= tg ? 'وصلت لهدفك اليوم 💧' : 'باقي ' + fmtL(Math.max(0, tg - w)) + ' لتر (' + Math.ceil((tg - w) / .25 - 1e-9) + ' كاسة)') + ' · ' + pct + '%</div>';
  }
  function waterBox(c) {
    return '<div style="margin-bottom:12px;padding:10px;border:1px solid #2a2a2a;border-radius:12px"><div id="wbox">' + waterInner(c) + '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr 44px;gap:6px">' +
      [['0.25', '+ كاسة', '250 مل'], ['0.5', '+ قنينة', '500 مل'], ['1', '+ لتر', '1000 مل']].map(function (x) { return '<button class="btn sm gold" data-wa="' + x[0] + '" style="flex-direction:column;gap:0;padding:7px 4px;min-width:0;white-space:normal;line-height:1.25"><span>' + x[1] + '</span><small style="font-weight:400;font-size:11px">' + x[2] + '</small></button>'; }).join('') +
      '<button class="btn sm" data-wa="-0.25" style="padding:0;font-size:20px" aria-label="ناقص كاسة">−</button></div></div>';
  }
  /* progress tab: one slider in 250 ml steps instead of the add buttons */
  function waterSlider(c) {
    var tg = waterTarget(), w = parseFloat(c.water) || 0, mx = Math.max(Math.ceil((tg + 1.5) * 4) / 4, w);
    return '<div style="margin-bottom:12px;padding:10px;border:1px solid #2a2a2a;border-radius:12px"><div id="wbox">' + waterInner(c) + '</div>' +
      '<input type="range" class="wsl" id="wsl" min="0" max="' + mx + '" step="0.25" value="' + w + '" aria-label="كمية المي باللتر" style="--p:' + Math.round(w / mx * 100) + '%">' +
      '<div class="row muted" style="font-size:12px;direction:ltr;margin-top:2px"><span>0</span><span>' + fmtL(tg) + ' L 🎯</span><span>' + fmtL(mx) + ' L</span></div></div>';
  }
  function setWater(v) {
    var c = ckC(); c.water = fmtL(Math.max(0, Math.min(10, v)));
    var b = $('#wbox'); if (b) b.innerHTML = waterInner(c);
    autoSave();
  }
  var wTimer;
  function autoSave() { var t = tab === 'prog' ? ckD() : G.today(); saveCache(); clearTimeout(wTimer); wTimer = setTimeout(function () { wTimer = null; saveCheckin(t, true); }, 1200); }
  function addWater(d) {
    var c = ckC();
    c.water = fmtL(Math.max(0, Math.min(10, (parseFloat(c.water) || 0) + d)));
    var b = $('#wbox'); if (b) b.innerHTML = waterInner(c);
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
    autoSave();
  }
  function fmtDiff(v) { v = Math.round(v * 10) / 10; return (v > 0 ? '+' : '') + v + ' كغ'; }
  function score(c) {
    var s = 0, n = 0;
    if (c.train) { n++; s += c.train === 'no' ? 0 : 1; }
    if (c.food) { n++; s += (+c.food) / 100; }
    if (c.sleep) { n++; s += +c.sleep >= 7 ? 1 : +c.sleep >= 6 ? .5 : 0; }
    if (c.water) { n++; s += Math.min(1, (parseFloat(c.water) || 0) / waterTarget()); }
    return n ? Math.round(s / n * 100) : 0;
  }
  function spark(ws) {
    if (ws.length < 2) return '';
    var W = 300, H = 90, min = Math.min.apply(null, ws.map(function (x) { return x[1]; })), max = Math.max.apply(null, ws.map(function (x) { return x[1]; }));
    if (max === min) { max += 1; min -= 1; }
    var pts = ws.map(function (x, i) { return [10 + i * (W - 20) / (ws.length - 1), 10 + (max - x[1]) * (H - 20) / (max - min)]; });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:90px;margin-top:8px;direction:ltr"><polyline fill="none" stroke="#ffb800" stroke-width="2.5" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>' +
      pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="#ffb800"/>'; }).join('') + '</svg>';
  }
  function saveCheckin(day, quiet) {
    if (D.checkins[day]) try { kcalSnap(D.checkins[day]); } catch (e) {}
    var row = { client_id: S.a.uid, day: day, data: D.checkins[day] || {}, updated_at: new Date().toISOString() };
    saveCache();
    return S.upsert('coach_checkins', row, 'client_id,day').then(function () { if (!quiet) G.toast('انحفظ ✓'); })
      .catch(function () { if (!quiet) G.toast('ما انحفظ، تأكد من الإنترنت'); });
  }

  /* ---------- account ---------- */
  var PKG = { m1: 'شهري', m3: '3 أشهر', m6: '6 أشهر', apex: 'برايفت APEX (6 أسابيع)', apex_duo: 'برايفت APEX ثنائي' };
  function notifRow() {
    if (NATIVE) {
      var on = nativeOn();
      return '<div class="row" style="margin-top:8px"><span>الإشعارات (تطبيق الأندرويد): تذكير التمرين، التقرير، صور التقدم وكل رسائل الكوتش</span><button class="btn sm' + (on ? ' gold' : '') + '" id="ntf-n" style="flex:0 0 auto">' + (on ? 'مفعّل' : 'فعّل') + '</button></div>' +
        (on ? '<button class="btn sm ghost" id="ntf-t" style="margin-top:8px">ابعت إشعار تجربة</button>' : '');
    }
    if (!('Notification' in window)) return '<div class="muted" style="font-size:13px;margin-top:8px">هالمتصفح ما بيدعم الإشعارات. على الآيفون: افتح الرابط من Safari وضيفو عالشاشة الرئيسية.</div>';
    return '<div class="row" style="margin-top:8px"><span>الإشعارات: خلص الراحة + تذكير التمرين والتقرير</span><button class="btn sm' + (Notification.permission === 'granted' ? ' gold' : '') + '" id="ntf" style="flex:0 0 auto">' + (Notification.permission === 'granted' ? 'مفعّل' : Notification.permission === 'denied' ? 'ممنوع' : 'فعّل') + '</button></div>';
  }
  /* George 2027-01-01: optional meal reminders, a push 10 min before each meal time of the nutrition plan
     (table coach_meal_reminders, sent by edge function coach-meal-push every 5 min). Only for clients who turn it on. */
  function mealRow() {
    var ms = (D.nutrition && D.nutrition.data && D.nutrition.data.meals) || [];
    if (!ms.some(function (m) { return /\d/.test(m.time || ''); })) return '';
    var on = !!D.mealRem;
    return '<div class="row" style="margin-top:8px"><span>🍽️ ذكّرني قبل كل وجبة بـ10 دقايق</span><button class="btn sm' + (on ? ' gold' : '') + '" id="mrem" style="flex:0 0 auto">' + (on ? 'مفعّل' : 'فعّل') + '</button></div>';
  }
  function mealRemSet(on) {
    return S.upsert('coach_meal_reminders', { client_id: S.a.uid, enabled: on, updated_at: new Date().toISOString() }, 'client_id').then(function () {
      D.mealRem = on; saveCache(); render(); G.toast(on ? 'تمام، رح يوصلك تذكير قبل كل وجبة بـ10 دقايق ✓' : 'وقّفنا تذكير الوجبات');
    }).catch(function () { G.toast('ما انحفظ، تأكد من الإنترنت'); });
  }
  /* George 2026-12-29: notification history. Every push the client was sent (or would have been sent with no device)
     is logged in coach_push_sent; the bell lists them, with a red count until opened (seen time kept per device). */
  function nfDedup(rows) {
    var seen = {}, out = [];
    rows.forEach(function (r) { var k = r.title + '|' + r.body + '|' + String(r.created_at).slice(0, 15); if (!seen[k]) { seen[k] = 1; out.push(r); } });
    return out;
  }
  function nfKey() { return 'gmc_nseen_' + (S.a && S.a.uid); }
  function nfSeen() { try { return localStorage.getItem(nfKey()) || ''; } catch (e) { return ''; } }
  function nfUnread() { var t = nfSeen(); return (D.notifs || []).filter(function (n) { return n.created_at > t; }).length; }
  var BELL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
  function bellBtn() {
    if (AS) return '';
    var u = nfUnread();
    return '<button class="bell" id="bell" aria-label="الإشعارات' + (u ? '، في ' + u + ' جديد' : '') + '">' + BELL + (u ? '<i>' + (u > 9 ? '9+' : u) + '</i>' : '') + '</button>';
  }
  function nfWhen(iso) {
    var d = new Date(iso), day = G.today(), k = d.toLocaleDateString('en-CA'), h = d.getHours(), m = d.getMinutes();
    var tm = (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' ص' : ' م');
    var lbl = k === day ? 'اليوم' : k === G.addDays(day, -1) ? 'مبارح' : G.WD[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
    return lbl + '، ' + tm;
  }
  function notifSheet() {
    var L = D.notifs || [], t = nfSeen();
    var h = '<div class="h2">الإشعارات</div><p class="muted" style="font-size:12.5px;margin:-4px 0 10px">كل اللي بعتلك ياه الكوتش آخر 30 يوم، حتى لو ما انتبهت عليه.</p>';
    h += L.length ? '<div class="nfl">' + L.map(function (n) {
      return '<div class="nfi' + (n.created_at > t ? ' new' : '') + '"><div class="nft"><b>' + esc(n.title || '') + '</b><span>' + nfWhen(n.created_at) + '</span></div>' + (n.body ? '<div class="nfb">' + esc(n.body).replace(/\n/g, '<br>') + '</div>' : '') + '</div>';
    }).join('') + '</div>' : '<p class="empty">ما في إشعارات آخر 30 يوم.</p>';
    if (L.length) try { localStorage.setItem(nfKey(), L[0].created_at); } catch (e) {}
    render();
    G.sheet(h, function () {});
  }
  function meView() {
    var m = D.me, d = daysLeft();
    return '<div class="card"><div class="h2">' + esc(m.name) + '</div><div class="muted" dir="ltr" style="text-align:right">@' + esc(m.username) + '</div>' +
      '<div style="margin-top:10px;display:grid;gap:6px">' + (m.package ? '<div>الباقة: <b>' + esc(PKG[m.package] || m.package) + '</b></div>' : '') +
      (m.start_date ? '<div>البداية: <b>' + esc(m.start_date) + '</b></div>' : '') + (m.end_date ? '<div>الانتهاء: <b>' + esc(m.end_date) + '</b>' + (d !== null && d >= 0 ? ' <span class="muted">(باقي ' + d + ' يوم)</span>' : '') + '</div>' : '') + '</div>' +
      (d !== null && d >= 0 && d <= 5 ? '<a class="btn gold block" style="margin-top:10px" target="_blank" rel="noopener" href="' + waLink('مرحبا كوتش جورج، بدي جدّد اشتراكي (' + m.name + ')') + '">جدّد اشتراكك قبل ما يخلص</a>' : '') + '</div>' +
      '<a class="btn gold block" style="margin-bottom:10px" target="_blank" rel="noopener" href="' + waLink('مرحبا كوتش جورج، أنا ' + m.name) + '">راسل الكوتش على واتساب</a>' +
      '<div class="card"><div class="h2" style="font-size:16px">الصوت والإشعارات</div>' +
      (AS ? '' : '<div class="row" style="margin-bottom:8px"><span>الإشعارات السابقة' + (nfUnread() ? ' <span class="nfdot">' + nfUnread() + ' جديد</span>' : '') + '</span><button class="btn sm" id="nfall" style="flex:0 0 auto">افتح</button></div>') +
      '<div class="row"><span>صوت لما تخلص الراحة</span><button class="btn sm' + (soundOn() ? ' gold' : '') + '" id="snd" style="flex:0 0 auto">' + (soundOn() ? 'شغّال' : 'مطفى') + '</button></div>' + notifRow() + mealRow() + '</div>' +
      '<button class="btn block" style="margin-bottom:10px" id="pw">تغيير كلمة المرور</button>' +
      '<button class="btn block" style="margin-bottom:10px" id="rf">تحديث الخطة</button>' +
      '<button class="btn block danger" id="lo">تسجيل خروج</button>' +
      '';
  }
  function nativeLoginSheet() {
    G.sheet('<div class="h2">تفعيل الإشعارات</div><p class="muted" style="font-size:13px;margin:0 0 10px">اكتب كلمة المرور مرة وحدة، والتطبيق بيصير يجيب الإشعارات لحالو حتى لو مسكّر.</p>' +
      '<input class="input" id="nl-p" type="password" dir="ltr" autocomplete="current-password" placeholder="كلمة المرور"><button class="btn gold block" style="margin-top:10px" id="nl-b">فعّل</button>', function (b) {
      $('#nl-b', b).onclick = function () {
        var p = $('#nl-p', b).value; if (!p) return;
        S.login(S.a.user || D.me.username, p).then(function () { nativeLogin(S.a.user || D.me.username, p); G.closeSheet(); G.toast('تفعّلت الإشعارات ✓'); setTimeout(render, 1500); })
          .catch(function (e) { G.toast(G.errText(e)); });
      };
    });
  }

  /* ---------- events ---------- */
  function bind() {
    $$('#bell,#nfall').forEach(function (b) { b.onclick = notifSheet; });
    var sd = $('#sess-done'); if (sd) sd.onclick = sessDone;
    var su = $('#sess-undo'); if (su) su.onclick = sessUndo;
    $$('[data-cxdone]').forEach(function (b) { b.onclick = function () {
      var c = todayC(), f = D.me.gender === 'female';
      if (c.cardio === 'yes') { delete c.cardio; if (c.cxAuto) { delete c.cardio_min; delete c.cxAuto; } }
      else { c.cardio = 'yes'; var m = +b.getAttribute('data-cxdone'); if (!c.cardio_min && m) { c.cardio_min = m; c.cxAuto = true; } G.toast('🔥 برافو! انحفظ إنك ' + (f ? 'عملتي' : 'عملت') + ' الكارديو'); }
      saveCheckin(G.today(), true); render(); var cc = $('.cxc'); if (cc) cc.scrollIntoView({ block: 'center' });
    }; });
    $$('[data-cxalt]').forEach(function (b) { b.onclick = function () { var v = b.getAttribute('data-cxalt'); if (v === '') delete cxAlt[dayIdx]; else cxAlt[dayIdx] = +v; render(); var c = $('.cxc'); if (c) c.scrollIntoView({ block: 'center' }); }; });
    $$('[data-dish]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); dishSheet(b.getAttribute('data-dish')); }; });
    $$('[data-pv]').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-pv') === 'nutrition' ? 'food' : 'train'); }; });
    var pvx = $('#pv-x'); if (pvx) pvx.onclick = function () { planSeen('training'); planSeen('nutrition'); render(); };
    $$('[data-go]').forEach(function (b) { b.onclick = function () { if (b.hasAttribute('data-di')) { dayIdx = +b.getAttribute('data-di'); } go(b.getAttribute('data-go')); }; });
    $$('[data-day]').forEach(function (b) { b.onclick = function () { dayIdx = +b.getAttribute('data-day'); render(); }; });
    $$('[data-log]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-log'); openLog[id] = !openLog[id]; render(); var c = $('.ex[data-ex="' + id + '"]'); if (c && openLog[id]) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }; });
    $$('[data-sets]').forEach(function (box) { bindSets(box); });
    $$('[data-addset]').forEach(function (b) { b.onclick = function () {
      var box = $('[data-sets="' + b.getAttribute('data-addset') + '"]'), k = $$('.gs', box).length, last = box.lastElementChild, ph = {};
      if (last) $$('input', last).forEach(function (i) { ph[i.hasAttribute('data-w') ? 'w' : i.hasAttribute('data-r') ? 'r' : 't'] = i.value || i.placeholder; });
      var num = function (x) { return /\d/.test(x || '') ? x : ''; };
      box.insertAdjacentHTML('beforeend', setRow(k, {}, { w: num(ph.w), r: num(ph.r), t: num(ph.t) }, box.getAttribute('data-timed') === '1' ? true : box.getAttribute('data-timed') === 'bw' ? 'bw' : false));
      bindSets(box); var ni = $('.gs:last-child input', box); if (ni) ni.focus();
    }; });
    $$('button[data-rest]').forEach(function (b) { b.onclick = function () { startTimer(+b.getAttribute('data-rest')); }; });
    $$('[data-swap]').forEach(function (b) { b.onclick = function () { swapSheet(b.getAttribute('data-swap')); }; });
    $$('[data-meal]').forEach(function (b) {
      b.onclick = function () {
        var t = G.today(), c = todayC(), i = b.getAttribute('data-meal'); c.meals = c.meals || {};
        c.meals[i] = !c.meals[i]; if (!c.meals[i]) c.offplan = offList(c).filter(function (o) { return String(o.for) !== String(i); });
        recalcFood(c); saveCheckin(t, true); render();
      };
    });
    $$('[data-msub]').forEach(function (b) { b.onclick = function () { offplanSheet(+b.getAttribute('data-msub')); }; });
    $$('[data-mundo]').forEach(function (b) {
      b.onclick = function () { var c = todayC(), i = b.getAttribute('data-mundo'); if (c.meals) delete c.meals[i]; c.offplan = offList(c).filter(function (o) { return String(o.for) !== String(i); }); recalcFood(c); saveCheckin(G.today(), true); render(); };
    });
    $$('[data-hb]').forEach(function (b) {
      b.onclick = function () { var c = ckC(), i = b.getAttribute('data-hb'); c.habits = c.habits || {}; if (c.habits[i] === true) delete c.habits[i]; else c.habits[i] = true; saveCheckin(ckD(), true); render(); };
    });
    $$('[data-htip]').forEach(function (b) { b.onclick = function () { habitTip(+b.getAttribute('data-htip')); }; });
    $$('[data-supp]').forEach(function (b) {
      b.onclick = function () { var c = todayC(), i = b.getAttribute('data-supp'); c.supps = c.supps || {}; if (c.supps[i]) delete c.supps[i]; else c.supps[i] = true; saveCheckin(G.today(), true); render(); };
    });
    var fmd = $('#fb-md'); if (fmd) fmd.onclick = matchSheet;
    var fld = $('#fb-ld'); if (fld) fld.onclick = loadSheet;
    $$('[data-rd]').forEach(function (b) { b.onclick = function () { var o = fbSet(G.today()); o.rd = o.rd || {}; o.rd[b.getAttribute('data-rd')] = +b.getAttribute('data-v'); saveCheckin(G.today(), true); render(); }; });
    $$('[data-ldel]').forEach(function (b) { b.onclick = function () { var o = fbSet(G.today()); (o.load || []).splice(+b.getAttribute('data-ldel'), 1); saveCheckin(G.today(), true); render(); }; });
    var opa = $('#op-add'); if (opa) opa.onclick = offplanSheet;
    $$('[data-opdel]').forEach(function (b) { b.onclick = function () { var c = todayC(), di = +b.getAttribute('data-opdel'), o = offList(c)[di]; if (o && o.for != null && o.for !== '' && c.meals && c.meals[o.for] === 'rep') delete c.meals[o.for]; c.offplan = offList(c).filter(function (_, i) { return i !== di; }); recalcFood(c); saveCheckin(G.today(), true); render(); }; });
    var wk = $('#wk-open'); if (wk) wk.onclick = weeklySheet;
    $$('[data-hist]').forEach(function (b) { b.onclick = function () { histSheet(+b.getAttribute('data-hist')); }; });
    $$('[data-x3d]').forEach(function (b) { b.onclick = function () { GM_3D.open({ m3d: b.getAttribute('data-x3d'), name_ar: b.getAttribute('data-nm') }, D.me.gender, b.getAttribute('data-vid')); }; });
    var ppd = $('#pp-do'); if (ppd) ppd.onclick = function () { postponeSheet(+ppd.getAttribute('data-pi')); };
    var ppu = $('#pp-undo'); if (ppu) ppu.onclick = function () { var c = todayC(); delete c.postpone; saveCheckin(G.today(), true); render(); };
    var ppo = $('#pp-orig'); if (ppo) ppo.onclick = function () { var c = todayC(); if (c.useOrig) delete c.useOrig; else c.useOrig = true; dayIdx = null; saveCheckin(G.today(), true); render(); };
    $$('[data-wa]').forEach(function (b) { b.onclick = function () { addWater(parseFloat(b.getAttribute('data-wa'))); }; });
    var wsl = $('#wsl'); if (wsl) { var last = wsl.value; wsl.oninput = function () { wsl.style.setProperty('--p', Math.round(wsl.value / wsl.max * 100) + '%'); if (wsl.value !== last && navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} last = wsl.value; setWater(parseFloat(wsl.value)); }; }
    $$('[data-rg]').forEach(function (sl) { var k = sl.getAttribute('data-rg'), last = sl.value; sl.oninput = function () { if (sl.value !== last && navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} last = sl.value; setRg(k, parseFloat(sl.value), sl); }; });
    $$('[data-rq]').forEach(function (b) { b.onclick = function () { setRg(b.getAttribute('data-rq'), +b.getAttribute('data-v')); }; });
    $$('[data-ck="cardio"]').forEach(function (b) { b.addEventListener('click', function () { var m = $('#cmbox'); if (m) m.hidden = b.getAttribute('data-v') !== 'yes'; }); });
    $$('[data-ckday]').forEach(function (b) { b.onclick = function () { if (wTimer) { clearTimeout(wTimer); wTimer = null; saveCheckin(ckD(), true); } ckDay = b.getAttribute('data-ckday'); render(); window.scrollTo(0, 0); }; });
    $$('[data-ck]').forEach(function (b) { b.onclick = function () { var c = ckC(); c[b.getAttribute('data-ck')] = b.getAttribute('data-v'); $$('[data-ck="' + b.getAttribute('data-ck') + '"]').forEach(function (x) { x.classList.toggle('on', x === b); }); autoSave(); }; });
    [['ck-note', 'note']].forEach(function (f) { var el = $('#' + f[0]); if (el) el.oninput = function () { var c = ckC(); c[f[1]] = el.value.trim(); autoSave(); }; });
    var phEl = $('#photos'); if (phEl) G.photosUI(S, S.a.uid, phEl);
    var sv = $('#ck-save'); if (sv) sv.onclick = function () { var t = ckD(), c = ckC(); c.note = $('#ck-note').value.trim(); saveCheckin(t).then(render); };
    var lo = $('#lo'); if (lo) lo.onclick = logout;
    var snd = $('#snd'); if (snd) snd.onclick = function () {
      try { localStorage.setItem('gmc_sound', soundOn() ? '0' : '1'); } catch (e) {}
      if (soundOn() && audio()) { cancelBeeps(); tone(actx.currentTime + 0.05, 988, 0.28, 0.6); }
      render();
    };
    var ntf = $('#ntf'); if (ntf) ntf.onclick = function () {
      if (Notification.permission === 'denied') return G.toast('الإشعارات ممنوعة من إعدادات المتصفح، فعّلها من هناك');
      Notification.requestPermission().then(function (p) { G.toast(p === 'granted' ? 'تفعّلت الإشعارات ✓' : 'ما تفعّلت'); render(); if (p === 'granted') pushSub(true); });
    };
    var mr = $('#mrem'); if (mr) mr.onclick = function () {
      if (D.mealRem) return mealRemSet(false);
      if (NATIVE) { if (!nativeOn()) { G.toast('فعّل الإشعارات أول'); return nativeLoginSheet(); } return mealRemSet(true); }
      if (!('Notification' in window)) return G.toast('هالمتصفح ما بيدعم الإشعارات. على الآيفون: افتح الرابط من Safari وضيفو عالشاشة الرئيسية.');
      if (Notification.permission === 'denied') return G.toast('الإشعارات ممنوعة من إعدادات المتصفح، فعّلها من هناك');
      Notification.requestPermission().then(function (p) {
        if (p !== 'granted') return G.toast('لازم تسمح بالإشعارات ليوصلك التذكير');
        mealRemSet(true); pushSub(false);
      });
    };
    var nn = $('#ntf-n'); if (nn) nn.onclick = function () { if (NATIVE.requestPermission) try { NATIVE.requestPermission(); } catch (e) {} if (!nativeOn()) nativeLoginSheet(); else G.toast('مفعّلة ✓'); };
    var nt = $('#ntf-t'); if (nt) nt.onclick = function () { try { NATIVE.notify('إشعار تجربة ✅', 'الإشعارات شغالة على جهازك.'); } catch (e) {} };
    var rf = $('#rf'); if (rf) rf.onclick = function () { refresh().then(function () { G.toast('تم التحديث'); }); };
    var pw = $('#pw'); if (pw) pw.onclick = function () {
      G.sheet('<div class="h2">كلمة مرور جديدة</div><input class="input" id="np" type="password" dir="ltr" autocomplete="new-password" placeholder="6 أحرف أو أكثر"><button class="btn gold block" style="margin-top:10px" id="npb">حفظ</button>', function (b) {
        $('#npb', b).onclick = function () {
          var v = $('#np', b).value; if (v.length < 6) return G.toast('6 أحرف أو أكثر');
          S.api('/auth/v1/user', { method: 'PUT', body: { password: v } }).then(function () { nativeLogin(S.a.user || D.me.username, v); G.closeSheet(); G.toast('تغيّرت كلمة المرور ✓'); }).catch(function (e) { G.toast(G.errText(e)); });
        };
      });
    };
  }

  document.addEventListener('visibilitychange', function () { if (document.hidden) { flushSets(); return; } if (S.a && D && !wTimer && !Object.keys(setT).length) refresh(); });
  window.addEventListener('pagehide', flushSets);
  window.GMB = { render: function () { render(); } };   // native side can ask for a redraw
  /* 2026-12-19 (George, iPhone): after typing (keyboard closes) iOS sometimes leaves the fixed tab bar floating in the
     middle of the screen. Nudge the page once the keyboard closes so Safari re-anchors fixed elements to the bottom. */
  (function () {
    var fix = function () { setTimeout(function () { window.scrollTo(window.scrollX, window.scrollY); var t = document.querySelector('.tabs'); if (t) { t.style.bottom = '1px'; requestAnimationFrame(function () { t.style.bottom = ''; }); } }, 60); };
    document.addEventListener('focusout', function (e) { var g = e.target && e.target.tagName; if (g === 'INPUT' || g === 'TEXTAREA' || g === 'SELECT') fix(); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (window.visualViewport.height >= window.innerHeight - 4) fix(); });
  })();
  boot();
})();
