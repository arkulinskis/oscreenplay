"""Reader links: send the pages to someone you trust; they read and leave notes on scenes, without an account.

What a reader can reach: exactly one frozen copy of the pages (title, "written by" unless blind read is on, the script
without the writer's private notes). Never the project, the cast, the timelines, other projects or other readers' notes.
  reader_links   one row per link: a random 32-character token, a label for the writer, the frozen pages, open or closed
  reader_notes   one row per note or reaction, tied to a scene of that copy; `rkey` is a random key kept in the reader's
                 browser, so they can see and remove their own notes only
Closing a link is final and erases the copy; the notes stay with the writer until they delete them.
One open link is free per account, more with lifetime access.
"""
import re
import secrets

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Drafts
from . import Lifetime

FREE_OPEN = 1
MAX_OPEN = 30
MAX_NOTES = 400            # per link
KINDS = ("love", "lost", "slow", "stop", "note")
NOT_READY = "Reader links aren't switched on yet. Try again in a little while."
GONE = "This link is closed. Ask the writer for a new one."
KEY = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def _tables():
    try:
        return app_tables.reader_links, app_tables.reader_notes
    except Exception:
        return None, None


def _pages(project, me):
    """The frozen copy: only what a reader should see."""
    doc = project["doc"] or {}
    script = [{"t": str(b.get("t") or "action"), "x": str(b.get("x") or "")} for b in Drafts.script_of(doc)
              if b.get("t") != "note" and str(b.get("x") or "").strip()]
    tp = doc.get("title_page") if isinstance(doc.get("title_page"), dict) else {}
    blind = bool(tp.get("blind"))
    by = "" if blind else C.text(tp.get("by") if tp.get("by") is not None else C.name_of(me), 120)
    return {"title": project["title"] or "Untitled", "by": by, "script": script}


def _link(r, me):
    return {"id": r.get_id(), "label": r["label"] or "", "token": r["token"] if r["active"] else "", "open": bool(r["active"]),
            "created": C.iso(r["created"]), "shared": C.iso(r["shared"]), "opened": r["opened"] or 0, "last_opened": C.iso(r["last_opened"])}


def _note(r, writer):
    out = {"id": r.get_id(), "scene": r["scene"] or 0, "head": r["head"] or "", "line": r["line"] or "", "kind": r["kind"] or "note",
           "text": r["text"] or "", "name": r["name"] or "", "created": C.iso(r["created"])}
    if writer:
        out.update(done=bool(r["done"]), link=r["link"].get_id() if r["link"] is not None else "", new=not r["seen"])
    return out


# ------------------------------------------------------------------------------------------------ the writer
@anvil.server.callable(require_user=True)
def list_readers(project_id):
    """The Readers view: links and notes of one of my projects. Opening it marks the notes as seen."""
    me = C.require_user()
    links, notes = _tables()
    if links is None:
        return C.fail(NOT_READY)
    p = Drafts._project(project_id, me)
    if p is None:
        return C.fail("That project doesn't exist, or it isn't yours.")
    out = [_note(n, True) for n in notes.search(tables.order_by("created", ascending=True), project=p)]
    for n in notes.search(project=p, seen=False):
        n["seen"] = True
    free = Lifetime.unlocked(me)
    return C.ok(links=[_link(r, me) for r in links.search(tables.order_by("created", ascending=False), project=p)], notes=out,
                open_total=len(links.search(owner=me, active=True)), limit=MAX_OPEN if free else FREE_OPEN, unlocked=free)


@anvil.server.callable(require_user=True)
def create_reader_link(project_id, label):
    me = C.require_user()
    links, _ = _tables()
    if links is None:
        return C.fail(NOT_READY)
    p = Drafts._project(project_id, me)
    if p is None:
        return C.fail("You can only share your own screenplays.")
    pages = _pages(p, me)
    if not pages["script"]:
        return C.fail("There are no pages to share yet.")
    n = len(links.search(owner=me, active=True))
    if not Lifetime.unlocked(me) and n >= FREE_OPEN:
        return dict(C.fail("One open reader link at a time is free. Close the other one first, or unlock more."), code="lifetime")
    if n >= MAX_OPEN:
        return C.fail("You have %d open links, the most one account can keep. Close one first." % MAX_OPEN)
    if C.rate_limited("reader_link", 30, 3600):
        return C.fail("That's a lot of links in one hour. Try again a little later.")
    stamp = C.now()
    r = links.add_row(project=p, owner=me, token=secrets.token_urlsafe(24), label=C.text(label, 60) or "A reader", active=True,
                      data=Drafts.pack(pages), created=stamp, shared=stamp, opened=0)
    return C.ok(link=_link(r, me))


def _mine(link_id, me):
    links, _ = _tables()
    r = C.row_by_id(links, link_id) if links is not None else None
    return r if r is not None and r["owner"] == me else None


@anvil.server.callable(require_user=True)
def refresh_reader_link(link_id):
    """Put the newest pages behind an open link (readers never see half-written changes on their own)."""
    me = C.require_user()
    r = _mine(link_id, me)
    if r is None or not r["active"] or r["project"] is None:
        return C.fail("That link is closed.")
    pages = _pages(r["project"], me)
    if not pages["script"]:
        return C.fail("There are no pages to share yet.")
    r.update(data=Drafts.pack(pages), shared=C.now())
    return C.ok(link=_link(r, me))


