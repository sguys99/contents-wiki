import { site, load, esc, num, raw, thumb, postHref, postLine, dateLong, clock, FORMAT_LABEL, PLATFORM_LABEL, TYPE_LABEL, prodShort, renderMd, copyText, basket, basketItem, $, $$ } from './app.js';

const root = $('#detail');
const stem = root.dataset.stem;
const s = await site();
const p = s._idx.post[stem];
const d = await load(`detail/${stem}.json`);
const links = new Map(d.links.map((l) => [l.target, l.resolved]));
const isReel = p.format === 'reel';
let secN = 0;
const heads = [];
const ctx = { s, stem, links, mentions: isReel ? 'reel' : 'blog', slug: (t) => { const id = `sec-${++secN}`; heads.push([id, t]); return id; } };
const wide = matchMedia('(min-width: 64.01rem)');

// ---------- 본문 ----------
const bodyHtml = renderMd(d.body_md, ctx);
const h2s = [...d.body_md.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());

// ---------- 머리: 기록 카드 ----------
const inf = s._idx.inf[p.influencer];
const media = p.media;
const vid0 = media.videos?.[0];
const sortedPosts = [...s.posts].sort((a, b) => a.published_at.localeCompare(b.published_at) || a.stem.localeCompare(b.stem));
const idx = sortedPosts.findIndex((x) => x.stem === stem);
const title = isReel ? `${p.handle}의 릴스` : p.title;
const platformSub = isReel
  ? `릴스 ${vid0 ? (vid0.duration).toFixed(1) + '초' : ''}, 장면 ${vid0?.scenes.length || 0}개`
  : `블로그 글, 이미지 ${media.images.length}장${media.videos.length ? `, 동영상 ${media.videos.length}개` : ''}`;
const field = (k, v, sub = '', cls = '') => `<div${cls ? ` class="${cls}"` : ''}><dt>${k}</dt><dd>${v}${sub ? `<span class="sub">${sub}</span>` : ''}</dd></div>`;
const it = p.internal || {};
const checkN = p.check_needed || 0;

