/* os-fdx.js: scripts in and out. Final Draft (.fdx) and Fountain files are read here in the browser; the file itself never
   goes to the server, only the script elements that come out of it.
   Final Draft publishes no schema for .fdx. What is used here was checked against files saved by Final Draft and Fade In and
   the FDX_SPEC of open-fdx-toolkit: FinalDraft > Content > Paragraph[Type] > Text, DualDialogue and ScriptNote inside a
   Paragraph, TitlePage > Content.
   Safety: a file with a DOCTYPE or an ENTITY is refused before parsing (no external entities, no entity bombs), there is a
   size limit, and only text is taken out of the XML. */
(function () {
  'use strict';
  var OS = window.OS, SC = OS.script, IO = OS.io = {};
  var MAX = 12 * 1024 * 1024, MAX_ELEMENTS = 30000;
  var TYPE = { 'scene heading': 'scene', action: 'action', general: 'action', character: 'character', parenthetical: 'paren', dialogue: 'dialogue', singing: 'dialogue', lyrics: 'dialogue', transition: 'transition', shot: 'shot' };
  function clean(s) { return String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufeff]/g, '').replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(/\u00a0/g, ' ').replace(/ {2,}/g, ' ').trim(); }
  function kids(el, name) { return Array.prototype.filter.call(el.children, function (c) { return c.nodeName === name; }); }
  function words(p) { return clean(kids(p, 'Text').map(function (t) { return /AllCaps/.test(t.getAttribute('Style') || '') ? t.textContent.toUpperCase() : t.textContent; }).join('')); }
  function bad(msg) { var e = new Error(msg); e.expected = true; return e; }

  /* .fdx text -> {title, by, blocks, dual, other: {"Cast List": 2}} ; throws an Error the writer can read */
  IO.readFdx = function (text) {
    text = String(text || '').replace(/^\ufeff/, '');
    if (text.length > MAX) throw bad('That file is too big (12 MB at most).');
    if (/<!\s*(DOCTYPE|ENTITY)/i.test(text)) throw bad('This file has XML instructions a Final Draft script never has, so it was not opened.');
    var x = new DOMParser().parseFromString(text, 'application/xml'), root = x.documentElement;
    if (!root || root.nodeName !== 'FinalDraft' || x.getElementsByTagName('parsererror').length) throw bad('This doesn\'t look like a Final Draft (.fdx) script. In Final Draft: File, Save As, Final Draft Document (.fdx).');
    var content = kids(root, 'Content')[0], out = { title: '', by: '', contact: '', blocks: [], dual: 0, other: {} };
    if (!content) throw bad('There is no script inside this Final Draft file.');
    function para(p, inner) {
      if (out.blocks.length > MAX_ELEMENTS) throw bad('This script is longer than any screenplay should be. Split it first.');
      var type = p.getAttribute('Type') || 'Action', t = TYPE[type.toLowerCase()];
      kids(p, 'ScriptNote').forEach(function (n) { var s = clean(kids(n, 'Paragraph').map(words).join(' ')) || clean(n.getAttribute('Name')); if (s) out.blocks.push({ t: 'note', x: s }); });
      if (!inner) kids(p, 'DualDialogue').forEach(function (d) { out.dual++; kids(d, 'Paragraph').forEach(function (q) { para(q, true); }); });
      var s = words(p);
      if (!s) return;
      if (!t) { out.other[type] = (out.other[type] || 0) + 1; t = 'action'; }
      if (t === 'paren' && !/^\(/.test(s)) s = '(' + s.replace(/\)$/, '') + ')';
      out.blocks.push({ t: t, x: s });
    }
    kids(content, 'Paragraph').forEach(function (p) { para(p); });
    var tp = kids(root, 'TitlePage')[0], tc = tp && kids(tp, 'Content')[0];
    if (tc) {
      var lines = kids(tc, 'Paragraph').map(words).filter(Boolean);
      out.title = lines[0] || '';
      lines.some(function (l, i) {
        var m = l.match(/^(?:written|screenplay|teleplay|story|script)?\s*by:?\s*(.*)$/i); if (!i || !m) return false;
        out.by = m[1] || lines[i + 1] || ''; return true;
      });
      out.contact = lines.slice(1).filter(function (l) { return l !== out.by && (/@[\w-]+\./.test(l) || /\+?\d[\d\s().-]{7,}\d/.test(l)); }).slice(0, 3).join('\n');
    }
    return out;
  };

  function x(s) { return clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var NAME = { scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition', shot: 'Shot' };
  IO.writeFdx = function (project, author) {
    var tp = SC.titleInfo(project, author), rows = [], n = 0, waiting = [];
    function noteXml(s) { return '      <ScriptNote Author="" Color="#000000000000" Name="" Type="">\n        <Paragraph><Text>' + x(s) + '</Text></Paragraph>\n      </ScriptNote>\n'; }
    (project.doc.script || []).forEach(function (b) {
      if (!clean(b.x)) return;
      if (b.t === 'note') { waiting.push(b.x); return; }
      var t = NAME[b.t] ? b.t : 'action';
      rows.push('    <Paragraph' + (t === 'scene' ? ' Number="' + (++n) + '"' : '') + ' Type="' + NAME[t] + '">\n' + waiting.map(noteXml).join('') + '      <Text>' + x(SC.printText({ t: t, x: b.x })) + '</Text>\n    </Paragraph>');
      waiting = [];
    });
    if (waiting.length) rows.push('    <Paragraph Type="General">\n' + waiting.map(noteXml).join('') + '      <Text></Text>\n    </Paragraph>');
    function line(s, al) { return '      <Paragraph Alignment="' + (al || 'Center') + '"><Text>' + x(s) + '</Text></Paragraph>'; }
    var t = []; for (var i = 0; i < 16; i++) t.push(line(''));
    t.push(line((project.title || 'Untitled').toUpperCase()), line(''), line(''));
    if (!tp.blind && tp.by) t.push(line('Written by'), line(''), line(tp.by));
    for (i = 0; i < 14; i++) t.push(line('', 'Left'));
    if (tp.draft) t.push(line(tp.draft, 'Left'));
    if (!tp.blind) (tp.contact + '\n' + tp.reg).split(/\n/).forEach(function (l) { if (l.trim()) t.push(line(l, 'Left')); });
    return '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n\n  <Content>\n' + rows.join('\n') + '\n  </Content>\n\n  <TitlePage>\n    <Content>\n' + t.join('\n') + '\n    </Content>\n  </TitlePage>\n\n</FinalDraft>\n';
  };

  /* Fountain's title page (the script itself: SC.parseFountain) */
  IO.readFountain = function (text) {
    text = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    var out = { title: '', by: '', contact: '', blocks: SC.parseFountain(text), dual: (text.match(/^\s*[^a-z\n]+\^\s*$/gm) || []).length, other: {} }, key = '';
    out.blocks.forEach(function (b) { if (b.t === 'character') b.x = b.x.replace(/\s*\^\s*$/, ''); });
    if (/^\s*title\s*:/i.test(text)) text.split(/\n\s*\n/)[0].split('\n').forEach(function (l) {
      var m = l.match(/^([A-Za-z ]+):\s*(.*)$/), v = m ? m[2] : l.trim(); if (m) key = m[1].trim().toLowerCase();
      v = v.replace(/^[_*]+|[_*]+$/g, '').trim(); if (!v) return;
      if (key === 'title') out.title = (out.title + ' ' + v).trim(); else if (/^authors?$/.test(key)) out.by = (out.by + ' ' + v).trim(); else if (key === 'contact') out.contact = (out.contact + '\n' + v).trim();
    });
    return out;
  };
  /* A File -> promise of the same shape, plus {name, kind} */
  IO.readFile = function (f) {
    var ext = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1] || ''; ext = ext.toLowerCase();
    var no = { pdf: 'A PDF is a picture of the pages. Open the script in the app you wrote it in and save it as .fdx or .fountain.', fdr: 'This is the old Final Draft format (before version 8). Open it in Final Draft and save it as .fdx.', fadein: 'Fade In files can\'t be opened directly. In Fade In: File, Export, Final Draft (.fdx) or Fountain.',
      celtx: 'Celtx files can\'t be opened directly. Export the script as .fdx or plain text first.', docx: 'Word files don\'t say which line is dialogue. Save it as plain text (.txt) and try again.', doc: 'Save it as plain text (.txt) and try again.', highland: 'In Highland: File, Export, Fountain or Final Draft.' };
    if (no[ext]) return Promise.reject(bad(no[ext]));
    if (f.size > MAX) return Promise.reject(bad('That file is too big (12 MB at most).'));
    return f.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), enc = u[0] === 0xff && u[1] === 0xfe ? 'utf-16le' : u[0] === 0xfe && u[1] === 0xff ? 'utf-16be' : 'utf-8', text = new TextDecoder(enc).decode(buf);
      if (enc === 'utf-8' && ext !== 'fdx' && text.indexOf('\ufffd') >= 0) text = new TextDecoder('windows-1252').decode(buf);
      var xml = ext === 'fdx' || /^\s*(<\?xml[^>]*>\s*)?<FinalDraft/i.test(text.slice(0, 400)), r = xml ? IO.readFdx(text) : IO.readFountain(text);
      if (!r.blocks.length) throw bad('There is no script text in that file.');
      r.name = f.name; r.kind = xml ? 'Final Draft' : 'Fountain or plain text';
      if (!r.title) r.title = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
      return r;
    });
  };
  IO.facts = function (r) {   // what came along, for the preview
    var cast = Object.keys(SC.characterLines(r.blocks)), n = r.blocks.filter(function (b) { return b.t === 'scene'; }).length, out = [], notes = r.blocks.filter(function (b) { return b.t === 'note'; }).length;
    out.push(SC.paginate(r.blocks, {}).count + ' pages, ' + UI.plural(n, 'scene') + ', ' + UI.plural(cast.length, 'speaking character') + (notes ? ', ' + UI.plural(notes, 'note') : '') + '.');
    if (r.dual) out.push(UI.plural(r.dual, 'side-by-side dialogue') + ' will read one after the other: that layout isn\'t supported here.');
    var o = Object.keys(r.other); if (o.length) out.push('Kept as action lines: ' + o.slice(0, 4).join(', ') + '.');
    if (!n) out.push('No scene headings were found. Lines that start with INT. or EXT. become scenes.');
    return out;
  };

  /* An imported script as a whole new project: the cast from the cues, a scene card per heading, each on its nearest beat. */
  IO.project = function (r) {
    var doc = OS.newDoc(), lines = SC.characterLines(r.blocks), pages = SC.pages(r.blocks), fmt = pages < 45 ? 'short' : 'feature', structure = 'three', beats = OS.beatsOf(structure), id = {};
    Object.keys(lines).sort(function (a, b) { return lines[b].words - lines[a].words; }).slice(0, 40).forEach(function (n, i) {
      var c = OS.blankCharacter(i ? 'supporting' : 'protagonist'); c.name = n.toLowerCase().replace(/(^|[\s.'’-])([^\s])/g, function (m, a, b) { return a + b.toUpperCase(); }); id[n] = c.id; doc.characters.push(c);
    });
    var total = Math.max(1, r.blocks.length), cur = null, who = null;
    doc.script = r.blocks.map(function (b, i) {
      var nb = { t: b.t, x: b.x };
      if (b.t === 'scene') {
        cur = OS.ui.newScene(beats[0].k); cur.heading = b.x.toUpperCase().slice(0, 120); cur.done = true;
        beats.forEach(function (q) { if (q.pct <= i / total + 0.02) cur.beat = q.k; });
        doc.scenes.push(cur); nb.s = cur.id;
      } else if (cur && b.t === 'action' && !cur.summary) cur.summary = b.x.length > 180 ? b.x.slice(0, 177).replace(/\s+\S*$/, '') + '…' : b.x;
      else if (cur && b.t === 'character') { who = id[b.x.replace(/\s*\(.*\)\s*$/, '').trim().toUpperCase()]; if (who && cur.chars.indexOf(who) < 0) cur.chars.push(who); }
      return nb;
    });
    if (r.by || r.contact) doc.title_page = { by: r.by || undefined, contact: r.contact || undefined };
    var P = { title: r.title.slice(0, 120), logline: '', genre: '', format: fmt, structure: structure, color: 'ink', doc: JSON.parse(JSON.stringify(doc)) };
    P.stats = OS.stats(P); return P;
  };
  IO.save = function (name, text, ext, type) {
    name = String(name || 'screenplay').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'screenplay';
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name + '.' + ext;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    UI.toast('Downloaded ' + name + '.' + ext, 'ok');
  };

  /* The Desk's "Bring a script": pick a file, see what came along, make the project. go(project id) opens it. */
  window.OSF.bringScript = function (go) {
    var got = null, m = UI.modal('<h2>Bring a script you already have</h2><p class="muted">Final Draft (.fdx), Fountain (.fountain) or plain text. Final Draft, Fade In, WriterDuet, Arc Studio, Highland and Celtx can save at least one of these. The file is read on this device.</p>' +
      '<label class="io-drop" data-drop><input type="file" accept=".fdx,.fountain,.spmd,.txt,text/plain" data-file>' + UI.icon('upload') + '<b>Choose a file</b><span>or drop it here</span></label><div data-found aria-live="polite"></div>' +
      '<div class="ui-row end" style="margin-top:16px"><button class="ui-btn ghost" data-close>Cancel</button><button class="ui-btn primary" data-make disabled>Make a screenplay from it</button></div>', { wide: true });
    var found = m.el.querySelector('[data-found]'), make = m.el.querySelector('[data-make]'), drop = m.el.querySelector('[data-drop]');
    function take(f) {
      if (!f) return;
      make.disabled = true; got = null; found.innerHTML = '<p class="muted">Reading ' + UI.esc(f.name) + '…</p>';
      IO.readFile(f).then(function (r) {
        got = r; make.disabled = false; var talk = SC.characterLines(r.blocks), top = Object.keys(talk).sort(function (a, b) { return talk[b].words - talk[a].words; })[0];
        found.innerHTML = '<div class="io-found"><h3>' + UI.esc(r.title) + '</h3><p>' + IO.facts(r).map(UI.esc).join('<br>') + '</p><p class="muted">You also get a scene card for every scene' + (top ? ' and a cast to fill in. ' + UI.esc(top) + ' talks most, so that part starts as the protagonist (change it in Cast).' : '.') + '</p></div>';
      }, function (e) { found.innerHTML = '<p class="io-bad">' + UI.icon('info') + '<span>' + UI.esc(e.expected ? e.message : 'That file could not be read.') + '</span></p>'; if (!e.expected) console.warn(e); });
    }
    m.el.querySelector('[data-file]').addEventListener('change', function (e) { take(e.target.files[0]); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); });
    make.addEventListener('click', function () {
      if (!got) return;
      UI.busy(make, UI.apiQuiet('create_project', IO.project(got))).then(function (r) { m.close(); UI.toast('"' + r.project.title + '" is on your desk.', 'ok'); go(r.project.id); },
        function (e) { found.insertAdjacentHTML('beforeend', '<p class="io-bad">' + UI.icon('info') + '<span>' + UI.esc(e.message) + '</span></p>'); });
    });
    return { take: take };
  };
})();
