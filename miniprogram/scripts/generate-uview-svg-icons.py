from pathlib import Path
import re

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
FONT_PATH = ROOT / "static" / "uicon-iconfont.ttf"
ICONS_PATH = ROOT / "uni_modules" / "uview-plus" / "components" / "u-icon" / "icons.js"
OUTPUT_DIR = ROOT / "static" / "u-icons"


def main() -> None:
    font = TTFont(FONT_PATH)
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()
    units_per_em = font["head"].unitsPerEm
    icons_source = ICONS_PATH.read_text(encoding="utf-8")
    icons = re.findall(r"'uicon-([^']+)'\s*:\s*'\\u([0-9a-fA-F]{4,6})'", icons_source)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, hex_codepoint in icons:
        glyph_name = cmap.get(int(hex_codepoint, 16))
        if not glyph_name:
            continue
        glyph = glyph_set[glyph_name]
        pen = SVGPathPen(glyph_set)
        glyph.draw(pen)
        path_data = pen.getCommands()
        width = max(int(glyph.width), units_per_em)
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {units_per_em}">'
            f'<path transform="translate(0 {units_per_em}) scale(1 -1)" d="{path_data}"/>'
            '</svg>\n'
        )
        (OUTPUT_DIR / f"{name}.svg").write_text(svg, encoding="utf-8", newline="\n")

    print(f"generated {len(icons)} uView SVG icons in {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
