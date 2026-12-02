"""Turn raw 4-frame sprite sheets (assets/raw/*.png) into pixel-art strips.

Output: assets/sprites/<name>.png (frames side by side) + assets/sprites/manifest.json,
Icons are produced separately by tools/make_icons.py.

The generator lays frames out on an even 4-cell grid, so frames are cut by cell and
cropped with one union box per animation to keep the authored alignment.

Other characters: python3 tools/process_sprites.py --char whale [--from folder] [names ...]
reads assets/characters/<id>/raw/*.png (from tools/gen_character_sprites.py, or copied in from
--from: pictures drawn with the tools/make_gpt_pack.py pack, named like "07_sit.png" or, from the
Codex run, "whale_07_sit.png"), keys out a
flat background, sizes them to Claude's desk scene and writes assets/characters/<id>/sprites/ plus
head.png and tray.png cut from the wave frame. Animations without a sheet yet keep showing Claude's.

Frames drawn slightly off their cells drift sideways, which plays as shaking; processing lines up the
frames of in-place animations automatically. To steady strips that are already built:
  python3 tools/process_sprites.py --stabilize assets/sprites assets/characters/dragon/sprites

A lock of hair reaching past a frame's edge is cut off by the slicing; processing gives such pieces back to
their own frame. To redo finished strips from an older copy of them (a folder with the strips and manifest):
  python3 tools/process_sprites.py --recut assets/sprites /tmp/old-sprites phone tumble
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "raw")
OUT = os.path.join(ROOT, "assets", "sprites")

CELLS = 4
DESK_TARGET_H = 100  # native pixel height of the desk scene
PALETTE_COLORS = 128
ALPHA_CUT = 120

# name: (fps, loop, relative scale)
ANIMS = {
    "idle": (3, True, 1.0),
    "typing": (8, True, 1.0),
    "thinking": (3, True, 1.0),
    "sleep": (2, True, 1.0),
    "error": (6, True, 1.0),
    "happy": (7, True, 1.0),
    "wave": (5, True, 1.0),
    "walk": (7, True, 1.0),
    "drag": (5, True, 1.0),
    "dangle": (7, True, 1.0),
    "peek": (3, False, 0.62),
    "surprise": (5, False, 1.0),
    # second batch (python tools/process_sprites.py --add <names>)
    "look": (4, True, 1.0),
    "magnify": (4, True, 1.0),
    "stretch": (3, True, 1.0),
    "water": (4, True, 1.0),
    "read": (2, True, 1.0),
    "eat": (5, True, 1.0),
    "giggle": (6, True, 1.0),
    "point": (4, True, 1.0),
    "sit": (3, True, 1.0),
    "yawn": (3, True, 1.0),
    "sulk": (4, True, 1.0),
    "cheer": (6, True, 1.0),
    "shush": (3, True, 1.0),
    "music": (5, True, 1.0),
    "cry": (5, True, 1.0),
    # third batch
    "nap": (2, True, 1.0),
    "phone": (3, True, 1.0),
    "clean": (6, True, 1.0),
    "umbrella": (4, True, 1.0),
    "write": (5, True, 1.0),
    "relax": (3, True, 1.0),
    "confused": (3, True, 1.0),
    "shy": (4, True, 1.0),
    "dizzy": (5, True, 1.0),
    "angry": (6, True, 1.0),
    "laugh": (6, True, 1.0),
    "thumbsup": (4, True, 1.0),
    "sign": (2, True, 1.0),
    "gift": (3, True, 1.0),
    "squish": (3, True, 1.0),
    "run": (9, True, 1.0),
    "tumble": (3, False, 1.0),
    "dance": (5, True, 1.0),
    "pet": (3, True, 1.0),
    "magic": (6, True, 1.0),
}


KEYED = False  # --char: raw sheets come on a flat background that has to be removed


def key_background(a, tol=60):
    """Make a flat background transparent: magenta everywhere, any other colour only where it touches the edge."""
    if (a[..., 3] < 250).mean() > 0.05:
        return a  # already transparent
    rgb = a[..., :3].astype(int)
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    near = np.abs(rgb - bg).sum(axis=2) <= tol
    if bg[0] > 180 and bg[2] > 180 and bg[1] < 90:
        mask = near  # magenta is never on the character, so holes between arms go too
        # Anti-aliased fringe: strongly magenta-tinted pixels (red and blue well above green).
        mask |= (rgb[..., 0] - rgb[..., 1] > 90) & (rgb[..., 2] - rgb[..., 1] > 90) & (np.abs(rgb[..., 0] - rgb[..., 2]) < 70)
    else:
        from PIL import ImageDraw

        im = Image.fromarray(np.where(near, 255, 0).astype(np.uint8), "L")
        h, w = near.shape
        for y, x in [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]:
            if im.getpixel((x, y)) == 255:
                ImageDraw.floodfill(im, (x, y), 128)
        mask = np.array(im) == 128
    a = a.copy()
    a[mask] = 0
    return a


def cut_points(a):
    """Cell edges for CELLS frames: the even split, moved to the nearest empty column if one is close."""
    filled = (a[..., 3] > 0).sum(axis=0) >= 2
    xs = np.nonzero(filled)[0]
    if not len(xs):
        return [round(i * a.shape[1] / CELLS) for i in range(CELLS + 1)]
    x0, x1 = int(xs[0]), int(xs[-1]) + 1  # the drawn row of frames, without the page margins
    span = x1 - x0
    cuts = [x0]
    for i in range(1, CELLS):
        ideal = x0 + round(i * span / CELLS)
        reach = int(span / CELLS * 0.2)
        near = [x for x in range(max(x0 + 1, ideal - reach), min(x1 - 1, ideal + reach)) if not filled[x]]
        cuts.append(min(near, key=lambda x: abs(x - ideal)) if near else ideal)
    cuts.append(x1)
    return cuts


def split_frames(a, cuts, share=0.3):
    """Cut a row of frames at the x positions `cuts`. A small piece a cut slices off (a lock of hair or the end of
    a rope reaching into the next cell) goes back whole to the frame holding most of it, instead of staying behind
    as a stray in the neighbour and leaving a flat-cut edge in its own frame. When the part on the wrong side of
    the cut is bigger than `share` of a frame (frames that touch along a whole edge), the cut stays. Frames come back the same width, padded where
    pieces stick out."""
    from collections import deque

    h, w = a.shape[:2]
    op = a[..., 3] > 0
    n = len(cuts) - 1
    cell_of = lambda x: min(n - 1, max(0, int(np.searchsorted(cuts, x, side="right")) - 1))  # noqa: E731
    limit = max(8, int(share * min(int(op[:, cuts[i] : cuts[i + 1]].sum()) for i in range(n))))
    seen = np.zeros_like(op)
    moves = []
    for c in cuts[1:-1]:
        for x0 in (c - 1, c):
            if not 0 <= x0 < w:
                continue
            for y0 in np.nonzero(op[:, x0])[0]:
                if seen[y0, x0]:
                    continue
                seen[y0, x0] = True
                q, pts = deque([(y0, x0)]), []
                while q:
                    y, x = q.popleft()
                    pts.append((y, x))
                    for ny in (y - 1, y, y + 1):
                        for nx in (x - 1, x, x + 1):
                            if 0 <= ny < h and 0 <= nx < w and op[ny, nx] and not seen[ny, nx]:
                                seen[ny, nx] = True
                                q.append((ny, nx))
                counts = {}
                for _, x in pts:
                    counts[cell_of(x)] = counts.get(cell_of(x), 0) + 1
                owner = max(counts, key=counts.get)
                if len(counts) > 1 and len(pts) - counts[owner] <= limit:
                    moves.append((pts, owner))
    pad = 0
    for pts, owner in moves:
        xs = [x for _, x in pts]
        pad = max(pad, cuts[owner] - min(xs), max(xs) + 1 - cuts[owner + 1])
    width = max(cuts[i + 1] - cuts[i] for i in range(n)) + 2 * pad
    cells = []
    for i in range(n):
        c = np.zeros((h, width, 4), np.uint8)
        c[:, pad : pad + cuts[i + 1] - cuts[i]] = a[:, cuts[i] : cuts[i + 1]]
        cells.append(c)
    for pts, owner in moves:
        for y, x in pts:
            src = cell_of(x)
            if src != owner:
                cells[src][y, x - cuts[src] + pad] = 0
                cells[owner][y, x - cuts[owner] + pad] = a[y, x]
    return cells


def load_cells(name):
    a = np.array(Image.open(os.path.join(RAW, name + ".png")).convert("RGBA"))
    if KEYED:
        a = key_background(a)
    h, w, _ = a.shape
    cuts = cut_points(a) if KEYED else [int(round(i * w / CELLS)) for i in range(CELLS + 1)]
    a = a.copy()
    a[..., 3] = np.where(a[..., 3] >= ALPHA_CUT, 255, 0).astype(np.uint8)
    a[a[..., 3] == 0] = 0
    return split_frames(a, cuts)


def union_box(cells):
    mask = np.zeros(cells[0].shape[:2], bool)
    for c in cells:
        mask |= c[..., 3] > 0
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    return cols.min(), rows.min(), cols.max() + 1, rows.max() + 1


def downscale(cell, box, scale):
    x0, y0, x1, y1 = box
    im = Image.fromarray(cell[y0:y1, x0:x1], "RGBA")
    size = (max(1, round((x1 - x0) * scale)), max(1, round((y1 - y0) * scale)))
    small = im.convert("RGBa").resize(size, Image.BOX).convert("RGBA")
    arr = np.array(small)
    arr[..., 3] = np.where(arr[..., 3] >= 128, 255, 0).astype(np.uint8)
    arr[arr[..., 3] == 0] = 0
    return arr


def remove_specks(arr, min_neighbors=1):
    """Drop isolated single opaque pixels (resampling dust)."""
    op = arr[..., 3] > 0
    p = np.pad(op, 1)
    n = sum(
        p[1 + dy : p.shape[0] - 1 + dy, 1 + dx : p.shape[1] - 1 + dx]
        for dy in (-1, 0, 1)
        for dx in (-1, 0, 1)
        if dy or dx
    )
    lonely = op & (n < min_neighbors)
    arr[lonely] = 0
    return arr


def build_palette(frames):
    pix = np.concatenate([f[f[..., 3] > 0][:, :3] for f in frames], axis=0)
    side = int(np.ceil(np.sqrt(len(pix))))
    pad = np.zeros((side * side - len(pix), 3), np.uint8)
    img = Image.fromarray(np.concatenate([pix, pad])[: side * side].reshape(side, side, 3), "RGB")
    # Octree keeps small saturated accents (green CRT code, red error X) that median cut drops.
    return img.quantize(colors=PALETTE_COLORS, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def apply_palette(arr, pal):
    rgb = Image.fromarray(arr[..., :3], "RGB").quantize(palette=pal, dither=Image.Dither.NONE).convert("RGB")
    out = np.dstack([np.array(rgb), arr[..., 3]])
    out[out[..., 3] == 0] = 0
    return out


# These move sideways on purpose (rolling, dancing, swinging, a spell or an umbrella swaying); the rest are
# drawn in place, so any sideways drift between their frames is a cutting artefact that reads as shaking.
MOVES_SIDEWAYS = {"tumble", "dance", "dangle", "magic", "umbrella"}


def _shifted(m, dx):
    out = np.zeros_like(m)
    if dx > 0:
        out[:, dx:] = m[:, :-dx]
    elif dx < 0:
        out[:, :dx] = m[:, -dx:]
    else:
        out[:] = m
    return out


def frame_shifts(frames, reach=16):
    """How far to move each frame sideways so it lines up with the first. Head, torso and legs each vote
    (by best overlap) and the middle vote wins, so one moving part (a waving arm, kicking legs, a tilted
    head) can't drag the rest along. Also returns how well the whole frames match afterwards."""
    masks = [f[..., 3] > 0 for f in frames]
    rows = np.nonzero(np.any([m.any(axis=1) for m in masks], axis=0))[0]
    if not len(rows):
        return [0] * len(frames), 0.0
    top, bottom = rows.min(), rows.max() + 1
    cuts = [top + (bottom - top) * k // 3 for k in range(4)]
    iou = lambda a, b: (a & b).sum() / max(1, (a | b).sum())  # noqa: E731

    def best(ref, m):
        return max(range(-reach, reach + 1), key=lambda dx: (iou(ref, _shifted(m, dx)), -abs(dx)))

    shifts, worst = [0], 1.0
    for m in masks[1:]:
        votes = [best(masks[0][a:b], m[a:b]) for a, b in zip(cuts, cuts[1:]) if masks[0][a:b].sum() > 20]
        dx = int(np.median(votes)) if votes else 0
        shifts.append(dx)
        worst = min(worst, iou(masks[0], _shifted(m, dx)))
    return shifts, worst


def drop_edge_bits(frame, share=0.02):
    """Remove thin loose slivers on a side edge: bits of the neighbouring frame caught by the cut, which
    blink on and off as the animation plays. Bits attached to her, sparkles and stars stay."""
    from collections import deque

    op = frame[..., 3] > 0
    h, w = op.shape
    seen = np.zeros_like(op)
    parts = []
    for y0, x0 in zip(*np.nonzero(op)):
        if seen[y0, x0]:
            continue
        seen[y0, x0] = True
        q, pts = deque([(y0, x0)]), []
        while q:
            y, x = q.popleft()
            pts.append((y, x))
            for ny in (y - 1, y, y + 1):
                for nx in (x - 1, x, x + 1):
                    if 0 <= ny < h and 0 <= nx < w and op[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
        parts.append(pts)
    if len(parts) < 2:
        return frame, False
    total = int(op.sum())
    biggest = max(len(p) for p in parts)
    out, changed = frame, False
    for pts in parts:
        xs = [x for _, x in pts]
        ys = [y for y, _ in pts]
        wide, tall = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
        # A cut-off sliver is a thin upright strip (hair sliced by the cut); sparkles and stars are roughly square.
        sliver = wide <= 4 and tall >= 2 * wide
        if sliver and len(pts) < biggest and len(pts) < total * share and (min(xs) == 0 or max(xs) == w - 1):
            if not changed:
                out, changed = frame.copy(), True
            for y, x in pts:
                out[y, x] = 0
    return out, changed


def stabilize(name, frames):
    """Frames of an in-place animation, moved so they don't drift, without slivers of their neighbours
    (equal-size frames in, equal-size frames out). Returns the frames and the shifts (None if unchanged)."""
    if len(frames) < 2:
        return frames, None
    cleaned = [drop_edge_bits(f) for f in frames]
    frames, trimmed = [f for f, _ in cleaned], any(c for _, c in cleaned)
    shifts, match = ([0] * len(frames), 1.0) if name in MOVES_SIDEWAYS else frame_shifts(frames)
    if match < 0.5:
        shifts = [0] * len(frames)  # too different to line up safely
    if not any(shifts) and not trimmed:
        return frames, None
    lo, hi = min(shifts), max(shifts)
    h, w, _ = frames[0].shape
    placed = []
    for f, dx in zip(frames, shifts):
        out = np.zeros((h, w + hi - lo, 4), np.uint8)
        out[:, dx - lo : dx - lo + w] = f
        placed.append(out)
    cols = np.nonzero(np.any([p[..., 3].any(axis=0) for p in placed], axis=0))[0]
    return [p[:, cols.min() : cols.max() + 1] for p in placed], shifts


def recut(folder, source, names):
    """Rebuild finished strips from older ones (`source`: a folder with that strip and its manifest), giving the
    pieces a frame boundary sliced off back to their frames, then steadying them as usual."""
    with open(os.path.join(source, "manifest.json"), encoding="utf8") as fh_:
        old = json.load(fh_)["anims"]
    man_path = os.path.join(folder, "manifest.json")
    with open(man_path, encoding="utf8") as fh_:
        manifest = json.load(fh_)
    for name in names:
        e = old[name]
        strip = np.array(Image.open(os.path.join(source, e["file"])).convert("RGBA"))
        cuts = [i * e["w"] for i in range(e["frames"] + 1)]
        frames = split_frames(strip, cuts)
        cols = np.nonzero(np.any([f[..., 3].any(axis=0) for f in frames], axis=0))[0]
        frames = [f[:, cols.min() : cols.max() + 1] for f in frames]
        frames, _ = stabilize(name, frames)
        fw = frames[0].shape[1]
        Image.fromarray(np.concatenate(frames, axis=1), "RGBA").save(os.path.join(folder, e["file"]))
        entry = {**manifest["anims"].get(name, e), "w": fw, "h": frames[0].shape[0], "frames": len(frames)}
        if name == "drag":
            entry["rope"] = rope_points(frames)
        if name == "sit":
            entry["sink"] = seat_sink(frames)
        if name == "sign":
            entry["boards"] = board_rects(frames)
        manifest["anims"][name] = entry
        print(f"  {name}: {len(frames)} x {fw}x{frames[0].shape[0]} (was {e['w']} wide)")
    with open(man_path, "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)


def stabilize_dir(folder):
    """Fix drifting frames in finished strips (assets/sprites or assets/characters/<id>/sprites)."""
    man_path = os.path.join(folder, "manifest.json")
    with open(man_path, encoding="utf8") as fh_:
        manifest = json.load(fh_)
    fixed = []
    for name, entry in manifest["anims"].items():
        strip = np.array(Image.open(os.path.join(folder, entry["file"])).convert("RGBA"))
        fw = entry["w"]
        frames = [strip[:, i * fw : (i + 1) * fw] for i in range(entry["frames"])]
        frames, shifts = stabilize(name, frames)
        if shifts is None:
            continue
        fw = frames[0].shape[1]
        out = np.concatenate(frames, axis=1)
        Image.fromarray(out, "RGBA").save(os.path.join(folder, entry["file"]))
        entry["w"] = fw
        if "boards" in entry:
            entry["boards"] = board_rects(frames)
        fixed.append(f"{name} {shifts}")
    with open(man_path, "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)
    print(f"{folder}: steadied {len(fixed)} animation(s)" + ("".join(f"\n  {x}" for x in fixed)))


def rope_points(frames):
    """For the drag strip: y of the rope where it leaves the left edge, per frame."""
    pts = []
    for f in frames:
        ys = []
        for x in range(min(4, f.shape[1])):
            col = np.where(f[:, x, 3] > 0)[0]
            ys.extend(col.tolist())
        pts.append(int(np.median(ys)) if ys else f.shape[0] // 2)
    return pts


def seat_sink(frames):
    """For the sit strip: rows of dangling legs below the seat (where the body gets wide)."""
    f = frames[0]
    op = f[..., 3] > 0
    widths = op.sum(axis=1)
    wide = widths.max() * 0.55
    for y in range(f.shape[0] - 1, -1, -1):
        if widths[y] >= wide:
            return int(f.shape[0] - 1 - y)
    return 0


def board_rects(frames):
    """For the sign strip: the blank board (largest flat-coloured area in the middle), per frame."""
    from collections import Counter, deque

    rects = []
    for f in frames:
        h, w = f.shape[:2]
        band = f[int(h * 0.4) : int(h * 0.8), int(w * 0.25) : int(w * 0.75)]
        cols = Counter(tuple(p[:3]) for row in band for p in row if p[3] > 0)
        color = np.array(cols.most_common(1)[0][0], dtype=int)
        mask = (f[..., 3] > 0) & (np.abs(f[..., :3].astype(int) - color).sum(axis=2) <= 24)
        seen = np.zeros_like(mask)
        best = []
        for y0, x0 in zip(*np.nonzero(mask)):
            if seen[y0, x0]:
                continue
            q = deque([(y0, x0)])
            seen[y0, x0] = True
            pts = []
            while q:
                y, x = q.popleft()
                pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(pts) > len(best):
                best = pts
        ys = [p[0] for p in best]
        xs = [p[1] for p in best]
        rects.append({"x": int(min(xs)), "y": int(min(ys)), "w": int(max(xs) - min(xs) + 1), "h": int(max(ys) - min(ys) + 1)})
    return rects


def add_boards():
    """Write the sign's board rects into the manifest without re-processing the strip."""
    with open(os.path.join(OUT, "manifest.json"), encoding="utf8") as fh_:
        manifest = json.load(fh_)
    a = manifest["anims"]["sign"]
    strip = np.array(Image.open(os.path.join(OUT, a["file"])).convert("RGBA"))
    a["boards"] = board_rects([strip[:, i * a["w"] : (i + 1) * a["w"]] for i in range(a["frames"])])
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)
    print("sign boards", a["boards"])


def add(names):
    """Process only `names` and merge them into the existing manifest; existing strips stay untouched."""
    with open(os.path.join(OUT, "manifest.json"), encoding="utf8") as fh_:
        manifest = json.load(fh_)
    tb = union_box(load_cells("typing"))
    global_scale = DESK_TARGET_H / (tb[3] - tb[1])
    staged = {}
    for name in names:
        fps, loop, rel = ANIMS[name]
        cells = load_cells(name)
        box = union_box(cells)
        staged[name] = [remove_specks(downscale(c, box, global_scale * rel)) for c in cells]
    # Share colours with the existing art: seed the palette with the built strips' pixels.
    seeds = []
    for entry in manifest["anims"].values():
        seeds.append(np.array(Image.open(os.path.join(OUT, entry["file"])).convert("RGBA")))
    pal = build_palette(seeds + [f for fr in staged.values() for f in fr])
    for name, frames in staged.items():
        fps, loop, rel = ANIMS[name]
        frames = [apply_palette(f, pal) for f in frames]
        frames, _ = stabilize(name, frames)
        fh = max(f.shape[0] for f in frames)
        fw = max(f.shape[1] for f in frames)
        strip = np.zeros((fh, fw * len(frames), 4), np.uint8)
        for i, f in enumerate(frames):
            strip[fh - f.shape[0] :, i * fw : i * fw + f.shape[1]] = f
        Image.fromarray(strip, "RGBA").save(os.path.join(OUT, name + ".png"))
        entry = {"file": name + ".png", "frames": len(frames), "w": fw, "h": fh, "fps": fps, "loop": loop}
        if name == "sit":
            entry["sink"] = seat_sink([strip[:, i * fw : (i + 1) * fw] for i in range(len(frames))])
        if name == "sign":
            entry["boards"] = board_rects([strip[:, i * fw : (i + 1) * fw] for i in range(len(frames))])
        manifest["anims"][name] = entry
        print(f"{name}: {len(frames)} x {fw}x{fh}" + (f" sink={entry['sink']}" if name == "sit" else ""))
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)


def import_pictures(folder, raw, char=""):
    """Copy returned pictures into raw/, matching names like "07_sit.png", "sit (1).png", "Sit.PNG" or
    "whale_07_sit.png" (a folder with several characters: only this character's are taken)."""
    import re
    import shutil

    os.makedirs(raw, exist_ok=True)
    found, skipped = [], []
    for fn in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(fn)
        if ext.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            continue
        low = stem.lower()
        owner = re.match(r"^([a-z][a-z0-9]*)[\s._-]+\d", low)  # "whale_07_sit": a character's prefix
        if owner and owner.group(1) not in ANIMS:
            if owner.group(1) != char:
                continue  # another character's picture
            low = low[len(owner.group(1)) :].lstrip(" ._-")
        m = re.match(r"^\d*[\s._-]*([a-z]+)", low)
        name = m.group(1) if m else ""
        if name not in ANIMS or "pose" in stem.lower():
            skipped.append(fn)
            continue
        Image.open(os.path.join(folder, fn)).convert("RGBA").save(os.path.join(raw, name + ".png"))
        found.append(name)
    print(f"imported {len(found)} picture(s) from {folder}" + (f"; not an animation name: {', '.join(skipped)}" if skipped else ""))
    return found


def make_icons(char_dir, strip_path, entry):
    """head.png and tray.png from the first wave frame, the way tools/make_icons.py made Claude's."""
    frame = Image.open(strip_path).convert("RGBA").crop((0, 0, entry["w"], entry["h"]))
    a = np.array(frame)[..., 3]
    rows = np.where(a.any(axis=1))[0]
    top = int(rows.min())
    size = int(entry["h"] * 0.46)
    cols = np.where(a[top : top + size].any(axis=0))[0]
    cx = int((cols.min() + cols.max()) / 2)
    head = frame.crop((cx - size // 2, max(0, top - 1), cx - size // 2 + size, max(0, top - 1) + size))
    head.resize((56, 56), Image.NEAREST if size <= 56 else Image.BOX).save(os.path.join(char_dir, "head.png"))
    head.resize((32, 32), Image.BOX).save(os.path.join(char_dir, "tray.png"))


def character(char, only):
    """Build a character's strips from its raw sheets, keeping existing strips for missing ones."""
    global RAW, OUT, KEYED
    RAW = os.path.join(ROOT, "assets", "characters", char, "raw")
    OUT = os.path.join(ROOT, "assets", "characters", char, "sprites")
    KEYED = True
    if only[:1] == ["--from"]:
        if len(only) < 2:
            sys.exit("--from needs a folder")
        import_pictures(only[1], RAW, char)
        only = only[2:]
    if not os.path.exists(os.path.join(RAW, "typing.png")):
        sys.exit(f"{RAW}/typing.png is missing: it sets the scale (generate it first)")
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, "manifest.json")
    manifest = {"scaleNote": "native pixels; renderer multiplies by settings.scale", "anims": {}}
    if os.path.exists(man_path):
        with open(man_path, encoding="utf8") as fh_:
            manifest = json.load(fh_)
    names = [n for n in (only or ANIMS) if os.path.exists(os.path.join(RAW, n + ".png"))]
    tb = union_box(load_cells("typing"))
    global_scale = DESK_TARGET_H / (tb[3] - tb[1])
    print(f"{char}: {len(names)} sheet(s), scale {global_scale:.4f}")
    with open(os.path.join(ROOT, "assets", "sprites", "manifest.json"), encoding="utf8") as fh_:
        claude = json.load(fh_)["anims"]
    staged = {}
    for name in names:
        fps, loop, rel = ANIMS[name]
        cells = load_cells(name)
        box = union_box(cells)
        scale = global_scale * rel
        # The model sometimes draws one animation much bigger or smaller than the pose sheet (a close-up
        # peek, a stretch filling the page): bring it back to Claude's height for that animation.
        want = claude.get(name, {}).get("h")
        got = (box[3] - box[1]) * scale
        if want and abs(got - want) > want * 0.2:
            print(f"  {name}: drawn at {got / want:.2f}x Claude's height, rescaled")
            scale *= want / got
        staged[name] = [remove_specks(downscale(c, box, scale)) for c in cells]
    # One palette for the whole character: seed it with strips that stay (from earlier runs).
    generated = set(os.path.splitext(f)[0] for f in os.listdir(RAW) if f.endswith(".png") and "." not in os.path.splitext(f)[0])
    keep = [e for n, e in manifest["anims"].items() if n not in staged and n in generated]
    seeds = [np.array(Image.open(os.path.join(OUT, e["file"])).convert("RGBA")) for e in keep]
    pal = build_palette(seeds + [f for fr in staged.values() for f in fr])
    for name, frames in staged.items():
        fps, loop, rel = ANIMS[name]
        frames = [apply_palette(f, pal) for f in frames]
        frames, _ = stabilize(name, frames)
        fh = max(f.shape[0] for f in frames)
        fw = max(f.shape[1] for f in frames)
        strip = np.zeros((fh, fw * len(frames), 4), np.uint8)
        for i, f in enumerate(frames):
            strip[fh - f.shape[0] :, i * fw : i * fw + f.shape[1]] = f
        Image.fromarray(strip, "RGBA").save(os.path.join(OUT, name + ".png"))
        entry = {"file": name + ".png", "frames": len(frames), "w": fw, "h": fh, "fps": fps, "loop": loop}
        cut = [strip[:, i * fw : (i + 1) * fw] for i in range(len(frames))]
        if name == "drag":
            entry["rope"] = rope_points(cut)
        if name == "peek":
            entry["anchor"] = "right"
        if name == "sit":
            entry["sink"] = seat_sink(cut)
        if name == "sign":
            entry["boards"] = board_rects(cut)
        manifest["anims"][name] = entry
        print(f"  {name}: {len(frames)} x {fw}x{fh}")
    with open(man_path, "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)
    if "wave" in manifest["anims"]:
        make_icons(os.path.dirname(OUT), os.path.join(OUT, manifest["anims"]["wave"]["file"]), manifest["anims"]["wave"])
    missing = [n for n in ANIMS if n not in manifest["anims"]]
    if missing:
        print(f"not drawn yet (Claude's stand in): {', '.join(missing)}")


def main():
    if len(sys.argv) > 4 and sys.argv[1] == "--recut":
        return recut(sys.argv[2], sys.argv[3], sys.argv[4:])
    if len(sys.argv) > 2 and sys.argv[1] == "--stabilize":
        for folder in sys.argv[2:]:
            stabilize_dir(folder)
        return
    if len(sys.argv) > 2 and sys.argv[1] == "--char":
        return character(sys.argv[2], sys.argv[3:])
    if len(sys.argv) > 2 and sys.argv[1] == "--add":
        return add(sys.argv[2:])
    if len(sys.argv) > 1 and sys.argv[1] == "--boards":
        return add_boards()
    os.makedirs(OUT, exist_ok=True)
    names = [n for n in ANIMS if os.path.exists(os.path.join(RAW, n + ".png"))]
    typing_cells = load_cells("typing")
    tb = union_box(typing_cells)
    global_scale = DESK_TARGET_H / (tb[3] - tb[1])
    print(f"global scale {global_scale:.4f}")

    staged = {}
    for name in names:
        fps, loop, rel = ANIMS[name]
        cells = load_cells(name)
        box = union_box(cells)
        frames = [remove_specks(downscale(c, box, global_scale * rel)) for c in cells]
        staged[name] = frames

    pal = build_palette([f for fr in staged.values() for f in fr])
    manifest = {"scaleNote": "native pixels; renderer multiplies by settings.scale", "anims": {}}
    for name, frames in staged.items():
        fps, loop, rel = ANIMS[name]
        frames = [apply_palette(f, pal) for f in frames]
        frames, _ = stabilize(name, frames)
        fh = max(f.shape[0] for f in frames)
        fw = max(f.shape[1] for f in frames)
        strip = np.zeros((fh, fw * len(frames), 4), np.uint8)
        for i, f in enumerate(frames):
            strip[fh - f.shape[0] :, i * fw : i * fw + f.shape[1]] = f
        Image.fromarray(strip, "RGBA").save(os.path.join(OUT, name + ".png"))
        entry = {"file": name + ".png", "frames": len(frames), "w": fw, "h": fh, "fps": fps, "loop": loop}
        if name == "drag":
            entry["rope"] = rope_points(frames)
        if name == "peek":
            entry["anchor"] = "right"
        manifest["anims"][name] = entry
        print(f"{name}: {len(frames)} x {fw}x{fh}")
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf8") as fh_:
        json.dump(manifest, fh_, indent=2)
    # Icons come from tools/make_icons.py (transparent head crop of the wave sprite).


if __name__ == "__main__":
    sys.exit(main())
