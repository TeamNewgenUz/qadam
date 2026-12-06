// Foydalanish: node render.mjs frames <n1,n2,..> <sub> <outdir>   |   node render.mjs video <sub> <out.mp4> [from] [to]
import { chromium } from '/Users/zzz/Tools/bmg-render/node_modules/playwright-core/index.mjs';
import fs from 'fs'; import { spawn } from 'child_process';
const CHROME = '/Users/zzz/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const FFMPEG = '/Users/zzz/Desktop/BMG-promo/bin/ffmpeg';
const [mode, a1, a2, a3, a4, a5] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('console', (m) => { const t = m.text(); if (!/GPU stall|swiftshader/i.test(t)) console.log('console:', t); }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:8123/scene.html'); await p.waitForFunction('window.sceneReady', null, { timeout: 120000 });
console.log('GL:', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; }));
const shot = async (n, sub) => { await p.evaluate(([n, s]) => window.__render(n, s), [n, sub]); return p.evaluate(() => window.vizaviScene.canvas.toDataURL('image/png').split(',')[1]); };
if (mode === 'frames') {
  const out = a3; fs.mkdirSync(out, { recursive: true }); const t0 = Date.now();
  for (const n of a1.split(',').map(Number)) { fs.writeFileSync(`${out}/f${String(n).padStart(3, '0')}.png`, Buffer.from(await shot(n, +a2), 'base64')); }
  console.log('done', ((Date.now() - t0) / 1000).toFixed(1) + 's');
} else {
  const sub = +a1, out = a2, from = +(a3 ?? 0), to = +(a4 ?? 299);
  const ff = spawn(FFMPEG, ['-y', '-f', 'image2pipe', '-framerate', '30', '-vcodec', 'png', '-i', '-', ...(a5 ? ['-i', a5, '-c:a', 'aac', '-ar', '48000', '-b:a', '256k', '-shortest'] : []), '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let n = from; n <= to; n++) { const buf = Buffer.from(await shot(n, sub), 'base64'); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); if (n % 15 === 0) console.log('kadr', n, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('tayyor', out);
}
await b.close();