root.innerHTML = `
<header class="rec-head">
<nav class="crumbs" aria-label="위치"><a href="posts.html">게시물</a><span aria-hidden="true">/</span><a href="posts.html?influencer=${encodeURIComponent(p.influencer)}">${esc(inf?.display_name || p.influencer)}</a><span aria-hidden="true">/</span><span>${esc(p.alias || stem)}</span></nav>
<h1>${esc(title)}</h1>
<div class="card-wrap"><dl class="card-rec">
${field('인플루언서', `<a href="posts.html?influencer=${encodeURIComponent(p.influencer)}">${esc(inf?.display_name || p.influencer)}</a>`, `${isReel ? '인스타' : '블로그'} ${esc(p.handle)}`)}
${field('게시일', dateLong(p.published_at), `수집 ${p.collected_at}`)}
${field('플랫폼', PLATFORM_LABEL[p.platform], platformSub)}
${field('제품', p.products.map((x) => `<a href="posts.html?product=${x}">${esc(s._idx.prod[x].label)}</a>`).join('<br>'))}
${field('유형', `${TYPE_LABEL[p.content_type]}`, `content_type ${esc(p.content_type)}${p.dish ? `, 요리 ${esc(p.dish)}` : ''}`)}
${field('반응', `좋아요 ${num(p.metrics.likes)}, 댓글 ${p.metrics.comments == null ? '없음' : num(p.metrics.comments)}`, `수집 시점(${p.collected_at}) 값${p.metrics.views == null ? ', 조회수 없음' : ''}`)}
${field('원문', `<a href="${esc(p.url)}" target="_blank" rel="noopener">${isReel ? '인스타그램' : '네이버 블로그'}에서 열기<span class="ico i-ext" aria-hidden="true"></span><span class="sr">새 창</span></a>`, isReel ? `원래 제목 "${esc(p.title)}"` : `협찬 표기 ${p.disclosure ? '있음' : '없음'}`)}
${field('태그', p.tags.map((t) => `<a href="posts.html?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join(', '))}
${field('stem', `<span class="stem-row"><code>${esc(stem)}</code><button type="button" class="btn-copy" data-copy="${esc(stem)}" aria-label="stem 복사"><span class="ico i-copy" aria-hidden="true"></span><span class="lbl">복사</span></button></span>`, `위키 ${esc(p.wiki)}`, 'wide')}
</dl></div>
<section class="internal" aria-labelledby="h-internal">
<div class="hrow"><h2 id="h-internal">내부 정보</h2><p>로그인한 팀원에게만 보입니다. 배포 때 본문과 함께 암호화됩니다.</p></div>
<dl>
<div><dt>협찬 번호</dt><dd>${it.campaign_no ?? '기록 없음'}</dd></div>
<div><dt>협찬 경로</dt><dd>${esc(it.route) || '기록 없음'}</dd></div>
<div><dt>협찬 수량</dt><dd>${it.sponsored_qty ?? '기록 없음'}</dd></div>
<div><dt>Notion 협찬 태그</dt><dd>${(it.notion_product_tags || []).map(esc).join(', ') || '없음'}</dd></div>
<div><dt>Notion 행</dt><dd>${it.notion_url ? `<a href="${esc(it.notion_url)}" target="_blank" rel="noopener">Notion에서 열기<span class="sr">새 창</span></a>` : '없음'}</dd></div>
<div><dt>확인 필요</dt><dd>${checkN ? `${checkN}건 <button type="button" class="ref" id="go-check">본문에서 보기</button>` : '없음'}</dd></div>
</dl>
</section>
</header>
<nav class="toc" aria-label="이 게시물의 절">${h2s.map((t) => { const h = heads.find(([, x]) => x === t); return h ? `<a href="#${h[0]}">${esc(t)}</a>` : ''; }).join('')}</nav>
<div class="detail">
<article class="prose" id="prose" aria-label="위키 본문">${bodyHtml}</article>
<aside class="pane" id="pane" aria-labelledby="pane-h"></aside>
</div>
<section class="nextprev" aria-labelledby="h-np">
<div class="sh"><h2 id="h-np">이어서 볼 게시물</h2></div>
<div class="np">${npCell('짝 게시물', p.pair_stems?.[0], '같은 인플루언서, 같은 협찬 번호의 다른 플랫폼 게시물이 없습니다.')}${npCell('이전 게시물', sortedPosts[idx - 1]?.stem, '처음 게시물입니다.')}${npCell('다음 게시물', sortedPosts[idx + 1]?.stem, '마지막 게시물입니다.')}</div>
</section>`;

function npCell(k, st, none) {
  const x = st && s._idx.post[st];
  if (!x) return `<div><span class="k">${k}</span><p class="none">${none}</p></div>`;
  const im = x.rep_images[0];
  return `<div><span class="k">${k}</span><div class="pthumb"><img src="${thumb(im?.thumb)}" alt="" width="48" height="60"></div><div><a href="${postHref(x.stem)}">${esc(postLine(x))}</a><p class="m"><span>${x.published_at}</span><span>${esc(x.influencer_display_name || x.handle)}</span><span>${FORMAT_LABEL[x.format]}</span></p></div></div>`;
}

// 재활용 포인트 표 위에 "표 복사"(원문 마크다운 그대로)
const reuseMd = d.body_md.split(/^## 재활용 포인트\s*$/m)[1]?.split(/^## /m)[0]?.trim();
const reuseH = heads.find(([, t]) => t === '재활용 포인트');
if (reuseMd && reuseH) {
  const h = document.getElementById(reuseH[0]);
  h.insertAdjacentHTML('afterend', `<p class="reuse-acts"><button type="button" class="btn-copy" data-copy="${esc(`${reuseMd}\n\n출처: [[wiki/posts/${stem}]]`)}"><span class="ico i-copy" aria-hidden="true"></span><span class="lbl">표 복사</span></button><span class="muted">위키 원문 표 그대로, 게시물 링크를 붙여 복사합니다.</span></p>`);
}
// 확인 필요 표시
if (checkN) {
  const hit = [...$$('#prose p, #prose li, #prose td')].find((el) => el.textContent.includes('확인 필요'));
  if (hit) { hit.id = 'check-1'; hit.classList.add('check-note'); }
  $('#go-check')?.addEventListener('click', () => { const t = $('#check-1'); t?.scrollIntoView({ block: 'center' }); t?.setAttribute('tabindex', '-1'); t?.focus(); });
}

// ---------- 사진 크게 보기 ----------
const viewer = $('#viewer');
$('#viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
function openViewer(item) {
  $('#viewer-title').textContent = item.label;
  const img = $('#viewer-img');
  img.src = raw(item.path); img.width = item.w || 4; img.height = item.h || 5;
  img.alt = `${item.label}, ${p.influencer_display_name || p.handle} 게시물`;
  const inB = basket.has(item.path);
  $('#viewer-foot').innerHTML = `<span>${item.w && item.h ? `${item.w}×${item.h}` : ''}</span><code>${esc(item.path)}</code><span class="acts"><button type="button" class="btn" id="v-take" aria-pressed="${inB}">${inB ? '담음' : '담기'}</button><a class="btn" href="${raw(item.path)}" target="_blank" rel="noopener">원본 열기<span class="sr">새 창</span></a></span>`;
  $('#v-take').addEventListener('click', (e) => { const on = basket.toggle(basketItem(item, p)); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? '담음' : '담기'; markBasket(); });
  if (!viewer.open) viewer.showModal();
}
const fileItem = (path) => {
  const r = links.get(path);
  const all = [...(media.images || []), ...(media.slides || []), media.cover, ...(media.videos || []).flatMap((v) => v.scenes.flatMap((sc) => sc.frames))].filter(Boolean);
  const f = all.find((x) => x.path === path);
  return { path, label: f?.label || path.split('/').pop(), kind: f ? (f.n ? 'blog-image' : 'keyframe') : 'file', stem, w: f?.w || r?.w, h: f?.h || r?.h, thumb: f?.thumb || r?.thumb, time: f?.time ?? null };
};

// ---------- 영상 + 장면 ----------
function wikiScenes() {
  // 위키 "구성 분석"의 장면 표: | 장면 | 시각 | 화면 | 자막·음성 |
  const m = d.body_md.match(/^\| 장면 \| 시각 \| 화면 \| 자막·음성 \|\n\|[-| ]+\|\n((?:\|.*\|\n?)+)/m);
  const map = {};
  if (m) for (const line of m[1].trim().split('\n')) {
    const c = line.replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
    map[c[0]] = { time: c[1], screen: c[2], sub: c[3] };
  }
  return map;
}
function playerHtml(v, idp, wiki) {
  const kf = (sc) => sc.frames.find((f) => !f.text_frame) || sc.frames[0];
  return `<div class="player">
