/* os-nd.js: the scene map. The screenplay as one long strip of paper out of a typewriter: a panel per scene, its width is
   the scene's length, its height the tension, the tabs on top are the people in it.
   OS.sceneList(P)              the scenes with length, people, tension and why (rules only, os-engine style)
   OS.mapNotes(list, P)         what the map tells you in words (long scenes, flat stretches, people who vanish)
   OS.sceneStrip(el, list, o)   the 3D strip in an ND.stage host (o.onpick(i), o.typewriter); -> {select, follow, page, dispose}
   OS.tabs.map                  the Map tab of a project; OSF.demoStrip(el) the labelled example on the landing page */
(function () {
  'use strict';
  var OS = window.OS, esc = function (s) { return UI.esc(s); };
  var STRONG = /\b(gun|knife|blood|scream|screams|shot|shots|slam|slams|fight|fights|chase|grabs?|threat|threatens|dead|dies|kill|fire|crash|crashes|explodes|begs|sobs|lies|betray\w*|trapped|breaks?)\b/i;

  /* ---------------------------------------------------------------- the scenes, read by rules */
  function people(P) {   // CUE NAME -> character
    var o = {};
    P.doc.characters.forEach(function (c) {
      var full = String(c.name || '').replace(/["“”][^"“”]*["“”]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase(), nick = (String(c.name || '').match(/["“”]([^"“”]+)["“”]/) || [])[1];
      if (!full) return;
      [full, OS.first(c.name).toUpperCase(), full.split(' ').pop(), full.split(' ')[0], nick && nick.toUpperCase()].forEach(function (k) { if (k && !o[k]) o[k] = c; });
    });
    return o;
  }
  function shortHead(h) { var s = OS.ui.splitHeading(h); return (s.loc || h || 'Untitled').toUpperCase(); }
  function rate(s, P) {   // 0..1 with the reasons
    var h = 0.08, why = [], card = s.card, rel = null;
    P.doc.relations.forEach(function (r) {
      if (s.ids.indexOf(r.a) >= 0 && s.ids.indexOf(r.b) >= 0 && (!rel || (r.tension || 0) > (rel.tension || 0))) rel = r;
    });
    if (rel && rel.tension) {
      h += rel.tension / 10 * 0.42;
      var a = OS.find(P.doc.characters, rel.a), b = OS.find(P.doc.characters, rel.b);
      if (rel.tension >= 5) why.push(OS.first(a.name) + ' and ' + OS.first(b.name) + ': ' + ((OS.RELTYPE[rel.type] || {}).name || rel.type).toLowerCase() + ', tension ' + rel.tension + ' of 10');
    }
    if (card && card.charge_in != null && card.charge_out != null) {
      var swing = Math.abs(card.charge_out - card.charge_in);
      h += swing / 4 * 0.26 + (card.charge_out < 0 ? 0.08 : 0);
      if (swing) why.push('it turns from ' + OS.chargeWord(card.charge_in) + ' to ' + OS.chargeWord(card.charge_out));
    }
    if (card && card.conflict) { h += 0.08; why.push('something is in the way: ' + card.conflict.replace(/[.\s]+$/, '')); }
    var speech = 0, words = 0, cut = 0, loud = 0, strong = 0;
    s.blocks.forEach(function (b) {
      var x = String(b.x || '');
      if (b.t === 'dialogue') { speech++; words += OS.words(x); if (/(--|—)\s*$/.test(x)) cut++; if (/!/.test(x)) loud++; }
      else if (b.t === 'action' && STRONG.test(x)) strong++;
    });
    if (speech >= 6 && words / speech < 8) { h += 0.12; why.push('quick exchanges, ' + Math.round(words / speech) + ' words a line'); }
    if (cut >= 2) { h += 0.08; why.push('people cut each other off'); }
    if (loud) h += Math.min(0.09, loud * 0.03);
    if (strong) { h += Math.min(0.2, strong * 0.09); why.push('strong action words'); }
    s.heat = Math.max(0.05, Math.min(1, h)); s.why = why.slice(0, 3);
  }
  OS.sceneList = function (P) {
    var SC = OS.script, doc = P.doc, who = people(P), out = [], cur = null, B = doc.script || [];
    B.forEach(function (b, i) {
      if (b.t === 'scene') { cur = { i: i, head: b.x || 'Untitled', card: b.s ? OS.find(doc.scenes, b.s) : null, blocks: [b], names: [], ids: [], planned: false }; out.push(cur); return; }
      if (!cur) return;
      cur.blocks.push(b);
      if (b.t === 'character') {
        var n = String(b.x || '').replace(/\s*\(.*\)\s*$/, '').replace(/\s*\^\s*$/, '').trim().toUpperCase();
        if (n && cur.names.indexOf(n) < 0) cur.names.push(n);
      }
    });
    if (!out.length) out = doc.scenes.map(function (c) { return { i: null, head: c.heading || 'No heading yet', card: c, blocks: [], names: [], ids: [], planned: true }; });
    out.forEach(function (s, k) {
      s.n = k + 1; s.short = shortHead(s.head);
      s.names.forEach(function (n) { var c = who[n]; if (c && s.ids.indexOf(c.id) < 0) s.ids.push(c.id); });
      if (s.card) s.card.chars.forEach(function (id) { var c = OS.find(doc.characters, id); if (c && s.ids.indexOf(id) < 0) { s.ids.push(id); s.names.push(OS.first(c.name).toUpperCase()); } });
      s.names = s.names.map(function (n) { return who[n] ? OS.first(who[n].name).toUpperCase() : n; }).filter(function (n, j, a) { return a.indexOf(n) === j; });
      s.pages = s.planned ? 1 : Math.max(0.1, SC.lines(s.blocks) / 55); s.words = SC.words(s.blocks);
      s.notes = s.blocks.filter(function (b) { return b.t === 'note'; }).length;
      rate(s, P);
      delete s.blocks; delete s.card;
    });
    return out;
  };
  function span(a, b) { return a === b ? 'scene ' + a : 'scenes ' + a + ' to ' + b; }
  function pp(n) { n = Math.round(n * 10) / 10; return (n < 0.2 ? 'a few lines' : n + (n === 1 ? ' page' : ' pages')); }
  OS.pagesText = pp;
  OS.mapNotes = function (list) {
    var out = [], total = 0; if (list.length < 3) return out;
    list.forEach(function (s) { total += s.pages; });
    var avg = total / list.length, long = list.slice().sort(function (a, b) { return b.pages - a.pages; })[0], peak = list.slice().sort(function (a, b) { return b.heat - a.heat; })[0];
    out.push({ i: peak.n - 1, text: 'The tension peaks in scene ' + peak.n + ', ' + Math.round((peak.n - 0.5) / list.length * 100) + '% of the way in.' });
    if (!long.planned && long.pages > avg * 2 && long.pages > 1.5) out.push({ i: long.n - 1, text: 'Scene ' + long.n + ' runs ' + pp(long.pages) + ', the longest by far. The average is ' + pp(avg) + '.' });
    var from = null, best = null;
    list.concat([{ heat: 1, n: list.length + 1 }]).forEach(function (s) {
      if (s.heat < 0.3) { if (from == null) from = s.n; } else { if (from != null && s.n - from >= 3 && (!best || s.n - from > best[1] - best[0])) best = [from, s.n]; from = null; }
    });
    if (best) out.push({ i: best[0] - 1, text: span(best[0], best[1] - 1).replace(/^s/, 'S') + ' stay calm in a row. A breather, or a sag?' });
    var seen = {}, gap = null;
    list.forEach(function (s) { s.names.forEach(function (n) { (seen[n] = seen[n] || []).push(s.n); }); });
    Object.keys(seen).forEach(function (n) {
      if (seen[n].length < 3) return;
      for (var k = 1; k < seen[n].length; k++) { var g = seen[n][k] - seen[n][k - 1] - 1; if (g >= 4 && (!gap || g > gap.g)) gap = { g: g, n: n, a: seen[n][k - 1] + 1, b: seen[n][k] - 1 }; }
    });
    if (gap) out.push({ i: gap.a - 1, who: gap.n, text: gap.n + ' is away for ' + gap.g + ' scenes in a row (' + gap.a + ' to ' + gap.b + ').' });
    return out;
  };

  /* ---------------------------------------------------------------- the flat stand-in (no WebGL, first paint, print) */
  OS.stripSvg = function (list) {
    var W = 1000, H = 300, sum = 0; list = list.slice(0, 40);
    list.forEach(function (s) { sum += Math.sqrt(s.pages) + 0.35; });
    var x = 30, k = (W - 60) / (sum || 1), out = '';
    list.forEach(function (s) {
      var w = (Math.sqrt(s.pages) + 0.35) * k, y = 210 - s.heat * 150;
      out += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (w - 3).toFixed(1) + '" height="70" fill="var(--c-paper)" stroke="var(--c-ink)" stroke-width="1.5"/>' +
        '<text x="' + (x + 6).toFixed(1) + '" y="' + (y + 20).toFixed(1) + '" font-family="Courier Prime, monospace" font-weight="700" font-size="16" fill="var(--c-paper-ink)">' + s.n + '</text>' +
        '<path d="M' + (x + w / 2).toFixed(1) + ' ' + (y + 70).toFixed(1) + 'V286" stroke="var(--c-line)" stroke-width="1"/>';
      x += w;
    });
    return '<svg class="nd-still" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + out + '<path d="M20 286H980" stroke="var(--c-ink)" stroke-width="2"/></svg>';
  };

  /* ---------------------------------------------------------------- the strip in 3D */
  var CELL = 256, COLS = 8;
  OS.sceneStrip = function (el, list, o) {
    o = o || {};
    var st = { sel: -1, hover: -1, who: null, from: 0, size: 36 }, build = null, api = {};
    el.innerHTML = OS.stripSvg(list) + (o.over || '');
    function dark() { return document.documentElement.getAttribute('data-theme') === 'dark' || (!/light/.test(document.documentElement.getAttribute('data-theme') || '') && matchMedia('(prefers-color-scheme: dark)').matches); }
    var handle = window.ND && ND.stage(el, {
      fov: 30, camera: [0, 6.2, 13], look: [0, 0.6, 0],
      build: function (ctx) {
        var T = ctx.THREE, R = ctx.renderer, scene = ctx.scene, root = new T.Group(), panels = [], shadow = null, tw = null, born = performance.now() / 1000, dirtyCam = true, seen = false, rows = 1, span3 = 12;
        scene.add(root);
        R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.08;
        R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
        var key = new T.DirectionalLight(0xfff4e6, 2.7), fill = new T.DirectionalLight(0xdfe8ff, 0.75), rim = new T.DirectionalLight(0xffffff, 1.5), amb = new T.HemisphereLight(0xffffff, 0x8a8f99, 0.95);
        key.position.set(-6, 11, 8); fill.position.set(9, 5, 7); rim.position.set(3, 7, -9);
        key.castShadow = true; key.shadow.mapSize.set(ctx.small ? 1024 : 2048, ctx.small ? 1024 : 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 5;
        var sc = key.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 11; sc.bottom = -10; sc.near = 1; sc.far = 34;
        scene.add(key, fill, rim, amb);
        var cvs = document.createElement('canvas'), g = cvs.getContext('2d'), tex = new T.CanvasTexture(cvs);
        tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
        var paper = new T.MeshStandardMaterial({ map: tex, roughness: 0.86, side: T.DoubleSide, alphaTest: 0.5 });
        var ground = new T.Mesh(new T.PlaneGeometry(60, 40), new T.ShadowMaterial({ opacity: 0.2 }));
        ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
        var M = {   // the machine's materials, tinted again when the theme changes
          body: new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25 }), trim: new T.MeshStandardMaterial({ roughness: 0.28, metalness: 0.85, color: 0xc9ced6 }),
          rubber: new T.MeshStandardMaterial({ roughness: 0.8, color: 0x15181f }), cap: new T.MeshStandardMaterial({ roughness: 0.35, color: 0xf1efe9 }), red: new T.MeshStandardMaterial({ roughness: 0.55, color: 0xb3261e }),
          peg: new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0.4, color: 0x6b7280 }) };

        /* ---- one cell of the texture per scene: tabs on top (4 x 64 px), the page below */
        function drawCell(k, s, w) {
          var x = k % COLS * CELL, y = Math.floor(k / COLS) * CELL, red = s.heat >= st.top;
          g.save(); g.beginPath(); g.rect(x, y, CELL, CELL); g.clip(); g.clearRect(x, y, CELL, CELL); g.translate(x, y);
          s.names.slice(0, 4).forEach(function (n, i) {
            var on = !st.who || n === st.who;
            g.fillStyle = on ? (i === 3 && s.names.length > 4 ? '#6b7280' : dark() ? '#3b4658' : '#111827') : '#b9bec7'; g.fillRect(i * 64 + 2, 0, 60, 56);
            g.fillStyle = '#ffffff'; g.font = '700 25px "Courier Prime", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(i === 3 && s.names.length > 4 ? '+' + (s.names.length - 3) : n.replace(/[^A-Z0-9À-ž]/gi, '').slice(0, 3), i * 64 + 32, 30);
          });
          var off = st.who && s.names.indexOf(st.who) < 0, sx = CELL / (w * 150), PW = w * 150;   // 150 px to a unit across, so letters keep their shape
          g.translate(0, 58); g.scale(sx, 1);
          g.fillStyle = off ? '#d5d8dd' : s.planned ? '#eceef1' : '#fbfaf6'; g.fillRect(0, 0, PW, 198);
          g.fillStyle = off ? '#8b919c' : '#111827'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
          g.font = '700 58px "Courier Prime", monospace'; g.fillText(String(s.n), 12, 54);
          if (red && !off) { g.fillStyle = '#b3261e'; g.fillRect(12, 62, String(s.n).length * 34, 7); }
          g.fillStyle = off ? '#8b919c' : '#111827'; g.font = '700 21px "Courier Prime", monospace';
          var ws = s.short.split(/\s+/), line = '', yy = 98, max = Math.floor((PW - 20) / 12.7), used = 0;
          ws.concat(['']).forEach(function (word, i) {
            if (i < ws.length && (line + ' ' + word).trim().length <= max) { line = (line + ' ' + word).trim(); return; }
            if (line && used < 2) { g.fillText(line.slice(0, max), 12, yy); yy += 23; used++; }
            line = word;
          });
          g.fillStyle = off ? '#b7bcc5' : 'rgba(17,24,39,.42)';   // typed lines, more of them in a wordy scene
          for (var q = 0, n = Math.min(4, Math.ceil((s.words || 30) / 60)); q < n && yy < 182; q++, yy += 15) g.fillRect(12 + (q % 3 === 1 ? PW * 0.22 : 0), yy - 6, (PW - 26) * [0.94, 0.5, 0.86, 0.62][q], 4.5);
          g.fillStyle = 'rgba(17,24,39,.35)'; g.fillRect(PW - 2, 0, 2, 198);
          g.restore();
        }
        function rounded(w, h, d, r, mat) {   // a box with soft edges
          var sh = new T.Shape(), a = w / 2 - r, b = h / 2 - r;
          sh.absarc(a, b, r, 0, Math.PI / 2); sh.absarc(-a, b, r, Math.PI / 2, Math.PI); sh.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); sh.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
          var geo = new T.ExtrudeGeometry(sh, { depth: d - 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 8 });
          geo.translate(0, 0, -(d - 0.08) / 2);
          var m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
        }
        function machine() {
          var G = new T.Group(), prof = new T.Shape(), m;
          prof.moveTo(1.15, 0); prof.lineTo(1.15, 0.22); prof.quadraticCurveTo(1.1, 0.34, 0.9, 0.4); prof.lineTo(-0.02, 0.74); prof.quadraticCurveTo(-0.14, 0.8, -0.16, 0.95);
          prof.quadraticCurveTo(-0.2, 1.12, -0.42, 1.12); prof.lineTo(-0.86, 1.06); prof.quadraticCurveTo(-1.08, 1.0, -1.1, 0.8); prof.lineTo(-1.1, 0); prof.closePath();
          var geo = new T.ExtrudeGeometry(prof, { depth: 2.7, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.09, bevelSegments: 4, curveSegments: 14 });
          geo.rotateY(-Math.PI / 2); geo.translate(1.35, 0.1, 0);
          m = new T.Mesh(geo, M.body); m.castShadow = m.receiveShadow = true; G.add(m);
          var capG = new T.CylinderGeometry(0.098, 0.088, 0.055, 20), ringG = new T.TorusGeometry(0.1, 0.016, 8, 22); ringG.rotateX(Math.PI / 2);
          var caps = new T.InstancedMesh(capG, M.cap, 38), rings = new T.InstancedMesh(ringG, M.trim, 38), mm = new T.Matrix4(), spots = [], k = 0;
          for (var r = 0; r < 4; r++) for (var c = 0; c < (r === 3 ? 8 : 10); c++) spots.push([(c - (r === 3 ? 3.5 : 4.5)) * 0.238 + (r % 2 ? 0.07 : -0.03), 0.91 - r * 0.083, 0.16 + r * 0.225]);
          spots.forEach(function (p) { mm.makeTranslation(p[0], p[1], p[2]); caps.setMatrixAt(k, mm); rings.setMatrixAt(k++, mm); });
          caps.castShadow = true; G.add(caps, rings);
          m = rounded(1.5, 0.06, 0.14, 0.03, M.cap); m.position.set(0, 0.56, 1.06); G.add(m);
          var car = new T.Group();
          m = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 2.9, 36), M.rubber); m.rotation.z = Math.PI / 2; m.castShadow = true; car.add(m);
          [-1.56, 1.56].forEach(function (x) { var kn = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.16, 24), M.body); kn.rotation.z = Math.PI / 2; kn.position.x = x; car.add(kn); var t = new T.Mesh(new T.TorusGeometry(0.17, 0.02, 8, 26), M.trim); t.rotation.y = Math.PI / 2; t.position.x = x * 0.96; car.add(t); });
          m = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 2.7, 10), M.trim); m.rotation.z = Math.PI / 2; m.position.set(0, 0.17, 0.17); car.add(m);
          var lever = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(-1.5, 0.06, 0.1), new T.Vector3(-1.72, 0.22, 0.24), new T.Vector3(-1.92, 0.3, 0.46), new T.Vector3(-1.98, 0.32, 0.72)]), 20, 0.034, 10), M.trim); lever.castShadow = true; car.add(lever);
          car.position.set(0, 1.27, -0.52); G.add(car);
          [-0.78, 0.78].forEach(function (x) { var s = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.07, 32), M.trim); s.position.set(x, 1.24, -0.02); s.castShadow = true; G.add(s); var i = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.09, 28), x < 0 ? M.red : M.rubber); i.position.set(x, 1.25, -0.02); G.add(i); });
          var sheet = new T.PlaneGeometry(2.1, 1.7, 1, 14), pos = sheet.attributes.position;
          for (k = 0; k < pos.count; k++) { var v = pos.getY(k) + 0.85, a2 = v / 1.7; pos.setXYZ(k, pos.getX(k), 1.34 + v, -0.62 - a2 * a2 * 0.55); }
          sheet.computeVertexNormals();
          var tc = document.createElement('canvas'); tc.width = 512; tc.height = 416; var tg = tc.getContext('2d');
          tg.fillStyle = '#fbfaf6'; tg.fillRect(0, 0, 512, 416); tg.fillStyle = '#111827'; tg.font = '700 40px "Courier Prime", monospace'; tg.fillText('FADE IN:', 46, 92);
          tg.fillStyle = 'rgba(17,24,39,.4)'; [[46, 400], [46, 330], [160, 180], [120, 270], [120, 210], [46, 390]].forEach(function (l, i) { tg.fillRect(l[0], 146 + i * 42, l[1], 9); });
          var tt = new T.CanvasTexture(tc); tt.colorSpace = T.SRGBColorSpace; tt.anisotropy = 4;
          var blank = new T.MeshStandardMaterial({ map: tt, roughness: 0.86, side: T.DoubleSide }); m = new T.Mesh(sheet, blank); m.castShadow = true; G.add(m);
          G.userData = { car: car, caps: caps, spots: spots, sheet: m }; return G;
        }
        function smooth(pts, x) {   // the strip's height at x: easing between the scenes' middles
          if (x <= pts[0][0]) return pts[0][1];
          for (var i = 1; i < pts.length; i++) if (x <= pts[i][0]) { var u = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1); u = u * u * (3 - 2 * u); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u; }
          return pts[pts.length - 1][1];
        }
        var DEEP = 1.32, UPY = Math.sin(0.86) * DEEP, UPZ = -Math.cos(0.86) * DEEP;   // the strip leans back like a page on a stand
        function make() {
          panels.forEach(function (p) { root.remove(p.mesh); p.mesh.geometry.dispose(); }); panels = []; ctx.pickables.length = 0;
          if (shadow) { root.remove(shadow); shadow.geometry.dispose(); }
          if (tw) { root.remove(tw); tw.traverse(function (x) { if (x.geometry) x.geometry.dispose(); }); tw.userData.sheet.material.map.dispose(); tw.userData.sheet.material.dispose(); tw = null; }
          var narrow = el.clientWidth < 620, per = narrow ? 6 : list.length <= 12 ? 12 : 13, D = dark();
          st.size = per * (narrow ? 3 : 3);
          var view = list.slice(st.from, st.from + st.size), sorted = list.map(function (s) { return s.heat; }).sort(function (a, b) { return b - a; });
          st.top = Math.max(0.45, sorted[Math.min(2, sorted.length - 1)] || 1);
          rows = Math.max(1, Math.ceil(view.length / per)); span3 = narrow ? 6.6 : 12.4;
          cvs.width = COLS * CELL; cvs.height = Math.max(1, Math.ceil(view.length / COLS)) * CELL;
          M.body.color.set(D ? 0x56606f : 0x1c2433); M.body.emissive.set(D ? 0x0c1016 : 0); ground.material.opacity = D ? 0.55 : 0.2; amb.intensity = D ? 0.6 : 0.95; paper.color.set(D ? 0xe9e7e1 : 0xffffff);
          var pegs = [];
          for (var r = 0; r < rows; r++) {
            var row = view.slice(r * per, r * per + per), full = Math.min(1, (row.length + (row.length < per ? 1.2 : 0)) / per), sum = 0, x = 0, z = r * 2.5, step = (rows - 1 - r) * 0.95, pts = [];
            row.forEach(function (s) { sum += Math.sqrt(s.pages) + 0.5; });
            var k = Math.min(span3 * full / sum, 2.3 / 1.2), start = -span3 / 2;
            if (rows === 1) start = -sum * k / 2;
            x = start;
            row.forEach(function (s) { var w = (Math.sqrt(s.pages) + 0.5) * k; pts.push([x + w / 2, step + 0.16 + s.heat * (rows > 1 ? 1.35 : 1.9)]); s._w = w; s._x = x; x += w; });
            row.forEach(function (s, j) {
              var k2 = r * per + j, w = s._w, N = 10, vtx = [], uv = [], idx = [], H = cvs.height, cx = k2 % COLS * CELL, cy = Math.floor(k2 / COLS) * CELL, mid = s._x + w / 2, i;
              function U(px) { return (cx + px) / cvs.width; } function V(py) { return 1 - (cy + py) / H; }
              for (i = 0; i <= N; i++) {
                var xx = s._x + w * i / N, y = smooth(pts, xx), bow = Math.sin(i / N * Math.PI) * 0.03;
                vtx.push(xx - mid, y + bow, z, xx - mid, y + UPY + bow, z + UPZ); uv.push(U(256 * i / N * 0.996 + 0.5), V(255), U(256 * i / N * 0.996 + 0.5), V(59));
                if (i) { var q = i * 2; idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
              }
              var nt = Math.min(4, s.names.length), tw2 = Math.min(0.42, (w - 0.1) / Math.max(1, nt));
              for (i = 0; i < nt; i++) {
                var lx = s._x + 0.06 + i * tw2, a = smooth(pts, lx + tw2 / 2) + UPY, base = vtx.length / 3, th = tw2 * 0.86, tx = lx - mid;
                vtx.push(tx, a - 0.02, z + UPZ, tx + tw2 * 0.94, a - 0.02, z + UPZ, tx, a + th * 0.82, z + UPZ - th * 0.5, tx + tw2 * 0.94, a + th * 0.82, z + UPZ - th * 0.5);
                uv.push(U(i * 64 + 3), V(55), U(i * 64 + 61), V(55), U(i * 64 + 3), V(1), U(i * 64 + 61), V(1)); idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
              }
              var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(vtx, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
              var mesh = new T.Mesh(geo, paper); mesh.position.x = mid; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.k = st.from + k2;
              root.add(mesh); ctx.pickables.push(mesh); panels.push({ mesh: mesh, lift: 0, k: st.from + k2, order: k2, w: w });
              pegs.push([s._x, smooth(pts, s._x), z]); if (j === row.length - 1) pegs.push([s._x + w, smooth(pts, s._x + w), z]);
              drawCell(k2, s, w);
            });
          }
          tex.dispose(); tex.needsUpdate = true;
          shadow = new T.InstancedMesh(new T.CylinderGeometry(0.018, 0.018, 1, 8), M.peg, Math.max(1, pegs.length));   // the stands that show the height
          var mm = new T.Matrix4(); pegs.forEach(function (p, i) { mm.makeScale(1, Math.max(0.01, p[1]), 1); mm.setPosition(p[0], p[1] / 2, p[2] - 0.03); shadow.setMatrixAt(i, mm); });
          shadow.castShadow = true; root.add(shadow);
          if (o.typewriter !== false && !st.from) {
            tw = machine(); var small = el.clientWidth < 620, ts = small ? 0.92 : 1.18; tw.scale.setScalar(ts);
            tw.position.set(small ? -1.5 : -span3 / 2 + 1.9, (rows - 1) * 0.95, small ? -3.1 : -3.0); tw.rotation.y = small ? 0.16 : 0.3; root.add(tw);
          }
          dirtyCam = true;
        }
        function frameCam() {   // stand where everything just fits, whatever the shape of the frame
          var cam = ctx.camera, ang = rows > 1 ? 0.5 : 0.4, box = new T.Box3(), pts = [], v = new T.Vector3(), i;
          root.updateMatrixWorld(true);
          panels.forEach(function (p) { p.mesh.geometry.computeBoundingBox(); var bb = p.mesh.geometry.boundingBox; [bb.min.x, bb.max.x].forEach(function (x) { pts.push([p.mesh.position.x + x, bb.min.y, bb.max.z], [p.mesh.position.x + x, bb.max.y + 0.25, bb.min.z], [p.mesh.position.x + x, 0, bb.max.z]); }); });
          if (tw) { box.setFromObject(tw); [box.min.x, box.max.x].forEach(function (x) { pts.push([x, box.max.y, box.min.z], [x, 0, box.max.z]); }); }
          var dir = new T.Vector3(0, Math.sin(ang), Math.cos(ang)), c = new T.Vector3(0, 0.8, 0), dist = 14;
          for (var pass = 0; pass < 14; pass++) {
            cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c); cam.updateMatrixWorld(true);
            var x0 = 9, x1 = -9, y0 = 9, y1 = -9;
            for (i = 0; i < pts.length; i++) { v.set(pts[i][0], pts[i][1], pts[i][2]).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
            var vh = Math.tan(cam.fov * Math.PI / 360) * dist, up = new T.Vector3(0, Math.cos(ang), -Math.sin(ang));
            c.x += (x0 + x1) / 2 * vh * cam.aspect; c.addScaledVector(up, (y0 + y1) / 2 * vh);
            dist *= Math.max(0.6, Math.min(1.6, Math.max((x1 - x0) / 1.9, (y1 - y0) / 1.86)));
          }
          dirtyCam = false;
        }
        make();
        if (document.fonts && document.fonts.load) document.fonts.load('700 21px "Courier Prime"').then(function () { api.redraw(); });
        build = { make: make, paint: function () { panels.forEach(function (p) { drawCell(p.order, list[p.k], p.w); }); tex.needsUpdate = true; } };
        var ray = new T.Raycaster(), mouse = new T.Vector2();
        function over(e) {
          var b = el.getBoundingClientRect(); mouse.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(mouse, ctx.camera);
          var hit = e.type === 'pointerleave' ? null : ray.intersectObjects(ctx.pickables)[0], k = hit ? hit.object.userData.k : -1;
          if (k !== st.hover) { st.hover = k; el.style.cursor = k >= 0 ? 'pointer' : ''; if (o.onhover) o.onhover(k); handle && handle.redraw(); }
        }
        el.addEventListener('pointermove', over); el.addEventListener('pointerleave', over);
        return {
          pick: function (m) { api.select(m.userData.k); if (o.onpick) o.onpick(m.userData.k); },
          resize: function () { var n = el.clientWidth < 620; if (n !== st.narrow) { st.narrow = n; st.from = 0; make(); if (o.onpage) o.onpage(); } dirtyCam = true; },
          frame: function (t, dt) {
            if (!seen) { seen = true; born = t; }   // the strip rolls out from the first drawn frame, however slow the start
            if (dirtyCam) frameCam();
            var age = ctx.still ? 99 : t - born, typing = age < 2.4;
            panels.forEach(function (p) {
              var inn = Math.max(0, Math.min(1, (age - 0.15 - p.order * 0.045) / 0.5)); inn = 1 - Math.pow(1 - inn, 3);
              var want = p.k === st.sel ? 0.42 : p.k === st.hover ? 0.16 : 0;
              p.lift += (want - p.lift) * (ctx.still ? 1 : Math.min(1, dt * 11));
              p.mesh.visible = inn > 0.001; p.mesh.scale.x = Math.max(0.001, inn);
              p.mesh.position.y = p.lift + (ctx.still ? 0 : Math.sin(t * 0.9 + p.order * 0.55) * 0.012); p.mesh.position.z = p.lift * 0.5;
            });
            if (tw) {
              var u = tw.userData, burst = typing || (t % 7 < 1.1), beat = Math.floor(t * 9), mm = new T.Matrix4();
              u.car.position.x = ctx.still ? 0 : typing ? 0.45 - age / 2.4 * 0.7 : -0.25 + Math.sin(t * 0.35) * 0.05;
              u.spots.forEach(function (p, i) { mm.makeTranslation(p[0], p[1] - (!ctx.still && burst && (beat * 7) % u.spots.length === i ? 0.05 : 0), p[2]); u.caps.setMatrixAt(i, mm); });
              u.caps.instanceMatrix.needsUpdate = true;
            }
          },
          dispose: function () { el.removeEventListener('pointermove', over); el.removeEventListener('pointerleave', over); mo.disconnect(); }
        };
      }
    });
    var mo = new MutationObserver(function () { if (build) { build.make(); handle.redraw(); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    api = {
      redraw: function () { if (build) build.paint(); if (handle) handle.redraw(); },
      select: function (k) { st.sel = k; if (k >= 0 && (k < st.from || k >= st.from + st.size)) api.page(Math.floor(k / st.size)); if (handle) handle.redraw(); },
      follow: function (n) { st.who = n || null; api.redraw(); },
      page: function (p) { var f = Math.max(0, Math.min(Math.floor((list.length - 1) / st.size), p)) * st.size; if (f !== st.from) { st.from = f; if (build) build.make(); if (handle) handle.redraw(); } if (o.onpage) o.onpage(); },
      info: function () { var narrow = el.clientWidth < 620; st.size = (narrow ? 6 : list.length <= 12 ? 12 : 13) * 3; return { from: st.from, to: Math.min(list.length, st.from + st.size), size: st.size, total: list.length }; },
      dispose: function () { mo.disconnect(); if (handle) handle.dispose(); }
    };
    return api;
  };

  /* ---------------------------------------------------------------- the Map tab */
  OS.tabs.map = function (el, T) {
    var list = OS.sceneList(T.P), sel = -1, who = null, strip = null, notes = OS.mapNotes(list);
    if (!list.length) {
      el.innerHTML = '<div class="ui-empty">' + UI.icon('film') + '<h3>The map draws itself from your scenes</h3><p>Write a scene heading in Pages, or add scene cards in the Storyline. Every scene becomes a panel: how long it is, who is in it, how tense it gets.</p>' +
        '<div class="ui-row" style="justify-content:center"><a class="ui-btn primary" href="#" data-go-tab="pages">' + UI.icon('pages') + 'Open the pages</a><a class="ui-btn" href="#" data-go-tab="storyline">' + UI.icon('layers') + 'Add scene cards</a></div></div>';
      return null;
    }
    var planned = list[0].planned, count = {};
    list.forEach(function (s) { s.names.forEach(function (n) { count[n] = (count[n] || 0) + 1; }); });
    var cast = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 10), longest = Math.max.apply(null, list.map(function (s) { return s.pages; }));
    el.innerHTML = '<div class="mp-head"><div><h2>Scene map</h2><p class="muted">' + (planned ? 'Drawn from your scene cards, because the pages have no scenes yet. ' : '') + 'Wider means longer. Higher means more tension. The tabs are the people in the scene.</p></div>' +
      '<div class="mp-page" data-pager></div></div>' +
      '<div class="mp-stage" data-strip></div>' +
      '<div class="mp-read"><div class="mp-sel" data-sel aria-live="polite"></div><div class="mp-says"><h3>What it shows</h3><ul>' +
      (notes.length ? notes.map(function (n, i) { return '<li><button type="button" data-says="' + i + '">' + esc(n.text) + '</button></li>'; }).join('') : '<li class="muted">Three scenes or more, and the map starts to talk.</li>') + '</ul></div></div>' +
      (cast.length ? '<div class="mp-cast" role="group" aria-label="Follow a character"><span>Follow</span>' + cast.map(function (n) { return '<button type="button" data-who="' + esc(n) + '" aria-pressed="false">' + esc(n) + ' <i>' + count[n] + '</i></button>'; }).join('') + '</div>' : '') +
      '<ol class="mp-list">' + list.map(function (s, k) {
        return '<li data-k="' + k + '"><button type="button" data-open="' + k + '"><b>' + s.n + '</b><span class="h">' + esc(s.short) + '</span><span class="p">' + (planned ? 'planned' : pp(s.pages)) + '</span>' +
          '<span class="bar" title="Length"><i style="width:' + Math.round(s.pages / longest * 100) + '%"></i></span><span class="bar t" title="Tension"><i style="width:' + Math.round(s.heat * 100) + '%"></i></span><span class="w">' + esc(s.names.slice(0, 4).join(', ')) + '</span></button></li>';
      }).join('') + '</ol><p class="os-help">Tension is an estimate from rules: how tense the relationships in the scene are, how far its card turns, and how people talk in it. Set tensions in Web and values on the cards to sharpen it.</p>';
    function drawSel() {
      var s = list[sel < 0 ? 0 : sel], box = el.querySelector('[data-sel]');
      box.innerHTML = '<h3>' + s.n + '. ' + esc(s.head.toUpperCase()) + '</h3><p>' + (planned ? 'Not written yet' : OS.cap(pp(s.pages)) + ', ' + UI.plural(s.words, 'word')) + (s.names.length ? ', with ' + esc(s.names.join(', ')) : ', nobody speaks') + '.</p>' +
        '<p class="muted">Tension ' + Math.round(s.heat * 10) + ' of 10' + (s.why.length ? ': ' + esc(s.why.join('; ')) + '.' : '. No strong signals.') + '</p>' +
        '<div class="ui-row"><button type="button" class="ui-btn primary" data-go="1">' + UI.icon(planned ? 'layers' : 'edit') + (planned ? 'Open the card' : 'Write in this scene') + '</button>' +
        '<button type="button" class="ui-btn" data-step="-1" aria-label="Previous scene">' + UI.icon('back') + '</button><button type="button" class="ui-btn" data-step="1" aria-label="Next scene">' + UI.icon('arrow') + '</button></div>';
      var g = box.querySelector('[data-go]'); g.removeAttribute('data-go'); g.setAttribute('data-write', '');
      el.querySelectorAll('.mp-list li').forEach(function (li, k) { li.classList.toggle('on', k === sel); li.classList.toggle('off', !!who && list[k].names.indexOf(who) < 0); });
    }
    function pick(k, from3d) { sel = Math.max(0, Math.min(list.length - 1, k)); if (!from3d) strip.select(sel); drawSel(); }
    function pager() {
      var i = strip ? strip.info() : { total: 0, size: 1 }, box = el.querySelector('[data-pager]'); if (!box) return;
      box.innerHTML = i.total <= i.size ? '' : '<button type="button" class="ui-btn sm" data-pg="-1"' + (i.from ? '' : ' disabled') + ' aria-label="Earlier scenes">' + UI.icon('back') + '</button><span>Scenes ' + (i.from + 1) + ' to ' + i.to + ' of ' + i.total + '</span><button type="button" class="ui-btn sm" data-pg="1"' + (i.to < i.total ? '' : ' disabled') + ' aria-label="Later scenes">' + UI.icon('arrow') + '</button>';
    }
    strip = OS.sceneStrip(el.querySelector('[data-strip]'), list, { onpick: function (k) { pick(k, true); }, onpage: function () { setTimeout(pager, 0); } });
    el.addEventListener('click', function (e) {
      var t;
      if (e.target.closest('[data-write]')) { var s = list[Math.max(0, sel)]; if (planned) T.go('storyline'); else T.go('pages', String(s.i)); return; }
      if ((t = e.target.closest('[data-step]'))) { pick(Math.max(0, sel) + +t.getAttribute('data-step')); return; }
      if ((t = e.target.closest('[data-pg]'))) { var i = strip.info(); strip.page(i.from / i.size + +t.getAttribute('data-pg')); return; }
      if ((t = e.target.closest('[data-says]'))) { var n = notes[+t.getAttribute('data-says')]; if (n.who) follow(n.who); pick(n.i); return; }
      if ((t = e.target.closest('[data-who]'))) { follow(who === t.getAttribute('data-who') ? null : t.getAttribute('data-who')); return; }
      if ((t = e.target.closest('[data-open]'))) { var k = +t.getAttribute('data-open'); if (k === sel) { el.querySelector('[data-write]').click(); return; } pick(k); el.querySelector('[data-strip]').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    });
    function follow(n) {
      who = n; strip.follow(n);
      el.querySelectorAll('[data-who]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-who') === n)); });
      drawSel();
    }
    drawSel(); pager();
    return { destroy: function () { strip.dispose(); } };
  };

  /* ---------------------------------------------------------------- the example on the landing page (an invented short) */
  var EX = [['INT. NIGHT FERRY - WHEELHOUSE', 0.8, ['ILZE'], 0.18, 90], ['EXT. CAR DECK - RAIN', 1.4, ['ILZE', 'TOMS'], 0.42, 190], ['INT. CANTEEN', 2.6, ['TOMS', 'RUTA', 'COOK'], 0.3, 420],
    ['INT. ENGINE ROOM', 0.6, ['ILZE'], 0.55, 70], ['INT. CABIN 12', 1.9, ['RUTA', 'TOMS'], 0.74, 300], ['EXT. CAR DECK - LATER', 1.1, ['ILZE', 'RUTA'], 0.5, 150], ['INT. WHEELHOUSE - STORM', 2.2, ['ILZE', 'TOMS', 'RUTA'], 1, 330],
    ['EXT. LIFEBOAT', 0.9, ['TOMS', 'RUTA'], 0.8, 120], ['EXT. HARBOUR - DAWN', 1.2, ['ILZE', 'RUTA'], 0.24, 140]];
  window.OSF.demoStrip = function (el, out, nav) {
    var list = EX.map(function (e, k) { return { n: k + 1, head: e[0], short: shortHead(e[0]), pages: e[1], names: e[2], heat: e[3], words: e[4], planned: false, why: [] }; });
    function say(k) { if (out) out.textContent = k < 0 ? 'Example: "The Night Ferry", an invented short in nine scenes. Pick one.' : 'Scene ' + list[k].n + ', ' + list[k].short + ': ' + pp(list[k].pages) + ', tension ' + Math.round(list[k].heat * 10) + ' of 10, with ' + list[k].names.join(' and ') + '.'; }
    var at = -1, strip = OS.sceneStrip(el, list, { onpick: function (k) { at = k; say(k); } });
    say(-1);
    if (nav) {
      nav.innerHTML = '<button type="button" class="ui-btn" data-step="-1" aria-label="Previous scene">' + UI.icon('back') + '</button><button type="button" class="ui-btn" data-step="1">Next scene' + UI.icon('arrow') + '</button><button type="button" class="ui-btn" data-who="ILZE" aria-pressed="false">Follow Ilze</button><button type="button" class="ui-btn" data-who="RUTA" aria-pressed="false">Follow Ruta</button>';
      nav.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-step')) { at = at < 0 ? (b.getAttribute('data-step') > 0 ? 0 : list.length - 1) : (at + +b.getAttribute('data-step') + list.length) % list.length; strip.select(at); say(at); return; }
        var on = b.getAttribute('aria-pressed') !== 'true'; nav.querySelectorAll('[data-who]').forEach(function (x) { x.setAttribute('aria-pressed', String(on && x === b)); }); strip.follow(on ? b.getAttribute('data-who') : null);
      };
    }
    return strip;
  };
})();
