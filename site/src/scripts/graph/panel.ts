// 상세 패널 (04 7절). 세 보기 공통 컴포넌트 하나. 별자리에서는 공통부가 data-theme="dark"·.is-room을 건다.
// 핸들·요약 첫 문장은 posts.vpe에서 h로 찾는다(2.3). posts.vpe가 아직 없으면 그 줄만 빼고 그린 뒤, 도착하면 다시 그린다.
import {
  FORMAT_SHORT,
  KIND_NAME,
  PLATFORM,
  TYPE,
  coTags,
  connections,
  dateText,
  familyName,
  pairOf,
  periodLabel,
  personOf,
  postsOf,
  productName,
  productsOfPost,
  sourcesOf,
  type GraphModel,
} from "../../lib/graph/model.ts";
import type { GraphNode, PostNode, ProductNode } from "../../lib/graph/types.ts";
import type { GraphState } from "../../lib/graph/url.ts";
import { esc, type PostsData } from "../../lib/list-logic.ts";
import { withJosa } from "../../lib/josa.ts";

interface PanelOpts {
  state: Readonly<GraphState>;
  posts: PostsData | null;
  base: string;
  narrow: boolean;
}

const nf = (v: number) => v.toLocaleString("ko-KR");
const sel = (n: GraphNode, label = n.name) => `<button type="button" class="gp-link" data-sel="${esc(n.id)}">${esc(label)}</button>`;
const row = (dt: string, dd: string) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
const sec = (title: string, body: string) => (body ? `<section class="gp-sec"><h3>${title}</h3>${body}</section>` : "");

function photo(o: PanelOpts, img: { m: string; w: number; h: number; loc?: string } | null, kind: "post" | "product") {
  if (!img) return "";
  return `<figure class="gp-photo gp-photo--${kind}"><img src="${o.base}m/${img.m}-480.webp" width="${img.w}" height="${img.h}" alt="" loading="lazy" decoding="async">${img.loc ? `<figcaption>${esc(img.loc)}</figcaption>` : ""}</figure>`;
}

/** 게시물 목록: 구간 묶음, 오래된 것부터(04 7절, 15절 결함 7) */
function postList(m: GraphModel, ps: PostNode[], cur: string | null) {
  if (!ps.length) return "";
  let out = "";
  let per = -1;
  for (const p of ps) {
    if (p.period !== per) {
      if (per >= 0) out += "</ol>";
      per = p.period;
      out += `<p class="gp-per">${esc(periodLabel(m, per))}</p><ol class="gp-posts">`;
    }
    const who = personOf(m, p)?.name ?? "";
    out += `<li><button type="button" class="gp-post" data-sel="${esc(p.id)}"${p.id === cur ? ' aria-current="true"' : ""}><span class="gp-post__t">${esc(p.name)}</span><span class="gp-post__m">${esc(who)}, ${esc(dateText(p.date))}, ${esc(FORMAT_SHORT[p.format] ?? p.format)}</span></button></li>`;
  }
  return `${out}</ol>`;
}

function links(m: GraphModel, n: GraphNode) {
  const c = connections(m, n.id);
  if (!c.length) return "";
  return `<ul class="gp-conn">${c.map((x) => `<li><span class="gp-conn__k">${KIND_NAME[x.kind]}</span>${sel(x)}</li>`).join("")}</ul>`;
}

export function renderPanel(m: GraphModel, n: GraphNode, o: PanelOpts): string {
  const head = `<div class="gp-head"><span class="gp-kind">${KIND_NAME[n.kind]}</span>${o.narrow ? '<button type="button" class="gp-grip" data-sheet aria-expanded="false" aria-label="패널 크게 보기"><span aria-hidden="true"></span></button>' : ""}<button type="button" class="gp-close" data-close aria-label="닫기"><span class="ic i-x" aria-hidden="true"></span></button></div>`;
  return `${head}<div class="gp-body">${body(m, n, o)}</div>`;
}

