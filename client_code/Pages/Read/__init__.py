from anvil import *
from anvil.js import window

from ._anvil_designer import ReadTemplate


class Read(ReadTemplate):
    """#read/<token>: the pages behind a private reader link, with reactions and notes (OS.readerPage in os-rooms.js).
    Anyone with the address may open it; the server answers only for that one link (server_code/Readers.py)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token = args[0] if args else ""

    @handle("", "show")
    def form_show(self, **event_args):
        window.OS.readerPage(self.dom_nodes["host"], self.token, self._title)

    def _title(self, title):
        window.document.title = "%s \u00b7 OScreenplay" % title
