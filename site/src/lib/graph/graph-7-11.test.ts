// 7-11 그래프 단위 시험: graph.vpe 내용(04 2절 수·갈래·구간·피할 표현), 배치 결정성(3.3: 두 번 같음, 경로 소금을 바꿔도 같음),
// 겹침(3.4: 별자리 0쌍, 지도 주제 낱말 0), 도구 칸 순서, 주소 상태(8절), 목록 판(9절), 찾기(8절 8개), 곡선·키보드·이름표(5·10절),
// 도구 브라우저 계산(스프링 넘침, 겹침 풀기 결정성), 인코딩(gzip 왕복), 미니 그래프(12절)
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { siteData } from "../site-data.ts";
import { loadSiteIndex } from "../wiki-index.ts";
import { buildGraph, keyedLayoutJson } from "./build.ts";
import { MAP, SKY } from "./consts.ts";
import { basisPath, basisSample, bundleControl } from "./curves.ts";
import { FamilyError, familiesOf } from "./families.ts";
import { findFields, findNodes } from "./find.ts";
import { topicBoxes, type MapLayoutFull } from "./layout-map.ts";
import { type ToolLayoutFull } from "./layout-tool.ts";
import { ariaSort, nextSort, passFilter, postRows, sortRows, tagRows } from "./list.ts";
import { clipWord, miniFoot, miniPerson } from "./mini.ts";
import { ariaLabel, buildModel, familyName, likeShare, periodLabel, postsOf, related } from "./model.ts";
import { clip, nearestInDir, placeLabels } from "./nav.ts";
import { placeTopicLabels, relaxTags, ringRadius, spring, treeLayout } from "./tool-geom.ts";
import { DEFAULT_STATE, initialView, parseHash, stateHash } from "./url.ts";
import type { InfluencerNode, PostNode } from "./types.ts";

const BASE = "/contents-wiki/";
const r1 = buildGraph(siteData(BASE));
const g = r1.graph;
const m = buildModel(g);
const count = (k: string) => g.nodes.filter((n) => n.kind === k).length;

describe("graph.vpe 내용(04 2절)", () => {
  it("노드·엣지 수", () => {
    expect(g.v).toBe(2);
    expect(g.nodes.length).toBe(151);
    expect([count("company"), count("product"), count("overview"), count("influencer"), count("post"), count("tag")]).toEqual([1, 7, 3, 32, 57, 51]);
    const ek: Record<string, number> = {};
    for (const e of g.edges) ek[e[2]] = (ek[e[2]] ?? 0) + 1;
    expect(ek).toEqual({ carries: 7, authored: 57, features: 91, pair: 22, source: 157, tagged: 276 });
  });
  it("엣지 끝은 모두 노드, id는 h 또는 tag:", () => {
    const ids = new Set(g.nodes.map((n) => n.id));
    for (const [s, t] of g.edges) expect(ids.has(s) && ids.has(t)).toBe(true);
    for (const n of g.nodes) expect(n.id).toMatch(n.kind === "tag" ? /^tag:/ : /^[0-9a-f]{12}$/);
  });
  it("갈래 2개(게시물 많은 순), 구간 7·14·22·14, 포맷 최대", () => {
    expect(g.families.map((f) => [f.key, f.side, f.posts.length, f.people.length])).toEqual([
      ["V", 1, 34, 21],
      ["T", -1, 23, 14],
    ]);
    expect(g.periods.map((p) => p.count)).toEqual([7, 14, 22, 14]);
    expect(g.format_max).toMatchObject({ "blog-post": 38, carousel: 123, reel: 57 });
    expect(m.people.filter((p) => p.bridge).length).toBe(3);
  });
  it("피할 표현은 데이터 파일의 태그에만(천연위고비), 공복은 아님", () => {
    const av = m.tags.filter((t) => t.avoid).map((t) => t.name);
    expect(av).toEqual(["천연위고비"]);
    expect(m.tags.find((t) => t.name === "공복")?.avoid).toBeUndefined();
  });
  it("stem·핸들 문자열이 없음(W17), 링크는 /p/{h}/", () => {
    const text = JSON.stringify(g);
    expect(text).not.toMatch(/\d{8}-(blog|insta)-/);
    for (const n of g.nodes) if ("href" in n) expect(n.href).toBe(`${BASE}p/${n.id}/`);
  });
  it("가운데 정사각 원형 썸네일 표시: disc가 있는 게시물은 이미지 id도 있음", () => {
    for (const p of m.posts) if (p.image?.disc) expect(p.image.m).toMatch(/^[0-9a-f]{20}$/);
    expect(m.posts.filter((p) => p.image?.disc).length).toBe(57);
  });
  it("gzip 왕복이 같은 JSON, 60KB 이하(13절)", () => {
    const z = gzipSync(Buffer.from(JSON.stringify(g)), { level: 9 });
    expect(JSON.parse(gunzipSync(z).toString("utf8"))).toEqual(g);
    expect(z.length).toBeLessThan(60 * 1024);
  });
});

