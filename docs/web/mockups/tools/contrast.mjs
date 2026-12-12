// 보이는 글자의 대비를 잰다(글자색 대 실제 배경색, 사진 위 글자는 제외). node contrast.mjs <url> [--w 1440] [--theme light] [--js "동작"]
import { chromium } from 'playwright-core';
const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const url = argv.find((a) => /^https?:/.test(a));
const w = Number(flag('w', '1440')), theme = flag('theme', 'light');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: theme });
await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
const p = await ctx.newPage();
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
const js = flag('js'); if (js) { await p.evaluate(`(async()=>{${js}})()`); await p.waitForTimeout(600); }
const res = await p.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (e.tagName === 'IMG' || e.tagName === 'VIDEO') return null;
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; }
    }
    let acc = { r: 255, g: 255, b: 255, a: 1 };
    for (const c of stack.reverse()) acc = blend(c, acc);
    return acc;
  };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || seen.has(el)) continue; seen.add(el);
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity === 0 || el.closest('[hidden],.sr,.sr-only,svg')) continue;
    const fg = parse(cs.color), bg = bgOf(el);
    if (!fg || !bg) continue;
    const f = blend(fg, bg);
    const L1 = lum(f), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 600;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    const disabled = el.closest(':disabled,[aria-disabled="true"]');
    if (ratio < need && !disabled) out.push(`${ratio.toFixed(2)} < ${need} "${n.textContent.trim().slice(0, 30)}" ${el.tagName.toLowerCase()}.${el.className}`);
  }
  let min = 99;
  return { fails: out.slice(0, 15), count: out.length };
});
console.log(`${url.split('/').pop()} ${w} ${theme}: 기준 미달 ${res.count}`); res.fails.forEach((f) => console.log('  ' + f));
await b.close();
