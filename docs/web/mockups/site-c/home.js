import { cut, site, load, esc, num, thumb, postHref, postLine, FORMAT_LABEL, TYPE_LABEL, prodShort, renderMd, $ } from './app.js';

const s = await site();
const P = [...s.posts].sort((a, b) => b.published_at.localeCompare(a.published_at) || a.stem.localeCompare(b.stem));
const b = s.basis;

// 기준일
$('#basis').innerHTML = [
  ['마지막 빌드', b.generated_at.slice(0, 16).replace('T', ' ')],
  ['최신 게시일', b.latest_published_at],
  ['최근 수집일', b.latest_collected_at],
  ['기준 커밋', `<code>${esc(b.source_commit.slice(0, 7))}</code>`],
].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
const fmtN = (f) => P.filter((p) => p.format === f).length;
$('#home-lead').textContent = `게시물 ${s.counts.posts}건(블로그 ${fmtN('blog-post')}, 인스타 캐러셀 ${fmtN('carousel')}, 릴스 ${fmtN('reel')})의 원문 인용, 사진, 재활용 소재를 게시물 단위로 정리했습니다.`;

// 최근 게시물
$('#recent').innerHTML = `<table class="ledger recent stack"><thead><tr><th scope="col"><span class="sr">사진</span></th><th scope="col">게시일</th><th scope="col">게시물</th><th scope="col">인플루언서</th><th scope="col">형식</th><th scope="col" class="num">좋아요</th></tr></thead><tbody>${
  P.slice(0, 8).map((p) => `<tr>
<td class="cell-ph"><div class="pthumb"><img src="${thumb(p.rep_images[0]?.thumb)}" alt="" loading="lazy" width="40" height="50"></div></td>
<td class="nowrap" data-l="게시일">${p.published_at}</td>
<td class="tc"><a class="t" href="${postHref(p.stem)}">${esc(cut(postLine(p)))}</a></td>
<td class="who" data-l="인플루언서">${esc(p.influencer_display_name || p.handle)}</td>
<td class="nowrap" data-l="형식">${FORMAT_LABEL[p.format]}</td>
<td class="num" data-l="좋아요">${num(p.metrics.likes)}</td></tr>`).join('')
}</tbody></table><p class="fine">좋아요는 수집 시점(${esc(b.latest_collected_at)} 전후) 값입니다.</p>`;

// 제품별 게시물
$('#prods').innerHTML = `<table class="ledger prod-tbl stack nophoto"><thead><tr><th scope="col">제품</th><th scope="col">분류</th><th scope="col" class="num">게시물</th><th scope="col" class="num">블로그</th><th scope="col" class="num">인스타</th><th scope="col">최근 게시일</th></tr></thead><tbody>${
  s.products.map((pr) => {
    const ps = P.filter((p) => p.products.includes(pr.slug));
    const name = esc(pr.label);
    if (!ps.length) return `<tr><td>${name}</td><td data-l="분류">${esc(pr.category)}</td><td class="num none" colspan="3" data-l="게시물">없음</td><td class="none" data-l="최근 게시일">없음</td></tr>`;
    return `<tr><td><a href="posts.html?product=${pr.slug}">${name}</a></td><td data-l="분류">${esc(pr.category)}</td><td class="num" data-l="게시물">${ps.length}</td><td class="num" data-l="블로그">${ps.filter((p) => p.platform === 'blog').length}</td><td class="num" data-l="인스타">${ps.filter((p) => p.platform === 'insta').length}</td><td class="nowrap" data-l="최근 게시일">${ps[0].published_at}</td></tr>`;
  }).join('')
}</tbody></table><p class="fine">EG200·MG200은 세트 협찬이라 같은 게시물이 두 제품에 모두 셉니다.</p>`;

// 제품별 빈칸: 위키 제품 허브 "회사 자료와 비교"의 빈칸 항목(gaps). 게시물 없는 제품은 셀링포인트 목록만
const ctx = { s };
const withGaps = s.products.filter((p) => p.gaps);
const none = s.products.filter((p) => !P.some((x) => x.products.includes(p.slug)));
const gapItems = (md) => md.split('\n').filter((l) => /^\s{2,}-\s/.test(l)).map((l) => l.replace(/^\s+-\s/, ''));
$('#gaps').innerHTML = `<div class="gaps">${withGaps.map((pr) => {
  const items = gapItems(pr.gaps.md);
  const n = P.filter((p) => p.products.includes(pr.slug)).length;
  return `<article class="gap"><div class="hrow"><h3>${esc(pr.label)}</h3><span class="n">게시물 ${n}건 기준</span></div>
<p class="src">위키 제품 허브의 "${esc(pr.gaps.label)}" ${items.length}항목</p>
<ul>${items.map((t) => `<li>${renderMd('- ' + t.replace(/^([^:(]{2,40}):/, '**$1**:'), ctx).replace(/^<ul><li>|<\/li><\/ul>$/g, '')}</li>`).join('')}</ul></article>`;
}).join('')}</div>
<div class="gaps-none"><table class="ledger"><caption class="sr">게시물이 없는 제품의 회사 자료 셀링포인트</caption><thead><tr><th scope="col">게시물 없음</th><th scope="col">회사 자료 셀링포인트 (아직 어떤 게시물도 다루지 않음)</th></tr></thead><tbody>${
  none.map((pr) => `<tr><td>${esc(pr.label)}</td><td>${pr.selling_points.length ? pr.selling_points.map((x) => (x.label ? esc(x.label) : `<span class="muted">${esc(x.text)}</span>`)).join(', ') : '<span class="muted">셀링포인트 기록 없음</span>'}</td></tr>`).join('')
}</tbody></table></div>`;

// 소재 보드 미리보기: 대표 이미지 중 글자 없는 컷, 게시물마다 한 장씩 최근 순
const board = await load('board.json');
const seen = new Set();
const picks = [];
for (const it of [...board.items].sort((a, c) => c.published_at.localeCompare(a.published_at))) {
  if (!it.is_rep || it.ocr_has_text || seen.has(it.stem)) continue;
  seen.add(it.stem); picks.push(it);
  if (picks.length === 12) break;
}
const rep = board.items.filter((i) => i.is_rep).length;
const clean = board.items.filter((i) => !i.ocr_has_text).length;
$('#board-prev').innerHTML = `<div class="strip">${picks.map((it) => `<a href="${postHref(it.stem)}" title="${esc(it.label)}, ${esc(s._idx.post[it.stem]?.influencer_display_name || it.influencer)}"><img src="${thumb(it.thumb)}" alt="${esc(it.label)}, ${esc(s._idx.post[it.stem]?.influencer_display_name || it.influencer)} 게시물" loading="lazy" width="${it.w}" height="${it.h}"></a>`).join('')}</div>
<p class="strip-note"><span>대표 이미지 중 글자 없는 컷, 게시물마다 한 장씩 최근 순 ${picks.length}장</span><span>전체 ${num(board.count)}장, 대표 이미지 ${num(rep)}장, 글자 없는 컷 ${num(clean)}장</span></p>`;