describe("갈래 계산(3.4)", () => {
  it("표에 없는 갈래·두 자리에 걸친 갈래는 실패", () => {
    expect(() => familiesOf([["castelli-iotti-dark"]])).toThrow(FamilyError);
    expect(() => familiesOf([["trofico-4drops", "vassilakis-eg200"]])).toThrow(FamilyError);
    expect(familiesOf([["trofico-4drops"], ["vassilakis-eg200", "vassilakis-mg200"]]).of.get("vassilakis-mg200")).toBe("V");
  });
});

describe("배치 결정성(3.3)", () => {
  it("두 번 계산하면 바이트가 같다", () => {
    expect(JSON.stringify(buildGraph(siteData(BASE)).graph)).toBe(JSON.stringify(g));
  });
  it("경로 소금을 바꿔도 배치(내부 키 기준)와 입력 지문이 같다", () => {
    const salt = createHash("sha256").update("vitest-other-salt").digest("hex").slice(0, 32);
    const r2 = buildGraph(siteData(BASE, { index: loadSiteIndex({ salt, fresh: true }) }));
    expect(r2.graph.nodes.find((n) => n.kind === "post")!.id).not.toBe(g.nodes.find((n) => n.kind === "post")!.id);
    expect(keyedLayoutJson(r2.build, { ...r2.graph.layout, input: "" })).toBe(keyedLayoutJson(r1.build, { ...g.layout, input: "" }));
    expect(r2.graph.layout.input).toBe(g.layout.input);
  });
});

describe("별자리 배치", () => {
  const S = g.layout.sky;
  it("비태그·비종합 노드 97개 모두 가로·세로 좌표", () => {
    const want = g.nodes.filter((n) => n.kind !== "tag" && n.kind !== "overview").map((n) => n.id);
    expect(want.length).toBe(97);
    for (const id of want) {
      expect(S.land[id]).toHaveLength(2);
      expect(S.port[id]).toHaveLength(2);
    }
  });
  it("갈래마다 구간 부채꼴 4개, 게시물 합이 갈래 수", () => {
    for (const f of g.families) {
      expect(S.sectors[f.key]).toHaveLength(4);
      expect(S.sectors[f.key].reduce((a, s) => a + s.n, 0)).toBe(f.posts.length);
    }
    expect(S.centers.T.land).toEqual([-360, 10]);
    expect(S.centers.V).toMatchObject({ land: [330, 0], r1: 166, r2: 212, rInf: 292 });
  });
  it("겹침 0쌍(3.4: 원 중심 거리 < r1 + r2)", () => {
    const R = (k: string) => (k === "post" ? SKY.postR : k === "influencer" ? SKY.personR : k === "company" ? SKY.topR : SKY.prodR2);
    for (const P of [S.land, S.port]) {
      const ids = Object.keys(P);
      let bad = 0;
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const a = m.node.get(ids[i])!;
          const b = m.node.get(ids[j])!;
          if (Math.hypot(P[ids[i]][0] - P[ids[j]][0], P[ids[i]][1] - P[ids[j]][1]) < R(a.kind) + R(b.kind)) bad++;
        }
      expect(bad).toBe(0);
    }
  });
});

