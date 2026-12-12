// 8-1 데이터 정합성 점검(헤드리스 Chrome, 복호화된 실제 화면 기준). check.mjs(빌드 시점 HTML)를 화면 DOM으로 한 번 더 본다.
//   로컬: cd site && npx astro preview --port 4329 뒤
//     node integrity.mjs http://localhost:4329/contents-wiki/ --out /tmp/x.json
//   배포본 표본: node integrity.mjs https://sguys99.github.io/contents-wiki/ --sample 20 --out /tmp/y.json
//   옵션: --pw 값(없으면 VP_SITE_PASSWORD, site/.env), --only p/abc/,posts/ (쉼표), --no-media(미디어 주소 일괄 해독 생략)
// 비밀번호는 출력·파일에 쓰지 않는다. 외부 주소(네이버·인스타 등)는 요청하지 않고 형식만 본다.
// 점검:
//   P 페이지: dist 페이지 = 고정 11 + wiki/·outputs/ 원본 1:1(빠진 것·남는 것), 미니 그래프(게시물·인플루언서·게시물 있는 제품), 그래프 노드 수
//   L 링크·미디어: 모든 페이지의 a[href]·img/source src·srcset·video poster·link·svg a 주소 응답 코드, 이미지 naturalWidth>0(lazy를 eager로),
//     data-media id가 dist/m에 있음, 해시 앵커 대상 id(같은 쪽·다른 쪽), 외부 주소 형식(https·새 창·rel)
//   Q 인용: 원본의 > "…"(목록 안 들여쓴 인용 포함) 전부를 DOM blockquote 글자와 줄 단위로 대조(textContent) + 화면 줄바꿈(innerText)
//   T 표·각주: GFM 표 수·머리 칸 수·행 수·행마다 칸 수, 표 안 \| 별칭, 각주 참조·항목 수
//   S 구조: 절 제목 순서, 이미지 임베드·위키링크 수(게시물), 남은 마크다운 흔적([[ ]] ![[ ** __ ~~ [^ \| <!-- &amp;)
import { chromium } from 'playwright-core';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4329/contents-wiki/';
const basePath = new URL(BASE).pathname;
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const dist = path.join(ROOT, 'site', 'dist');
const OUT = flag('out', null);
const SAMPLE = Number(flag('sample', 0));
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(ROOT, 'site', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW) { console.error('비밀번호가 없습니다(--pw, VP_SITE_PASSWORD, site/.env)'); process.exit(2); }

// ---------- 원본(경로 표) ----------
const { loadPathSalt, routeKey, FIXED_PAGES } = await import(path.join(ROOT, 'site/src/lib/routes.ts'));
const { listSources, readEntry, indexFromEntries } = await import(path.join(ROOT, 'site/src/lib/wiki-index.ts'));
const salt = loadPathSalt(ROOT);
const entries = listSources(ROOT).map((s) => readEntry(s, ROOT));
const index = indexFromEntries(entries, salt, ROOT);
const byHash = new Map();
for (const e of entries) byHash.set(index.routes.byKey.get(routeKey(e.collection, e.id)), e);

const findings = [];
const fail = (area, where, msg) => findings.push({ area, where, msg });
const stats = {};