function body(m: GraphModel, n: GraphNode, o: PanelOpts): string {
  const { posts, base } = o;
  const title = (t: string) => `<h2 id="panel-title" class="gp-title" tabindex="-1">${esc(t)}</h2>`;
  switch (n.kind) {
    case "post": {
      const row1 = posts?.posts.find((p) => p.h === n.id);
      const who = personOf(m, n);
      const prods = productsOfPost(m, n);
      const max = m.data.format_max[n.format];
      const likes = n.likes == null ? "기록 없음" : `${nf(n.likes)} <span class="gp-sub">(${esc(FORMAT_SHORT[n.format] ?? n.format)} 최대 ${nf(max ?? 0)})</span>`;
      const pair = pairOf(m, n.id);
      const srcs = sourcesOf(m, n.id);
      return [
        title(n.name),
        photo(o, n.image, "post"),
        `<dl class="gp-dl">${[
          who ? row("인플루언서", sel(who)) : "",
          row("게시일", esc(dateText(n.date))),
          row("구간", esc(periodLabel(m, n.period))),
          row("플랫폼", `${esc(PLATFORM[n.platform] ?? n.platform)}, ${esc(FORMAT_SHORT[n.format] ?? n.format)}`),
          row("제품", prods.map((p) => sel(p, productName(p))).join(", ")),
          row("유형", esc(TYPE[n.content_type] ?? n.content_type)),
          row("좋아요", likes),
        ].join("")}</dl>`,
        row1?.summary1 ? `<p class="gp-sum">${row1.summary1}</p>` : "",
        sec("같은 협찬의 짝", pair.length ? `<ul class="gp-plain">${pair.map((p) => `<li>${sel(p)} <span class="gp-sub">${esc(PLATFORM[p.platform])} ${esc(FORMAT_SHORT[p.format] ?? p.format)}, ${esc(dateText(p.date))}</span></li>`).join("")}</ul>` : ""),
        sec("인용한 종합 페이지", srcs.length ? `<ul class="gp-plain">${srcs.map((s) => `<li><a href="${esc(s.href)}">${esc(s.name)}</a></li>`).join("")}</ul>` : ""),
        `<p class="gp-go"><a class="btn-line" href="${esc(n.href)}">게시물 페이지 열기</a></p>`,
        sec("연결", links(m, n)),
      ].join("");
    }
    case "product": {
      const ps = postsOf(m, n.id);
      const people = new Set(ps.map((p) => p.influencer)).size;
      const inFocus = o.state.focus != null && o.state.focus === n.family;
      const out = inFocus && !o.narrow ? `<p class="gp-out"><button type="button" class="tbtn" data-out>전체로</button></p>` : "";
      // 같은 갈래의 다른 제품과 늘 같은 게시물에 나오면 "(모두 MG200과 함께 나옴)"(8-4, 지도·별자리 주석과 같은 말)
      const fam = n.family ? m.family.get(n.family) : undefined;
      const together = !!fam && fam.products.length > 1 && fam.posts.every((id) => (m.node.get(id) as PostNode).products.length === fam.products.length);
      const others = fam ? fam.products.filter((x) => x !== n.id).map((x) => productName(m.node.get(x) as ProductNode)).join("·") : "";
      return [
        title(productName(n)),
        photo(o, n.image, "product"),
        `<dl class="gp-dl">${[
          row("브랜드", esc(n.brand)),
          row("분류", esc(n.category)),
          row("게시물", ps.length ? `${nf(ps.length)}건${together ? ` <span class="gp-sub">(모두 ${esc(withJosa(others, "과/와"))} 함께 나옴)</span>` : ""}` : "없음"),
          ps.length ? row("인플루언서", `${nf(people)}명`) : "",
        ].join("")}</dl>`,
        `<p class="gp-go">${
          ps.length
            ? `<a class="btn-line" href="${base}posts/?product=${encodeURIComponent((n as ProductNode).slug)}">게시물 ${nf(ps.length)}건 목록</a>`
            : `<a class="btn-line" href="${base}#gap-none">홈의 협찬 전인 제품</a>`
        } <a class="tbtn" href="${esc(n.href)}">제품 페이지</a></p>`,
        out,
        sec(`게시물 ${nf(ps.length)}건, 오래된 것부터`, postList(m, ps, null)),
      ].join("");
    }
    case "influencer": {
      const ref = posts?.influencers.find((i) => i.h === n.id);
      const ps = postsOf(m, n.id);
      return [
        title(n.name),
        `<dl class="gp-dl">${[
          ref?.handles.blog ? row("블로그", esc(ref.handles.blog)) : "",
          ref?.handles.insta ? row("인스타", esc(ref.handles.insta)) : "",
          row("게시물", `${nf(ps.length)}건`),
          row("제품", [...new Set(ps.flatMap((p) => productsOfPost(m, p)))].map((p) => sel(p, productName(p))).join(", ")),
        ].join("")}</dl>`,
        n.bridge ? `<p class="gp-note">두 제품을 모두 다뤘습니다.</p>` : "",
        `<p class="gp-go"><a class="btn-line" href="${esc(n.href)}">인플루언서 페이지</a></p>`,
        sec("게시물", postList(m, ps, null)),
      ].join("");
    }
    case "tag": {
      const ps = postsOf(m, n.id);
      const co = coTags(m, n.id, 10);
      const recent = [...ps].sort((a, b) => b.date.localeCompare(a.date));
      const fams = m.families.map((f) => `${esc(familyName(m, f.key))} ${nf(n.by[f.key] ?? 0)}건`).join(", ");
      return [
        title(n.name),
        n.avoid ? `<p class="gp-avoid"><span class="gp-avoid__mark" aria-hidden="true"></span>회사 피할 표현. ${esc(m.data.avoid[n.name] ?? "")}</p>` : "",
        `<dl class="gp-dl">${[row("게시물", `${nf(n.count)}건`), row("제품별", fams)].join("")}</dl>`,
        n.common ? `<p class="gp-note">게시물 10건 이상에 붙은 흔한 태그입니다.</p>` : "",
        `<p class="gp-go"><a class="btn-line" href="${base}posts/?tag=${encodeURIComponent(n.name)}">게시물 목록에서 보기</a></p>`,
        sec("함께 붙은 태그", co.length ? `<ul class="gp-tags">${co.map((c) => `<li>${sel(c.tag, c.tag.name)}<span class="gp-sub">${nf(c.n)}</span></li>`).join("")}</ul>` : ""),
        sec(
          "게시물, 최근 순",
          `<ul class="gp-grid">${recent
            .map(
              (p) =>
                `<li><button type="button" data-sel="${esc(p.id)}" aria-label="${esc(p.name)}, ${esc(dateText(p.date))}">${
                  p.image?.disc ? `<img src="${base}m/${p.image.m}-d160.webp" width="160" height="160" alt="" loading="lazy" decoding="async">` : `<span class="gp-grid__none"></span>`
                }</button></li>`,
            )
            .join("")}</ul>`,
        ),
      ].join("");
    }
    case "overview":
      return [title(n.name), `<dl class="gp-dl">${row("근거 게시물", `${nf(n.count)}건`)}</dl>`, `<p class="gp-go"><a class="btn-line" href="${esc(n.href)}">종합 페이지 열기</a></p>`, sec("근거 게시물", postList(m, postsOf(m, n.id), null))].join("");
    case "company":
      return [title(n.name), `<dl class="gp-dl">${row("다루는 제품", `${nf(m.products.length)}개`)}</dl>`, `<p class="gp-go"><a class="btn-line" href="${esc(n.href)}">회사 기준 페이지</a></p>`, sec("연결", links(m, n))].join("");
  }
}
