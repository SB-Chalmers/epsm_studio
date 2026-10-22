#!/usr/bin/env python3
"""Build separately versioned journey artwork using the canonical grid renderer.

SPDX-License-Identifier: MIT
"""
from __future__ import annotations
import argparse
import html
import json
from pathlib import Path
import unittest
from build_icons import expanded, json_bytes, paths, png, rgba, sha256, svg, text

ROOT = Path(__file__).resolve().parents[1] / 'journey-icons'
IDS = ('study-assess', 'study-compare', 'study-explore')

def validate(source):
    palette = json.loads((ROOT.parent / 'icons/source.json').read_text())['palette']
    if source['palette'] != palette or source['grid_size'] != 32 or source['version'] != '1.0.0':
        raise ValueError('Expected the canonical 32-pixel grid and palette')
    if tuple(icon['id'] for icon in source['icons']) != IDS:
        raise ValueError('Unexpected journey identities')
    for icon in source['icons']:
        grid = icon['grid']
        if len(grid) != 32 or any(len(row) != 32 or set(row) - set('.ICTSR') for row in grid):
            raise ValueError('Invalid grid or palette symbol')
        if any(grid[y][x] != '.' for y in range(32) for x in range(32) if x in (0,31) or y in (0,31)):
            raise ValueError('Artwork must retain transparent outer padding')
        red = {(x,y) for y,row in enumerate(grid) for x,pixel in enumerate(row) if pixel == 'R'}
        if not red: raise ValueError('Expected one active red item')
        visited = {next(iter(red))}
        pending = list(visited)
        while pending:
            x,y = pending.pop()
            for point in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
                if point in red and point not in visited:
                    visited.add(point); pending.append(point)
        if visited != red: raise ValueError('Expected one connected red item')

def build(source):
    validate(source)
    files = {}
    symbols = []
    for icon in source['icons']:
        ident = icon['id']
        files[f'svg/{ident}.svg'] = svg(icon,icon['grid'],source['palette'])
        for size in (32,64): files[f'png/{size}/{ident}.png'] = png(expanded(icon['grid'],source['palette'],size))
        symbols.append(f'<symbol id="{ident}" viewBox="0 0 32 32"><title>{html.escape(icon["label"])}</title>{paths(icon["grid"],source["palette"])}</symbol>')
    files['sprite.svg'] = ('<svg xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">'+''.join(symbols)+'</svg>\n').encode()
    canvas = [[rgba('#FBFBF9') for _ in range(600)] for _ in range(180)]
    for index,icon in enumerate(source['icons']):
        pixels = expanded(icon['grid'],source['palette'],64)
        for y,row in enumerate(pixels):
            for x,pixel in enumerate(row):
                if pixel[3]:canvas[y+25][x+index*200+65] = pixel
        text(canvas,icon['label'].upper(),index*200+55,115,rgba('#252B2B'),2)
    files['contact-sheet.png'] = png(canvas)
    cards = ''.join(f'<figure><img src="svg/{i["id"]}.svg" width="64" height="64" alt=""><figcaption>{html.escape(i["label"])}</figcaption><p>{html.escape(i["role"])}</p></figure>' for i in source['icons'])
    files['catalogue.html'] = ('<!doctype html><html lang="en"><meta charset="utf-8"><title>Student journey icons</title><style>.epsm-pocket-cad{background:#fbfbf9;color:#252b2b;font:16px system-ui;padding:32px}.epsm-pocket-cad main{display:flex;gap:32px}.epsm-pocket-cad figure{max-width:200px}.epsm-pocket-cad figcaption{font-weight:bold}</style><body class="epsm-pocket-cad"><h1>Pocket CAD student journeys</h1><main>'+cards+'</main></body></html>\n').encode()
    files['manifest.json'] = json_bytes({'name':source['name'],'version':source['version'],'compatible_palette_version':source['compatible_palette_version'],'grid_size':32,'source_sha256':sha256((ROOT/'source.json').read_bytes()),'files':{name:sha256(data) for name,data in files.items()}})
    return files

class NegativeTests(unittest.TestCase):
    def test_palette_and_grid(self):
        source = json.loads((ROOT/'source.json').read_text())
        source['icons'][0]['grid'][0] = 'X'*32
        with self.assertRaises(ValueError):validate(source)
    def test_red_item(self):
        source = json.loads((ROOT/'source.json').read_text())
        source['icons'][0]['grid'][29] = '.R' + '.'*30
        with self.assertRaises(ValueError):validate(source)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--self-test',action='store_true')
    args = parser.parse_args()
    if args.self_test:
        result = unittest.TextTestRunner().run(unittest.defaultTestLoader.loadTestsFromTestCase(NegativeTests))
        return 0 if result.wasSuccessful() else 1
    files = build(json.loads((ROOT/'source.json').read_text()))
    for name,data in files.items():
        target = ROOT/name
        if args.check:
            if not target.is_file() or target.read_bytes()!=data:raise ValueError(f'Stale journey icon: {name}')
        else:
            target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
    actual = {str(p.relative_to(ROOT)) for directory in ('svg','png') for p in (ROOT/directory).rglob('*') if p.is_file()}
    expected = {p for p in files if p.startswith(('svg/','png/'))}
    if actual != expected:raise ValueError('Unexpected journey icon exports')
    print(f'{"Checked" if args.check else "Built"} 3 journey icons; repository identities unchanged.')
    return 0

if __name__ == '__main__':raise SystemExit(main())