<div><div class="vid"><video id="${idp}-v" controls preload="none" playsinline poster="${raw(v.poster || media.cover?.path || kf(v.scenes[0])?.path)}" src="${raw(v.video)}" aria-label="${isReel ? '릴스' : '동영상 01'} 원본 영상"></video></div>
<p class="vid-note">원본 ${esc(v.video.split('/').slice(-2).join('/'))}. 자동 재생하지 않습니다.</p></div>
<div class="now" id="${idp}-now" aria-live="polite"></div>
</div>
<ol class="scenes" id="${idp}-sc" aria-label="장면 목록">${v.scenes.map((sc) => {
  const w = wiki[String(sc.id)];
  const tx = w ? w.sub.replace(/"/g, '') : (sc.ocr_text || '').split('\n').filter((l) => /[가-힣]{2,}/.test(l)).slice(0, 2).join(' ');
  const f = kf(sc);
  return `<li><button type="button" class="scene" data-t="${sc.start}" data-id="${sc.id}" aria-label="장면 ${sc.id}, ${clock(sc.start)}부터"><span class="no">${sc.id}</span><span class="tm">${clock(sc.start)}</span><span class="kf"><img src="${thumb(f?.thumb)}" alt="" loading="lazy" width="32" height="57"></span><span class="tx">${esc(tx) || '<span class="muted">자막 없음</span>'}</span></button></li>`;
}).join('')}</ol>`;
}
function wirePlayer(v, idp, wiki) {
  const el = $(`#${idp}-v`);
  const now = $(`#${idp}-now`);
  let until = null; let blobbed = false; let cur = 0;
  const show = (sc) => {
    if (!sc || sc.id === cur) return;
    cur = sc.id;
    const w = wiki[String(sc.id)];
    $$(`#${idp}-sc .scene`).forEach((b) => b.setAttribute('aria-current', String(+b.dataset.id === sc.id)));
    now.innerHTML = `<p class="k"><span>장면 ${sc.id}</span><span>${clock(sc.start)}~${clock(sc.end)}</span></p>
${w ? `<p class="sub-text">${esc(w.sub)}</p><p class="scr">화면: ${esc(w.screen)}</p>` : '<p class="scr">위키에 장면별 자막 정리가 없습니다. 아래 OCR 원문을 보세요.</p>'}
<details${w ? '' : ' open'}><summary>자막 OCR 원문 (오인식 포함)</summary><pre>${esc(sc.ocr_text || 'OCR 글자 없음')}</pre></details>`;
  };
  const at = (t) => v.scenes.find((sc) => t >= sc.start && t < sc.end) || v.scenes[v.scenes.length - 1];
  show(v.scenes[0]);
  // 정적 서버가 Range 요청을 지원하지 않으면 탐색이 안 되므로, 첫 탐색 때 한 번 통째로 받아 둔다
  const ready = async () => {
    if (blobbed || (el.seekable.length && el.seekable.end(0) > 1)) return;
    now.insertAdjacentHTML('afterbegin', '<p class="k" id="' + idp + '-ld">영상을 불러오는 중</p>');
    const b = await fetch(el.currentSrc || el.src).then((r) => r.blob());
    const t = el.currentTime;
    el.src = URL.createObjectURL(b); blobbed = true;
    await new Promise((r) => el.addEventListener('loadedmetadata', r, { once: true }));
    el.currentTime = t;
    $(`#${idp}-ld`)?.remove();
  };
  const seek = async (t, end = null) => {
    await ready();
    el.currentTime = t + 0.05;
    show(at(t + 0.05));
    if (end != null) { until = end; el.play().catch(() => {}); } else until = null;
  };
  el.addEventListener('timeupdate', () => {
    show(at(el.currentTime));
    if (until != null && el.currentTime >= until) { el.pause(); until = null; }
  });
  $(`#${idp}-sc`).addEventListener('click', (e) => { const b = e.target.closest('.scene'); if (b) seek(+b.dataset.t); });
  return { el, seek, scene: (n) => { const sc = v.scenes.find((x) => x.id === +n); if (sc) seek(sc.start); } };
}

