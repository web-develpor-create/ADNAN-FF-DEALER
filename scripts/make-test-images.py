#!/usr/bin/env python3
"""Generates test PNG/JPEG screenshots as realistic Free Fire UI mockups."""
import sys
from PIL import Image, ImageDraw

def make(path, size=(1280, 720), base=(30, 90, 180), label="Screen", idx=1):
    img = Image.new("RGB", size, base)
    d = ImageDraw.Draw(img)
    # fake UI: top bar, cards, bottom nav
    d.rectangle([0, 0, size[0], 90], fill=(20, 60, 120))
    d.text((40, 30), f"{label} {idx}", fill=(255, 255, 255))
    for i in range(3):
        x = 60 + i * (size[0] - 120) // 3
        y = 140
        d.rounded_rectangle([x, y, x + (size[0]-160)//3, y + 260], radius=18, fill=(255, 255, 255))
        d.rectangle([x+14, y+14, x + (size[0]-160)//3 - 14, y + 150], fill=(150+i*20, 180, 220))
        d.text((x+18, y+170), f"Item {i+1}", fill=(40, 60, 90))
    d.rectangle([0, size[1]-100, size[0], size[1]], fill=(15, 40, 90))
    d.text((40, size[1]-70), "Level 62  |  Mythic Rank  |  15,000 diamonds", fill=(230, 240, 255))
    img.save(path, "PNG")
    print(path)

if __name__ == "__main__":
    outdir = sys.argv[1]
    for i in range(1, 4):
        make(f"{outdir}/shot{i}.png", idx=i)
    make(f"{outdir}/big.jpg", size=(2000, 1400), base=(120, 30, 60), label="Large", idx=9)
