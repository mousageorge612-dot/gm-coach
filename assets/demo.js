/* GM Coach DEMO (George 2026-12-12): any website visitor can try the full client app without an account.
   Loaded only by /demo/ BEFORE core.js. It
   1) prefixes every localStorage key with "gmdemo:" so a real client's session on the same phone is never touched,
   2) answers every Supabase call from data kept on this device (sample plan + exercise library from the public
      coach-demo function); nothing is written to the real database,
   3) sends the AI meal estimate to coach-demo (limited to a few tries per day),
   4) shows a small "demo" bar with a subscribe button, and a reset. */
(function () {
  'use strict';
  var SUPA = 'https://lwnjdcwlxbanjbkmbvoc.supabase.co', FN = SUPA + '/functions/v1/coach-demo';
  var KEY = 'sb_publishable_noH86NX1wSd4t6--8_cMbA_AqYIMub1';
  var JOIN = 'https://georgemousa.com/?join=3months';
  var P = 'gmdemo:', SP = Storage.prototype, gI = SP.getItem, sI = SP.setItem, rI = SP.removeItem;
  SP.getItem = function (k) { return gI.call(this, P + k); };
  SP.setItem = function (k, v) { return sI.call(this, P + k, v); };
  SP.removeItem = function (k) { return rI.call(this, P + k); };
  var ls = window.localStorage;
  function load(k, d) { try { var v = JSON.parse(gI.call(ls, P + k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { sI.call(ls, P + k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  var ST = load('state', null), LIB = load('lib', null);
  window.GM_DEMO = true;

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ds(back) { var d = new Date(); d.setDate(d.getDate() - back); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  /* ---------- first visit: choose plan ---------- */
  function seed(g, lib) {
    var plan = lib[g], days = (plan.training.data && plan.training.data.days) || [], wd = new Date().getDay();
    // put a training day TODAY so the visitor sees a workout right away (shift the plan's weekdays)
    var shift = days.length ? (wd - ((days[0].weekdays || [1])[0]) + 7) % 7 : 0;
    var tr = JSON.parse(JSON.stringify(plan.training));
    (tr.data.days || []).forEach(function (d) { d.weekdays = (d.weekdays || []).map(function (x) { return (x + shift) % 7; }); });
    var fem = g === 'female';
    var me = { user_id: 'demo', name: fem ? 'سارة (تجربة)' : 'أحمد (تجربة)', username: 'demo', gender: g, package: 'm3', start_date: ds(28), end_date: ds(-62), is_free: false,
      goal: fem ? 'تنشيف وشد' : 'إعادة تشكيل: بناء عضل وتنزيل الكرش', active: true };
    var w0 = fem ? 72.4 : 93.4, ck = [], logs = [];
    for (var i = 27; i >= 1; i--) {
      var w = Math.round((w0 - (27 - i) * (fem ? 0.07 : 0.06) + (i % 3 === 0 ? 0.2 : 0)) * 10) / 10;
      ck.push({ day: ds(i), data: { train: i % 7 === 3 || i % 7 === 6 ? 'rest' : 'yes', food: String(i % 5 ? 90 : 70), sleep: i % 4 ? '7.5' : '6.5', water: fem ? '2.5' : '3', energy: i % 6 ? 'high' : 'mid', weight: i % 7 === 0 || i < 8 ? String(w) : undefined } });
    }
    // three past sessions of today's workout, slowly getting stronger (weight history + PR to beat)
    var d0 = days[0] || { items: [] };
    (d0.items || []).slice(0, 4).forEach(function (it, k) {
      var base = (fem ? [20, 15, 25, 10] : [60, 22, 40, 15])[k];
      [21, 14, 7].forEach(function (b, n) { var x = base + n * (fem ? 1.25 : 2.5); logs.push({ day: ds(b), exercise_id: it.ex, sets: [{ w: x, r: 10 }, { w: x, r: 9 }, { w: x, r: 8 }] }); });
    });
    return { gender: g, me: me, training: tr, nutrition: plan.nutrition, checkins: ck, logs: logs, photos: [], files: {} };
  }
  function chooser() {
    var css = document.createElement('style');
    css.textContent = '#gmd-pick{position:fixed;inset:0;z-index:99999;background:#0a0a0a;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Cairo,system-ui,sans-serif}' +
      '#gmd-pick .w{max-width:420px;width:100%;text-align:center}#gmd-pick img{width:110px;margin-bottom:14px}#gmd-pick h1{font-size:24px;margin:0 0 6px}#gmd-pick p{color:#aaa;font-size:14.5px;line-height:1.7;margin:0 0 20px}' +
      '#gmd-pick button{display:block;width:100%;margin:10px 0;padding:15px;border-radius:14px;border:1px solid #333;background:#161616;color:#fff;font:700 17px Cairo,system-ui,sans-serif}' +
      '#gmd-pick button.g{background:#FFB800;color:#000;border:0}#gmd-pick small{display:block;color:#777;font-size:12px;margin-top:14px;line-height:1.6}';
    document.head.appendChild(css);
    var d = document.createElement('div'); d.id = 'gmd-pick';
    d.innerHTML = '<div class="w"><img src="assets/img/logo.png" alt="GM"><h1>جرّب تطبيق GM Coach</h1><p>هاد نفس التطبيق يلي بيستعملوه مشتركيني، مع خطة تجريبية. جرّب كل شي: سجّل أوزانك، علّم وجباتك، صوّر أكلك واعرف سعراته، وشوف تقدّمك.</p>' +
      '<button class="g" data-g="male">جرّب كشب 💪</button><button class="g" data-g="female">جرّبي كبنت 💪</button>' +
      '<small>ما بدها حساب. كل يلي بتسجّله بينحفظ على موبايلك بس، وفيك تمسحه بأي وقت.</small></div>';
    document.body.appendChild(d);
    Array.prototype.forEach.call(d.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        var g = b.getAttribute('data-g'); d.querySelectorAll('button').forEach(function (x) { x.disabled = true; }); b.textContent = 'لحظة…';
        fetchLib(g, true).then(function (lib) {
          ST = seed(g, lib); save('state', ST);
          sI.call(ls, P + 'gmc_client', JSON.stringify({ token: 'demo', refresh: 'demo', exp: Date.now() + 3650 * 864e5, uid: 'demo', user: 'demo' }));
          sI.call(ls, P + 'gmc_tab', 'today');
          location.reload();
        }).catch(function () { b.textContent = 'ما زبط، تأكد من الإنترنت وجرّب مرة تانية'; d.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); });
      };
    });
  }
  function fetchLib(g, log) {
    return ofetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify({ action: 'data', gender: g, log: !!log }) })
      .then(function (r) { if (!r.ok) throw new Error('lib'); return r.json(); })
      .then(function (j) { LIB = { t: Date.now(), ex: j.ex, dishes: j.dishes || [] }; save('lib', LIB); return j; });
  }

  /* ---------- fake Supabase ---------- */
  var ofetch = window.fetch.bind(window);
  function ok(body, type) { return Promise.resolve(new Response(type ? body : JSON.stringify(body == null ? [] : body), { status: 200, headers: { 'Content-Type': type || 'application/json' } })); }
  function q(u) { var o = {}; (u.split('?')[1] || '').split('&').forEach(function (p) { var i = p.indexOf('='); if (i > 0) o[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); }); return o; }
  function rows(b) { return Array.isArray(b) ? b : [b]; }
  function exFilter(qs) {
    return (LIB && LIB.ex || []).filter(function (e) {
      for (var k in qs) {
        if (['id', 'pattern', 'muscle'].indexOf(k) < 0) continue;
        var v = qs[k], op = v.slice(0, v.indexOf('.')), val = v.slice(v.indexOf('.') + 1), x = String(e[k]);
        if (op === 'eq' && x !== val) return false;
        if (op === 'neq' && x === val) return false;
        if (op === 'in' && val.replace(/[()]/g, '').split(',').indexOf(x) < 0) return false;
        if (op === 'is' && val === 'null' && e[k] != null) return false;
      }
      return true;
    }).slice(0, +qs.limit || 1000);
  }
  function dataUrlToBlob(u) { var p = u.split(','), m = /:(.*?);/.exec(p[0])[1], b = atob(p[1]), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Blob([a], { type: m }); }
  function persist() { if (!save('state', ST)) { ST.files = {}; ST.photos = []; save('state', ST); } }

  function handle(u, o) {
    var m = (o.method || 'GET').toUpperCase(), path = u.slice(SUPA.length).split('?')[0], qs = q(u), body = null;
    try { body = o.body && typeof o.body === 'string' ? JSON.parse(o.body) : null; } catch (e) {}
    if (path.indexOf('/auth/v1/token') === 0) return ok({ access_token: 'demo', refresh_token: 'demo', expires_in: 3600 * 24 * 3650, user: { id: 'demo' } });
    if (path === '/functions/v1/coach-food') {
      return ofetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(Object.assign({ action: 'food' }, body || {})) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (j && j.error === 'demo_limit') { setTimeout(function () { window.GM && GM.toast('بالنسخة التجريبية في 3 تقديرات باليوم. بالاشتراك بتحسب كل أكلاتك 📸'); }, 400); j = { error: 'demo' }; }
          return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
    }
    if (path.indexOf('/functions/v1/coach-push') === 0) return ok({ publicKey: null });
    if (path.indexOf('/storage/v1/object/') === 0) {
      var key = path.replace(/^\/storage\/v1\/object\/(authenticated\/)?/, '');
      if (m === 'POST' && o.body instanceof Blob) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { ST.files[key] = fr.result; persist(); res(); }; fr.readAsDataURL(o.body); }).then(function () { return ok({ Key: key }); });
      }
      if (m === 'DELETE') { delete ST.files[key]; persist(); return ok({}); }
      if (ST.files[key]) return Promise.resolve(new Response(dataUrlToBlob(ST.files[key]), { status: 200 }));
      return Promise.resolve(new Response('', { status: 404 }));
    }
    var t = path.replace('/rest/v1/', '');
    if (t === 'coach_clients') return ok([ST.me]);
    if (t === 'coach_programs') return ok([ST.training, ST.nutrition]);
    if (t === 'coach_exercises') return ok(exFilter(qs));
    if (t === 'coach_dishes') return ok(LIB && LIB.dishes || []);
    if (t === 'coach_push_sent') {
      var hr = function (dd, h, mi) { var x = new Date(); x.setDate(x.getDate() - dd); x.setHours(h, mi, 0, 0); return x.toISOString(); };
      return ok([
        { created_at: hr(0, 7, 0), kind: 'morning', title: 'صباح الخير ☀️', body: 'اليوم تمريننا: صدر + بايسبس. جاهز؟ يلا نبلّش 💪' },
        { created_at: hr(0, 7, 0), kind: 'morning', title: 'وقت صور التقدّم 📸', body: 'صار في 4 أسابيع من آخر صور. صوّر 3 صور (قدّام، جنب، ضهر) وارفعهن من «تقدّمي».' },
        { created_at: hr(1, 23, 0), kind: 'night', title: 'مساء الخير 🌙', body: 'لا تنسى تسجّل يومك قبل ما تنام.' },
        { created_at: hr(1, 14, 0), kind: 'supps', title: '💊 وقت الكرياتين', body: 'خود الكرياتين 5غ (قبل التمرين بنص ساعة). علّم ✓ بالتطبيق.' },
        { created_at: hr(3, 7, 0), kind: 'morning', title: 'صباح الخير ☀️', body: 'اليوم راحة 😌 اشرب مي منيح وكمّل أكلك عالخطة.' }
      ]);
    }
    if (t === 'coach_checkins') {
      if (m === 'GET') return ok(ST.checkins.slice().sort(function (a, b) { return a.day < b.day ? 1 : -1; }));
      rows(body).forEach(function (r) { var k = ST.checkins.filter(function (c) { return c.day === r.day; })[0]; if (k) k.data = r.data; else ST.checkins.push({ day: r.day, data: r.data }); });
      persist(); return ok(rows(body));
    }
    if (t === 'coach_logs') {
      if (m === 'GET') return ok(ST.logs.slice().sort(function (a, b) { return a.day < b.day ? 1 : -1; }));
      if (m === 'DELETE') { ST.logs = ST.logs.filter(function (l) { return !(qs.day === 'eq.' + l.day && qs.exercise_id === 'eq.' + l.exercise_id); }); persist(); return ok([]); }
      rows(body).forEach(function (r) { var k = ST.logs.filter(function (l) { return l.day === r.day && l.exercise_id === r.exercise_id; })[0]; if (k) k.sets = r.sets; else ST.logs.push({ day: r.day, exercise_id: r.exercise_id, sets: r.sets }); });
      persist(); return ok(rows(body));
    }
    if (t === 'coach_photos') {
      var match = function (p) { return (!qs.taken || qs.taken === 'eq.' + p.taken) && (!qs.pose || qs.pose === 'eq.' + p.pose); };
      if (m === 'GET') return ok(ST.photos.slice().sort(function (a, b) { return a.taken < b.taken ? 1 : -1; }));
      if (m === 'DELETE') { ST.photos = ST.photos.filter(function (p) { return !match(p); }); persist(); return ok([]); }
      if (m === 'PATCH') { ST.photos.forEach(function (p) { if (match(p)) for (var k in body) p[k] = body[k]; }); persist(); return ok([]); }
      rows(body).forEach(function (r) { ST.photos = ST.photos.filter(function (p) { return !(p.taken === r.taken && p.pose === r.pose); }); ST.photos.push({ taken: r.taken, pose: r.pose, path: r.path }); });
      persist(); return ok(rows(body));
    }
    return ok([]);
  }
  window.fetch = function (input, o) {
    var u = typeof input === 'string' ? input : input.url;
    if (u.indexOf(SUPA) === 0 && u.indexOf(FN) !== 0) {
      if (!ST) return Promise.resolve(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return handle(u, o || {});
    }
    return ofetch(input, o);
  };

  /* ---------- WhatsApp: in the demo nothing is sent to the coach ---------- */
  var NOTE = 'هاي نسخة تجريبية 🙂 بالاشتراك الحقيقي هالزر بيبعت للكوتش جورج مباشرة.';
  window.open = function (url) { if (/wa\.me/.test(String(url))) { window.GM && GM.toast(NOTE); return null; } return null; };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="wa.me"]');
    if (a) { e.preventDefault(); e.stopPropagation(); window.GM && GM.toast(NOTE); }
  }, true);

  /* ---------- demo bar ---------- */
  function bar() {
    var css = document.createElement('style');
    css.textContent = '#gmd-bar{position:fixed;top:0;left:0;right:0;z-index:9999;display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top) + 6px) 12px 6px;background:#FFB800;color:#000;font:700 13px Cairo,system-ui,sans-serif}' +
      '#gmd-bar span{flex:1}#gmd-bar a,#gmd-bar button{border:0;border-radius:99px;padding:6px 12px;font:800 12.5px Cairo,system-ui,sans-serif;text-decoration:none}#gmd-bar a{background:#000;color:#FFB800}#gmd-bar button{background:rgba(0,0,0,.12);color:#000}' +
      'body.gmd{padding-top:calc(env(safe-area-inset-top) + 40px)}';
    document.head.appendChild(css);
    var b = document.createElement('div'); b.id = 'gmd-bar';
    b.innerHTML = '<span>نسخة تجريبية</span><button type="button" id="gmd-reset">من الأول</button><a href="' + JOIN + '" target="_blank" rel="noopener">اشترك هلق</a>';
    document.body.appendChild(b); document.body.classList.add('gmd');
    document.getElementById('gmd-reset').onclick = function () {
      if (!confirm('بدك تمسح كل شي سجّلته بالتجربة وتبلش من جديد؟')) return;
      Object.keys(ls).forEach(function (k) { if (k.indexOf(P) === 0) rI.call(ls, k); });
      location.reload();
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!ST) { rI.call(ls, P + 'gmc_client'); chooser(); return; }
    bar();
    // refresh the exercise library in the background once a day (images / videos George edits)
    if (!LIB || !LIB.dishes || Date.now() - (LIB.t || 0) > 864e5) fetchLib(ST.gender, false).catch(function () {});
  });
})();
