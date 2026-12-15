import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
const htmlPath = path.join(distDir, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

// Inline CSS <link rel="stylesheet" ... href="/assets/...">
html = html.replace(
  /<link\s+[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
  (_match, href) => {
    const assetPath = path.join(distDir, href.replace(/^\//, ''));
    const css = fs.readFileSync(assetPath, 'utf8');
    return `<style>\n${css}\n</style>`;
  }
);

// Inline JS <script type="module" ... src="/assets/..."></script>
html = html.replace(
  /<script\s+[^>]*src="([^"]+)"[^>]*><\/script>/g,
  (_match, src) => {
    const assetPath = path.join(distDir, src.replace(/^\//, ''));
    const js = fs.readFileSync(assetPath, 'utf8');
    // Escape any literal </script> inside JS bundle
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    return `<script type="module">\n${safeJs}\n</script>`;
  }
);

const outPath = path.join(distDir, 'rerun-standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Standalone HTML built: ${outPath} (${(html.length / 1024).toFixed(1)} kB)`);
