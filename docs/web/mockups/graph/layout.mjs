#!/usr/bin/env node
/**
 * 그래프 시안 배치 계산 (Phase 7-3, 시안 G1 올리브 숲 · G2 동심원 · G5 식탁)
 *
 * 설계(docs/web/design.md 7.4)의 "빌드에서 d3-force로 계산해 결정적으로 고정"을 흉내 낸다.
 * 브라우저는 이 스크립트가 쓴 좌표만 읽어 SVG로 그리고, 화면에서 시뮬레이션을 돌리지 않는다.
 *
 * 사용법 (이 폴더에서):
 *   npm install            # d3-force 3.0.1 (버전 고정, node_modules는 gitignore)
 *   node layout.mjs        # layout-g1.json, layout-g2.json, layout-g5.json, derived.json을 덮어씀
 *   node layout.mjs --check  # 두 번 계산해 좌표가 같은지, 저장된 파일과 같은지 확인 (쓰지 않음)
 *
 * 입력: ../data/graph.json (build-data.mjs 출력), ../data/site.json(게시물 dish 이름표만)
 * 결정성: 노드를 id 순으로 정렬해 넣고, 시작 좌표를 id 해시에서 만들고, randomSource를 시드 고정 LCG로 둔다.
 *         d3-force의 틱 수를 고정하고(시간 기반 타이머를 쓰지 않음) 좌표를 소수 한 자리로 반올림한다.
 *         같은 graph.json이면 같은 파일이 나온다. 파일 머리의 input_sha256이 입력 지문이다.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  forceSimulation, forceLink, forceManyBody, forceCollide, forceRadial, forceX, forceY,
} from "d3-force";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GRAPH = path.join(HERE, "../data/graph.json");
const SITE = path.join(HERE, "../data/site.json");
const D3_VERSION = JSON.parse(fs.readFileSync(path.join(HERE, "node_modules/d3-force/package.json"), "utf8")).version;
const SEED = 20261212;
const CHECK = process.argv.includes("--check");

const raw = fs.readFileSync(GRAPH);
const INPUT_SHA = createHash("sha256").update(raw).digest("hex");
const graph = JSON.parse(raw);

// ---------- 공용 ----------
function lcg(seed) { // d3-force 기본 lcg와 같은 상수, 시드만 바꿈
  let s = seed >>> 0;
  return () => (s = (1664525 * s + 1013904223) >>> 0) / 4294967296;
}
function hashUnit(id, salt = 0) {
  const h = createHash("md5").update(`${salt}:${id}`).digest();
  return h.readUInt32BE(0) / 4294967296;
}
const byId = new Map(graph.nodes.map((n) => [n.id, n]));
const sortIds = (arr) => [...arr].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const round = (v) => Math.round(v * 10) / 10;
const posts = sortIds(graph.nodes.filter((n) => n.kind === "post"));
const influencers = sortIds(graph.nodes.filter((n) => n.kind === "influencer"));
const products = sortIds(graph.nodes.filter((n) => n.kind === "product"));
const overviews = sortIds(graph.nodes.filter((n) => n.kind === "overview"));
const tags = sortIds(graph.nodes.filter((n) => n.kind === "tag"));
const company = graph.nodes.find((n) => n.kind === "company");
const edgesOf = (kind) => graph.edges.filter((e) => e.kind === kind);
const postGroup = (p) => (p.products.includes("trofico-4drops") ? "trofico" : "vassilakis");
const inflPosts = new Map(influencers.map((i) => [i.id, []]));
for (const e of edgesOf("authored")) inflPosts.get(e.target).push(byId.get(e.source));

function run(nodes, links, forces, ticks) {
  const sim = forceSimulation(nodes).randomSource(lcg(SEED)).stop();
  for (const [name, f] of Object.entries(forces(links))) sim.force(name, f);
  sim.tick(ticks);
  return nodes;
}
function seedXY(id, cx, cy, spread) {
  const a = hashUnit(id, 1) * Math.PI * 2;
  const r = Math.sqrt(hashUnit(id, 2)) * spread;
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}
function bbox(pos) {
  const xs = Object.values(pos).map((p) => p[0]);
  const ys = Object.values(pos).map((p) => p[1]);
  return [round(Math.min(...xs)), round(Math.min(...ys)), round(Math.max(...xs)), round(Math.max(...ys))];
}
const postRadius = (() => { // 좋아요 반지름: 포맷 안에서만 정규화 (common.js와 같은 식)
  const max = {};
  for (const p of posts) max[p.format] = Math.max(max[p.format] || 0, p.likes || 0);
  return (p) => (p.likes == null ? 5 : 5 + 9 * Math.sqrt(p.likes / (max[p.format] || 1)));
})();

// ---------- G1 올리브 숲: 제품 닻 + 게시물 둘레 + 인플루언서 바깥 ----------
function layoutG1() {
  const anchor = {
    "product:trofico-4drops": [-300, 20],
    "product:vassilakis-eg200": [290, -70],
    "product:vassilakis-mg200": [290, 110],
  };
  const center = { trofico: [-300, 20], vassilakis: [290, 20] };
  const balsamic = products.filter((p) => p.post_count === 0);
  balsamic.forEach((p, i) => { anchor[p.id] = [-560, 250 + i * 62]; });
  anchor[company.id] = [0, -440];
  overviews.forEach((o, i) => { anchor[o.id] = [560, -330 + i * 62]; });

  const nodes = [];
  const add = (n, xy) => { const o = { id: n.id, ...xy }; if (anchor[n.id]) { o.fx = anchor[n.id][0]; o.fy = anchor[n.id][1]; } nodes.push(o); return o; };
  for (const n of [company, ...products, ...overviews]) add(n, { x: anchor[n.id][0], y: anchor[n.id][1] });
  const gOf = new Map();
  for (const p of posts) { const g = postGroup(p); gOf.set(p.id, g); add(p, seedXY(p.id, ...center[g], 160)); }
  for (const inf of influencers) {
    const gs = new Set(inflPosts.get(inf.id).map(postGroup));
    const g = gs.size === 1 ? [...gs][0] : "mixed";
    gOf.set(inf.id, g);
    const c = g === "mixed" ? [0, 20] : center[g];
    add(inf, seedXY(inf.id, ...c, 260));
  }
  const idx = new Map(nodes.map((n) => [n.id, n]));
  const links = [
    ...edgesOf("features").map((e) => ({ source: e.source, target: e.target, kind: "features" })),
    ...edgesOf("authored").map((e) => ({ source: e.source, target: e.target, kind: "authored" })),
    ...edgesOf("pair").map((e) => ({ source: e.source, target: e.target, kind: "pair" })),
  ];
  const rad = (g, r, s) => forceRadial(r, ...center[g]).strength((n) => (gOf.get(n.id) === g && !n.fx ? s(n) : 0));
  const isPost = (n) => byId.get(n.id).kind === "post";
  run(nodes, links, (L) => ({
    link: forceLink(L).id((d) => d.id)
      .distance((l) => (l.kind === "features" ? 150 : l.kind === "authored" ? 70 : 40))
      .strength((l) => (l.kind === "features" ? 0.04 : l.kind === "authored" ? 0.5 : 0.15)),
    charge: forceManyBody().strength((n) => (isPost(n) ? -38 : -22)).distanceMax(320),
    postT: rad("trofico", 135, (n) => (isPost(n) ? 0.5 : 0)),
    postV: rad("vassilakis", 160, (n) => (isPost(n) ? 0.5 : 0)),
    inflT: rad("trofico", 245, (n) => (isPost(n) ? 0 : 0.35)),
    inflV: rad("vassilakis", 275, (n) => (isPost(n) ? 0 : 0.35)),
    mixX: forceX(0).strength((n) => (gOf.get(n.id) === "mixed" ? 0.2 : 0)),
    keepY: forceY(20).strength((n) => (n.fx == null ? 0.02 : 0)),
    collide: forceCollide((n) => { const d = byId.get(n.id); return d.kind === "post" ? postRadius(d) + 4 : d.kind === "influencer" ? 9 : 34; }).iterations(2),
  }), 420);
  const pos = Object.fromEntries(nodes.map((n) => [n.id, [round(n.x), round(n.y)]]));
  return {
    view: "g1",
    groups: {
      trofico: { label: "4DROPS 둘레", center: center.trofico },
      vassilakis: { label: "EG200과 MG200 둘레 (같은 34건)", center: center.vassilakis },
      balsamic: { label: "게시물 없는 발사믹 4종", ids: balsamic.map((p) => p.id), center: [-560, 250 + 62 * 1.5] },
    },
    influencer_groups: Object.fromEntries(influencers.map((i) => [i.id, gOf.get(i.id)])),
    pos,
  };
}

// ---------- G2 동심원: 회사 → 제품 → 게시물 → 인플루언서 ----------
const R = { product: 150, post: 320, influencer: 455 };
const deg = (a) => (a * Math.PI) / 180;
const polar = (a, r) => [Math.cos(deg(a)) * r, Math.sin(deg(a)) * r];
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
function influencerRing(postAngle, keep) {
  // 인플루언서 목표각 = 게시물 각의 원형 평균. 겹침은 d3-force(고리 + 충돌)로 푼다
  const nodes = [];
  for (const inf of influencers) {
    const ps = inflPosts.get(inf.id).filter((p) => postAngle[p.id] != null);
    if (keep && !ps.length) continue;
    const sx = ps.reduce((s, p) => s + Math.cos(deg(postAngle[p.id])), 0);
    const sy = ps.reduce((s, p) => s + Math.sin(deg(postAngle[p.id])), 0);
    const a = (Math.atan2(sy, sx) * 180) / Math.PI;
    const [tx, ty] = polar(a, R.influencer);
    nodes.push({ id: inf.id, x: tx, y: ty, tx, ty });
  }
  run(nodes, [], () => ({
    ring: forceRadial(R.influencer, 0, 0).strength(0.9),
    tx: forceX((n) => n.tx).strength(0.25),
    ty: forceY((n) => n.ty).strength(0.25),
    collide: forceCollide(15).iterations(3),
  }), 300);
  return Object.fromEntries(nodes.map((n) => [n.id, [round(n.x), round(n.y)]]));
}
function layoutG2() {
  const trof = posts.filter((p) => postGroup(p) === "trofico").sort(byDate);
  const vas = posts.filter((p) => postGroup(p) === "vassilakis").sort(byDate);
  const balsamic = products.filter((p) => p.post_count === 0);
  const GAP = 8; // 부채꼴 사이 빈 각
  const BAL = 76; // 발사믹 부채꼴 (게시물 없음)
  const avail = 360 - BAL - GAP * 3;
  const step = avail / posts.length;
  const sectors = {};
  let a0 = -90 + GAP / 2;
  sectors.trofico = [a0, a0 + step * trof.length];
  a0 = sectors.trofico[1] + GAP;
  sectors.vassilakis = [a0, a0 + step * vas.length];
  a0 = sectors.vassilakis[1] + GAP;
  sectors.balsamic = [a0, a0 + BAL];
  const angle = {};
  const place = (list, [s]) => list.forEach((p, i) => { angle[p.id] = s + step * (i + 0.5); });
  place(trof, sectors.trofico); place(vas, sectors.vassilakis);
  const pos = { [company.id]: [0, 0] };
  for (const p of posts) pos[p.id] = polar(angle[p.id], R.post).map(round);
  const mid = (s) => (s[0] + s[1]) / 2;
  const pa = {
    "product:trofico-4drops": mid(sectors.trofico),
    "product:vassilakis-eg200": mid(sectors.vassilakis) - 16,
    "product:vassilakis-mg200": mid(sectors.vassilakis) + 16,
  };
  balsamic.forEach((p, i) => { pa[p.id] = sectors.balsamic[0] + (BAL / balsamic.length) * (i + 0.5); });
  for (const p of products) pos[p.id] = polar(pa[p.id], R.product).map(round);
  Object.assign(pos, influencerRing(angle, false));
  overviews.forEach((o, i) => { pos[o.id] = [round(-560), round(-470 + i * 60)]; });

  // 초점: 제품 하나를 고르면 그 제품의 게시물만 한 바퀴로 펼친다 (12시에서 시계 방향, 게시일 순)
  const focus = {};
  for (const prod of products) {
    const slug = prod.id.split(":")[1];
    const list = posts.filter((p) => p.products.includes(slug)).sort(byDate);
    const fpos = { [prod.id]: [0, 0] };
    const fang = {};
    const st = list.length ? 360 / list.length : 0;
    list.forEach((p, i) => { fang[p.id] = -90 + st * (i + 0.5); fpos[p.id] = polar(fang[p.id], R.post).map(round); });
    Object.assign(fpos, influencerRing(fang, true));
    const months = [];
    let last = null;
    list.forEach((p, i) => {
      const m = p.date.slice(0, 7);
      if (m !== last) { months.push({ month: m, angle: round(-90 + st * i) }); last = m; }
    });
    focus[prod.id] = { pos: fpos, months, count: list.length };
  }
  return {
    view: "g2",
    radii: R,
    sectors: Object.fromEntries(Object.entries(sectors).map(([k, v]) => [k, v.map(round)])),
    sector_labels: { trofico: `4DROPS ${trof.length}건`, vassilakis: `EG200과 MG200 ${vas.length}건`, balsamic: `발사믹 ${balsamic.length}종 0건` },
    pos,
    focus,
  };
}

// ---------- G5 식탁: 태그 공유로 게시물을 묶은 주제 지도 ----------
function layoutG5() {
  const tagged = edgesOf("tagged");
  const nodes = [];
  for (const t of tags) nodes.push({ id: t.id, ...seedXY(t.id, 0, 0, 380) });
  for (const p of posts) nodes.push({ id: p.id, ...seedXY(p.id, 0, 0, 380) });
  const links = tagged.map((e) => ({ source: e.source, target: e.target }));
  const tagCount = (id) => byId.get(id).post_count;
  const COMMON = 10; // 10건 이상 붙은 태그는 당기는 힘을 줄여 요리·재료 태그가 묶음을 만들게 한다
  const tagW = (t) => 14 + t.label.length * (t.post_count >= COMMON ? 17 : t.post_count >= 5 ? 15 : 13);
  run(nodes, links, (L) => ({
    link: forceLink(L).id((d) => d.id)
      .distance((l) => (tagCount(l.target.id ?? l.target) >= COMMON ? 190 : 55))
      .strength((l) => (tagCount(l.target.id ?? l.target) >= COMMON ? 0.015 : 0.45)),
    charge: forceManyBody().strength((n) => (byId.get(n.id).kind === "tag" ? -140 : -18)).distanceMax(420),
    x: forceX(0).strength(0.045),
    y: forceY(0).strength(0.07),
    collide: forceCollide((n) => { const d = byId.get(n.id); return d.kind === "tag" ? tagW(d) / 2.4 : postRadius(d) + 3; }).iterations(3),
  }), 500);
  const pos = Object.fromEntries(nodes.map((n) => [n.id, [round(n.x), round(n.y)]]));
  return { view: "g5", common_tag_min: COMMON, pos };
}

function derived() {
  const site = JSON.parse(fs.readFileSync(SITE, "utf8"));
  const dish = {};
  for (const p of site.posts) dish[`post:${p.stem}`] = p.dish || null;
  return { input_sha256: INPUT_SHA, dish };
}

function build() {
  const head = { input_sha256: INPUT_SHA, d3_force: D3_VERSION, seed: SEED, generated_by: "docs/web/mockups/graph/layout.mjs" };
  const out = {};
  for (const [name, fn] of [["g1", layoutG1], ["g2", layoutG2], ["g5", layoutG5]]) {
    const body = fn();
    out[`layout-${name}.json`] = { ...head, bbox: bbox(body.pos), ...body };
  }
  out["derived.json"] = derived();
  return out;
}

const a = build();
if (CHECK) {
  const b = build();
  let ok = true;
  for (const [file, data] of Object.entries(a)) {
    const s1 = JSON.stringify(data);
    const same = s1 === JSON.stringify(b[file]);
    const p = path.join(HERE, file);
    const onDisk = fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() === JSON.stringify(data, null, 0).trim() : false;
    const sha = createHash("sha256").update(s1).digest("hex").slice(0, 12);
    console.log(`${file}: 두 번 계산 ${same ? "같음" : "다름"}, 저장본 ${onDisk ? "같음" : "다름"}, sha256 ${sha}`);
    ok &&= same && onDisk;
  }
  process.exit(ok ? 0 : 1);
} else {
  for (const [file, data] of Object.entries(a)) {
    fs.writeFileSync(path.join(HERE, file), JSON.stringify(data, null, 0) + "\n");
    console.log(`${file} 씀 (${Object.keys(data.pos || data.dish).length}개)`);
  }
}
