"""Paints the places of «Простор» (Expanse) with the Codex CLI image tool.

Every place is painted once by day; dusk and lit are repaints of that picture, so all three line up pixel for pixel.
Present sheets are skipped.   python tools/gen_art.py [name ...]
"""
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "art" / "sheets"
GEN = Path.home() / ".codex" / "generated_images"

HEAD = "Use your image generation tool to create ONE image. Do nothing else (no file copying, no code).\n\n"
STYLE = (
    "Style: a masterful background painting for a hand-painted animated feature film, gouache on paper, visible confident brushwork, "
    "believable natural light, real depth and atmosphere, a place you want to stay in for hours. For adults, not childish. "
    "MUTED, slightly faded natural palette. Large quiet areas; detail gathered in a few spots, not every surface decorated. "
    "Never neon, never candy-bright, no glossy 3D, no swirls, no sun rays, no lens flare. No people, no animals, no text, no letters, no signs, no faces on objects."
)
FRAME = (
    "Landscape picture 3:2 filling the whole image edge to edge, eye-level camera, wide view. The middle of the picture is calm and open, "
    "the interesting things stand along the left, right and lower edges. "
)
PLACES = {
    "garden": "an old iron-and-glass WINTER GARDEN (orangery) in deep winter. Through the tall arched panes: a snowy park with bare trees in pale mist. Inside, warm and green: big ferns, a lemon tree in a clay pot, a fig, climbing jasmine, worn stone floor, a wooden bench with a wool blanket. Seven lamps, all switched off, spread across the picture: paper and brass lanterns hanging at different heights left, centre and right, and two lanterns standing on the floor. Palette: moss, sage, clay, milky white, grey-blue.",
    "cafe": "a small old corner CAFE after closing, seen from inside towards its huge windows onto a quiet European street in the rain, wet cobbles, tram wires, houses opposite. Inside: dark wood counter with a brass coffee machine on the right, bentwood chairs, small round tables, a leather window seat on the left, a shelf of cups. Seven lamps, all switched off, spread across the picture: simple pendant lamps over the tables and the counter, a table lamp on the window seat, a wall lamp. Palette: coffee brown, faded wine red, brass, rain grey, dull teal.",
    "attic": "a large ATTIC STUDIO under a sloping timber roof, with a wide window looking over the wet tiled roofs and chimneys of an old city to far hills, low rain clouds. Inside: a long worn work table under the window, shelves with rolled papers and books, a small iron stove on the right, an armchair with a plaid, a rug, a few plants. Seven lamps, all switched off, spread across the picture: a desk lamp, a floor lamp by the armchair, a lantern on a beam, a bulb on a cord, a small lamp on the shelf, candles on the table. Palette: slate blue, old brick, honey wood, linen.",
    "terrace": "a mountain TEA HOUSE terrace of dark cedar wood, open on its far side to a wide valley of forested ridges fading into morning mist, a thin waterfall far away. On the terrace: a low table with a clay teapot, floor cushions, a crooked pine in a stone basin on the left, autumn maple branch from the right, smooth plank floor. Seven lamps, all switched off, spread across the picture: plain round paper lanterns under the eaves left, centre and right, and two stone lanterns by the steps. Palette: cedar brown, ink blue, fog grey, dull rust, pine green.",
}
KEEP = ("Repaint the attached picture with ONLY the light changed. Keep EXACTLY the same picture: the same framing, the same size, every object and every edge at the "
        "same place with the same shape; add nothing, remove nothing, move nothing. Same gouache style and muted colours. No people, no animals, no text.\n")
JOBS = {}
for _n, _d in PLACES.items():
    JOBS[f"{_n}_day"] = (HEAD + f"Image: a full-screen background. {FRAME}The place: {_d} Soft daylight.\n{STYLE}", [])
    JOBS[f"{_n}_dusk"] = (HEAD + KEEP + "New light: late blue dusk, almost night. ALL lamps, candles and stoves are OFF and dark, there is no warm light anywhere. Deep soft blue-grey tones, but all shapes are still readable. Peaceful, not scary.", [f"{_n}_day"])
    JOBS[f"{_n}_lit"] = (HEAD + KEEP + "New light: the same late blue dusk outside, but EVERY lamp, lantern, candle and stove in the picture is burning. Warm amber pools of light around each one on the nearest walls, leaves, tables and floor, soft brown shadows between them.", [f"{_n}_day"])

JOBS["tools"] = (HEAD + """Image: a square sheet of 16 separate small objects used as the tool buttons of a drawing-board app. Exactly 4 columns and 4 rows of equal cells, one object centred in each cell, filling about 78% of it, wide empty gaps between them.
Background: perfectly flat pure magenta #ff00ff everywhere, no shadows on the background, no grid lines, no pink or magenta in the objects.
Style: the same hand-painted gouache as the attached picture, muted natural colours, but simplified: each object has ONE bold clear silhouette, few details, strong light-dark contrast, readable at 32 pixels. Objects only: no faces, no hands, no text.
Row 1: a brass mouse-pointer arrow (classic cursor shape, pointing up-left); a sharpened green pencil lying diagonally, point at lower left; a thick ochre felt marker lying diagonally, tip at lower left; a used rubber eraser with a blue paper sleeve.
Row 2: a blank cream paper card with one small red pin at the top; a wooden printing-type block with a bold capital letter A on it (the only letter allowed); three plain wooden blocks together: a circle, a square and a triangle; two brass pins joined by one taut red thread.
Row 3: an empty simple wooden picture frame; a photo print with a white border showing a plain hill and sky; a stack of three cream sheets of paper, slightly fanned; a round paper lantern glowing warm.
Row 4: an open window with two shutters and blue sky; a small wooden easel with a blank white sheet; a brown paper parcel tied with string; a tape reel with a loose end.""", ["garden_day"])

