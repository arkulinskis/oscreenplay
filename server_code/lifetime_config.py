"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Written by tools/lifetime_rollout.py from APP_MAKER/money/lifetime/plan.json; edit freely afterwards.
"""
APP_NAME = "OScreenplay"
FREE = [
    "Every writing tool, as many screenplays as you like",
    "Clean PDF without a watermark, Final Draft and Fountain files in and out",
    "Automatic copies of your pages, and 3 named drafts per screenplay",
    "One open reader link at a time, with all its notes",
]
PAID = [
    "Up to 60 named drafts per screenplay, each one comparable with your pages",
    "Up to 30 open reader links at once: one per reader, no account needed on their side",
]
PRICE = 49
CAPS = {}
FREE_CAPS = {}
