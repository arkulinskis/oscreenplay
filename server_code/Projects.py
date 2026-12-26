"""Screenplay projects: the writer's library, one project at a time, autosave, copies, samples.

A project's whole working state (cast, relationships, both timelines, scene cards, setups/payoffs and the
script pages) lives in one JSON document (`doc`). The browser edits it and autosaves it; the server only
checks who owns it and how big it is. The columns next to it (title, logline, genre, stats...) feed the library.

Sample projects are the demo rows (is_demo=True, made by DemoData): every signed-in writer can open them
read-only and copy them into their own library.
"""
import datetime as dt
import json

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import DemoData
from . import Drafts
from . import Habits
from . import Readers

FORMATS = {"feature", "short", "pilot30", "pilot60", "vertical"}
STRUCTURES = {"circle", "three", "cat", "hero", "seq", "kisho"}
COLORS = {"ember", "tungsten", "teal", "violet", "ink", "rose", "moss"}
STAT_KEYS = ("characters", "relations", "events", "scenes", "pages", "words", "readiness", "beats_done", "beats_total")
DOC_LIMIT = 1500000      # characters of JSON per project (a 120-page script is about 250k)
MAX_PROJECTS = 200
GONE = "This screenplay was deleted in another window. What you typed is still on this page: download it before you close the tab."


def _clean_stats(stats):
    out = {}
    if isinstance(stats, dict):
        for k in STAT_KEYS:
            v = stats.get(k)
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                out[k] = max(0, min(10 ** 7, round(v, 2)))
    return out


def _clean_doc(doc):
    """(doc, error). The doc must be a JSON object under DOC_LIMIT characters."""
    if doc is None:
        return {}, None
    if not isinstance(doc, dict):
        return None, "That project data isn't valid."
    try:
        size = len(json.dumps(doc))
    except (TypeError, ValueError):
        return None, "That project data isn't valid."
    if size > DOC_LIMIT:
        return None, "This project has grown too big to save (over 1.5 MB). Split it into two projects."
    return doc, None


def _summary(r, me):
    owner = r["owner"]
    return {"id": r.get_id(), "title": r["title"] or "Untitled", "logline": r["logline"] or "", "genre": r["genre"] or "",
            "format": r["format"] or "feature", "structure": r["structure"] or "circle", "color": r["color"] or "ember",
            "stats": r["stats"] or {}, "updated": C.iso(r["updated"]), "created": C.iso(r["created"]),
            "sample": bool(r["is_demo"]), "mine": me is not None and owner == me,
            "author": C.name_of(owner) if r["is_demo"] else None}


def _full(r, me):
    out = _summary(r, me)
    out["doc"] = r["doc"] or {}
    out["readonly"] = not out["mine"]
    return out


def _can_read(r, me):
    return r is not None and (r["is_demo"] or (me is not None and r["owner"] == me))


def _new_fields(seed):
    seed = seed if isinstance(seed, dict) else {}
    doc, err = _clean_doc(seed.get("doc"))
    if err:
        return None, err
    fmt = seed.get("format") if seed.get("format") in FORMATS else "feature"
    structure = seed.get("structure") if seed.get("structure") in STRUCTURES else "circle"
    color = seed.get("color") if seed.get("color") in COLORS else "ember"
    title = C.text(seed.get("title"), 120) or "Untitled screenplay"
    return {"title": title, "logline": C.text(seed.get("logline"), 600, multiline=True), "genre": C.text(seed.get("genre"), 60),
            "format": fmt, "structure": structure, "color": color, "doc": doc, "stats": _clean_stats(seed.get("stats"))}, None


@anvil.server.callable(require_user=True)
def get_desk(today=None):
    """The Desk page in one call: my projects, the samples, my latest sparks, my writing week (today = the writer's
    local YYYY-MM-DD; habit is None until the habits table exists, which hides the card)."""
    DemoData.ensure_loaded()
    me = C.require_user()
    mine = app_tables.projects.search(tables.order_by("updated", ascending=False), owner=me)
    samples = app_tables.projects.search(tables.order_by("created", ascending=True), is_demo=True)
    sparks = app_tables.sparks.search(tables.order_by("created", ascending=False), owner=me)
    from . import Sparks
    return {"projects": [_summary(r, me) for r in mine], "samples": [_summary(r, me) for r in samples],
            "sparks": [Sparks.spark_dict(s) for s in sparks[:8]], "spark_total": len(sparks),
            "habit": Habits.summary(me, today), "reader_notes": Readers.new_notes(me)}


@anvil.server.callable(require_user=True)
def get_project(project_id):
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if not _can_read(r, me):
        return C.fail("That project doesn't exist, or it isn't yours.")
    return C.ok(project=_full(r, me))


@anvil.server.callable(require_user=True)
def create_project(seed=None):
    me = C.require_user()
    if len(app_tables.projects.search(owner=me)) >= MAX_PROJECTS:
        return C.fail("You have %d projects, the most one account can keep. Delete an old one first." % MAX_PROJECTS)
    if C.rate_limited("create_project", 40, 3600):
        return C.fail("That's a lot of new projects in one hour. Take a breath and try again a little later.")
    fields, err = _new_fields(seed)
    if err:
        return C.fail(err)
    stamp = _stamp()
    r = app_tables.projects.add_row(owner=me, created=stamp, updated=stamp, is_demo=False, **fields)
    return C.ok(project=_summary(r, me))


