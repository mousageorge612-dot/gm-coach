/* GM body map (George 2026-12-27): front + back figure, worked muscles in the brand yellow.
   GM_BODY.svg(primary[], secondary[], opts) -> svg string; GM_BODY.of(exercise) -> {p:[], s:[]}.
   Regions: chest, fdelt, sdelt, rdelt, biceps, triceps, forearm, abs, oblique, traps, lats, midback, lowback, glutes, quads, hams, calves, adductor, neck. */
(function () {
  /* left half only; mirrored for the right side. viewBox per figure 0 0 100 220, center x = 50 */
  var FRONT = {
    neck: ['M45 22 L55 22 L56 31 L44 31 Z'],
    traps: ['M44 30 Q38 31 33 35 L44 34 Z'],
    fdelt: ['M33 35 Q25 36 24 46 Q24 51 27 53 Q30 45 37 41 Z'],
    sdelt: ['M28 37 Q22.5 40 23 49 Q23.5 53 26.2 53 Q26 45 30.5 38.6 Z'],
    chest: ['M49 35 L38 36 Q31 40 30 49 Q33 56 42 56 Q48 56 49 52 Z'],
    biceps: ['M26 54 Q22 60 22 68 Q23 73 26 73 Q30 68 31 60 Q30 54 26 54 Z'],
    forearm: ['M22 75 Q18 84 17 94 L21 95 Q25 86 27 76 Z'],
    abs: ['M44.5 58 L49.3 58 L49.3 66 L44.5 66 Z', 'M44.5 67.5 L49.3 67.5 L49.3 75.5 L44.5 75.5 Z', 'M44.5 77 L49.3 77 L49.3 86 Q46 88 44.5 85 Z'],
    oblique: ['M42.5 58 L43.5 86 Q40 88 37 92 Q35 80 34 66 Q37 58 42.5 58 Z'],
    quads: ['M37 98 Q31 112 32 132 Q34 142 40 143 Q46 140 47 128 Q48 112 45 100 Z'],
    adductor: ['M45.5 100 Q49 104 49.3 112 L48 126 Q47 112 45.5 100 Z'],
    calves: ['M35 150 Q32 162 34 178 L39 180 Q42 168 41 152 Z']
  };
  var BACK = {
    neck: ['M45 22 L55 22 L55 28 L45 28 Z'],
    traps: ['M50 27 L44 28 Q37 31 32 35 Q41 37 45 44 L50 58 Z'],
    rdelt: ['M32 35 Q25 37 24 46 Q24 51 27 53 Q30 45 37 40 Z'],
    sdelt: ['M28 37 Q22.5 40 23 49 Q23.5 53 26.2 53 Q26 45 30.5 38.6 Z'],
    triceps: ['M26 54 Q22 60 22 69 Q24 73 27 72 Q31 66 31 58 Q30 54 26 54 Z'],
    forearm: ['M22 75 Q18 84 17 94 L21 95 Q25 86 27 76 Z'],
    lats: ['M37 42 Q32 50 34 62 Q38 72 44 78 L46 62 Q42 50 37 42 Z'],
    midback: ['M45 45 L49.3 58 L49.3 66 L46.5 62 Q44 52 45 45 Z'],
    lowback: ['M45 79 L49.3 70 L49.3 88 L44 88 Z'],
    glutes: ['M36 90 Q33 100 37 108 Q44 112 49.3 106 L49.3 90 Q43 87 36 90 Z'],
    hams: ['M36 111 Q32 124 34 140 Q38 145 43 143 Q47 132 47 114 Q42 112 36 111 Z'],
    calves: ['M35 148 Q31 158 34 172 Q38 176 41 172 Q43 160 41 149 Z']
  };
  /* grey silhouette under the muscles (left half) */
  var SIL = 'M50 3 Q41 3 41 13 Q41 21 45 23 L44 30 Q33 31 26 35 Q21 38 21 47 Q19 58 20 70 Q16 82 15 94 Q14 101 18 102 Q22 101 22 95 Q26 85 28 76 Q32 66 32 58 Q33 70 35 80 Q36 90 35 98 Q30 114 31 134 Q31 142 34 148 Q31 162 33 180 Q31 188 34 190 L41 190 Q42 184 41 178 Q43 164 42 150 Q46 142 47 128 Q48 116 49.5 108 L50 108 Z';
  function half(set, st) {
    var o = '';
    Object.keys(set).forEach(function (k) {
      var cls = st[k] || 0;
      set[k].forEach(function (d) { o += '<path d="' + d + '" class="m' + cls + '"/>'; });
    });
    return o;
  }
  function fig(set, st, x) {
    var h = '<path d="' + SIL + '" class="sil"/>' + half(set, st);
    return '<g transform="translate(' + x + ',0)">' + h + '<g transform="translate(100,0) scale(-1,1)">' + h + '</g></g>';
  }
  var MAP = {
    press_flat: ['chest', 'fdelt triceps'], press_incline: ['chest fdelt', 'triceps'], press_decline: ['chest', 'triceps fdelt'],
    fly_flat: ['chest', 'fdelt'], fly_high: ['chest', 'fdelt'], fly_low_high: ['chest fdelt', ''], pushup: ['chest', 'triceps fdelt abs'],
    pullover: ['lats chest', 'triceps'], shoulder_press: ['fdelt sdelt', 'triceps traps'], lateral: ['sdelt', 'traps fdelt'],
    front_raise: ['fdelt', 'sdelt chest'], rear_delt: ['rdelt', 'traps midback'], face_pull: ['rdelt midback', 'traps'],
    upright_row: ['sdelt traps', 'fdelt biceps'], pulldown: ['lats', 'biceps rdelt midback'], row_free: ['lats midback', 'biceps rdelt lowback'],
    row_seated: ['midback lats', 'biceps rdelt'], back_ext: ['lowback', 'glutes hams'], crunch: ['abs', 'oblique'], leg_raise: ['abs', 'oblique'],
    plank: ['abs oblique', 'fdelt'], copenhagen: ['adductor oblique', 'abs'], squat: ['quads glutes', 'hams lowback adductor'],
    squat_light: ['quads glutes', 'hams adductor'], lunge: ['quads glutes', 'hams adductor'], side_lunge: ['adductor quads glutes', 'hams'],
    jump: ['quads calves glutes', 'hams'], leg_curl: ['hams', 'calves'], curl: ['biceps', 'forearm'], curl_hammer: ['biceps forearm', ''],
    curl_high: ['biceps', 'forearm'], curl_preacher: ['biceps', 'forearm'], curl_stretch: ['biceps', 'forearm'], tri_dip: ['triceps', 'chest fdelt'],
    tri_overhead: ['triceps', ''], tri_push: ['triceps', 'forearm'], tri_skull: ['triceps', ''], forearm_ext: ['forearm', ''], grip: ['forearm', ''],
    wrist_curl: ['forearm', ''], shrug: ['traps', 'forearm'], calf_seated: ['calves', ''], calf_standing: ['calves', ''], abductor: ['glutes', ''],
    glute_kickback: ['glutes', 'hams'], hip_thrust: ['glutes', 'hams quads'], deadlift: ['hams glutes lowback', 'traps forearm quads'],
    rdl: ['hams glutes', 'lowback forearm'], nordic: ['hams', 'calves']
  };
  var BYM = { 'صدر': ['chest', 'fdelt triceps'], 'أكتاف': ['fdelt sdelt rdelt', 'traps'], 'ظهر': ['lats midback', 'biceps rdelt'], 'بطن': ['abs oblique', ''],
    'أرجل': ['quads glutes', 'hams calves'], 'باي': ['biceps', 'forearm'], 'خلفية ومؤخرة': ['glutes hams', 'lowback'], 'تراي': ['triceps', ''],
    'سواعد': ['forearm', ''], 'ترابيس': ['traps', ''], 'رقبة': ['neck', 'traps'], 'سمانة': ['calves', ''] };
  function sp(s) { return s ? s.split(' ') : []; }
  function of(e) {
    if (!e) return { p: [], s: [] };
    var m = (e.pattern && MAP[e.pattern]) || BYM[e.muscle];
    if (!m) return { p: [], s: [] };
    return { p: sp(m[0]), s: sp(m[1]) };
  }
  function svg(p, s, o) {
    o = o || {}; var st = {};
    (s || []).forEach(function (k) { st[k] = 1; }); (p || []).forEach(function (k) { st[k] = 2; });
    var w = o.h ? Math.round(o.h * 200 / 195) : '100%';
    return '<svg class="gmbody" viewBox="0 0 205 195" ' + (o.h ? 'width="' + w + '" height="' + o.h + '"' : '') + ' aria-hidden="true">' + fig(FRONT, st, 0) + fig(BACK, st, 105) + '</svg>';
  }
  window.GM_BODY = { svg: svg, of: of, has: function (e) { return of(e).p.length > 0; } };
})();
