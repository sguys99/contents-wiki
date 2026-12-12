// Tab으로 돌며 초점이 보이는지(테두리 또는 그래프 초점 고리) 센다. node keys.mjs <url> [--n 80] [--w 1440]
import { chromium } from 'playwright-core';
const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const url = argv.find((a) => /^https?:/.test(a));
const N = Number(flag('n', '80')), w = Number(flag('w', '1440'));
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const p = await b.newPage({ viewport: { width: w, height: 900 } });
await p.goto(url, { waitUntil: 'networkidle' }); await p.waitForTimeout(700);
const bad = []; const seen = new Set(); let stops = 0;
for (let i = 0; i < N; i++) {
  await p.keyboard.press('Tab');
  const r = await p.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return { body: true };
    const cs = getComputedStyle(e);
    const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
    const svgRing = !!e.closest('svg.graph') && document.querySelector('.focus-ring')?.style.display !== 'none';
    const lab = e.querySelector?.('input:focus-visible') ? true : false;
    const viaLabel = e.tagName === 'INPUT' && e.closest('label') && getComputedStyle(e.closest('label')).outlineStyle !== 'none';
    const rect = e.getBoundingClientRect();
    const vis = rect.width > 0 && rect.height > 0 && cs.visibility !== 'hidden';
    return { id: (e.tagName + '.' + (e.className?.baseVal ?? e.className) + ' ' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)), ring: ring || svgRing || viaLabel || lab, vis };
  });
  if (r.body) continue;
  stops++;
  if (!r.ring || !r.vis) bad.push(`${r.ring ? '' : '초점 안 보임 '}${r.vis ? '' : '안 보이는 요소 '}${r.id}`);
  seen.add(r.id);
}
console.log(`${url.split('/final/')[1]}: 탭 ${stops}번, 서로 다른 초점 ${seen.size}, 문제 ${bad.length}`); [...new Set(bad)].slice(0, 8).forEach((x) => console.log('  ' + x));
await b.close();