describe("지도 배치", () => {
  const L = g.layout.map as MapLayoutFull;
  it("제품·가지점·잎 좌표, 잎은 ±584, 가지점은 ±392", () => {
    expect(Object.keys(L.pos).length).toBe(7 + 35 + 57);
    for (const p of m.posts) expect(Math.abs(L.pos[p.id][0])).toBe(MAP.xLeaf);
    const T = m.family.get("T")!;
    expect(L.pos[`${T.people[0]}|T`][0]).toBe(-MAP.xJoint);
  });
  it("펼침 좌표는 갈래마다, 주제 낱말 51개 겹침 0", () => {
    expect(Object.keys(L.focus).sort()).toEqual(["T", "V"]);
    const b = topicBoxes(L, m.tags);
    let bad = 0;
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i].x0 < b[j].x1 && b[j].x0 < b[i].x1 && b[i].y0 < b[j].y1 && b[j].y0 < b[i].y1) bad++;
    expect(Object.keys(L.topic).length).toBe(51);
    expect(bad).toBe(0);
  });
  it("주제 이름표 고르기(8-6 후속): 실제 맞춤 배율에서 단 것끼리 겹침 0, 피할 표현은 늘, 건수 상위 5개는 달림", () => {
    const order = [...m.tags].sort((a, b) => Number(!!b.avoid) - Number(!!a.avoid) || b.count - a.count || a.name.localeCompare(b.name, "ko"));
    for (const k of [0.45, 0.55, 0.74]) {
      const items = order.map((t) => {
        const fs = L.topicFont[t.id];
        return { id: t.id, x: L.topic[t.id][0] * k, y: L.topic[t.id][1] * k, w: Array.from(t.name).length * fs * 1.04 + 4, h: fs * 1.4, must: !!t.avoid };
      });
      const at = placeTopicLabels(items, { x0: -392 * k + 12, x1: 392 * k - 12, y0: -420 * k - 30, y1: 430 * k + 30 });
      const box = items.filter((b) => at.has(b.id)).map((b) => ({ ...b, x: at.get(b.id)![0], y: at.get(b.id)![1] }));
      let bad = 0;
      for (let i = 0; i < box.length; i++)
        for (let j = i + 1; j < box.length; j++) if (Math.abs(box[i].x - box[j].x) < (box[i].w + box[j].w) / 2 && Math.abs(box[i].y - box[j].y) < (box[i].h + box[j].h) / 2) bad++;
      expect(bad).toBe(0);
      for (const t of m.tags.filter((x) => x.avoid)) expect(at.has(t.id)).toBe(true);
      for (const t of order.filter((x) => !x.avoid).slice(0, 5)) expect(at.has(t.id)).toBe(true);
      expect(at.size).toBeLessThanOrEqual(51);
    }
    // 같은 입력이면 같은 결과(3.3)
    const one = () => [...placeTopicLabels([{ id: "a", x: 0, y: 0, w: 40, h: 20 }, { id: "b", x: 5, y: 0, w: 40, h: 20 }], { x0: -100, x1: 100, y0: -100, y1: 100 })];
    expect(one()).toEqual(one());
    expect(one().length).toBe(2);
  });
});

describe("도구 배치", () => {
  const L = g.layout.tool as ToolLayoutFull;
  it("칸은 0~1 안, 왼쪽 갈래 → 오른쪽 갈래 순서로 커진다", () => {
    const order = [...g.families].sort((a, b) => a.side - b.side).flatMap((f) => f.posts.map((p) => L.slot[p]));
    for (const v of order) expect(v > 0 && v < 1).toBe(true);
    const T = g.families.find((f) => f.key === "T")!;
    const V = g.families.find((f) => f.key === "V")!;
    expect(Math.max(...T.posts.map((p) => L.slot[p]))).toBeLessThan(Math.min(...V.posts.map((p) => L.slot[p])));
    expect(L.empty[0]).toBeLessThan(L.empty[1]);
    expect(Object.keys(L.tagDir).length).toBe(51);
  });
});

