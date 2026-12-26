"""Drafts: copies of a whole screenplay that autosave can never touch.

Two kinds, one `drafts` row each:
  auto   made by the server from what was stored BEFORE a save changed it: once an hour of writing, before the pages
         were replaced, before a save that drops a big part of the pages, and before two windows were brought together.
         Always free, the newest KEEP_AUTO are kept.
  named  made by the writer ("Before the rewrite"). FREE_NAMED per screenplay are free, more with lifetime access.
`data` is the project document as zlib + base64 text (about a fifth of the size). Until the writer accepts the new
table (Schema Mismatch) every function here answers politely and saving a project keeps working.
"""
import base64
import datetime as dt
import json
import zlib

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Lifetime

FREE_NAMED = 3
MAX_NAMED = 60
KEEP_AUTO = 20
HOURLY = 3600
WHY = ("session", "cut", "draft", "import", "restore", "merge", "conflict")   # what an automatic copy was made for
NOT_READY = "Drafts aren't switched on yet. Try again in a little while."


def table():
    """The drafts table, or None while the live database doesn't have it yet."""
    try:
        return app_tables.drafts
    except Exception:
        return None


def pack(doc):
    return base64.b64encode(zlib.compress(json.dumps(doc, sort_keys=True).encode("utf-8"), 6)).decode("ascii")


def unpack(data):
    return json.loads(zlib.decompress(base64.b64decode(data)).decode("utf-8")) if data else {}


def script_of(doc):
    s = doc.get("script") if isinstance(doc, dict) else None
    return [b for b in s if isinstance(b, dict)] if isinstance(s, list) else []


def size_of(doc):
    """(characters of text, scenes, words) of the pages."""
    chars = scenes = words = 0
    for b in script_of(doc):
        x = str(b.get("x") or "")
        chars += len(x)
        scenes += b.get("t") == "scene"
        words += 0 if b.get("t") == "note" else len(x.split())
    return chars, scenes, words


def aware(v):
    return v.replace(tzinfo=dt.timezone.utc) if v is not None and v.tzinfo is None else v


def rows_of(project):
    return list(table().search(tables.order_by("created", ascending=False), project=project))


def _add(project, me, doc, stats, label, auto, why):
    doc = dict(doc or {})
    doc.pop("pages_backup", None)
    _, scenes, words = size_of(doc)
    pages = (stats or {}).get("pages")
    return table().add_row(project=project, owner=me, label=label, auto=auto, why=why, data=pack(doc), scenes=scenes, words=words,
                           pages=pages if isinstance(pages, (int, float)) else 0, created=C.now())


def meta(r):
    return {"id": r.get_id(), "label": r["label"] or "", "auto": bool(r["auto"]), "why": r["why"] or "", "scenes": r["scenes"] or 0,
            "words": r["words"] or 0, "pages": r["pages"] or 0, "created": C.iso(r["created"])}


def before_save(project, me, before, stats, after, snap):
    """Called by Projects.save_project with the document as it was. Never raises: a copy that fails is logged."""
    if table() is None or not isinstance(before, dict):
        return
    try:
        doc = before
        backup = (after or {}).get("pages_backup")
        if snap in ("draft", "import") and isinstance(backup, dict) and isinstance(backup.get("script"), list):
            doc = dict(before, script=backup["script"])      # the page may be a second ahead of the last save
        had, now = size_of(doc)[0], size_of(after or {})[0]
        if not had and not doc.get("scenes") and not doc.get("characters"):
            return
        rows = rows_of(project)
        why = snap if snap in WHY else None
        if why is None and had > 1500 and now < had * 0.6:
            why = "cut"
        if why is None:
            if rows and (C.now() - aware(rows[0]["created"])).total_seconds() < HOURLY:
                return
            why = "session"
        slim = {k: v for k, v in doc.items() if k != "pages_backup"}
        if rows and rows[0]["data"] == pack(slim):
            return
        _add(project, me, doc, stats, "", True, why)
        for old in [r for r in rows if r["auto"]][KEEP_AUTO - 1:]:
            old.delete()
    except Exception as e:
        log("Drafts.before_save", e)