@anvil.server.callable(require_user=True)
def close_reader_link(link_id):
    """Final: the address stops working at once and the copy behind it is erased."""
    me = C.require_user()
    r = _mine(link_id, me)
    if r is None:
        return C.fail("That link doesn't exist any more.")
    r.update(active=False, data="", token="closed-" + secrets.token_urlsafe(12))
    return C.ok(link=_link(r, me))


@anvil.server.callable(require_user=True)
def set_note_done(note_id, done):
    me = C.require_user()
    _, notes = _tables()
    r = C.row_by_id(notes, note_id) if notes is not None else None
    if r is None or r["owner"] != me:
        return C.fail("That note doesn't exist any more.")
    r["done"] = bool(done)
    return C.ok()


@anvil.server.callable(require_user=True)
def delete_note(note_id):
    me = C.require_user()
    _, notes = _tables()
    r = C.row_by_id(notes, note_id) if notes is not None else None
    if r is not None and r["owner"] == me:
        r.delete()
    return C.ok()


def new_notes(me):
    """For the Desk: [{id, title, n}] of my projects with notes I haven't opened yet."""
    _, notes = _tables()
    if notes is None:
        return []
    try:
        found = {}
        for n in notes.search(owner=me, seen=False):
            p = n["project"]
            if p is not None:
                e = found.setdefault(p.get_id(), {"id": p.get_id(), "title": p["title"] or "Untitled", "n": 0})
                e["n"] += 1
        return list(found.values())
    except Exception as e:
        Drafts.log("Readers.new_notes", e)
        return []


def forget(project):
    links, notes = _tables()
    if links is not None:
        for t in (notes, links):
            for r in list(t.search(project=project)):
                r.delete()


# ------------------------------------------------------------------------------------------------ the reader (no account)
def _open(token):
    links, _ = _tables()
    if links is None or not isinstance(token, str) or not KEY.match(token) or token.startswith("closed-"):
        return None
    r = links.get(token=token)
    return r if r is not None and r["active"] and r["project"] is not None else None


@anvil.server.callable
def open_reader(token, rkey=None):
    """The pages behind a link, and the notes this reader left. Anyone with the address may call it."""
    if C.rate_limited("open_reader", 120, 3600):
        return C.fail("Too many tries. Wait a few minutes, then open the link again.")
    r = _open(token)
    if r is None:
        return C.fail(GONE)
    _, notes = _tables()
    me = C.me()
    owner = me is not None and me == r["owner"]
    if not owner:
        seen = anvil.server.session.get("read_links") or []
        if token not in seen:
            getattr(anvil.server, "session")["read_links"] = seen[-20:] + [token]
            r.update(opened=(r["opened"] or 0) + 1, last_opened=C.now())
    mine = []
    if isinstance(rkey, str) and KEY.match(rkey):
        mine = [_note(n, False) for n in notes.search(tables.order_by("created", ascending=True), link=r, rkey=rkey)]
    return C.ok(pages=Drafts.unpack(r["data"]), notes=mine, owner=owner)


@anvil.server.callable
def add_reader_note(token, rkey, note):
    r = _open(token)
    if r is None:
        return C.fail(GONE)
    if not (isinstance(rkey, str) and KEY.match(rkey)) or not isinstance(note, dict):
        return C.fail("That note couldn't be read. Reload the page and try again.")
    kind = note.get("kind") if note.get("kind") in KINDS else "note"
    text = C.text(note.get("text"), 1500, multiline=True)
    if kind == "note" and not text:
        return C.fail("Write the note first.")
    heads = [b["x"] for b in Drafts.unpack(r["data"]).get("script", []) if b["t"] == "scene"]
    try:
        scene = int(note.get("scene") or 0)
    except (TypeError, ValueError):
        scene = 0
    if not 0 <= scene <= len(heads):
        return C.fail("That scene isn't in these pages any more. Reload the page.")
    if C.rate_limited("reader_note", 120, 3600):
        return C.fail("That's a lot of notes in one hour. Take a break and carry on a little later.")
    _, notes = _tables()
    if len(notes.search(link=r)) >= MAX_NOTES:
        return C.fail("This link has reached %d notes. Send the rest to the writer directly." % MAX_NOTES)
    if kind != "note":   # one of each reaction per scene and reader: a second tap changes the text
        old = [n for n in notes.search(link=r, rkey=rkey, scene=scene) if n["kind"] == kind]
        if old:
            old[0].update(text=text, seen=False)
            return C.ok(note=_note(old[0], False))
    n = notes.add_row(project=r["project"], owner=r["owner"], link=r, rkey=rkey, name=C.text(note.get("name"), 60) or "A reader", kind=kind,
                      scene=scene, head=heads[scene - 1][:160] if scene else "", line=C.text(note.get("line"), 200), text=text, done=False, seen=False,
                      created=C.now())
    return C.ok(note=_note(n, False))


@anvil.server.callable
def delete_reader_note(token, rkey, note_id):
    """A reader takes back one of their own notes."""
    r = _open(token)
    _, notes = _tables()
    if r is None:
        return C.fail(GONE)
    n = C.row_by_id(notes, note_id)
    if n is None or n["link"] != r or not isinstance(rkey, str) or n["rkey"] != rkey:
        return C.fail("You can only take back your own notes.")
    n.delete()
    return C.ok()
