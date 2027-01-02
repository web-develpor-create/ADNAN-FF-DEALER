#!/usr/bin/env python3
"""Build side-by-side BEFORE/AFTER comparison images for the redesign review."""
from PIL import Image, ImageDraw, ImageFont
import os

BEFORE = "/tmp/shots-before"
AFTER = "/tmp/shots-after"
PROD_BEFORE = "/tmp/shots-before"      # prod-*.png live here too
PROD_AFTER = "/tmp/shots-prod-after"
OUT = "/home/z/my-project/download/before-after"
os.makedirs(OUT, exist_ok=True)

# (name, before dir, before file, after dir, after file)
# Public pages use true production pairs (actual live website); logged-in
# pages use local pairs (same code+DB as production; production admin
# credentials are unknown by design).
PAIRS = [
    ("01-home", PROD_BEFORE, "prod-home.png", PROD_AFTER, "prod-home.png"),
    ("02-home-full", PROD_BEFORE, "prod-home-full.png", PROD_AFTER, "prod-home-full.png"),
    ("03-listings", PROD_BEFORE, "prod-listings.png", PROD_AFTER, "prod-listings.png"),
    ("04-sell", BEFORE, "04-sell.png", AFTER, "04-sell.png"),
    ("06-dashboard", BEFORE, "06-dashboard.png", AFTER, "06-dashboard.png"),
    ("07-dashboard-full", BEFORE, "07-dashboard-full.png", AFTER, "07-dashboard-full.png"),
    ("08-dash-listings", BEFORE, "08-dash-listings.png", AFTER, "08-dash-listings.png"),
    ("09-settings", BEFORE, "09-settings.png", AFTER, "09-settings.png"),
    ("10-admin-chat", BEFORE, "10-admin-chat.png", AFTER, "10-admin-chat.png"),
    ("11-users", BEFORE, "11-users.png", AFTER, "11-users.png"),
    ("12-listing-detail", BEFORE, "12-listing-detail.png", AFTER, "12-listing-detail.png"),
    ("13-mobile-home", BEFORE, "13-mobile-home.png", AFTER, "13-mobile-home.png"),
    ("16-mobile-dashboard", BEFORE, "16-mobile-dashboard.png", AFTER, "16-mobile-dashboard.png"),
]

LABEL_H = 56
GAP = 4
ACCENT = (37, 99, 235)
GREY = (241, 245, 249)

try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 28)
    font_s = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
except Exception:
    font = ImageFont.load_default()
    font_s = font

for name, bdir, bfile, adir, afile in PAIRS:
    bp = os.path.join(bdir, bfile)
    ap = os.path.join(adir, afile)
    if not (os.path.exists(bp) and os.path.exists(ap)):
        print("SKIP (missing):", name)
        continue
    b = Image.open(bp).convert("RGB")
    a = Image.open(ap).convert("RGB")
    H = max(b.height, a.height)
    W = b.width + a.width + GAP * 3
    canvas = Image.new("RGB", (W, H + LABEL_H), GREY)
    d = ImageDraw.Draw(canvas)
    # labels
    d.rectangle([0, 0, b.width, LABEL_H - 8], fill=(15, 23, 42))
    d.rectangle([b.width + GAP, 0, b.width + GAP + a.width, LABEL_H - 8], fill=ACCENT)
    d.text((16, 12), "BEFORE  (purple neon, production now)", fill=(255, 255, 255), font=font_s)
    d.text((b.width + GAP + 16, 12), "AFTER  (GamerCave-style light redesign)", fill=(255, 255, 255), font=font_s)
    canvas.paste(b, (GAP, LABEL_H))
    canvas.paste(a, (b.width + GAP * 2, LABEL_H))
    # side divider
    d.rectangle([b.width + GAP, LABEL_H, b.width + GAP, H + LABEL_H], fill=(148, 163, 184))
    out_path = os.path.join(OUT, f"{name}.png")
    canvas.save(out_path, optimize=True)
    print("OK:", out_path, canvas.size)

print("DONE")
