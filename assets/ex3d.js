/* GM Coach: 3D exercise explanations (George 2026-12-30).
   Motions + player: TalktoFit 3D Exercises (MIT, assets/3d/LICENSE-talktofit.txt; gym meshes gym3d MIT, assets/3d/equipment/gym3d-LICENSE.txt).
   Which motion an exercise shows = coach_exercises.m3d (set in the dashboard «مكتبة الـ3D»). Null = old YouTube button.
   Weak internet: nothing 3D loads with the app. The player (assets/gm3d.js), the names and the motion files load only when someone
   taps «الشرح 3D», and the service worker keeps them, so the second time works offline.
   API: GM_3D.has(ex) / GM_3D.open(ex, gender, videoUrl) / GM_3D.mount(canvas, m3d, sex) -> Promise<player> / GM_3D.catalog() -> Promise<{byId, list, ar}> */
(function () {
  'use strict';
  var SRC = (document.currentScript && document.currentScript.src) || location.href;
  var ROOT = SRC.replace(/assets\/ex3d\.js.*$/, ''), BASE = ROOT + 'assets/3d', V = '4';
  var lib = null, cat = null, player = null, mo = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function loadLib() {
    if (lib) return lib;
    lib = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = ROOT + 'assets/gm3d.js?v=1'; s.onload = function () { ok(window.GM3D); }; s.onerror = function (e) { lib = null; no(e); }; document.head.appendChild(s); });
    return lib;
  }
  function J(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function catalog() {
    return cat || (cat = Promise.all([J(BASE + '/catalog.json?v=' + V), J(BASE + '/ar.json?v=' + V)]).then(function (r) {
      var m = {}; r[0].forEach(function (x) { m[x.id] = x; }); return { byId: m, list: r[0], ar: r[1] };
    }).catch(function (e) { cat = null; throw e; }));
  }
  function mus(c, n) { return c.ar.mus[n] || n; }
  function mis(c, l) { return c.ar.mis[l] || l; }
  function mount(canvas, id, sex, opts) {
    return Promise.all([loadLib(), catalog()]).then(function (r) {
      var info = r[1].byId[id]; if (!info) throw new Error('no motion ' + id);
      var p = new r[0].ExercisePlayer(canvas, { data: BASE, accent: 0xffb800, background: 0x111111 });
      return p.load(id, sex === 'female' ? 'female' : 'male', info.muscles.map(function (m) { return m.share; })).then(function () { p.info = info; p.cat = r[1]; return p; });
    });
  }
  function stop() { if (player) { try { player.dispose(); } catch (e) {} player = null; } if (mo) { mo.disconnect(); mo = null; } }
  function panelHtml(title, vid, bare) {
    return (title ? '<div class="h2" style="margin-bottom:2px">' + esc(title) + '</div>' : '') + '<div class="muted" style="font-size:12px;margin-bottom:8px">لفّ الجسم بإصبعك · قرّب بإصبعين</div>' +
      '<div class="x3d"><canvas id="x3dc"></canvas><div class="x3dl" id="x3dl">عم يحمّل الحركة…</div></div>' +
      '<div class="x3db"><button class="chip on" data-x3s="1">عادي</button><button class="chip" data-x3s="0.5">بطيء</button><button class="chip" data-x3p>⏸</button></div>' +
      '<div id="x3dm"></div><div id="x3dk"></div>' +
      (vid ? '<a class="btn block" style="margin-top:12px" target="_blank" rel="noopener" href="' + esc(vid) + '">▶ شوف فيديو بدل الـ3D</a>' : '') +
      (bare ? '' : '<p class="muted" style="font-size:11px;margin:10px 0 0;text-align:center">الحركات ثلاثية الأبعاد: TalktoFit (MIT)</p>');
  }
  /* fills an element that holds panelHtml(); used by the app sheet and the dashboard preview */
  function run(b, id, sex) {
    stop();
    var sh = document.getElementById('sheet');
    if (sh) { mo = new MutationObserver(function () { if (sh.hidden) stop(); }); mo.observe(sh, { attributes: true, attributeFilter: ['hidden'] }); }
    var c = b.querySelector('#x3dc');
    return mount(c, id, sex).then(function (p) {
      if (!c.isConnected) { p.dispose(); return; }
      player = p; var info = p.info, C = p.cat;
      b.querySelector('#x3dl').hidden = true;
      b.querySelector('#x3dm').innerHTML = '<div class="x3dt">العضلات الشغّالة</div><div class="x3dmus">' + info.muscles.map(function (m, i) { return '<button class="chip" data-x3m="' + (i + 1) + '">' + esc(mus(C, m.name)) + '</button>'; }).join('') + '</div>';
      b.querySelector('#x3dk').innerHTML = info.mistakes.length ? '<div class="x3dt">الغلطات الشائعة: كبسة وبتشوفها</div><div class="x3dmis">' + info.mistakes.map(function (m, i) { return '<button class="chip" data-x3k="' + i + '">❌ ' + esc(mis(C, m.label)) + '</button>'; }).join('') + '<button class="chip on" data-x3k="-1">✅ الطريقة الصح</button></div>' : '';
      bind(b, p, info);
    }).catch(function () { var l = b.querySelector('#x3dl'); if (l) l.textContent = 'ما قدرت حمّل الحركة، تأكد من النت أو جرّب الفيديو.'; });
  }
  function open(ex, gender, vid) {
    if (!ex || !ex.m3d) return false;
    GM.sheet(panelHtml(ex.name_ar || '', vid), function (b) { run(b, ex.m3d, gender); });
    return true;
  }
  function bind(b, p, info) {
    function on(sel, el) { b.querySelectorAll(sel).forEach(function (x) { x.classList.toggle('on', x === el); }); }
    b.querySelectorAll('[data-x3s]').forEach(function (x) { x.onclick = function () { p.speed = +x.getAttribute('data-x3s'); on('[data-x3s]', x); if (!p.playing) { p.play(); b.querySelector('[data-x3p]').textContent = '⏸'; } }; });
    b.querySelector('[data-x3p]').onclick = function () { if (p.playing) { p.pause(); this.textContent = '▶'; } else { p.play(); this.textContent = '⏸'; } };
    b.querySelectorAll('[data-x3m]').forEach(function (x) { x.onclick = function () { var m = +x.getAttribute('data-x3m'), was = x.classList.contains('on'); p.select(was ? 0 : m); on('[data-x3m]', was ? null : x); }; });
    b.querySelectorAll('[data-x3k]').forEach(function (x) { x.onclick = function () { var k = +x.getAttribute('data-x3k'); p.compare(k < 0 ? null : { id: info.mistakes[k].id, region: info.mistakes[k].region }); on('[data-x3k]', x); }; });
  }
  window.GM_3D = { has: function (ex) { return !!(ex && ex.m3d); }, open: open, mount: mount, catalog: catalog, panelHtml: panelHtml, run: run, stop: stop };
})();
