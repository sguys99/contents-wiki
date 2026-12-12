#!/usr/bin/env node
// 그래프 배치 (04 3절, 빌드 5단계). graph.vpe 평문의 노드·엣지·갈래·구간·보기별 배치를 계산해 요약을 찍는다.
// 결과는 레포에 쓰지 않는다: astro build의 /_data/graph.vpe 엔드포인트(data-files.ts)가 같은 함수(buildGraph)로 다시 만든다(1초 안).
//   node scripts/graph-layout.mjs           요약(종류별 수, 갈래, 구간, 입력 지문, 시간)
//   node scripts/graph-layout.mjs --check   E9 재현성: 두 번 계산한 graph 평문이 바이트 단위로 같은지,
//                                            경로 소금을 바꿔도 배치(내부 키로 바꾼 값)가 같은지. 다르면 종료 코드 1
//   node scripts/graph-layout.mjs --json    평문 JSON을 표준 출력으로(검사·측정용)
// TypeScript 모듈은 Node 24 타입 제거로 그대로 읽는다.
import { createHash } from "node:crypto";
import { siteData } from "../src/lib/site-data.ts";
import { loadSiteIndex } from "../src/lib/wiki-index.ts";
import { buildGraph, keyedLayoutJson } from "../src/lib/graph/build.ts";

const args = new Set(process.argv.slice(2));
const base = (process.env.VP_BASE ?? "/contents-wiki-site").replace(/\/?$/, "/");
const t0 = performance.now();
let r1;
try {
  r1 = buildGraph(siteData(base));
} catch (e) {
  console.error(`ERROR 그래프: ${e.message}`);
  process.exit(1);
}
const ms = performance.now() - t0;
const g = r1.graph;
if (args.has("--json")) {
  process.stdout.write(JSON.stringify(g));
  process.exit(0);
}
for (const w of r1.warnings) console.warn(`WARN 그래프: ${w}`);

const tally = (arr, f) => arr.reduce((o, x) => ((o[f(x)] = (o[f(x)] ?? 0) + 1), o), {});
const nk = tally(g.nodes, (n) => n.kind);
const ek = tally(g.edges, (e) => e[2]);
console.log(`노드 ${g.nodes.length}(태그 빼면 ${g.nodes.length - (nk.tag ?? 0)}) ${JSON.stringify(nk)}`);
console.log(`엣지 ${g.edges.length}(태그 빼면 ${g.edges.length - (ek.tagged ?? 0)}) ${JSON.stringify(ek)}`);
console.log(`갈래 ${g.families.map((f) => `${f.key} 게시물 ${f.posts.length}·사람 ${f.people.length}`).join(", ")} · 구간 ${g.periods.map((p) => p.count).join("·")} · 입력 지문 ${g.layout.input} · ${ms.toFixed(0)}ms`);
const bytes = Buffer.byteLength(JSON.stringify(g));
console.log(`평문 ${(bytes / 1024).toFixed(1)}KB (배치 ${(Buffer.byteLength(JSON.stringify(g.layout)) / 1024).toFixed(1)}KB)`);

if (args.has("--check")) {
  const errors = [];
  const a = JSON.stringify(g);
  const b = JSON.stringify(buildGraph(siteData(base)).graph);
  if (a !== b) errors.push("두 번 계산한 graph 평문이 다릅니다");
  // 소금을 바꾼 색인: h가 모두 바뀌어도 배치(내부 키 기준)가 같아야 한다(04 3.3)
  const salt2 = createHash("sha256").update("vp-graph-layout-check").digest("hex").slice(0, 32);
  const idx2 = loadSiteIndex({ salt: salt2, fresh: true });
  const r2 = buildGraph(siteData(base, { index: idx2 }));
  const k1 = keyedLayoutJson(r1.build, { ...g.layout, input: "" });
  const k2 = keyedLayoutJson(r2.build, { ...r2.graph.layout, input: "" });
  if (k1 !== k2) {
    let i = 0;
    while (i < k1.length && k1[i] === k2[i]) i++;
    errors.push(`경로 소금을 바꾸면 배치가 달라집니다(처음 다른 곳: …${k1.slice(Math.max(0, i - 60), i + 40)}…)`);
  }
  if (g.layout.input !== r2.graph.layout.input) errors.push(`경로 소금을 바꾸면 입력 지문이 달라집니다(${g.layout.input} / ${r2.graph.layout.input})`);
  if (errors.length) {
    for (const e of errors) console.error(`ERROR E9 graph-layout: ${e}`);
    process.exit(1);
  }
  console.log(`E9 재현성: 두 번 계산 같음, 소금을 바꿔도 배치 같음(${createHash("sha256").update(k1).digest("hex").slice(0, 12)})`);
}