const pane = $('#pane');
let player = null;
if (isReel) {
  const v = vid0;
  const wiki = wikiScenes();
  pane.innerHTML = `<div class="pane-head"><h2 id="pane-h">영상과 장면</h2><span class="muted">${v.duration.toFixed(1)}초, 장면 ${v.scenes.length}개, ${v.speech ? '음성 있음' : '음성 없음(음악)'}</span></div>${playerHtml(v, 'r', wiki)}
<p class="contact-key">장면을 누르면 그 시각으로 옮깁니다. 본문의 "장면 N"과 "클립 N"도 같은 영상을 움직입니다. 자막은 위키 정리본, OCR 원문은 펼쳐 봅니다.</p>`;
  player = wirePlayer(v, 'r', wiki);
} else {
  // 블로그: 이미지 번호 갤러리 + 루페, 동영상 탭
  const imgs = media.images;
  const rep = new Set(p.rep_images.map((x) => x.path));
  const reuse = new Set([...(reuseMd || '').matchAll(/images\/(\d{3})\./g)].map((m) => m[1]));
  const ment = {};
  for (const b of $$('#prose [data-img]')) {
    const r = b.dataset.range;
    let ns = [b.dataset.img];
    if (r) { const [a, z] = r.split('~').map(Number); ns = []; for (let k = a; k < z; k++) ns.push(String(k).padStart(3, '0')); }
    for (const n of ns) (ment[n] ||= []).push(b);
  }
  pane.innerHTML = `<div class="pane-head"><h2 id="pane-h">사진과 영상</h2><span class="muted">이미지 ${imgs.length}장, 동영상 ${media.videos.length}개</span></div>
<div class="tabs" role="tablist" aria-label="미디어 종류"><button type="button" role="tab" id="tab-img" aria-controls="panel-img" aria-selected="true">이미지 ${imgs.length}장</button>${media.videos.length ? `<button type="button" role="tab" id="tab-vid" aria-controls="panel-vid" aria-selected="false" tabindex="-1">동영상 01</button>` : ''}</div>
<div role="tabpanel" id="panel-img" aria-labelledby="tab-img">
<div class="loupe"><div class="loupe-ph"><img id="loupe-img" alt="" src="data:," width="900" height="1200"></div><div class="loupe-meta" id="loupe-meta"></div></div>
<div class="contact" id="contact" role="group" aria-label="이미지 번호 갤러리">${imgs.map((im) => {
  const n = im.n; const c = ment[n]?.length || 0;
  return `<button type="button" data-n="${n}" aria-label="이미지 ${n}${c ? `, 본문 언급 ${c}곳` : ''}${rep.has(im.path) ? ', 대표 이미지' : ''}"><span class="cph"><img src="${thumb(im.thumb)}" alt="" width="${im.w}" height="${im.h}"></span><span class="cn">${c ? `<b>${n}</b><span>${c}곳</span>` : `<span>${n}</span>`}</span></button>`;
}).join('')}</div>
<p class="contact-key">굵은 번호는 위키 본문이 언급한 이미지이고 옆 숫자는 언급 횟수입니다. 본문의 이미지 번호를 누르면 여기서 열립니다. 방향키로 옮깁니다.</p>
</div>
${media.videos.length ? `<div role="tabpanel" id="panel-vid" aria-labelledby="tab-vid" hidden>${playerHtml(media.videos[0], 'b', {})}</div>` : ''}`;
  if (media.videos.length) player = wirePlayer(media.videos[0], 'b', {});
  let curN = null; let hitIdx = 0;
  const select = (n, { focusThumb = false } = {}) => {
    const im = imgs.find((x) => x.n === n); if (!im) return;
    curN = n; hitIdx = 0;
    tab('img');
    const li = $('#loupe-img');
    li.src = raw(im.path); li.width = im.w; li.height = im.h; li.alt = `이미지 ${n}, ${p.influencer_display_name} 블로그`;
    const c = ment[n]?.length || 0;
    const inB = basket.has(im.path);
    $('#loupe-meta').innerHTML = `<p class="lname">이미지 ${n}</p><dl>
<dt>크기</dt><dd>${im.w}×${im.h}</dd><dt>방향</dt><dd>${{ landscape: '가로', portrait: '세로', square: '정사각' }[im.orient]}</dd>
<dt>글자</dt><dd>${im.ocr ? (im.ocr.has_text ? `있음 ${im.ocr.chars}자` : '없음') : 'OCR 없음'}</dd>
<dt>대표 이미지</dt><dd>${rep.has(im.path) ? '예' : '아니오'}</dd><dt>재활용 포인트</dt><dd>${reuse.has(n) ? '예' : '아니오'}</dd>
<dt>본문 언급</dt><dd>${c ? `${c}곳` : '없음'}</dd></dl>
<div class="acts">${c ? `<button type="button" class="btn" id="go-mention">본문 위치로${c > 1 ? ` 1/${c}` : ''}</button>` : ''}<button type="button" class="btn" id="take" aria-pressed="${inB}">${inB ? '담음' : '보드에 담기'}</button><button type="button" class="btn btn-copy-path" data-copy="${esc(im.path)}"><span class="lbl">경로 복사</span></button><a class="btn" href="${raw(im.path)}" target="_blank" rel="noopener">원본 열기<span class="sr">새 창</span></a></div>
<p class="path mono">${esc(im.path)}</p>`;
    $$('#contact button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.n === n)));
    const tb = $(`#contact [data-n="${n}"]`);
    if (focusThumb) tb.focus();
    // 패널 안에서만 스크롤(문서는 그대로)
    if (wide.matches) pane.scrollTo({ top: 0 });
    $('#go-mention')?.addEventListener('click', (e) => {
      const list = ment[curN]; const b = list[hitIdx % list.length];
      $$('.ref.is-hit').forEach((x) => x.classList.remove('is-hit'));
      b.classList.add('is-hit'); b.scrollIntoView({ block: 'center' }); b.focus();
      hitIdx++;
      if (list.length > 1) e.currentTarget.textContent = `본문 위치로 ${hitIdx % list.length + 1}/${list.length}`;
    });
    $('#take').addEventListener('click', (e) => {
      const on = basket.toggle(basketItem({ path: im.path, label: `이미지 ${n}`, kind: 'blog-image', stem, thumb: im.thumb, w: im.w, h: im.h }, p));
      e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? '담음' : '보드에 담기'; markBasket();
    });
  };
  const tab = (which) => {
    if (!media.videos.length) return;
    const img = which === 'img';
    $('#tab-img').setAttribute('aria-selected', img); $('#tab-img').tabIndex = img ? 0 : -1;
    $('#tab-vid').setAttribute('aria-selected', !img); $('#tab-vid').tabIndex = img ? -1 : 0;
    $('#panel-img').hidden = !img; $('#panel-vid').hidden = img;
  };
  $$('[role="tab"]').forEach((t) => {
    t.addEventListener('click', () => tab(t.id === 'tab-img' ? 'img' : 'vid'));
    t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const o = $$('[role="tab"]').find((x) => x !== t); o.click(); o.focus(); } });
  });
  $('#contact').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) { select(b.dataset.n); if (!wide.matches) openViewer(fileItem(imgs.find((x) => x.n === b.dataset.n).path)); } });
  $('#contact').addEventListener('keydown', (e) => {
    const bs = $$('#contact button'); const i = bs.indexOf(document.activeElement); if (i < 0) return;
    const cols = getComputedStyle($('#contact')).gridTemplateColumns.split(' ').length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step) { e.preventDefault(); const nb = bs[Math.min(bs.length - 1, Math.max(0, i + step))]; nb.focus(); select(nb.dataset.n); }
  });
  ctx.selectImg = (n) => {
    select(n);
    if (!wide.matches) openViewer(fileItem(imgs.find((x) => x.n === n).path));
  };
  ctx.tab = tab;
  const first = p.rep_images[0]?.path.match(/images\/(\d{3})/)?.[1] || imgs[0]?.n;
  select(first);
}

function markBasket() {
  $$('#contact button').forEach((b) => { const im = media.images.find((x) => x.n === b.dataset.n); b.classList.toggle('in-basket', basket.has(im.path)); });
}
markBasket();

// ---------- 본문 안 참조 버튼 ----------
$('#prose').addEventListener('click', (e) => {
  const b = e.target.closest('.ref, img.emb');
  if (!b) return;
  if (b.matches('img.emb')) {
    const n = b.dataset.path.match(/images\/(\d{3})\./)?.[1];
    if (!isReel && n) ctx.selectImg(n); else openViewer(fileItem(b.dataset.path));
    return;
  }
  if (b.dataset.img && !isReel) { ctx.selectImg(b.dataset.img); return; }
  if (b.classList.contains('ref-file')) { openViewer(fileItem(b.dataset.path)); return; }
  if (b.classList.contains('ref-clip') || b.classList.contains('ref-scene')) {
    if (!player) return;
    if (!isReel) ctx.tab('vid');
    if (!wide.matches) player.el.scrollIntoView({ block: 'center' });
    if (b.classList.contains('ref-clip')) player.seek(+b.dataset.start, +b.dataset.end);
    else player.scene(b.dataset.scene);
  }
});
