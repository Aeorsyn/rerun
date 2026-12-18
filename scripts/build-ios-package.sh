#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f dist/rerun-standalone.html ]]; then
  npm run build
  node scripts/build-standalone.mjs
fi

# Generate crisp 1024x1024 and 180x180 neon RERUN app icons (pure Python stdlib, no Pillow needed)
python3 - <<'PY'
import math, os, struct, zlib

def write_png(path, size):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    cx = cy = size / 2.0
    rows = []
    for y in range(size):
        row = bytearray([0]) # filter type 0
        dy = (y - cy) / (size * 0.5)
        for x in range(size):
            dx = (x - cx) / (size * 0.5)
            # Deep space obsidian background
            r, g, b = 5, 8, 16
            # Subtle radial cyan glow
            dist = math.hypot(dx, dy)
            glow = max(0.0, 1.0 - dist * 1.15) ** 2
            r += int(glow * 18)
            g += int(glow * 62)
            b += int(glow * 96)
            # Outer neon diamond ring
            diamond = abs(dx) + abs(dy)
            if abs(diamond - 0.68) < 0.055:
                edge = 1.0 - abs(diamond - 0.68) / 0.055
                r = min(255, int(r + (56 - r) * edge + 80 * edge * edge))
                g = min(255, int(g + (189 - g) * edge + 66 * edge * edge))
                b = min(255, int(b + (248 - b) * edge + 7 * edge * edge))
            # Inner amber core
            if dist < 0.22:
                core = 1.0 - dist / 0.22
                r = min(255, int(249 + 6 * core))
                g = min(255, int(115 + 125 * core))
                b = min(255, int(22 + 210 * core * core))
            elif dist < 0.36:
                halo = (1.0 - (dist - 0.22) / 0.14) ** 2
                r = min(255, r + int(190 * halo))
                g = min(255, g + int(85 * halo))
                b = min(255, b + int(18 * halo))
            row.extend((r, g, b, 255))
        rows.append(bytes(row))

    raw = b"".join(rows)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)

write_png("ios/RERUN/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png", 1024)
write_png("ios-pwa/apple-touch-icon.png", 180)
PY

# Embed fresh standalone HTML in Xcode project
cp dist/rerun-standalone.html ios/RERUN/index.html

# Build offline-ready iOS PWA bundle
mkdir -p ios-pwa
cat > ios-pwa/manifest.webmanifest <<'JSON'
{
  "name": "RERUN",
  "short_name": "RERUN",
  "description": "Endless neon-tactical top-down twin-stick survivor shooter.",
  "start_url": "./index.html",
  "display": "fullscreen",
  "orientation": "any",
  "background_color": "#04060b",
  "theme_color": "#04060b",
  "icons": [
    { "src": "./apple-touch-icon.png", "sizes": "180x180", "type": "image/png" }
  ]
}
JSON

cat > ios-pwa/sw.js <<'JS'
const CACHE = 'rerun-ios-v1';
const ASSETS = ['./index.html', './manifest.webmanifest', './apple-touch-icon.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (e) => {
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
JS

python3 - <<'PY'
with open("dist/rerun-standalone.html", "r", encoding="utf-8") as f:
    html = f.read()
inject_head = '<link rel="manifest" href="./manifest.webmanifest" /><link rel="apple-touch-icon" href="./apple-touch-icon.png" />'
inject_sw = "<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').catch(()=>{});}</script>"
html = html.replace("</head>", inject_head + "</head>", 1).replace("</body>", inject_sw + "</body>", 1)
with open("ios-pwa/index.html", "w", encoding="utf-8") as f:
    f.write(html)
PY

# Package releases/rerun-ios.zip
mkdir -p releases
rm -f releases/rerun-ios.zip
zip -r -9 releases/rerun-ios.zip ios ios-pwa .github/workflows/build-ios.yml -x "ios/build/*"
ls -lh releases/rerun-ios.zip
