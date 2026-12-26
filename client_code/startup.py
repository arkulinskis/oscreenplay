"""The app starts here (anvil.yaml: startup module). One server call to learn who is signed in (Anvil's loading
spinner shows meanwhile), the Privacy & Terms kit, the engine's server bridge, then the page for the address."""
import anvil.server
from anvil.js import window

from . import legal, lifetime, os_engine, router, state
from . import session_guard

session_guard.start()  # an expired server session reloads quietly instead of "Session expired, refresh now"

LEGAL_THEME = {"accent": "#111827"}  # colours for the Privacy & Terms page (match --c-brand in app.css)

legal.setup(LEGAL_THEME)
window.OS_OFFER = lambda what=None: window.setTimeout(lambda: lifetime.offer(what), 0)  # the engine shows the lifetime offer (os-rooms.js)
window.OS_SERVER = os_engine.server_bridge  # the JavaScript engine's server calls (os-ui.js UI.api)
state.set_me(anvil.server.call("get_me"))
if state.me():
    legal.refresh_soon()
# one-time unlock: free until the App Secret stripe_secret_key is set
lifetime.handle_return()
router.start()