def log(where, e):
    try:
        from . import AppStatus
        AppStatus.log_server_error(where, e)
    except Exception:
        print("%s: %r" % (where, e))


def _project(project_id, me):
    r = C.row_by_id(app_tables.projects, project_id)
    return r if r is not None and r["owner"] == me and not r["is_demo"] else None


def _draft(draft_id, me):
    r = C.row_by_id(table(), draft_id) if table() is not None else None
    return r if r is not None and r["owner"] == me else None


@anvil.server.callable(require_user=True)
def list_drafts(project_id):
    me = C.require_user()
    if table() is None:
        return C.fail(NOT_READY)
    p = _project(project_id, me)
    if p is None:
        return C.fail("That project doesn't exist, or it isn't yours.")
    rows = rows_of(p)
    named = len([r for r in rows if not r["auto"]])
    free = Lifetime.unlocked(me)
    return C.ok(drafts=[meta(r) for r in rows], named=named, limit=MAX_NAMED if free else FREE_NAMED, unlocked=free, keep_auto=KEEP_AUTO)


@anvil.server.callable(require_user=True)
def save_draft(project_id, label):
    """Keep a named copy of the screenplay as it is stored now (the page saves first, then calls this)."""
    me = C.require_user()
    if table() is None:
        return C.fail(NOT_READY)
    p = _project(project_id, me)
    if p is None:
        return C.fail("That project doesn't exist, or it isn't yours.")
    label = C.text(label, 80)
    if not label:
        return C.fail("Give the draft a name first, like \"Before the rewrite\".")
    named = len([r for r in rows_of(p) if not r["auto"]])
    if not Lifetime.unlocked(me) and named >= FREE_NAMED:
        return dict(C.fail("%d named drafts per screenplay are free. Automatic copies keep coming either way." % FREE_NAMED), code="lifetime")
    if named >= MAX_NAMED:
        return C.fail("%d named drafts is the most one screenplay can keep. Delete one you don't need." % MAX_NAMED)
    return C.ok(draft=meta(_add(p, me, p["doc"], p["stats"], label, False, "")))


@anvil.server.callable(require_user=True)
def keep_copy(project_id, doc):
    """The version of a screenplay that is about to be put aside (two windows changed it): kept as an automatic copy."""
    me = C.require_user()
    if table() is None:
        return C.fail(NOT_READY)
    p = _project(project_id, me)
    if p is None:
        return C.fail("That project doesn't exist, or it isn't yours.")
    from .Projects import _clean_doc
    doc, err = _clean_doc(doc)
    if err:
        return C.fail(err)
    if C.rate_limited("keep_copy", 60, 3600):
        return C.fail("Too many copies this hour. Your work is still on this page.")
    return C.ok(draft=meta(_add(p, me, doc, {}, "", True, "conflict")))


@anvil.server.callable(require_user=True)
def get_draft(draft_id):
    r = _draft(draft_id, C.require_user())
    if r is None:
        return C.fail("That draft doesn't exist any more.")
    return C.ok(draft=meta(r), doc=unpack(r["data"]))


@anvil.server.callable(require_user=True)
def rename_draft(draft_id, label):
    """Rename a named draft."""
    r = _draft(draft_id, C.require_user())
    if r is None or r["auto"]:
        return C.fail("That draft doesn't exist any more.")
    label = C.text(label, 80)
    if not label:
        return C.fail("A draft needs a name.")
    r["label"] = label
    return C.ok(draft=meta(r))


@anvil.server.callable(require_user=True)
def delete_draft(draft_id):
    r = _draft(draft_id, C.require_user())
    if r is not None:
        r.delete()
    return C.ok()


def forget(project):
    """The project is being deleted: its drafts go too."""
    if table() is not None:
        for r in rows_of(project):
            r.delete()
