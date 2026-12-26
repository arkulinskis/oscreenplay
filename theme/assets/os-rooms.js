/* os-rooms.js: the rooms around the pages.
   OS.tabs.drafts    automatic copies and named drafts of a screenplay, compared with the pages line by line
   OS.tabs.readers   private reader links and the notes that came back
   OS.readerPage     what a reader sees at #read/<token>: one frozen copy of the pages, reactions and notes, no account
   OS.voiceTest      "Who said it?": the writer's own lines without the names */
(function () {
  'use strict';
  var OS = window.OS, SC = OS.script, esc = function (s) { return UI.esc(s); };
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function empty(icon, title, text) { return '<div class="ui-empty">' + UI.icon(icon) + '<h3>' + esc(title) + '</h3><p>' + text + '</p></div>'; }
  function offer(e, what) { if (e.code === 'lifetime' && window.OS_OFFER) { window.OS_OFFER(what); return true; } return false; }

  /* ---------------------------------------------------------------- what changed, as text with marks */
  function marked(a, b) {   // one line, word by word
    var A = a.split(/\s+/).map(function (w) { return { t: '', x: w }; }), B = b.split(/\s+/).map(function (w) { return { t: '', x: w }; }), out = '', mode = '=';
    function sw(m) { if (m === mode) return ''; var s = (mode === '-' ? '</del>' : mode === '+' ? '</ins>' : '') + ' ' + (m === '-' ? '<del>' : m === '+' ? '<ins>' : ''); mode = m; return s; }
    OS.diff(A, B).forEach(function (o, i) { var s = sw(o[0]); out += s || (i ? ' ' : ''); out += esc(o[0] === '+' ? B[o[2]].x : A[o[1]].x); });
    return out + sw('=');
  }
  function close(a, b) {   // similar enough to show as one edited line
    var A = a.toLowerCase().split(/\W+/), B = {}, n = 0; b.toLowerCase().split(/\W+/).forEach(function (w) { B[w] = 1; });
    A.forEach(function (w) { if (B[w]) n++; }); return n >= Math.max(1, A.length * 0.34);
  }
  OS.compareHtml = function (was, now) {
    var ops = OS.diff(was, now), rows = [], same = 0, i = 0, scenes = {}, scene = '', added = 0, removed = 0, open = '';
    function wordsOf(b) { return b.t === 'note' ? 0 : OS.words(b.x); }
    function flushSame() { if (same) rows.push('<p class="df-same">' + UI.plural(same, 'line') + ' the same</p>'); same = 0; }
    function head() { if (open !== scene) { flushSame(); rows.push('<h4>' + esc(scene || 'Before the first scene') + '</h4>'); open = scene; } }
    while (i < ops.length) {
      if (ops[i][0] === '=') { var b = now[ops[i][2]]; if (b.t === 'scene') { scene = String(b.x).toUpperCase(); } same++; i++; continue; }
      var del = [], ins = [];
      while (i < ops.length && ops[i][0] !== '=') { if (ops[i][0] === '-') del.push(was[ops[i][1]]); else ins.push(now[ops[i][2]]); i++; }
      if (ins[0] && ins[0].t === 'scene') scene = String(ins[0].x).toUpperCase(); else if (!ins.length && del[0].t === 'scene') scene = String(del[0].x).toUpperCase() + ' (gone)';
      head(); flushSame(); scenes[scene] = 1;
      del.forEach(function (x) { removed += wordsOf(x); }); ins.forEach(function (x) { added += wordsOf(x); });
      while (del.length || ins.length) {
        var a = del[0], c = ins[0];
        if (a && c && a.t === c.t && close(a.x, c.x)) { rows.push('<div class="df pg-b ' + esc(c.t) + '">' + marked(a.x, c.x) + '</div>'); del.shift(); ins.shift(); }
        else if (a && (!c || del.length >= ins.length)) { rows.push('<div class="df gone pg-b ' + esc(a.t) + '"><del>' + esc(a.x) + '</del></div>'); del.shift(); }
        else { rows.push('<div class="df new pg-b ' + esc(c.t) + '"><ins>' + esc(c.x) + '</ins></div>'); ins.shift(); }
      }
      if (/ \(gone\)$/.test(scene)) scene = '';
    }
    flushSame();
    return { html: rows.join(''), scenes: Object.keys(scenes).length, added: added, removed: removed };
  };

  /* ---------------------------------------------------------------- Drafts */
  var WHY = { session: 'Before a writing session', cut: 'Before a big cut', draft: 'Before a fresh draft replaced the pages', 'import': 'Before an import replaced the pages', restore: 'Before older pages came back', merge: 'Before two windows were brought together', conflict: 'The other version from two windows' };
  function when(iso) { var d = new Date(iso); return d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  OS.tabs.drafts = function (el, T) {
    var doc = T.doc, data = null, cur = null, dead = false;
    if (T.readonly) { el.innerHTML = empty('copy', 'Drafts come with your own copy', 'Make this sample yours, and every hour of writing keeps a copy you can compare and bring back.'); return null; }
    function row(d) {
      return '<li><button type="button" data-d="' + esc(d.id) + '" class="' + (cur && cur.id === d.id ? 'on' : '') + (d.auto ? ' auto' : '') + '"><b>' + esc(d.auto ? WHY[d.why] || 'Automatic copy' : d.label) + '</b><span>' + esc(when(d.created)) + ' · ' + UI.plural(d.words, 'word') + ', ' + UI.plural(d.scenes, 'scene') + '</span></button></li>';
    }
    function draw() {
      if (dead) return;
      if (!data) { el.innerHTML = '<div class="ui-skel" style="height:260px"></div>'; return; }
      var named = data.drafts.filter(function (d) { return !d.auto; }), auto = data.drafts.filter(function (d) { return d.auto; });
      el.innerHTML = '<div class="mp-head"><div><h2>Drafts</h2><p class="muted">Autosave keeps one version: the newest. Copies here stay as they were, whatever you do to the pages.</p></div></div>' +
        '<form class="dr-keep" data-keep><label class="ui-field"><span>Keep the screenplay as it is now</span><input type="text" name="label" maxlength="80" placeholder="Before the rewrite" required></label><button class="ui-btn primary" type="submit">' + UI.icon('copy') + 'Keep this draft</button></form>' +
        '<div class="dr-two"><nav class="dr-list" aria-label="Drafts"><h3>Named by you <span>' + named.length + (data.unlocked ? '' : ' of ' + data.limit) + '</span></h3>' + (named.length ? '<ul>' + named.map(row).join('') + '</ul>' : '<p class="muted small">None yet.</p>') +
        '<h3>Automatic <span>newest ' + data.keep_auto + '</span></h3>' + (auto.length ? '<ul>' + auto.map(row).join('') + '</ul>' : '<p class="muted small">The first one is made with your next hour of writing.</p>') + '</nav><div class="dr-cmp" data-cmp>' +
        '<p class="dr-hint">Pick a draft to see what changed between it and your pages.</p></div></div>';
      if (cur) drawCmp();
    }
    function drawCmp() {
      var box = el.querySelector('[data-cmp]'); if (!box || !cur) return;
      if (!cur.doc) { box.innerHTML = '<div class="ui-skel" style="height:200px"></div>'; return; }
      var was = cur.doc.script || [], c = OS.compareHtml(was, doc.script);
      box.innerHTML = '<h3>' + esc(cur.auto ? WHY[cur.why] || 'Automatic copy' : cur.label) + '</h3><p>' + (c.scenes ? 'Since this draft: <b>' + UI.plural(c.added, 'word') + ' added</b>, <b>' + c.removed + ' taken out</b>, in ' + UI.plural(c.scenes, 'scene') + '.' : 'The pages are the same as now.') + '</p>' +
        '<div class="ui-row dr-act">' + (c.scenes ? '<button type="button" class="ui-btn primary" data-back="pages">' + UI.icon('refresh') + 'Bring back these pages</button>' : '') +
        '<button type="button" class="ui-btn" data-back="all">Bring back everything</button><button type="button" class="ui-btn" data-back="own">Open as its own screenplay</button>' +
        (cur.auto ? '' : '<button type="button" class="ui-btn ghost" data-name>Rename</button>') + '<button type="button" class="ui-btn ghost" data-del>Delete</button></div>' +
        '<p class="os-help">"Everything" also brings back the cast, the web, both timelines and the cards. Either way the version you have now is kept here first.</p>' +
        (c.scenes ? '<div class="os-paper dr-paper">' + c.html + '</div>' : '');
    }
    function load() {
      return T.flush().then(function () { return UI.apiQuiet('list_drafts', T.P.id); }).then(function (r) { if (dead) return; data = r; doc = T.doc; draw(); }, function (e) {
        if (dead) return; el.innerHTML = empty('info', 'The drafts could not be loaded', esc(e.message)) + '<p style="text-align:center"><button type="button" class="ui-btn" data-retry>Try again</button></p>';
      });
    }
    function open(id) {
      cur = copy(data.drafts.filter(function (d) { return d.id === id; })[0]); draw();
      var want = id;
      UI.apiQuiet('get_draft', id).then(function (r) { if (dead || !cur || cur.id !== want) return; cur.doc = OS.normalize(r.doc); drawCmp(); }, function (e) { if (dead) return; cur = null; draw(); UI.toast(e.message, 'error'); });
      if (window.innerWidth < 860) setTimeout(function () { var c = el.querySelector('[data-cmp]'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
    }
    el.addEventListener('submit', function (e) {
      e.preventDefault(); if (!e.target.matches('[data-keep]')) return;
      var label = e.target.label.value.trim(), btn = e.target.querySelector('button'); if (!label) return;
      UI.busy(btn, T.flush().then(function () {
        if (!T.saved()) throw Object.assign(new Error('Your latest changes aren\'t saved online yet, so the draft would miss them. Try again in a moment.'), { expected: true });
        return UI.apiQuiet('save_draft', T.P.id, label);
      })).then(function (r) { data.drafts.unshift(r.draft); draw(); UI.toast('Kept: "' + label + '".', 'ok'); }, function (er) { if (!offer(er, 'Keeping more than 3 named drafts')) UI.toast(er.message, 'error'); });
    });
    el.addEventListener('click', function (e) {
      var t;
      if (e.target.closest('[data-retry]')) { data = null; draw(); load(); return; }
      if ((t = e.target.closest('[data-d]'))) { open(t.getAttribute('data-d')); return; }
      if ((t = e.target.closest('[data-back]')) && cur && cur.doc) {
        var how = t.getAttribute('data-back'), old = copy(cur.doc);
        if (how === 'own') {
          var P = copy({ title: (T.P.title + ' (' + (cur.auto ? 'copy' : cur.label) + ')').slice(0, 120), logline: T.P.logline, genre: T.P.genre, format: T.P.format, structure: T.P.structure, color: T.P.color, doc: old }); P.stats = OS.stats(P);
          UI.busy(t, UI.apiQuiet('create_project', P)).then(function (r) { UI.toast('"' + r.project.title + '" is on your desk.', 'ok'); UI.go('project', r.project.id, 'pages'); }, function (er) { UI.toast(er.message, 'error'); });
          return;
        }
        UI.busy(t, T.flush()).then(function () {
          T.snap('restore');
          if (how === 'pages') { T.doc.script = old.script; T.touch(); } else T.bringBack({ doc: old });
          return T.flush();
        }).then(function () { cur = null; UI.toast(how === 'pages' ? 'Those pages are back.' : 'That version is back.', 'ok', { label: 'Open the pages', run: function () { T.go('pages'); } }); if (!dead) load(); });
        return;
      }
      if (e.target.closest('[data-name]')) {
        var m = UI.modal('<h2>Rename this draft</h2><form class="ui-stack"><label class="ui-field"><span>Name</span><input type="text" name="n" maxlength="80" required value="' + esc(cur.label) + '"></label><div class="ui-row end"><button type="button" class="ui-btn ghost" data-close>Cancel</button><button class="ui-btn primary" type="submit">Save</button></div></form>');
        m.el.querySelector('form').addEventListener('submit', function (ev) { ev.preventDefault(); UI.apiQuiet('rename_draft', cur.id, ev.target.n.value).then(function (r) { m.close(); cur.label = r.draft.label; data.drafts.forEach(function (d) { if (d.id === cur.id) d.label = cur.label; }); draw(); }, function (er) { UI.toast(er.message, 'error'); }); });
        return;
      }
      if (e.target.closest('[data-del]')) {
        var id = cur.id;
        UI.confirm({ title: 'Delete this draft?', text: 'The copy goes for good. Your pages stay as they are.', ok: 'Delete', danger: true }).then(function (yes) {
          if (yes) UI.apiQuiet('delete_draft', id).then(function () { data.drafts = data.drafts.filter(function (d) { return d.id !== id; }); cur = null; draw(); }, function (er) { UI.toast(er.message, 'error'); });
        });
      }
    });
    draw(); load();
    return { destroy: function () { dead = true; } };
  };

  /* ---------------------------------------------------------------- Readers (the writer's side) */
  var KIND = { love: 'Loved it', lost: 'Lost me', slow: 'Dragged', stop: 'Stopped here', note: 'Note' };
  function linkOf(token) { return location.origin + location.pathname + '#read/' + token; }
  OS.tabs.readers = function (el, T) {
    var data = null, dead = false, showDone = false;
    if (T.readonly) { el.innerHTML = empty('chat', 'Readers come with your own copy', 'Make this sample yours, write a few pages, and send them to someone whose taste you trust.'); return null; }
    function sceneIndex(n) {   // the note's scene in today's pages: same heading, nearest to where it was
      var best = -1, k = 0, fall = -1;
      T.doc.script.forEach(function (b, i) { if (b.t !== 'scene') return; k++; if (k === n.scene) fall = i; if (n.head && String(b.x).trim().toUpperCase() === n.head.trim().toUpperCase() && (best < 0 || k <= n.scene)) best = i; });
      return best >= 0 ? best : fall;
    }
    function noteHtml(n) {
      return '<li class="rn' + (n.done ? ' done' : '') + '" data-n="' + esc(n.id) + '"><span class="rn-k ' + esc(n.kind) + '">' + esc(KIND[n.kind] || 'Note') + '</span><div><b>' + esc(n.name) + '</b> <span class="muted small">' + esc(UI.ago(n.created)) + (n.new ? ', new' : '') + '</span>' +
        (n.line ? '<blockquote>' + esc(n.line) + '</blockquote>' : '') + (n.text ? '<p>' + esc(n.text).replace(/\n/g, '<br>') + '</p>' : '') + '</div>' +
        '<div class="rn-act"><button type="button" class="ui-btn sm" data-done aria-pressed="' + !!n.done + '">' + UI.icon('check') + (n.done ? 'Handled' : 'Mark handled') + '</button><button type="button" class="ui-btn sm ghost" data-gone aria-label="Delete this note">' + UI.icon('trash') + '</button></div></li>';
    }
    function draw() {
      if (dead) return;
      if (!data) { el.innerHTML = '<div class="ui-skel" style="height:260px"></div>'; return; }
      var open = data.links.filter(function (l) { return l.open; }), closed = data.links.length - open.length, left = data.notes.filter(function (n) { return !n.done; }), show = showDone ? data.notes : left, by = {}, order = [], pages = SC.pages(T.doc.script);
      show.forEach(function (n) { var i = n.scene ? sceneIndex(n) : -1, k = n.scene ? (i >= 0 ? 'i' + i : 'h' + n.head) : 'all'; if (!by[k]) { by[k] = { i: i, head: n.scene ? (i >= 0 ? T.doc.script[i].x : n.head + ' (no longer in the pages)') : 'About the whole script', list: [] }; order.push(k); } by[k].list.push(n); });
      order.sort(function (a, b) { return by[a].i - by[b].i; });
      el.innerHTML = '<div class="mp-head"><div><h2>Readers</h2><p class="muted">Send the pages to someone you trust. They open a private link, read, and leave notes on scenes. No account, no app. They see the pages only: never your cast, timelines, notes to yourself or other screenplays.</p></div></div>' +
        (T.doc.script.length ? '<form class="dr-keep" data-new><label class="ui-field"><span>Who is it for? <em>(only you see this)</em></span><input type="text" name="label" maxlength="60" placeholder="Maya, from the writing group" required></label><button class="ui-btn primary" type="submit">' + UI.icon('link') + 'Make a private link</button></form><p class="os-help">The link holds the pages as they are now (' + pages + ' pp). You decide when a reader gets newer ones.' + (SC.titleInfo(T.P, '').blind ? ' Blind read is on, so your name isn\'t shown.' : '') + '</p>'
          : '<p class="dr-hint">There are no pages to send yet. Write or draft some in Pages first.</p>') +
        (open.length ? '<ul class="rl">' + open.map(function (l) {
          return '<li data-l="' + esc(l.id) + '"><div><b>' + esc(l.label) + '</b><span class="muted small">' + (l.opened ? 'Opened ' + UI.plural(l.opened, 'time') + ', last ' + esc(UI.ago(l.last_opened)) : 'Not opened yet') + '. Pages from ' + esc(when(l.shared)) + '.</span></div>' +
            '<div class="ui-row"><button type="button" class="ui-btn sm primary" data-copy>' + UI.icon('copy') + 'Copy the link</button><button type="button" class="ui-btn sm" data-fresh>' + UI.icon('refresh') + 'Send the newest pages</button><button type="button" class="ui-btn sm ghost" data-shut>Close the link</button></div></li>';
        }).join('') + '</ul>' : '') + (closed ? '<p class="os-help">' + UI.plural(closed, 'closed link') + '. Their notes stay below until you delete them.</p>' : '') +
        '<div class="rn-head"><h3>Notes</h3>' + (data.notes.length ? '<label class="ui-check"><input type="checkbox" data-showdone' + (showDone ? ' checked' : '') + '> Show handled ones (' + (data.notes.length - left.length) + ')</label>' : '') + '</div>' +
        (order.length ? order.map(function (k) { var g = by[k]; return '<section class="rn-scene"><h4>' + esc(g.head) + (g.i >= 0 ? ' <button type="button" class="ui-btn sm ghost" data-jumpto="' + g.i + '">' + UI.icon('edit') + 'Go to the scene</button>' : '') + '</h4><ul>' + g.list.map(noteHtml).join('') + '</ul></section>'; }).join('')
          : '<p class="dr-hint">' + (data.notes.length ? 'Every note is handled.' : 'Notes land here, scene by scene, as your readers write them.') + '</p>');
    }
    function load() { return UI.apiQuiet('list_readers', T.P.id).then(function (r) { if (dead) return; data = r; draw(); }, function (e) { if (!dead) el.innerHTML = empty('info', 'The reader links could not be loaded', esc(e.message)) + '<p style="text-align:center"><button type="button" class="ui-btn" data-retry>Try again</button></p>'; }); }
    function share(l) {
      var url = linkOf(l.token);
      var done = function () { UI.toast('Link copied. Send it to ' + l.label + '.', 'ok'); }, hand = function () { UI.modal('<h2>The link for ' + esc(l.label) + '</h2><input type="text" readonly value="' + esc(url) + '" onfocus="this.select()"><p class="muted">Copy it and send it any way you like.</p>'); };
      try { navigator.clipboard.writeText(url).then(done, hand); } catch (e) { hand(); }
    }
    function saved() { return T.flush().then(function () { if (!T.saved()) throw new Error('Your latest changes aren\'t saved online yet. Try again in a moment.'); }); }
    el.addEventListener('submit', function (e) {
      e.preventDefault(); if (!e.target.matches('[data-new]')) return;
      var v = e.target.label.value.trim(), b = e.target.querySelector('button'); if (!v) return;
      UI.busy(b, saved().then(function () { return UI.apiQuiet('create_reader_link', T.P.id, v); })).then(function (r) { data.links.unshift(r.link); draw(); share(r.link); }, function (er) { if (!offer(er, 'A second open reader link')) UI.toast(er.message, 'error'); });
    });
    el.addEventListener('change', function (e) { if (e.target.matches('[data-showdone]')) { showDone = e.target.checked; draw(); } });
    el.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var li = t.closest('[data-l]'), l = li && data.links.filter(function (q) { return q.id === li.getAttribute('data-l'); })[0], ni = t.closest('[data-n]'), n = ni && data.notes.filter(function (q) { return q.id === ni.getAttribute('data-n'); })[0];
      function fail(er) { UI.toast(er.message, 'error'); }
      if (t.matches('[data-retry]')) { data = null; draw(); load(); }
      else if (t.matches('[data-copy]')) share(l);
      else if (t.matches('[data-fresh]')) UI.busy(t, saved().then(function () { return UI.apiQuiet('refresh_reader_link', l.id); })).then(function (r) { Object.assign(l, r.link); draw(); UI.toast(l.label + ' now sees the newest pages.', 'ok'); }, fail);
      else if (t.matches('[data-shut]')) UI.confirm({ title: 'Close the link for ' + l.label + '?', text: 'The address stops working at once and the copy behind it is erased. Notes already written stay here. A closed link can\'t be opened again; you can always make a new one.', ok: 'Close the link', danger: true }).then(function (yes) { if (yes) UI.apiQuiet('close_reader_link', l.id).then(function (r) { Object.assign(l, r.link); draw(); UI.toast('Closed.', 'ok'); }, fail); });
      else if (t.matches('[data-done]')) UI.apiQuiet('set_note_done', n.id, !n.done).then(function () { n.done = !n.done; draw(); }, fail);
      else if (t.matches('[data-gone]')) UI.confirm({ title: 'Delete this note?', ok: 'Delete', danger: true }).then(function (yes) { if (yes) UI.apiQuiet('delete_note', n.id).then(function () { data.notes.splice(data.notes.indexOf(n), 1); draw(); }, fail); });
      else if (t.matches('[data-jumpto]')) T.go('pages', t.getAttribute('data-jumpto'));
    });
    draw(); load();
    return { destroy: function () { dead = true; } };
  };

  /* ---------------------------------------------------------------- the reader's page */
  function readerKey() {
    var k = UI.store.get('reader-key', null);
    if (!k || !/^[A-Za-z0-9_-]{16,64}$/.test(k)) { var a = new Uint8Array(24); crypto.getRandomValues(a); k = Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); UI.store.set('reader-key', k); }
    return k;
  }
  OS.readerPage = function (el, token, onTitle) {
    var key = readerKey(), pages = null, notes = [], owner = false;
    function mine(scene, kind) { return notes.filter(function (n) { return n.scene === scene && n.kind === kind; }); }
    function bar(scene) {
      return '<div class="rd-bar" data-scene="' + scene + '"><span>This scene:</span>' + ['love', 'lost', 'slow', 'stop'].map(function (k) { return '<button type="button" data-kind="' + k + '" aria-pressed="' + !!mine(scene, k).length + '">' + KIND[k] + '</button>'; }).join('') +
        '<button type="button" data-write>' + UI.icon('edit') + 'Write a note</button><div class="rd-mine" data-mine>' + list(scene) + '</div></div>';
    }
    function list(scene) {
      return mine(scene, 'note').map(function (n) { return '<div class="rd-note" data-n="' + esc(n.id) + '">' + (n.line ? '<blockquote>' + esc(n.line) + '</blockquote>' : '') + '<p>' + esc(n.text).replace(/\n/g, '<br>') + '</p><button type="button" data-undo aria-label="Take this note back">' + UI.icon('x') + '</button></div>'; }).join('');
    }
    function draw() {
      var n = 0, html = '', open = false;
      pages.script.forEach(function (b) {
        if (b.t === 'scene') { if (open) html += bar(n); n++; open = true; }
        html += '<div class="pg-b ' + esc(b.t) + '" data-line="' + n + '"' + (b.t === 'scene' ? ' id="rs-' + n + '"' : '') + '>' + esc(b.t === 'paren' ? SC.printText(b) : b.x) + '</div>';
      });
      if (open) html += bar(n);
      el.innerHTML = '<div class="rd-top"><h1>' + esc(pages.title) + '</h1><p>' + (pages.by ? 'written by ' + esc(pages.by) + '. ' : '') + SC.paginate(pages.script, {}).count + ' pages, ' + UI.plural(n, 'scene') + '.</p>' +
        (owner ? '<p class="rd-own">This is your own link, exactly as a reader sees it. Your visits aren\'t counted.</p>' : '') +
        '<div class="rd-who"><label class="ui-field"><span>Your name, so the writer knows whose note it is</span><input type="text" data-name maxlength="60" autocomplete="name" value="' + esc(UI.store.get('reader-name', '') || '') + '"></label>' +
        '<p>Read, and react under any scene. Click a line to write about that line. The writer sees your notes, the name you give here, and that the link was opened. Nothing else is kept, and other readers can\'t see your notes.</p></div></div>' +
        '<div class="os-paper pg-paper rd-paper">' + html + '</div><div class="rd-end"><h2>That was the last page.</h2><p>One sentence about the whole script helps more than you think.</p><div data-scene="0"><button type="button" class="ui-btn primary" data-write>' + UI.icon('edit') + 'Write about the whole script</button><div class="rd-mine" data-mine>' + list(0) + '</div></div></div>';
    }
    function send(scene, note, btn) {
      var nm = el.querySelector('[data-name]').value.trim(); UI.store.set('reader-name', nm);
      note.scene = scene; note.name = nm;
      return UI.busy(btn, UI.apiQuiet('add_reader_note', token, key, note)).then(function (r) { notes = notes.filter(function (n) { return n.id !== r.note.id; }).concat([r.note]); return r.note; });
    }
    function fail(e) { UI.toast(e.message || 'That didn\'t work. Try again.', 'error'); }
    function write(scene, line) {
      var head = scene ? el.querySelector('#rs-' + scene).textContent : 'The whole script';
      var m = UI.modal('<h2>A note for the writer</h2><p class="muted">' + esc(head) + '</p>' + (line ? '<blockquote class="rd-q">' + esc(line) + '</blockquote>' : '') + '<form class="ui-stack"><label class="ui-field"><span>What did you feel or miss here?</span><textarea name="t" rows="5" maxlength="1500" required></textarea></label><div class="ui-row end"><button type="button" class="ui-btn ghost" data-close>Cancel</button><button type="submit" class="ui-btn primary">Send the note</button></div></form>');
      m.el.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault(); var tx = e.target.t.value.trim(); if (!tx) return;
        send(scene, { kind: 'note', text: tx, line: line || '' }, e.target.querySelector('[type=submit]')).then(function () { m.close(); el.querySelector('[data-scene="' + scene + '"] [data-mine]').innerHTML = list(scene); UI.toast('Sent. Thank you.', 'ok'); }, fail);   // a failed note stays in the box
      });
    }
    el.addEventListener('click', function (e) {
      var t = e.target.closest('button'), box = e.target.closest('[data-scene]'), scene = box ? +box.getAttribute('data-scene') : 0;
      if (t && t.matches('[data-again]')) { load(); return; }
      if (t && t.matches('[data-kind]')) {
        var k = t.getAttribute('data-kind'), had = mine(scene, k)[0];
        (had ? UI.busy(t, UI.apiQuiet('delete_reader_note', token, key, had.id)).then(function () { notes.splice(notes.indexOf(had), 1); }) : send(scene, { kind: k }, t)).then(function () { t.setAttribute('aria-pressed', String(!had)); }, fail); return;
      }
      if (t && t.matches('[data-write]')) { write(scene, ''); return; }
      if (t && t.matches('[data-undo]')) { var id = t.closest('[data-n]').getAttribute('data-n'); UI.busy(t, UI.apiQuiet('delete_reader_note', token, key, id)).then(function () { notes = notes.filter(function (n) { return n.id !== id; }); box.querySelector('[data-mine]').innerHTML = list(scene); }, fail); return; }
      var l = e.target.closest('[data-line]'); if (l && !String(window.getSelection())) write(+l.getAttribute('data-line'), l.textContent.slice(0, 200));
    });
    function load() {
      el.innerHTML = '<div class="ui-skel" style="height:420px"></div>';
      UI.apiQuiet('open_reader', token, key).then(function (r) { pages = r.pages; owner = r.owner;
        var heads = pages.script.filter(function (b) { return b.t === 'scene'; }).map(function (b) { return b.x.trim(); });
        notes = r.notes.map(function (n) {   // newer pages may have moved the scene: follow its heading
          if (n.scene && n.head && heads[n.scene - 1] !== n.head) heads.forEach(function (h, i) { if (h === n.head) n.scene = i + 1; });
          return n;
        });
        draw(); onTitle(pages.title); }, function (e) {
        el.innerHTML = empty('lock', e.expected ? 'These pages aren\'t here' : 'The pages could not be loaded', esc(e.expected ? e.message : 'Check your connection and try again.')) + (e.expected ? '' : '<p style="text-align:center"><button type="button" class="ui-btn" data-again>Try again</button></p>');
      });
    }
    load();
  };

  /* ---------------------------------------------------------------- Who said it? */
  function lines(script) {
    var out = [], who = null;
    script.forEach(function (b, i) {
      if (b.t === 'character') who = String(b.x || '').replace(/\s*\(.*\)\s*$/, '').trim().toUpperCase();
      else if (b.t === 'dialogue') { if (who && OS.words(b.x) >= 4) out.push({ who: who, x: b.x, i: i }); } else if (b.t !== 'paren') who = null;
    });
    return out;
  }
  function habits(ls) { var w = 0, q = 0, c = 0; ls.forEach(function (l) { w += OS.words(l.x); if (/\?/.test(l.x)) q++; if (/\b\w+['’](t|s|re|ll|ve|d|m)\b/i.test(l.x)) c++; }); return { len: Math.round(w / ls.length), q: Math.round(q / ls.length * 100), c: Math.round(c / ls.length * 100) }; }
  OS.voiceTest = function (T) {
    var all = lines(T.doc.script), by = {}; all.forEach(function (l) { (by[l.who] = by[l.who] || []).push(l); });
    var cast = Object.keys(by).filter(function (n) { return by[n].length >= 3; }).sort(function (a, b) { return by[b].length - by[a].length; }).slice(0, 4);
    if (cast.length < 2) { UI.modal('<h2>Who said it?</h2><p>The test needs two characters with at least three longer lines each. Write a little more dialogue and come back.</p><div class="ui-row end"><button class="ui-btn primary" data-close>Back to the pages</button></div>'); return; }
    var bag = []; cast.forEach(function (n) { OS.shuffle(by[n].slice()).slice(0, Math.ceil(10 / cast.length)).forEach(function (l) { bag.push(l); }); });
    bag = OS.shuffle(bag).slice(0, 10);
    var k = 0, wrong = [], m = UI.modal('<div data-vt></div>', { wide: true }), box = m.el.querySelector('[data-vt]');
    function ask() {
      var l = bag[k];
      box.innerHTML = '<h2>Who said it?</h2><p class="muted">Line ' + (k + 1) + ' of ' + bag.length + '. Your own dialogue, without the name. If you hesitate, a reader will too.</p><blockquote class="vt-line">' + esc(l.x) + '</blockquote><div class="vt-who">' + cast.map(function (n) { return '<button type="button" class="ui-btn" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div><p data-vsay aria-live="polite"></p>';
    }
    function end() {
      var right = bag.length - wrong.length, mix = {}, worst = null;
      wrong.forEach(function (w) { var p = [w.l.who, w.said].sort().join(' and '); mix[p] = (mix[p] || 0) + 1; if (!worst || mix[p] > mix[worst]) worst = p; });
      box.innerHTML = '<h2>' + right + ' of ' + bag.length + '</h2><p>' + (right === bag.length ? 'Every voice is its own. That is rare.' : right >= bag.length * 0.7 ? 'The voices hold up, with a few lines that could be anyone\'s.' : 'These people sound alike. Give each a habit of speech: length, questions, politeness, words only they use.') + (worst && mix[worst] > 1 ? ' You mixed up <b>' + esc(worst) + '</b> ' + mix[worst] + ' times.' : '') + '</p>' +
        '<table class="vt-tab"><thead><tr><th>Voice</th><th>Words a line</th><th>Asks</th><th>Contractions</th></tr></thead><tbody>' + cast.map(function (n) { var h = habits(by[n]); return '<tr><th>' + esc(n) + '</th><td>' + h.len + '</td><td>' + h.q + '%</td><td>' + h.c + '%</td></tr>'; }).join('') + '</tbody></table>' +
        (wrong.length ? '<h3>Lines worth another look</h3><ul class="vt-miss">' + wrong.map(function (w) { return '<li><button type="button" data-line="' + w.l.i + '">' + esc(w.l.x) + '</button><span class="muted small">' + esc(w.l.who) + ', you said ' + esc(w.said) + '</span></li>'; }).join('') + '</ul>' : '') +
        '<div class="ui-row end"><button class="ui-btn" data-again>Ten more</button><button class="ui-btn primary" data-close>Back to the pages</button></div>';
    }
    box.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-n]'))) {
        var l = bag[k], said = t.getAttribute('data-n'), ok = said === l.who; if (!ok) wrong.push({ l: l, said: said });
        box.querySelectorAll('[data-n]').forEach(function (b) { b.disabled = true; if (b.getAttribute('data-n') === l.who) b.classList.add('primary'); });
        box.querySelector('[data-vsay]').textContent = ok ? 'Yes, ' + l.who + '.' : 'That was ' + l.who + '.';
        setTimeout(function () { if (++k < bag.length) ask(); else end(); }, ok ? 650 : 1300); return;
      }
      if ((t = e.target.closest('[data-line]'))) { m.close(); T.go('pages', t.getAttribute('data-line')); return; }
      if (e.target.closest('[data-again]')) { m.close(); OS.voiceTest(T); }
    });
    ask();
  };
})();
