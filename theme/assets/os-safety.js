/* os-safety.js: nothing a writer typed may get lost.
   1. OS.diff(a, b): what changed between two lists of script elements (Myers), used by the merge and by Drafts > Compare.
   2. OS.merge(base, mine, theirs): brings two versions of a project together. Different scenes, characters or fields merge;
      the same line changed on both sides is a clash, and then the writer decides (os-ui.js).
   3. OS.safe: a copy of unsaved work on this device (IndexedDB), written while typing and removed once the server has it. */
(function () {
  'use strict';
  var OS = window.OS = window.OS || {};
  var J = JSON.stringify;

  /* ---------------------------------------------------------------- 1. the difference between two scripts */
  function key(b) { return (b.t || '') + '|' + String(b.x || '').replace(/\s+/g, ' ').trim(); }
  /* -> [[op, a index, b index]] with op '=', '-' or '+'. */
  OS.diff = function (A, B) {
    var a = A.map(key), b = B.map(key), s = 0, ea = a.length, eb = b.length, out = [], tail = [];
    while (s < ea && s < eb && a[s] === b[s]) { out.push(['=', s, s]); s++; }
    while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; tail.push(['=', ea, eb]); }
    var n = ea - s, m = eb - s, MAX = Math.min(n + m, 2400), trace = [], v = {}, d, k, x, y, done = false;
    if (n && m) {
      v[1] = 0;
      for (d = 0; d <= MAX && !done; d++) {
        var snap = new Int32Array(2 * d + 3);
        for (k = -d - 1; k <= d + 1; k++) snap[k + d + 1] = v[k] == null ? -1 : v[k];
        trace.push(snap);
        for (k = -d; k <= d; k += 2) {
          x = k === -d || (k !== d && v[k - 1] < v[k + 1]) ? v[k + 1] : v[k - 1] + 1; y = x - k;
          while (x < n && y < m && a[s + x] === b[s + y]) { x++; y++; }
          v[k] = x;
          if (x >= n && y >= m) { done = true; break; }
        }
      }
    }
    var mid = [];
    if (done) {
      x = n; y = m;
      for (d = trace.length - 1; d >= 0; d--) {
        var V = trace[d], at = function (q) { return V[q + d + 1]; };
        k = x - y;
        var pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1, px = d ? at(pk) : 0, py = d ? px - pk : 0;
        while (x > px && y > py) { x--; y--; mid.push(['=', s + x, s + y]); }
        if (d) { if (x === px) { y--; mid.push(['+', s + x, s + y]); } else { x--; mid.push(['-', s + x, s + y]); } }
      }
      mid.reverse();
    } else {   // one side is empty there, or nearly everything changed
      for (k = s; k < ea; k++) mid.push(['-', k, s]);
      for (k = s; k < eb; k++) mid.push(['+', ea, k]);
    }
    return out.concat(mid, tail.reverse());
  };

  /* ---------------------------------------------------------------- 2. bringing two versions together */
  function hunks(base, next) {   // [{from, to, put}]: base[from..to) becomes put
    var list = [], cur = null;
    OS.diff(base, next).forEach(function (o) {
      if (o[0] === '=') { cur = null; return; }
      if (!cur) list.push(cur = { from: o[1], to: o[1], put: [] });
      if (o[0] === '-') cur.to = o[1] + 1; else cur.put.push(next[o[2]]);
    });
    return list;
  }
  function mergeScript(base, mine, theirs) {   // the merged list, or null when both changed the same place
    var M = hunks(base, mine), Th = hunks(base, theirs), out = [], i = 0, m = 0, t = 0;
    while (true) {
      var a = M[m], b = Th[t];
      if (!a && !b) break;
      if (a && b && !(a.to < b.from || b.to < a.from)) {
        if (a.from === b.from && a.to === b.to && J(a.put.map(key)) === J(b.put.map(key))) t++; else return null;
      }
      var h = !b || (a && a.from <= b.from) ? (m++, a) : (t++, b);
      while (i < h.from) out.push(base[i++]);
      out.push.apply(out, h.put); i = h.to;
    }
    while (i < base.length) out.push(base[i++]);
    return out;
  }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function byId(list) { var o = {}; list.forEach(function (x) { o[x.id] = x; }); return o; }
  function hasIds(v) { return Array.isArray(v) && v.every(function (x) { return isObj(x) && x.id; }); }
  var QUIET = { x: 1, y: 1, save_tag: 1, title_page: 1, table_read: 1, pages_backup: 1, stats: 1 };   // settings and positions: this window's
  function mergeVal(name, b, m, t, clash, path) {
    var jb = J(b), jm = J(m), jt = J(t);
    if (jm === jt || jt === jb) return m;
    if (jm === jb) return t;
    if (QUIET[name]) return m;
    if (name === 'script') {
      var s = mergeScript(b || [], m || [], t || []);
      if (s) return s;
      clash.push('the pages'); return m;
    }
    if (name !== 'chars' && name !== 'events' && isObj(m) && isObj(t)) return mergeObj(isObj(b) ? b : {}, m, t, clash, path);
    if (hasIds(m) && hasIds(t) && (hasIds(b) || !b)) {
      var B = byId(b || []), T = byId(t), M = byId(m), out = [];
      m.forEach(function (x) {
        if (T[x.id]) out.push(B[x.id] || J(x) === J(T[x.id]) ? mergeVal('item', B[x.id] || {}, x, T[x.id], clash, path || name) : x);
        else if (!B[x.id] || J(B[x.id]) !== J(x)) out.push(x);   // new here, or changed here and deleted there: keep it
      });
      t.forEach(function (x, i) {
        if (M[x.id] || (B[x.id] && J(B[x.id]) === J(x))) return;
        var prev = i ? out.map(function (o) { return o.id; }).indexOf(t[i - 1].id) : -1;
        out.splice(prev < 0 ? (i ? out.length : 0) : prev + 1, 0, x);
      });
      return out;
    }
    clash.push(path || name); return m;
  }
  function mergeObj(b, m, t, clash, path) {
    var out = {}, keys = {};
    [b, m, t].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var v = mergeVal(k, b[k], m[k], t[k], clash, path);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  var NAMES = { characters: 'a character', relations: 'a relationship', events: 'an event', scenes: 'a scene card', plants: 'a setup', logline_parts: 'the logline builder' };
  /* All three are {title, logline, ..., doc}. -> {value, clashes: ["the pages", "a character"]} */
  OS.merge = function (base, mine, theirs) {
    var clash = [], value = mergeObj(base, mine, theirs, clash, ''), seen = {};
    return { value: JSON.parse(J(value)), clashes: clash.map(function (c) { return NAMES[c] || (/^the /.test(c) ? c : 'the ' + c.replace(/_/g, ' ')); })
      .filter(function (c) { return seen[c] ? false : (seen[c] = 1); }) };
  };

  /* ---------------------------------------------------------------- 3. the copy on this device */
  var dbp = null, KEEP = 45 * 86400000, TAB = Math.random().toString(36).slice(2, 10);
  function db() {
    if (!dbp) dbp = new Promise(function (ok, no) {
      if (!window.indexedDB) return no(new Error('no IndexedDB'));
      var r = indexedDB.open('oscreenplay-safety', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('unsaved'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
    return dbp;
  }
  function tx(mode, run) {
    return db().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction('unsaved', mode), req = run(t.objectStore('unsaved'));
        t.oncomplete = function () { ok(req && req.result); }; t.onerror = t.onabort = function () { no(t.error || new Error('not stored')); };
      });
    });
  }
  OS.safe = {
    key: function (who, project) { return who + '|' + project + '|' + TAB; },
    /* resolves true when the copy is really on disk, false when this browser can't (private mode, full disk) */
    put: function (k, value) { return tx('readwrite', function (s) { return s.put(value, k); }).then(function () { return true; }, function (e) { console.warn('safety copy', e); return false; }); },
    drop: function (k) { return tx('readwrite', function (s) { return s.delete(k); }).catch(function () {}); },
    /* every unsaved copy of this project left by this or an earlier tab: [{key, value}], oldest first */
    find: function (who, project) {
      var from = who + '|' + project + '|', range = window.IDBKeyRange && IDBKeyRange.bound(from, from + '\uffff');
      return Promise.all([tx('readonly', function (s) { return s.getAllKeys(range); }), tx('readonly', function (s) { return s.getAll(range); })]).then(function (r) {
        return r[0].map(function (k, i) { return { key: k, value: r[1][i] }; }).filter(function (x) {
          if (x.value && Date.now() - x.value.at < KEEP) return true;
          OS.safe.drop(x.key); return false;
        }).sort(function (a, b) { return a.value.at - b.value.at; });
      }).catch(function () { return []; });
    }
  };
})();