@anvil.server.callable(require_user=True)
def save_project(project_id, patch):
    """Autosave. patch may hold title, logline, genre, format, structure, color, doc, stats, and for the writing habit
    typed (words typed in Pages since the last save), sprint (sprints finished) and day (the writer's local date).
    base = the `updated` stamp this page last saw. If another window saved since, nothing is written and the reply is
    {conflict: True, project: <the stored version>}: the page merges the two or asks. snap = why the pages change in one
    go (Drafts.WHY), so the version before is kept as an automatic copy."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None:
        return C.fail(GONE)
    if r["owner"] != me:
        return C.fail("You can only save your own projects. Make a copy of a sample to edit it.")
    if not isinstance(patch, dict):
        return C.fail("Nothing to save.")
    if C.rate_limited("save_project", 900, 3600):
        return C.fail("Saving paused for a moment (too many saves this hour). Your work is still on this page.")
    changes = {}
    if "title" in patch:
        changes["title"] = C.text(patch["title"], 120) or "Untitled screenplay"
    if "logline" in patch:
        changes["logline"] = C.text(patch["logline"], 600, multiline=True)
    if "genre" in patch:
        changes["genre"] = C.text(patch["genre"], 60)
    if patch.get("format") in FORMATS:
        changes["format"] = patch["format"]
    if patch.get("structure") in STRUCTURES:
        changes["structure"] = patch["structure"]
    if patch.get("color") in COLORS:
        changes["color"] = patch["color"]
    if "doc" in patch:
        doc, err = _clean_doc(patch["doc"])
        if err:
            return C.fail(err)
        changes["doc"] = doc
    if "stats" in patch:
        changes["stats"] = _clean_stats(patch["stats"])
    before = _write(project_id, me, patch.get("base"), changes)
    if before.get("gone"):
        return C.fail(GONE)
    if before.get("conflict"):
        return C.ok(conflict=True, project=_full(C.row_by_id(app_tables.projects, project_id), me))
    if "doc" in changes:
        Drafts.before_save(C.row_by_id(app_tables.projects, project_id), me, before["doc"], before["stats"], changes["doc"], patch.get("snap"))
    if patch.get("typed") or patch.get("sprint"):
        try:   # never let the habit log break a save
            Habits.log_typing(me, patch.get("day"), patch.get("typed"), patch.get("sprint"))
        except Exception as e:
            Drafts.log("Projects.save_project habit", e)
    return C.ok(updated=before["updated"])


def _stamp(after=None):
    """Now, in whole milliseconds, and always later than the row's last stamp: every save gets its own."""
    t = C.now()
    t = t.replace(microsecond=t.microsecond // 1000 * 1000)
    after = Drafts.aware(after)
    return t if after is None or t > after else after + dt.timedelta(milliseconds=1)


def _same(base, stored):
    """Is `base` (ISO text from the page) the stored time? Stamps are whole milliseconds (see _stamp)."""
    try:
        return stored is not None and abs((dt.datetime.fromisoformat(str(base)) - Drafts.aware(stored)).total_seconds()) < 0.0008
    except (TypeError, ValueError):
        return False


@tables.in_transaction
def _write(project_id, me, base, changes):
    """Check and write in one step, so two windows saving at the same moment can't slip past each other. base = the
    `updated` stamp the page started from; if the row has moved on since, nothing is written."""
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["owner"] != me:
        return {"gone": True}
    if base and not _same(base, r["updated"]):
        return {"conflict": True}
    before = {"doc": r["doc"], "stats": r["stats"]}
    stamp = _stamp(r["updated"])
    r.update(updated=stamp, **changes)
    before["updated"] = C.iso(stamp)
    return before


@anvil.server.callable(require_user=True)
def project_stamp(project_id):
    """When my project was last saved (a window that comes back into view asks before anyone types in it)."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["owner"] != me:
        return C.ok(updated=None)
    return C.ok(updated=C.iso(r["updated"]))


@anvil.server.callable(require_user=True)
def duplicate_project(project_id):
    """Copy one of my projects, or a sample, into my library."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if not _can_read(r, me):
        return C.fail("That project doesn't exist, or it isn't yours.")
    title = r["title"] or "Untitled"
    seed = {"title": title if r["is_demo"] else (title + " (copy)")[:120], "logline": r["logline"], "genre": r["genre"],
            "format": r["format"], "structure": r["structure"], "color": r["color"], "doc": r["doc"], "stats": r["stats"]}
    return create_project(seed)


@anvil.server.callable(require_user=True)
def delete_project(project_id):
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None:
        return C.ok()
    if r["owner"] != me or r["is_demo"]:
        return C.fail("You can only delete your own projects.")
    Drafts.forget(r)
    Readers.forget(r)
    r.delete()
    return C.ok()


def counts():
    real = [r for r in app_tables.projects.search() if not r["is_demo"]]
    return {"projects": len(real), "writers": len({r["owner"].get_id() for r in real if r["owner"] is not None})}