// ---------- P: dist 페이지 목록과 원본 1:1 ----------
const pages = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && !['m', '_astro', '_data'].includes(e.name)) walk(f); else if (e.name === 'index.html') pages.push(path.relative(dist, path.dirname(f)).split(path.sep).join('/')); } })(dist);
let routes = pages.map((p) => (p ? `${p}/` : '')).sort();
const contentRoutes = routes.filter((r) => r.startsWith('p/'));
const fixedRoutes = routes.filter((r) => !r.startsWith('p/'));
const distHashes = new Set(contentRoutes.map((r) => r.slice(2, -1)));
for (const h of distHashes) if (!byHash.has(h)) fail('P', `p/${h}/`, '원본 없는 페이지');
for (const [h, e] of byHash) if (!distHashes.has(h)) fail('P', e.file, '페이지 없음');
const expectFixed = FIXED_PAGES.filter((p) => p !== '404.html');
for (const f of expectFixed) if (!fixedRoutes.includes(f)) fail('P', f, '고정 페이지 없음');
for (const f of fixedRoutes) if (!expectFixed.includes(f)) fail('P', f, '목록에 없는 고정 페이지');
const has404 = existsSync(path.join(dist, '404.html'));
const counts = {};
for (const e of entries) counts[e.collection] = (counts[e.collection] ?? 0) + 1;
const srcCount = {};
for (const [c, dir] of Object.entries({ posts: 'wiki/posts', influencers: 'wiki/influencers', products: 'wiki/products', overviews: 'wiki/overviews', company: 'wiki/company' })) srcCount[c] = readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.md')).length;
srcCount.drafts = readdirSync(path.join(ROOT, 'outputs'), { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(path.join(ROOT, 'outputs', d.name, 'draft.md'))).length;
for (const c of Object.keys(srcCount)) if (srcCount[c] !== counts[c]) fail('P', c, `폴더 ${srcCount[c]}개, 목록 ${counts[c]}개`);
stats.pages = { content: contentRoutes.length, fixed: fixedRoutes.length + (has404 ? 1 : 0), total: contentRoutes.length + fixedRoutes.length + (has404 ? 1 : 0), byCollection: counts, sourceFiles: srcCount };

if (has('only')) routes = flag('only', '').split(',');
else if (SAMPLE) {
  // 표본: 고정 페이지 전부 + 컬렉션마다 고르게
  const pick = [];
  const by = {};
  for (const r of contentRoutes) { const e = byHash.get(r.slice(2, -1)); (by[e.collection] ??= []).push(r); }
  for (const [c, list] of Object.entries(by)) { const n = c === 'posts' ? Math.max(1, SAMPLE - 8) : 2; for (let i = 0; i < Math.min(n, list.length); i++) pick.push(list[Math.floor((i * list.length) / Math.min(n, list.length))]); }
  routes = [...fixedRoutes, ...pick];
}
routes = routes.filter((r) => r !== 'login/');
if (!has('only') && has404) routes.push('zz-8-1-missing/'); // 없는 주소 → 404.html

// ---------- 원본 파서 ----------
function stripBody(body) {
  return body.replace(/```[\s\S]*?```/g, '').replace(/<!--[\s\S]*?-->/g, '');
}
/** > "…" 인용(들여쓴 목록 안 포함). 반환: {text(줄바꿈 \n, 줄 앞뒤 공백 제거·빈 줄 제외), markup} */
function srcQuotes(body) {
  const out = [];
  const lines = stripBody(body).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)> ?["“]/.exec(lines[i]);
    if (!m) continue;
    const ind = m[1];
    const block = [];
    while (i < lines.length && lines[i].startsWith(`${ind}>`)) block.push(lines[i++].slice(ind.length).replace(/^> ?/, ''));
    i--;
    const text = block.join('\n');
    const q = /^(["“][\s\S]*["”])/.exec(text.replace(/\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/, ''));
    if (!q) { out.push({ text: null, raw: text }); continue; }
    // Markdown 이스케이프(\- \* \| 등)는 화면에 글자만 남는다(templates.md 0절, lint_wiki unescape_md와 같은 글자 집합)
    const lines2 = q[1].replace(/\\([\\`*_{}\[\]()#+\-.!|~<>])/g, '$1').split('\n').map((l) => l.trim()).filter(Boolean);
    const markup = /\[\[|`|\*\*|\\|<|(^|\s)[*_]\S|~~/.test(q[1]);
    out.push({ text: lines2.join('\n'), markup, raw: q[1] });
  }
  return out;
}
/** GFM 표: [{cols, rows:[칸 수], pipeAlias}] */
function srcTables(body) {
  const out = [];
  // auto 구역 안 표는 허브 페이지에서 카드 목록이 된다(01 5.7·5.8). 표시만 해 두고 따로 센다
  const lines = body.replace(/```[\s\S]*?```/g, '').split('\n');
  let auto = false;
  let section = null;
  const cells = (l) => {
    let s = l.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).length;
  };
  for (let i = 0; i + 1 < lines.length; i++) {
    if (lines[i].trim() === '<!-- auto:start -->') auto = true;
    if (lines[i].trim() === '<!-- auto:end -->') auto = false;
    const hm = /^## +(.+)$/.exec(lines[i]);
    if (hm) section = hm[1].trim();
    if (!/^\s*\|/.test(lines[i]) || !/^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(lines[i + 1])) continue;
    const t = { cols: cells(lines[i]), rows: [], pipeAlias: 0, auto, section };
    let j = i + 2;
    for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) { t.rows.push(cells(lines[j])); t.pipeAlias += (lines[j].match(/\[\[[^\]]*\\\|/g) ?? []).length; }
    out.push(t);
    i = j - 1;
  }
  return out;
}
function srcFootnotes(body) {
  const b = stripBody(body);
  const defs = new Set([...b.matchAll(/^\[\^([^\]]+)\]:/gm)].map((m) => m[1]));
  const refs = [...b.matchAll(/\[\^([^\]]+)\](?!:)/g)].map((m) => m[1]);
  return { defs: defs.size, refs: refs.length, refLabels: new Set(refs).size, unused: [...defs].filter((d) => !refs.includes(d)) };
}
function srcHeadings(body) {
  return [...stripBody(body).matchAll(/^(#{2,4}) +(.+?)\s*#*$/gm)].map((m) => `${m[1].length}:${m[2].replace(/\[\[[^\]|]*\|?([^\]]*)\]\]/g, '$1').replace(/\*\*/g, '').trim()}`);
}

// ---------- 브라우저 ----------
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const consoleErr = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErr.push(`${page.url()}: ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => consoleErr.push(`${page.url()}: ${e.message}`));
const badResp = [];
page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(new URL(BASE).origin)) badResp.push(`${r.status()} ${r.url()} (${page.url()})`); });
page.on('requestfailed', (r) => { const f = r.failure()?.errorText ?? ''; if (r.url().startsWith(new URL(BASE).origin) && !/ERR_ABORTED/.test(f)) badResp.push(`실패 ${f} ${r.url()}`); });
const ready = () => page.waitForFunction(() => { const m = document.getElementById('main'); return !location.pathname.endsWith('/login/') && m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload'); }, null, { timeout: 20000 });

await page.goto(new URL('login/', BASE).href);
await page.fill('#login-id', 'admin');
await page.fill('#login-pw', PW);
await page.click('#login-form button[type="submit"]');
await page.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 20000 });

const collect = () => page.evaluate(async () => {
  const main = document.getElementById('main');
  const q = (sel, root = main) => [...root.querySelectorAll(sel)];
  // lazy 이미지를 모두 받게 한다
  for (const i of document.images) if (i.loading === 'lazy') i.loading = 'eager';
  await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); setTimeout(r, 15000); }))));
  const urls = [];
  const add = (u, kind, el) => { if (u) urls.push({ u, kind, ext: el?.target === '_blank', rel: el?.getAttribute?.('rel') ?? '' }); };
  for (const el of document.querySelectorAll('a[href]')) add(el.getAttribute('href'), 'a', el);
  for (const el of document.querySelectorAll('img[src],video[src],source[src],script[src],iframe[src],audio[src]')) add(el.getAttribute('src'), el.tagName.toLowerCase());
  for (const el of document.querySelectorAll('[srcset]')) for (const part of el.getAttribute('srcset').split(',')) add(part.trim().split(/\s+/)[0], 'srcset');
  for (const el of document.querySelectorAll('video[poster]')) add(el.getAttribute('poster'), 'poster');
  for (const el of document.querySelectorAll('link[href]')) add(el.getAttribute('href'), 'link');
  for (const el of document.querySelectorAll('svg a, svg image, svg use')) add(el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href'), 'svg', el);
  const imgs = [...document.images].map((i) => ({ src: i.currentSrc || i.src, complete: i.complete, w: i.naturalWidth, hidden: !i.getClientRects().length }));
  // 화면 읽기 전용 글자(.sr "새 창" 등)는 보이는 글자가 아니므로 잠시 숨기고 읽는다
  const srs = q('.sr');
  for (const x of srs) x.style.setProperty('display', 'none');
  const tidy = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  // textContent: 블록(p·li)마다 줄을 나눈다. 목록이 끼면 글머리 기호 글자는 사라진다
  const blockText = (el) => { const parts = el.querySelectorAll(':scope > p, :scope > ul > li, :scope > ol > li'); return tidy((parts.length ? [...parts] : [el]).map(vis).join('\n')); };
  function vis(n) { if (n.nodeType === 3) return n.data; if (n.nodeType !== 1 || n.classList.contains('sr')) return ''; return [...n.childNodes].map(vis).join(''); }
  const quotes = q('blockquote').map((b) => ({ fig: !!b.closest('figure.quote'), prose: !!b.closest('.prose'), list: !!b.querySelector('ul,ol'), text: blockText(b), shown: tidy(b.innerText) }));
  const tables = q('table').map((t) => ({
    prose: !!t.closest('.prose'),
    rowcopy: t.hasAttribute('data-rowcopy'),
    cols: t.querySelector('thead tr')?.children.length ?? t.rows[0]?.cells.length ?? 0,
    rows: [...t.querySelectorAll('tbody tr')].map((r) => r.cells.length),
    pipe: t.textContent.includes('\\|'),
    links: t.querySelectorAll('a[href]').length,
    rawLink: /\[\[|\]\]/.test(t.textContent),
  }));
  const heads = q('.prose h2, .prose h3, .prose h4').filter((h) => !h.classList.contains('sr') && !h.closest('section.footnotes')).map((h) => `${h.tagName[1]}:${h.textContent.trim()}`);
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  // 머리 메타 칸(dt → dd 글자, 링크 수)과 빈 절(제목 다음이 곧 같은 급 이상 제목이거나 끝)
  const meta = Object.fromEntries(q('dl.meta > div').map((d) => [d.querySelector('dt')?.textContent.trim(), { text: d.querySelector('dd')?.textContent.trim(), links: d.querySelectorAll('dd a[href]').length, href: [...d.querySelectorAll('dd a[href]')].map((a) => a.getAttribute('href')) }]));
  const ext = main.querySelector('.post-actions a.ext')?.getAttribute('href') ?? null;
  const empty = q('.prose h2, .prose h3').filter((h) => { let n = h.nextElementSibling; return !n || /^H[1-3]$/.test(n.tagName) && Number(n.tagName[1]) <= Number(h.tagName[1]); }).map((h) => h.textContent.trim());
  const text = main.innerText;
  for (const x of srs) x.style.removeProperty('display');
  return {
    title: document.title, meta, ext, empty,
    h1: main.querySelector('h1')?.textContent.trim() ?? null,
    urls, imgs, quotes, tables, heads, ids,
    media: q('[data-media]').map((e) => e.getAttribute('data-media')),
    fnRefs: q('a[data-footnote-ref]').length,
    fnItems: q('section.footnotes li').length,
    embeds: q('.prose figure.embed, .prose figure.prod-photo').length,
    pimg: q('li.pimg').length,
    cards: q('.hub-posts .card-title, .card-title').length,
    proseLinks: q('.prose a[href*="/p/"]').length,
    mini: !!main.querySelector('section.mini svg.mini-svg, .mini svg.mini-svg'),
    noPosts: /이 제품의 협찬 게시물이 아직 없습니다/.test(main.textContent),
    text,
  };
});

const results = {};
const mIds = new Set(readdirSync(path.join(dist, 'm')).map((f) => f.replace(/-[^-]*$/, '')));
const allUrls = new Map(); // url → Set(page)
const anchorsTodo = [];
const t0 = Date.now();
for (const r of routes) {
  consoleErr.length = 0;
  const resp = await page.goto(new URL(r, BASE).href, { waitUntil: 'load' });
  if (r === 'zz-8-1-missing/') stats.notFound = { status: resp?.status() ?? null };
  try { await ready(); } catch { fail('L', r, '복호화 안 됨'); continue; }
  await page.waitForTimeout(r.startsWith('p/') ? 200 : 900);
  if (r === 'board/') await page.waitForFunction(() => document.querySelectorAll('#main img').length > 20, null, { timeout: 10000 }).catch(() => {});
  const d = await collect();
  if (r === 'zz-8-1-missing/') { consoleErr.length = 0; badResp.length = 0; }
  if (consoleErr.length) fail('L', r, `콘솔 오류 ${consoleErr.join(' | ')}`);
  results[r] = d;
  const here = new URL(r, BASE);
  for (const { u, kind, ext, rel } of d.urls) {
    if (/^(mailto:|data:|blob:|javascript:)/.test(u)) continue;
    const abs = new URL(u, here);
    if (abs.origin !== here.origin) {
      if (abs.protocol !== 'https:') fail('L', r, `외부 주소가 https 아님: ${u}`);
      if (kind === 'a' && (!ext || !/noopener/.test(rel))) fail('L', r, `외부 링크 새 창·rel 없음: ${u}`);
      (stats.external ??= new Set()).add(abs.host);
      continue;
    }
    if (!abs.pathname.startsWith(basePath)) fail('L', r, `base 밖 주소: ${u}`);
    if (abs.hash && kind === 'a') anchorsTodo.push({ from: r, path: abs.pathname, hash: decodeURIComponent(abs.hash.slice(1)) });
    const key = abs.origin + abs.pathname;
    if (r === 'zz-8-1-missing/' && key === here.origin + here.pathname) continue;
    if (!allUrls.has(key)) allUrls.set(key, new Set());
    allUrls.get(key).add(r);
  }
  for (const i of d.imgs) if (!i.complete || i.w === 0) fail('L', r, `이미지 안 그려짐: ${i.src}`);
  for (const id of d.media) if (!mIds.has(id)) fail('L', r, `data-media ${id} 파생본 없음`);
  delete d.urls;
}
stats.crawl = { pages: Object.keys(results).length, ms: Date.now() - t0 };

// 해시 앵커
const idsByPath = new Map(Object.entries(results).map(([r, d]) => [basePath + r, new Set(d.ids)]));
let anchorOk = 0;
const specialHash = [];
for (const a of anchorsTodo) {
  if (/^(node=|img-|t=|scene|q=|tag=|view=|f=)/.test(a.hash) || a.hash.includes('=')) { specialHash.push(a); continue; }
  const ids = idsByPath.get(a.path);
  if (!ids) { if (!SAMPLE && !has('only')) fail('L', a.from, `앵커 대상 쪽 없음: ${a.path}#${a.hash}`); continue; }
  if (!ids.has(a.hash)) fail('L', a.from, `앵커 대상 id 없음: ${a.path}#${a.hash}`);
  else anchorOk++;
}
// 특수 해시: #node={h|tag:…}는 그래프 노드, #img-NNN은 그 게시물의 사진 번호
for (const a of specialHash) {
  const m = /^node=(.+)$/.exec(a.hash);
  if (m && !(byHash.has(m[1]) || m[1].startsWith('tag:'))) fail('L', a.from, `그래프 노드 해시가 경로 표에 없음: ${a.hash}`);
}
stats.anchors = { checked: anchorOk, special: specialHash.length, specialKinds: [...new Set(specialHash.map((a) => a.hash.replace(/[=-].*/, '')))] };

// 주소 응답 코드(같은 출처). 미디어는 이미지면 해독까지
const urlList = [...allUrls.keys()];
let okN = 0;
const imgUrls = [];
await Promise.all(Array.from({ length: 16 }, async (_, w) => {
  for (let i = w; i < urlList.length; i += 16) {
    const u = urlList[i];
    try {
      const res = await fetch(u, { method: 'GET' });
      const ct = res.headers.get('content-type') ?? '';
      await res.arrayBuffer();
      if (res.status >= 400) fail('L', [...allUrls.get(u)][0], `${res.status} ${u}`);
      else { okN++; if (/\.(webp|avif|jpe?g|png|gif|svg)$/.test(u)) imgUrls.push(u); else if (/\.mp4$/.test(u) && !/video\/mp4/.test(ct)) fail('L', u, `mp4 content-type ${ct}`); }
    } catch (e) { fail('L', [...allUrls.get(u)][0], `요청 실패 ${u}: ${e.message}`); }
  }
}));
stats.urls = { unique: urlList.length, ok: okN };
if (!has('no-media')) {
  // 브라우저에서 이미지 주소를 모두 해독(naturalWidth>0)
  const bad = await page.evaluate(async (list) => {
    const out = [];
    let k = 0;
    await Promise.all(Array.from({ length: 24 }, async () => {
      while (k < list.length) {
        const u = list[k++];
        const ok = await new Promise((r) => { const im = new Image(); im.onload = () => r(im.naturalWidth > 0); im.onerror = () => r(false); im.src = u; });
        if (!ok) out.push(u);
      }
    }));
    return out;
  }, imgUrls);
  for (const u of bad) fail('L', [...allUrls.get(u)][0], `이미지 해독 실패 ${u}`);
  stats.imageDecode = { checked: imgUrls.length, bad: bad.length };
}
for (const b of badResp) fail('L', 'network', b);

// ---------- 그래프 노드 수 ----------
if (routes.includes('graph/')) {
  await page.goto(new URL('graph/', BASE).href); await ready(); await page.waitForTimeout(800);
  const nodeIds = new Set();
  for (const v of ['sky', 'map', 'tool']) {
    await page.click(`#gtab-${v}`); await page.waitForTimeout(900);
    for (const id of await page.$$eval('.gnode[data-id]', (els) => els.map((e) => e.getAttribute('data-id')))) nodeIds.add(id);
  }
  const kinds = {};
  for (const id of nodeIds) { const e = byHash.get(id); const k = e ? e.collection : id.startsWith('tag:') ? 'tag' : '?'; kinds[k] = (kinds[k] ?? 0) + 1; }
  stats.graph = { uniqueNodes: nodeIds.size, kinds };
  for (const c of ['posts', 'influencers', 'products']) if ((kinds[c] ?? 0) !== counts[c]) fail('P', 'graph/', `그래프 ${c} 노드 ${kinds[c] ?? 0}, 원본 ${counts[c]}`);
}
await browser.close();

// ---------- 원본과 대조 ----------
const qStat = { src: 0, matched: 0, markup: 0, lineBreakLost: 0, multiLine: 0, doubleSpace: 0 };
const tStat = { src: 0, dom: 0, pipeAlias: 0 };
const fStat = { refs: 0, items: 0 };
const perPost = [];
// 안내 쪽의 복사 형식 설명 "[[wiki/posts/{stem}]]"는 글자 그대로가 맞다. ~~는 짝(~~x~~)일 때만(홀로 쓴 ~~는 원문 글자)
const MD_LEFT = [['[[', /\[\[(?!wiki\/posts\/\{stem\}\]\])/], [']]', /(?<!\[\[wiki\/posts\/\{stem\})\]\]/], ['**', /\*\*/], ['__', /(^|\s)__\S/], ['~~', /~~[^~\n]+~~/], ['[^', /\[\^/], ['\\|', /\\\|/], ['<!--', /<!--/], ['&amp;', /&amp;|&lt;|&gt;|&quot;/]];
for (const [r, d] of Object.entries(results)) {
  for (const [name, re] of MD_LEFT) { const m = re.exec(d.text); if (m) fail('S', r, `화면 글자에 "${name}" 남음: …${d.text.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\n/g, ' ')}…`); }
  if (!r.startsWith('p/')) continue;
  const e = byHash.get(r.slice(2, -1));
  let body = e.body;
  if (e.collection === 'drafts') { const s = path.join(ROOT, path.dirname(e.file), 'sources.md'); if (existsSync(s)) body += `\n\n${readFileSync(s, 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '')}`; }
  // 미니 그래프
  if (['posts', 'influencers'].includes(e.collection) && !d.mini) fail('P', e.file, '미니 그래프 없음');
  if (e.collection === 'products') { (stats.productMini ??= []).push(`${e.id}:${d.mini ? '그림' : d.noPosts ? '0건 안내' : '없음'}`); if (!d.mini && !d.noPosts) fail('P', e.file, '미니 그래프도 0건 안내도 없음'); }
  // 제목
  const t = e.data.title ?? e.data.name ?? e.data.display_name;
  if (e.collection === 'posts' && d.h1 !== (e.data.short_title ?? t)) fail('S', e.file, `h1 "${d.h1}" ≠ short_title "${e.data.short_title}"`);
  // 머리 메타: 게시일·제품·원문 주소가 frontmatter와 같은지, 빈 절
  if (d.empty.length) fail('S', e.file, `빈 절: ${d.empty.join(', ')}`);
  if (e.collection === 'posts') {
    const dt = String(e.data.published_at instanceof Date ? e.data.published_at.toISOString().slice(0, 10) : e.data.published_at);
    const [y, mo, da] = dt.split('-').map(Number);
    if (d.meta['게시일']?.text !== `${y}년 ${mo}월 ${da}일`) fail('S', e.file, `게시일 화면 "${d.meta['게시일']?.text}" ≠ ${dt}`);
    const prods = (e.data.products ?? []).map((x) => index.routes.byKey.get(routeKey('products', x)));
    const shownProd = d.meta['제품']?.href.map((u) => u.split('/p/')[1]?.replace(/\/.*/, '')) ?? [];
    if (prods.join() !== shownProd.join()) fail('S', e.file, `제품 화면 [${d.meta['제품']?.text}] ≠ frontmatter [${e.data.products}]`);
    const inf = /\[\[wiki\/influencers\/([^\]|]+)/.exec(String(e.data.influencer))?.[1];
    const infH = inf && index.routes.byKey.get(routeKey('influencers', inf));
    if (!d.meta['인플루언서']?.href.some((u) => u.includes(`/p/${infH}/`))) fail('S', e.file, `인플루언서 링크가 ${inf} 허브가 아님`);
    if (d.ext !== e.data.url) fail('S', e.file, `원문 열기 주소 ${d.ext} ≠ frontmatter url ${e.data.url}`);
    (stats.metaChecked ??= 0); stats.metaChecked++;
  }
  // 인용
  const sq = srcQuotes(body);
  const pool = d.quotes.map((x) => ({ ...x, used: false }));
  for (const s of sq) {
    qStat.src++;
    if (s.text == null) { fail('Q', e.file, `인용 형식 해석 못 함: ${s.raw.slice(0, 50)}`); continue; }
    if (s.markup) qStat.markup++;
    if (s.text.includes('\n')) qStat.multiLine++;
    if (/\S {2,}\S/.test(s.text)) qStat.doubleSpace++;
    const hit = pool.find((x) => !x.used && x.text === s.text);
    if (hit) {
      hit.used = true; qStat.matched++;
      if (s.text.includes('\n') && hit.shown !== s.text) { qStat.lineBreakLost++; (stats.lineBreakLost ??= []).push({ file: e.file, src: s.text.slice(0, 100), shown: hit.shown.slice(0, 100) }); }
      continue;
    }
    if (s.markup) { (stats.markupQuotes ??= []).push({ file: e.file, src: s.raw.slice(0, 120), dom: pool.find((x) => !x.used && x.text.slice(0, 6) === s.text.slice(0, 6))?.text.slice(0, 120) ?? null }); continue; }
    const near = pool.filter((x) => !x.used).map((x) => x.text).find((x) => x.slice(0, 8) === s.text.slice(0, 8));
    fail('Q', e.file, `인용 불일치: 원본 ${JSON.stringify(s.text.slice(0, 80))} / 화면 ${JSON.stringify(near?.slice(0, 80) ?? null)}`);
  }
  // 표
  const stAll = srcTables(body);
  const autoRows = stAll.filter((x) => x.auto).reduce((a, x) => a + x.rows.length, 0);
  if (autoRows && autoRows !== d.cards) fail('T', e.file, `auto 구역 표 ${autoRows}행, 화면 카드 ${d.cards}개`);
  tStat.autoRows = (tStat.autoRows ?? 0) + autoRows;
  let st = stAll.filter((x) => !x.auto);
  // 제품 "제품 이미지" 표: 축소본 있는 행은 사진 격자(li.pimg)로 간다(W8)
  if (e.collection === 'products' && d.pimg) {
    const it = st.find((x) => x.section === '제품 이미지');
    tStat.pimg = (tStat.pimg ?? 0) + d.pimg;
    if (!it) fail('T', e.file, '사진 격자는 있는데 원본 "제품 이미지" 표가 없음');
    else if (it.rows.length === d.pimg) st = st.filter((x) => x !== it);
    else if (it.rows.length > d.pimg) st = st.map((x) => (x === it ? { ...x, rows: x.rows.slice(d.pimg) } : x));
    else fail('T', e.file, `"제품 이미지" 표 ${it.rows.length}행 < 사진 격자 ${d.pimg}`);
  }
  // 종합 표: 원문·위치·게시물 칸이 있으면 "복사" 칸 하나가 붙는다(02, overviewTables)
  const dt = d.tables.filter((x) => x.prose).map((x) => (x.rowcopy ? { ...x, cols: x.cols - 1, rows: x.rows.map((n) => n - 1) } : x));
  tStat.src += st.length; tStat.dom += dt.length;
  if (st.length !== dt.length) fail('T', e.file, `표 수 원본 ${st.length}, 화면 ${dt.length}`);
  st.forEach((s, i) => {
    tStat.pipeAlias += s.pipeAlias;
    const x = dt[i];
    if (!x) return;
    if (x.cols !== s.cols) fail('T', e.file, `표 ${i + 1} 머리 칸 원본 ${s.cols}, 화면 ${x.cols}`);
    if (x.rows.length !== s.rows.length) fail('T', e.file, `표 ${i + 1} 행 원본 ${s.rows.length}, 화면 ${x.rows.length}`);
    const badRow = s.rows.findIndex((n) => n !== s.cols);
    if (badRow >= 0) fail('T', e.file, `표 ${i + 1} ${badRow + 1}행 원본 칸 ${s.rows[badRow]} ≠ 머리 ${s.cols}(GFM은 머리 칸 수로 맞춤)`);
    if (x.rows.some((n) => n !== x.cols)) fail('T', e.file, `표 ${i + 1} 화면 행 칸 수가 머리와 다름`);
    if (x.pipe || x.rawLink) fail('T', e.file, `표 ${i + 1} 화면에 \\| 또는 [[ ]] 남음`);
  });
  // 각주
  const fn = srcFootnotes(body);
  fStat.refs += fn.refs; fStat.items += fn.defs;
  if (fn.refs !== d.fnRefs) fail('T', e.file, `각주 참조 원본 ${fn.refs}, 화면 ${d.fnRefs}`);
  if (fn.defs - fn.unused.length !== d.fnItems) fail('T', e.file, `각주 항목 원본 ${fn.defs}(안 쓰인 ${fn.unused.length}), 화면 ${d.fnItems}`);
  if (fn.unused.length) fail('T', e.file, `참조 없는 각주 정의 ${fn.unused.join(',')}(화면·Obsidian 모두 안 보임)`);
  // 구조(게시물)
  const sh = srcHeadings(body);
  if (e.collection === 'posts') {
    if (sh.join('|') !== d.heads.join('|')) fail('S', e.file, `절 제목 원본 [${sh.join(', ')}] / 화면 [${d.heads.join(', ')}]`);
    const b = stripBody(body);
    perPost.push({
      stem: e.id, h: r.slice(2, -1), format: e.data.format, heads: sh.length, domHeads: d.heads.length,
      tables: st.length, domTables: dt.length, quotes: sq.length, domQuotes: d.quotes.filter((x) => x.fig).length,
      embeds: (b.match(/!\[\[/g) ?? []).length, domEmbeds: d.embeds,
      links: (b.match(/(?<!!)\[\[wiki\//g) ?? []).length, domLinks: d.proseLinks,
      fn: fn.refs, domFn: d.fnRefs,
    });
  }
  const leftover = pool.filter((x) => !x.used && x.fig);
  if (leftover.length && sq.every((s) => !s.markup)) fail('Q', e.file, `원본에 없는 화면 인용 ${leftover.length}개: ${JSON.stringify(leftover[0].text.slice(0, 60))}`);
}
stats.quotes = qStat; stats.tables = tStat; stats.footnotes = fStat;
if (stats.external) stats.external = [...stats.external].sort();

const report = { base: BASE, at: new Date().toISOString(), stats, findings, perPost };
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
console.log(JSON.stringify(stats, null, 1));
const byArea = {};
for (const f of findings) byArea[f.area] = (byArea[f.area] ?? 0) + 1;
console.log(`결함 ${findings.length}건`, byArea);
for (const f of findings.slice(0, 60)) console.log(`${f.area} ${f.where}: ${f.msg}`);
process.exit(findings.length ? 1 : 0);
