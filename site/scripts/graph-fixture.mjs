// 그래프 성능 측정용 가짜 그래프(04 13절, 7-11). 실제 graph.vpe를 N배(기본 5)로 늘린다: 게시물·인플루언서를 새 키로 복제하고
// 엣지(작성·등장·태그·짝·근거)를 복제본끼리 다시 잇고, 배치는 실제 빌드와 같은 computeLayout으로 다시 계산한다.
// 측정에만 쓰고 배포하지 않는다(dist에 쓰지 않음). 출력: gzip JSON 파일(기본 .cache/graph-fixture-x5.vpe)과 요약.
//
//   node scripts/graph-fixture.mjs [--x 5] [--out .cache/graph-fixture-x5.vpe]
// 측정 쪽(헤드리스)은 /_data/graph.vpe 요청을 이 파일로 바꿔 끼운다(Playwright route).
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { siteData } from "../src/lib/site-data.ts";
import { buildGraph, layoutFingerprint } from "../src/lib/graph/build.ts";
import { computeLayout } from "../src/lib/graph/layout.ts";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
const X = Number(arg("x", 5));
const site = path.resolve(import.meta.dirname, "..");
const out = path.resolve(site, arg("out", `.cache/graph-fixture-x${X}.vpe`));
const t0 = performance.now();
const { build } = buildGraph(siteData("/contents-wiki-site/"));
const d = build.data;
const hx = (s) => createHash("sha256").update(s).digest("hex").slice(0, 12);
const copyId = (id, k) => (k === 0 ? id : hx(`${id}#${k}`));
const kindOf = new Map(d.nodes.map((n) => [n.id, n.kind]));
const many = (id) => kindOf.get(id) === "post" || kindOf.get(id) === "influencer";

const nodes = [];
const keyOf = new Map();
for (const n of d.nodes) {
  if (!many(n.id)) {
    nodes.push({ ...n });
    keyOf.set(n.id, build.keyOf.get(n.id));
    continue;
  }
  for (let k = 0; k < X; k++) {
    const id = copyId(n.id, k);
    const c = { ...n, id, href: n.href.replace(n.id, id) };
    if (n.kind === "post") c.influencer = copyId(n.influencer, k);
    if (n.kind === "influencer") c.count = n.count;
    nodes.push(c);
    keyOf.set(id, `${build.keyOf.get(n.id)}#${k}`);
  }
}
const edges = [];
for (const [s, t, kind] of d.edges) {
  if (!many(s) && !many(t)) edges.push([s, t, kind]);
  else for (let k = 0; k < X; k++) edges.push([many(s) ? copyId(s, k) : s, many(t) ? copyId(t, k) : t, kind]);
}
// 태그 수·제품 수는 X배
for (const n of nodes) if (n.kind === "tag" || n.kind === "product" || n.kind === "overview") n.count = (n.count ?? 0) * X;
for (const n of nodes) if (n.kind === "tag") n.by = Object.fromEntries(Object.entries(n.by).map(([k, v]) => [k, v * X]));
const node = new Map(nodes.map((n) => [n.id, n]));
const k = (id) => keyOf.get(id);
const families = d.families.map((f) => {
  const posts = f.posts.flatMap((p) => Array.from({ length: X }, (_, i) => copyId(p, i)));
  posts.sort((a, b) => node.get(a).date.localeCompare(node.get(b).date) || (k(a) < k(b) ? -1 : 1));
  const people = Array.from({ length: X }, (_, i) => f.people.map((p) => copyId(p, i))).flat();
  return { ...f, posts, people };
});
const periods = d.periods.map((p) => ({ ...p, count: p.count * X }));
const data = { ...d, nodes, edges, families, periods };
const g2 = { data, node, keyOf };
const layout = computeLayout(g2);
layout.input = layoutFingerprint(g2);
const json = { ...data, layout };
const bytes = gzipSync(Buffer.from(JSON.stringify(json)), { level: 9 });
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, bytes);
const cnt = (kd) => nodes.filter((n) => n.kind === kd).length;
console.log(
  `가짜 그래프 x${X}: 게시물 ${cnt("post")}, 인플루언서 ${cnt("influencer")}, 노드 ${nodes.length}, 엣지 ${edges.length}, gzip ${(bytes.length / 1024).toFixed(1)}KB, ${Math.round(performance.now() - t0)}ms → ${path.relative(site, out)}`,
);