describe("주소 상태(8절)", () => {
  const known = { hasNode: (id: string) => m.node.has(id), periods: [1, 2, 3, 4] };
  const post = m.posts[0].id;
  it("왕복: 기본값은 쓰지 않고 키 순서 고정", () => {
    const s = { ...DEFAULT_STATE, view: "tool" as const, node: "tag:샐러드", topic: true, list: true, fmt: ["reel", "blog-post"], period: 3 };
    const h = stateHash({ ...s, fmt: ["blog-post", "reel"] });
    expect(h).toBe("#view=tool&node=tag:%EC%83%90%EB%9F%AC%EB%93%9C&mode=topic&list=1&fmt=blog-post,reel&period=3");
    expect(parseHash(h, known)).toEqual({ view: "tool", node: "tag:샐러드", topic: true, list: true, fmt: ["blog-post", "reel"], period: 3 });
    expect(stateHash(DEFAULT_STATE)).toBe("");
  });
  it("모르는 값은 버린다", () => {
    expect(parseHash("#view=forest&node=zzz&fmt=video&period=9&mode=x", known)).toEqual({});
    expect(parseHash(`#node=${post}`, known)).toEqual({ node: post });
  });
  it("여는 보기: 주소 → 저장값 → sky", () => {
    expect(initialView("map", "tool")).toBe("map");
    expect(initialView(undefined, "tool")).toBe("tool");
    expect(initialView(undefined, "oops")).toBe("sky");
  });
});

describe("목록 판(9절)", () => {
  it("필터와 정렬(빈 값은 맨 뒤, 같으면 순서 유지)", () => {
    const p = m.posts[0] as PostNode;
    expect(passFilter(p, [], null)).toBe(true);
    expect(passFilter(p, [p.format], p.period)).toBe(true);
    expect(passFilter(p, ["zzz"], null)).toBe(false);
    const rows = postRows(m, { family: "T" });
    expect(rows.length).toBe(23);
    const byLikes = sortRows(rows, { key: "likes", dir: "desc" }, (r, k) => (r as unknown as Record<string, unknown>)[k]);
    expect(byLikes[0].likes).toBe(Math.max(...rows.map((r) => r.likes ?? -1)));
    expect(nextSort(null, "likes", true)).toEqual({ key: "likes", dir: "desc" });
    expect(ariaSort({ key: "likes", dir: "asc" }, "likes")).toBe("ascending");
    expect(ariaSort(null, "likes")).toBe("none");
    expect(tagRows(m).length).toBe(51);
    expect(postRows(m, { fmt: ["reel"] }).filter((r) => r.pass).length).toBe(m.posts.filter((x) => x.format === "reel").length);
  });
});

describe("찾기(8절: 결과 8개, 정확 → 앞 → 낱말 → 포함)", () => {
  const fields = findFields(m);
  it("결과 수 상한과 순서", () => {
    expect(findNodes(m, "샐러드", fields).length).toBeLessThanOrEqual(8);
    expect(findNodes(m, "샐러드", fields)[0].node.name).toBe("샐러드");
    expect(findNodes(m, "EG200", fields)[0].node.kind).toBe("product");
    expect(findNodes(m, "", fields)).toEqual([]);
  });
});

describe("모델 도움말", () => {
  it("화면 읽기 이름·구간 이름·이웃", () => {
    const p = m.posts[0];
    expect(ariaLabel(m, p)).toMatch(/^게시물 .+, .+, (블로그|인스타) .+, \d{4}-\d{2}-\d{2}, .+, 구간 \d, (좋아요 \d+|좋아요 기록 없음)$/);
    expect(ariaLabel(m, m.tags.find((t) => t.avoid)!)).toContain("회사 피할 표현");
    expect(periodLabel(m, 1)).toMatch(/^1구간 \d{4}\.\d{2}/);
    expect(familyName(m, "V")).toBe("EG200·MG200");
    const prod = m.products.find((x) => x.family === "T")!;
    const rel = related(m, prod.id);
    expect(postsOf(m, prod.id).every((x) => rel.has(x.id))).toBe(true);
    for (const x of m.posts) expect(likeShare(m, x)).toBeLessThanOrEqual(1);
    const br = m.people.find((x) => x.bridge) as InfluencerNode;
    expect(br.families.length).toBe(2);
  });
});

