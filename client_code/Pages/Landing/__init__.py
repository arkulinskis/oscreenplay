import json

from anvil import *
from anvil.js import window

from ._anvil_designer import LandingTemplate
from ... import lifetime, os_engine, router, state


class Landing(LandingTemplate):
    """#landing, the front page (also "About" for members). The hero is a live Spark machine: visitors pull the lever and
    swap words before signing up; "Develop this one" keeps the spark for the Spark page (after sign-up for visitors)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = state.me()
        self.guest_cta.visible = not me
        self.member_cta.visible = bool(me)
        if me:
            state.set_attr(self.band_link, "href", "#spark")
            self.dom_nodes["band_text"].textContent = "Pull a spark"
        self.st = window.OSF.reelState()
        self.reel.attach(self.st, self._changed)
        self.wheel.night, self.wheel.labels = True, True
        self.strip = os_engine.NULL
        n = os_engine.data("numbers")
        self.n_ideas.text, self.n_react.text = str(n["ideas"]), str(n["reactions"])
        self.n_struct.text, self.n_rel.text = str(n["structures"]), str(n["relations"])

    @handle("", "show")
    def form_show(self, **event_args):
        if self.strip is None:
            self.strip = window.OSF.demoStrip(self.dom_nodes["strip"], self.dom_nodes["strip_says"], self.dom_nodes["strip_nav"])
        window.setTimeout(self._price, 0)   # after the page is up: the price is asked from the server

    def _price(self):
        s = lifetime.status()
        if s.get("gate") and "free_text" in self.dom_nodes:
            self.dom_nodes["free_text"].textContent = (
                "Writing is free: as many screenplays and sparks as you like, clean PDF with no watermark, Final Draft and Fountain "
                "files, automatic copies, three named drafts and one reader link. Unlimited named drafts and reader links cost "
                "%s once. No subscription." % s.get("price", ""))

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self.strip is not None:
            self.strip.dispose()
            self.strip = os_engine.NULL

    def _changed(self, slot):
        self.reel.draw(slot)

    @handle("pull_button", "click")
    def pull_button_click(self, **event_args):
        window.OSF.sparkPull(self.st)
        self.reel.draw("", True)

    @handle("develop_button", "click")
    def develop_button_click(self, **event_args):
        window.UI.store.set("pendingSpark", window.JSON.parse(window.OSF.pendingSpark(self.st)))
        if state.me():
            router.go("spark")
        else:
            router.remember_after("#spark")
            router.go("auth", "signup")

    @handle("wheel", "beat_click")
    def wheel_beat_click(self, beat="", **event_args):
        tip = window.OSF.beatTip(beat)
        if tip:
            state.toast(tip)
