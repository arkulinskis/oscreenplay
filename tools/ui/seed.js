/* For screenshots of member pages: sign up a fresh account and add one item. Resolves to window.SEED.
   Extend it so every member page has something to show (the app's own main objects). */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 30000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  function type(input, value) {
    input.focus(); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  try {
    if (location.hash !== '#auth/signup') window.UI_READY = false;
    location.hash = '#auth/signup';
    await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign-up');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
    type(inputs[0], 'Sam Rivera'); type(inputs[1], 'shots' + Date.now() + '@example.com'); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    $$('.anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
    await until(() => location.hash === '#home' && window.UI_READY, 'home', 60000);
    // a project from a spark + a saved spark, so every member page has something to show
    const st = window.OSF.reelState();
    const r = JSON.parse(await window.OS_SERVER('create_project', JSON.stringify([JSON.parse(window.OSF.sparkSeed(st, 'feature'))]), true));
    await window.OS_SERVER('save_spark', window.OSF.sparkSaveArgs(window.OSF.reelState()), true);
    const pid = r.result.project.id;
    // six invented scenes, one named draft, a reader link with two notes (OS_SERVER = the engine's own bridge)
    const srv = async (name, ...a) => JSON.parse(await window.OS_SERVER(name, JSON.stringify(a), true)).result;
    const P = (await srv('get_project', pid)).project, N = P.doc.characters.map((c) => window.OS.first(c.name).toUpperCase()), A = N[0] || 'ILZE', B = N[1] || 'TOMS';
    const S = (h) => ({ t: 'scene', x: h }), D = (x) => ({ t: 'action', x }), C = (n, x) => [{ t: 'character', x: n }, { t: 'dialogue', x }];
    P.doc.script = [S('INT. NIGHT FERRY - WHEELHOUSE'), D('Rain on glass. ' + A + ' counts the lorries on the car deck below.'), ...C(A, 'Thirteen.'), ...C(B, 'There are twelve on the list.'),
      S('EXT. CAR DECK - RAIN'), D(A + ' walks between the lorries with a torch. One engine is still warm.'), ...C(B, 'Leave it!'), ...C(A, 'You knew --'), ...C(B, 'I said leave it.'), D('He grabs the torch. It smashes.'),
      S('INT. CANTEEN'), D('Bad coffee, good light.'), ...C(B, 'When we were kids you counted stairs.'), ...C(A, 'There were always more going down.'), D('Neither of them drinks.'),
      S('INT. ENGINE ROOM'), D('Noise like a train that never arrives. ' + A + ' writes a number on her hand.'),
      S('INT. WHEELHOUSE - STORM'), D('Glass breaks. The deck lights die one by one.'), ...C(A, 'Tell me who is in it!'), ...C(B, 'Nobody.'), ...C(A, 'Tell me!'), ...C(B, 'My brother.'),
      S('EXT. HARBOUR - DAWN'), D('Thirteen lorries roll off. ' + A + ' writes twelve.')];
    const s1 = await srv('save_project', pid, { doc: P.doc, base: P.updated });
    await srv('save_draft', pid, 'Before the storm scene');
    P.doc.script[1].x = 'Rain on glass. ' + A + ' counts the lorries again.';
    await srv('save_project', pid, { doc: P.doc, base: s1.updated });
    const link = (await srv('create_reader_link', pid, 'Maya, writing group')).link;
    await srv('add_reader_note', link.token, 'seedreader0123456789', { scene: 5, kind: 'love', name: 'Maya' });
    await srv('add_reader_note', link.token, 'seedreader0123456789', { scene: 3, kind: 'note', text: 'I wanted to know about the stairs sooner.', line: 'There were always more going down.', name: 'Maya' });
    const at = '#project/' + encodeURIComponent(pid);
    window.SEED = { home: '#home', project: at, map: at + '/map', pages: at + '/pages', drafts: at + '/drafts', readers: at + '/readers', read: '#read/' + link.token };
    window.UI_READY = false; location.hash = '#profile';  // leave the Desk, so its screenshot loads fresh with the new screenplay
    await until(() => window.UI_READY && location.hash === '#profile', 'profile');
    return window.SEED;
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