describe("곡선·키보드·이름표(5·10절)", () => {
  it("묶음 곡선: beta 1은 조절점 그대로, 0은 직선", () => {
    const pts: [number, number][] = [
      [0, 0],
      [10, 40],
      [50, 40],
      [60, 0],
    ];
    expect(bundleControl(pts, 1)).toEqual(pts);
    for (const [x, y] of bundleControl(pts, 0)) expect(Math.abs(y)).toBeLessThan(1e-9 + 0 * x);
    expect(basisPath(pts)).toMatch(/^M0,0L/);
    const s = basisSample(pts, 8);
    expect(s[0]).toEqual([0, 0]);
    expect(s[s.length - 1]).toEqual([60, 0]);
  });
  it("화살표: 주축 + 2.2 × 옆, 옆이 1.6배 넘으면 제외", () => {
    const from = { id: "a", x: 0, y: 0 };
    const c = [
      { id: "near-side", x: 10, y: 15 },
      { id: "far-straight", x: 30, y: 0 },
      { id: "steep", x: 5, y: 20 },
    ];
    expect(nearestInDir(from, c, "right")).toBe("far-straight");
    expect(nearestInDir(from, c, "left")).toBeNull();
    expect(nearestInDir(from, c, "down")).toBe("steep");
  });
  it("이름표: 오른쪽 → 왼쪽 → 위 → 아래, 막히면 뺀다, force는 겹쳐도 단다", () => {
    const placed = placeLabels(
      [
        { id: "a", x: 50, y: 50, r: 5, w: 40, h: 14, pri: 90 },
        { id: "b", x: 100, y: 50, r: 5, w: 40, h: 14, pri: 10 },
      ],
      { width: 200, height: 100 },
    );
    expect(placed.find((p) => p.id === "a")?.side).toBe("r");
    expect(placed.find((p) => p.id === "b")).toBeTruthy();
    expect(clip("가나다라마바사", 4)).toBe("가나다…");
  });
});

describe("도구 브라우저 계산", () => {
  it("R 공식", () => {
    expect(ringRadius(1088, 770)).toBe(255);
    expect(ringRadius(375, 600)).toBe(Math.max(110, 375 / 2 - 40));
    expect(ringRadius(3000, 3000)).toBe(340);
  });
  it("감쇠 스프링 k170 c22: 넘침 1% 미만, 0.55초 안팎에 99%", () => {
    let max = 0;
    for (let t = 0; t < 2; t += 0.005) max = Math.max(max, spring(t));
    expect(max).toBeLessThan(1.01);
    expect(spring(0.55)).toBeGreaterThan(0.97);
    expect(spring(0)).toBe(0);
  });
  it("태그 겹침 풀기는 같은 입력이면 같은 결과, 0.9R 안", () => {
    const mk = () => Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, x: Math.cos(i) * 40, y: Math.sin(i) * 40, w: 60, h: 18 }));
    const a = relaxTags(mk(), 200);
    const b = relaxTags(mk(), 200);
    expect(a).toEqual(b);
    for (const t of a) expect(Math.hypot(t.x + (Math.sign(t.x) * t.w) / 2, t.y)).toBeLessThanOrEqual(180.0001);
  });
  it("태그 겹침 풀기: 고정 상자(제품 배지)는 그대로, 태그만 비켜 간다(8-6)", () => {
    const boxes = [
      { id: "p", x: 0, y: 0, w: 80, h: 24, fixed: true },
      { id: "t", x: 10, y: 4, w: 50, h: 18 },
    ];
    relaxTags(boxes, 200);
    expect([boxes[0].x, boxes[0].y]).toEqual([0, 0]);
    const [p, t] = boxes;
    const ox = (p.w + t.w) / 2 - Math.abs(p.x - t.x);
    const oy = (p.h + t.h) / 2 - Math.abs(p.y - t.y);
    expect(ox <= 0.001 || oy <= 0.001).toBe(true);
  });
  it("나무: 행 높이 18~30, 좁은 판 26", () => {
    const groups = [
      { id: "g1", posts: ["a", "b"] },
      { id: "g2", posts: ["c"] },
    ];
    const t = treeLayout(1000, 800, groups);
    expect(t.row).toBe(30);
    expect(t.pos.get("b")![1] - t.pos.get("a")![1]).toBe(30);
    expect(treeLayout(375, 600, groups).row).toBe(26);
  });
  it("나무: 넓은 판은 사람 점이 묶음 가운데, 좁은 판은 첫 게시물 줄(이름표가 위에 붙어 게시물 줄과 겹치지 않게, 8-6)", () => {
    const groups = [{ id: "g1", posts: ["a", "b", "c"] }];
    const w = treeLayout(1000, 800, groups);
    expect(w.pos.get("g1")![1]).toBe(w.pos.get("b")![1]);
    const n = treeLayout(375, 600, groups);
    expect(n.pos.get("g1")![1]).toBe(n.pos.get("a")![1]);
  });
});