JOBS["start"] = (HEAD + """Image: a square sheet of 4 separate still lifes for the first screen of a drawing-board app, in a grid of 2 columns and 2 rows of equal cells, one compact group centred in each cell, filling about 84% of it, wide empty gaps between the cells.
Background: perfectly flat pure magenta #ff00ff everywhere, also seen through every gap; no shadows on the background, no table, no grid lines, no pink or magenta in the objects.
Style: the same hand-painted gouache as the attached pictures, muted natural colours, warm soft light from the upper left, fine believable detail, clear overall silhouette. Objects only: no people, no hands, no faces, no letters, no numbers; marks on paper are only simple lines, dots and shapes.
All four are seen slightly from above at the same scale, each clearly different in outline.
Top left, PLANNING: a half-unrolled cream paper route map with a dotted ochre line leading through three small coloured paper flags on pins to a brass bell at its end; a green pencil rests on the lower edge.
Top right, INVENTING: an open sketchbook with a loose ink sketch of a small flying machine, and the same machine, made of folded cream paper, thin wood and thread, rising out of the page above it.
Bottom left, EXPLAINING: a small wooden easel holding a cream sheet with a clean drawing of an apple cut in half beside the whole apple, and a real red apple with a slice cut out at the easel's foot.
Bottom right, COLLECTING: an open shallow wooden box with compartments: a picture postcard of a hill, a pressed fern leaf, a brass key, a grey feather, a sea shell, a small bundle of cards tied with string, one postcard sticking out over the edge.""", ["garden_day", "tools"])

JOBS["sketch"] = (HEAD + """Image: a square sheet of 4 small separate pencil sketches in a grid of 2 columns and 2 rows of equal cells, one centred in each cell, filling about 70% of it, wide empty white gaps between them.
Pure white background. Drawn with ONE soft dark graphite pencil only: no colour at all, no grey washes, no filled areas, no paper texture, no shadows on the ground. A light, sure, slightly loose hand; few lines, a little hatching only where it helps; the same line weight in all four. Quiet and simple, like quick notes in the corner of an architect's sheet, still recognisable at 90 pixels.
Objects only: no people, no hands, no faces, no letters, no numbers.
Top left: a small unfolded map, two folds, one dotted route ending at one little flag.
Top right: a simple folded paper plane with a short dashed looping trail behind it.
Bottom left: a simple easel with a blank sheet, on it only a circle and a triangle.
Bottom right: a small open box with a feather and two postcards sticking out.""", [])

JOBS["keepsakes"] = (HEAD + """Image: a sheet of 5 separate things that will be placed inside the room of the attached picture. Exactly 3 columns and 2 rows of equal cells, one thing centred in each cell, filling about 82% of it, wide empty gaps; the last cell stays empty.
Background: perfectly flat pure magenta #ff00ff everywhere, no shadows on the background, no grid lines, no pink or magenta in the things.
Style: exactly the gouache painting style, brushwork, muted palette and soft daylight of the attached picture, so the things look as if they were painted in it. Seen from the front at eye level, only a little of the top surfaces visible. No people, no animals, no faces, no letters.
Row 1: a long low plain wooden bench with four short legs, worn oak, empty top, three times wider than it is high; a clay pot with a modest flowering plant with small ochre flowers; a leaning stack of four old cloth-bound books in faded green, brown, blue and cream.
Row 2: a simple cream stoneware mug with a dull blue rim; a small potted fir tree with a few dry orange slices and red berries on it, in a clay pot; empty cell.""", ["garden_day"])

JOBS["appicon"] = (HEAD + """Image: a square app icon that fills the whole canvas edge to edge, no rounded corners, no border, no letters.
Exactly the gouache painting style, brushwork and palette of the attached picture, but simplified so that it reads at the size of a fingernail: one large sheet of clean cream paper standing slightly turned in the centre, taking 46% of the width, with one round glowing paper lantern hanging in front of its upper right corner. Behind them a very quiet deep green dusk garden seen as two or three soft flat shapes, darker towards the edges. Strong light and dark contrast between the paper and the background. Everything important stays inside the central 60% of the canvas. No other objects, no people, no animals, no faces.""", ["garden_day"])


def image_of(output):
    m = re.search(r"session id:\s*([0-9a-f-]+)", output)
    if not m:
        return None
    pngs = sorted((GEN / m.group(1)).glob("*.png"), key=lambda p: p.stat().st_mtime)
    return pngs[-1] if pngs else None


def run(name):
    dst = OUT / f"{name}.png"
    if dst.exists():
        print("skip", name, flush=True)
        return
    prompt, refs = JOBS[name]
    cmd = [shutil.which("codex.cmd") or "codex", "exec", "--skip-git-repo-check", "--sandbox", "read-only"]
    for ref in refs:
        cmd += ["-i", str(OUT / f"{ref}.png")]
    cmd.append("-")
    r = None
    for _ in range(2):
        r = subprocess.run(cmd, input=prompt, text=True, encoding="utf-8", errors="replace", capture_output=True, cwd=str(ROOT))
        p = image_of((r.stdout or "") + (r.stderr or ""))
        if p is not None:
            shutil.copy(p, dst)
            print("ok", name, flush=True)
            return
    print("FAIL", name, (r.stdout or "")[-300:], (r.stderr or "")[-300:], flush=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    names = [k for k in JOBS if len(sys.argv) < 2 or k in sys.argv[1:]]
    while names:
        wave = [n for n in names if not any(r in names for r in JOBS[n][1])]
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(run, wave))
        names = [n for n in names if n not in wave]
