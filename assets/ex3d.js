/* GM Coach: 3D exercise player (trial on /demo/, George 2026-12-30).
   Motions + player: TalktoFit 3D Exercises (MIT, assets/3d/LICENSE-talktofit.txt; gym meshes gym3d MIT, assets/3d/equipment/gym3d-LICENSE.txt).
   GM_3D.has(exId) / GM_3D.open(ex, gender, videoUrl). Player bundle assets/gm3d.js is loaded only on first open. */
(function () {
  'use strict';
  var BASE = 'assets/3d', V = '2';
  var MAP = { 45: 'cable-pec-fly', 51: 'hanging-leg-raise', 78: 'pull-ups', 87: 'cable-crossover-rear-delt-fly', 97: 'cable-low-single-arm-lateral-raise', 109: 'ez-bar-preacher-curl', 124: 'cable-rope-overhead-tricep-extension', 165: 'forward-lunge', 178: 'barbell-romanian-deadlift', 218: 'cable-rope-pullover', 221: 'standing-dumbbell-overhead-press', 239: 'dumbbell-seated-lateral-raises', 245: 'calf-press', 1: 'barbell-bench-press', 2: 'incline-machine-chest-press', 3: 'cable-low-to-high-fly', 4: 'machine-pec-fly', 5: 'barbell-curl', 6: 'dumbbell-preacher-curl', 7: 'dumbbell-concentration-curl', 8: 'machine-leg-extension', 10: 'machine-leg-press', 11: 'lying-leg-curl', 12: 'seated-calf-raise', 13: 'crunches', 15: 'wide-grip-seated-cable-row', 16: 'wide-grip-lat-pulldown', 18: 'back-extension', 19: 'cable-bar-pushdown', 20: 'ez-bar-skullcrusher', 22: 'selectorized-overhead-press-machine', 23: 'dumbbell-lateral-raise', 24: 'reverse-pec-deck', 25: 'dumbbell-shrug', 26: 'dumbbell-hammer-curl', 27: 'dumbbell-seated-overhead-tricep-extension', 28: 'front-plank-on-elbows', 32: 'dumbbell-bench-press', 123: 'machine-dips', 142: 'machine-crunch', 144: 'kneeling-cable-crunch', 164: 'standing-calf-raise-machine', 169: 'dumbbell-alternating-forward-lunge', 180: 'barbell-hip-thrust', 204: 'barbell-squat', 211: 'cable-bar-pushdown', 213: 'dumbbell-incline-bench-press', 224: 'machine-seated-cable-row', 226: 'machine-leg-press', 232: 'lat-pulldown', 240: 'machine-preacher-curl', 246: 'glute-kickback-machine', 247: 'machine-hip-thrust', 249: 'sit-up' };
  var MUS = { Adductors: 'الضامّة', Biceps: 'البايسبس', Calves: 'السمانة', Chest: 'الصدر', Core: 'البطن', Forearms: 'السواعد', 'Front Delts': 'الكتف الأمامي', Glutes: 'المؤخرة', Hamstrings: 'الخلفية', 'Hip Flexors': 'ثنّايات الورك', Lats: 'المجنص', 'Lower Back': 'أسفل الضهر', Obliques: 'الخواصر', Quads: 'الأمامية', 'Rear Delts': 'الكتف الخلفي', 'Side Delts': 'الكتف الجانبي', Traps: 'الترابيس', Triceps: 'الترايسبس', 'Upper Back': 'أعلى الضهر' };
  var MIS = { 'Back rounds': 'الضهر بيتدوّر', 'Body swings': 'الجسم بيتمرجح', 'Chin reaches for the bar': 'الدقن بتمدّ لعند البار', 'Chin stays below the bar': 'الدقن ما بتوصل فوق البار', 'Elbows bend into a row': 'الكوع بينطوي وبتصير تجديف', 'Elbows bend, it becomes a pushdown': 'الكوع بينطوي وبتصير بوش داون', 'Leaning back at the top': 'ميلان لورا فوق', 'Leaning back to help': 'ميلان لورا ليساعد', 'Legs kick to help': 'الرجلين بيرفسوا ليساعدوا', 'Legs lift only a little': 'الرجلين بيطلعوا شوي بس', 'Squatting instead of hinging': 'عم تنزل سكوات بدل ما ترجّع الحوض', 'Weight drifts forward': 'الوزن بيروح لقدّام', 'Arms do not straighten': 'الإيدين ما بيفردوا للآخر', 'Arms go too far back': 'الإيدين بيرجعوا لورا زيادة', 'Arms go too high': 'الإيدين بيطلعوا أعلى من اللازم', 'Arms stop short': 'الحركة ناقصة بالإيدين', 'Back knee stays too high': 'الركبة الخلفية ما بتنزل كفاية', 'Back leaves the pad': 'الضهر بيتبعّد عن المسند', 'Back stays flat': 'الضهر ما بيتدوّر مع الحركة', 'Bar stops too high': 'البار بيوقف عالي', 'Body rocks forward': 'الجسم بيتأرجح لقدّام', 'Body swings to help': 'الجسم بيتمرجح ليساعد', 'Chest falls forward': 'الصدر بيطيح لقدّام', 'Elbows bend into a press': 'الكوع بينطوي وبتصير ضغط', 'Elbows bend too much': 'الكوع بينطوي زيادة', 'Elbows drift forward': 'الكوع بيتقدّم لقدّام', 'Elbows flare out': 'الكوعين بيفتحوا لبرّا', 'Elbows spread apart': 'الكوعين بيتبعّدوا عن بعض', 'Going up too far': 'الطلوع زيادة عن اللازم', 'Head drops forward': 'الراس بيطيح لقدّام', 'Head is thrown back': 'الراس بيرجع لورا', 'Head pushes forward': 'الراس بيندفع لقدّام', 'Heels rise only half of the way': 'الكعب بيطلع لنص الطريق بس', 'Hips are too high': 'الحوض عالي زيادة', 'Hips come off the bench': 'الحوض بيرتفع عن البنش', 'Hips lift to help': 'الحوض بيرتفع ليساعد', 'Hips roll open': 'الحوض بيلفّ وبينفتح', 'Hips sag': 'الحوض نازل لتحت', 'Hips sit back to pull': 'الحوض بيرجع لورا ليشدّ', 'Hips stop too low': 'الحوض بيوقف واطي', 'Knees cave in': 'الركب بتدخل لجوّا', 'Knees do not straighten': 'الركب ما بتنفرد للآخر', 'Leaning far back': 'ميلان لورا زيادة', 'Leaning on the weight': 'الاتكاء عالوزن', 'Leg stops halfway': 'الرجل بتوقف بنص الطريق', 'Lower back arches': 'أسفل الضهر بيتقوّس', 'Only half of the way': 'نص حركة بس', 'Only half of the way down': 'النزول لنص الطريق بس', 'Pulling on the neck': 'الشدّ من الرقبة', 'Rushing the reps': 'العدّات سريعة زيادة', 'Shoulders creep up to the ears': 'الكتاف بيطلعوا لعند الدينين', 'Shoulders rise only a little': 'الكتاف بيطلعوا شوي بس', 'Shoulders roll forward': 'الكتاف بيلفّوا لقدّام', 'Squat is too shallow': 'السكوات مو نازل كفاية', 'Torso tips over the front leg': 'الجسم بيميل فوق الرجل القدّامية', 'Upper back slouches': 'أعلى الضهر محدّب', 'Wrists bend back': 'الرسغ بينطوي لورا' };
  var cat = null, lib = null, player = null, mo = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function loadLib() {
    if (lib) return lib;
    lib = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'assets/gm3d.js?v=' + V; s.onload = function () { ok(window.GM3D); }; s.onerror = no; document.head.appendChild(s); });
    return lib;
  }
  function loadCat() { return cat || (cat = fetch(BASE + '/catalog.json?v=' + V).then(function (r) { return r.json(); }).then(function (a) { var m = {}; a.forEach(function (x) { m[x.id] = x; }); return m; })); }
  function stop() { if (player) { try { player.dispose(); } catch (e) {} player = null; } if (mo) { mo.disconnect(); mo = null; } }
  function open(ex, gender, vid) {
    var id = MAP[ex.id]; if (!id) return false;
    stop();
    var sex = gender === 'female' ? 'female' : 'male';
    GM.sheet('<div class="h2" style="margin-bottom:2px">' + esc(ex.name_ar) + '</div><div class="muted" style="font-size:12px;margin-bottom:8px">لفّ الجسم بإصبعك · قرّب بإصبعين</div>' +
      '<div class="x3d"><canvas id="x3dc"></canvas><div class="x3dl" id="x3dl">عم يحمّل الحركة…</div></div>' +
      '<div class="x3db"><button class="chip on" data-x3s="1">عادي</button><button class="chip" data-x3s="0.5">بطيء</button><button class="chip" data-x3p>⏸</button></div>' +
      '<div id="x3dm"></div><div id="x3dk"></div>' +
      (vid ? '<a class="btn block" style="margin-top:12px" target="_blank" rel="noopener" href="' + esc(vid) + '">▶ شوف فيديو بدل الـ3D</a>' : '') +
      '<p class="muted" style="font-size:11px;margin:10px 0 0;text-align:center">الحركات ثلاثية الأبعاد: TalktoFit (MIT)</p>', function (b) {
      var sh = document.getElementById('sheet');
      mo = new MutationObserver(function () { if (sh.hidden) stop(); }); mo.observe(sh, { attributes: true, attributeFilter: ['hidden'] });
      Promise.all([loadLib(), loadCat()]).then(function (r) {
        var info = r[1][id], c = b.querySelector('#x3dc'); if (!c || !info) throw new Error('missing');
        var p = player = new r[0].ExercisePlayer(c, { data: BASE, accent: 0xffb800, background: 0x111111 });
        return p.load(id, sex, info.muscles.map(function (m) { return m.share; })).then(function () {
          if (p !== player) return;
          b.querySelector('#x3dl').hidden = true;
          b.querySelector('#x3dm').innerHTML = '<div class="x3dt">العضلات الشغّالة</div><div class="x3dmus">' + info.muscles.map(function (m, i) { return '<button class="chip" data-x3m="' + (i + 1) + '">' + esc(MUS[m.name] || m.name) + '</button>'; }).join('') + '</div>';
          if (info.mistakes.length) b.querySelector('#x3dk').innerHTML = '<div class="x3dt">الغلطات الشائعة: كبسة وبتشوفها</div><div class="x3dmis">' + info.mistakes.map(function (m, i) { return '<button class="chip" data-x3k="' + i + '">❌ ' + esc(MIS[m.label] || m.label) + '</button>'; }).join('') + '<button class="chip on" data-x3k="-1">✅ الطريقة الصح</button></div>';
          bind(b, p, info);
        });
      }).catch(function () { var l = b.querySelector('#x3dl'); if (l) l.textContent = 'ما قدرت حمّل الحركة. جرّب الفيديو.'; });
    });
    return true;
  }
  function bind(b, p, info) {
    function on(sel, el) { b.querySelectorAll(sel).forEach(function (x) { x.classList.toggle('on', x === el); }); }
    b.querySelectorAll('[data-x3s]').forEach(function (x) { x.onclick = function () { p.speed = +x.getAttribute('data-x3s'); on('[data-x3s]', x); if (!p.playing) { p.play(); b.querySelector('[data-x3p]').textContent = '⏸'; } }; });
    b.querySelector('[data-x3p]').onclick = function () { if (p.playing) { p.pause(); this.textContent = '▶'; } else { p.play(); this.textContent = '⏸'; } };
    b.querySelectorAll('[data-x3m]').forEach(function (x) { x.onclick = function () { var m = +x.getAttribute('data-x3m'), was = x.classList.contains('on'); p.select(was ? 0 : m); on('[data-x3m]', was ? null : x); }; });
    b.querySelectorAll('[data-x3k]').forEach(function (x) { x.onclick = function () { var k = +x.getAttribute('data-x3k'); p.compare(k < 0 ? null : { id: info.mistakes[k].id, region: info.mistakes[k].region }); on('[data-x3k]', x); }; });
  }
  var USERS = ['george']; /* trial accounts outside /demo/ */
  var DEMO = /^\/demo\//.test(location.pathname);
  window.GM_3D = { has: function (id, me) { return !!MAP[id] && (DEMO || !!(me && USERS.indexOf(me.username) >= 0)); }, open: open };
})();