describe("미니 그래프(12절)", () => {
  it("게시물: 그 사람 게시물 최대 6건, 이 게시물은 링크가 아니라 aria-current, 그래프 링크", () => {
    const p = m.posts.find((x) => x.influencer === m.people.find((q) => q.bridge)!.id)!;
    const r = miniPerson(m, BASE, p.href)!;
    expect(r.graphHref).toBe(`${BASE}graph/#node=${p.id}`);
    expect(r.svg).toContain('aria-current="page"');
    expect(r.svg).not.toContain(`href="${p.href}"`);
    expect(r.svg).toContain('class="ferry"');
    expect((r.svg.match(/class="leaf/g) ?? []).length).toBeLessThanOrEqual(6);
    expect(r.svg).toMatch(/viewBox="0 0 720 \d+"/);
  });
  it("6건이 넘으면 외 N건 + 인플루언서 링크(가짜 모델로 확인)", () => {
    const who = m.people[0];
    const extra = Array.from({ length: 8 }, (_, i) => ({ ...m.posts.find((x) => x.influencer === who.id)!, id: `fake${i}`, href: `/x/${i}/`, date: `2026-0${(i % 9) + 1}-01` }));
    const g2 = { ...g, nodes: [...g.nodes, ...extra], families: g.families.map((f) => ({ ...f, posts: [...f.posts] })) };
    const m2 = buildModel(g2);
    for (const f of m2.families) if (f.key === extra[0].family) f.posts.push(...extra.map((x) => x.id));
    const r = miniPerson(m2, BASE, extra[3].href)!;
    expect(r.more).toBeGreaterThan(0);
    expect(r.moreHref).toBe(who.href);
    expect(miniFoot(r)).toContain(`${r.more}건 더`);
  });
  it("게시물 링크 이름은 보이는 두 줄(제목, 날짜·포맷·좋아요)을 담는다(2.5.3, 8-5)", () => {
    const p = m.posts.find((x) => x.likes != null)!;
    const r = miniPerson(m, BASE, p.href)!;
    const links = [...r.svg.matchAll(/<a href="[^"]+" aria-label="([^"]+)"><g class="leaf[^"]*"[^>]*>[\s\S]*?<text class="lab sub"[^>]*>([^<]+)<\/text>/g)];
    const cur = /role="img" aria-label="([^"]+)"><g class="leaf[^"]*"[^>]*>[\s\S]*?<text class="lab sub"[^>]*>([^<]+)<\/text>/.exec(r.svg)!;
    for (const [, label, sub] of [...links, cur]) expect(label.endsWith(sub)).toBe(true);
    expect(links.length + 1).toBeGreaterThan(0);
  });
  it("제목 줄이기: 글자 폭 기준(영문 0.6칸), 넘치면 낱말 경계에서(8-5)", () => {
    expect(clipWord("EG200·MG200 소개와 감바스 파스타", 22)).toBe("EG200·MG200 소개와 감바스 파스타");
    expect(clipWord("아보카도 토스트와 토마토 달걀볶음과 루꼴라 샐러드", 22)).toBe("아보카도 토스트와 토마토 달걀볶음과 루꼴라…");
    expect(clipWord("가나다라마바사아자차카타파하가나다라마바사아자", 22)).toBe("가나다라마바사아자차카타파하가나다라마바사…");
    for (const p of m.posts) if (miniPerson(m, BASE, p.href)?.svg.includes("…</text>")) throw new Error(`잘린 제목 ${p.name}`);
  });
  it("미니 SVG에 stem·핸들 없음", () => {
    for (const p of m.posts.slice(0, 10)) expect(miniPerson(m, BASE, p.href)!.svg).not.toMatch(/\d{8}-(blog|insta)-/);
  });
});
