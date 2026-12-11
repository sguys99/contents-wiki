import { site, load, esc, num, raw, thumb, postHref, postLine, clock, FORMAT_LABEL, KIND_LABEL, ORIENT_LABEL, prodShort, basket, basketItem, basketMarkdown, copyText, $, $$ } from './app.js';

const s = await site();
const B = await load('board.json');
const KORDER = { cover: 0, 'blog-image': 1, slide: 1, 'slide-video-poster': 2, keyframe: 3, 'text-frame': 4 };
const ITEMS = [...B.items].sort((a, b) => b.published_at.localeCompare(a.published_at) || a.stem.localeCompare(b.stem) || (KORDER[a.kind] - KORDER[b.kind]) || a.label.localeCompare(b.label, 'ko', { numeric: true }));
const byPath = new Map(ITEMS.map((x) => [x.path, x]));
const url = new URL(location.href);
const L = (k) => (url.searchParams.get(k) || '').split(',').filter(Boolean);
const st = {
  product: L('product'), platform: L('platform'), kind: L('kind'), orient: L('orient'),
  influencer: url.searchParams.get('influencer') || '', notext: url.searchParams.get('notext') === '1', rep: url.searchParams.get('rep') === '1',
  group: url.searchParams.get('group') !== '0',
};
const wide = matchMedia('(min-width: 64.01rem)');
const BATCH = 180;
let shown = []; let rendered = 0; let lastClicked = -1; let curIdx = -1;

const infs = [...new Set(ITEMS.map((x) => x.influencer))].map((slug) => s._idx.inf[slug] || { slug, display_name: slug }).sort((a, b) => a.display_name.localeCompare(b.display_name, 'ko'));
const PRODS = s.products.filter((p) => ITEMS.some((x) => x.products.includes(p.slug)));

function match(x, except) {
  if (except !== 'product' && st.product.length && !st.product.some((v) => x.products.includes(v))) return false;
  if (except !== 'platform' && st.platform.length && !st.platform.includes(x.platform)) return false;
  if (except !== 'kind' && st.kind.length && !st.kind.includes(x.kind)) return false;
  if (except !== 'orient' && st.orient.length && !st.orient.includes(x.orient)) return false;
  if (except !== 'influencer' && st.influencer && x.influencer !== st.influencer) return false;
  if (except !== 'notext' && st.notext && x.ocr_has_text) return false;
  if (except !== 'rep' && st.rep && !x.is_rep) return false;
  return true;
}
const count = (g, fn) => ITEMS.reduce((n, x) => n + (match(x, g) && fn(x) ? 1 : 0), 0);

function syncUrl() {
  const u = new URLSearchParams();
  for (const k of ['product', 'platform', 'kind', 'orient']) if (st[k].length) u.set(k, st[k].join(','));
  if (st.influencer) u.set('influencer', st.influencer);
  if (st.notext) u.set('notext', '1');
  if (st.rep) u.set('rep', '1');
  if (!st.group) u.set('group', '0');
  history.replaceState(null, '', location.pathname + (u.toString() ? `?${u}` : ''));
}

function checks(g, vals, label) {
  return vals.map((v) => {
    const n = count(g, (x) => g === 'product' ? x.products.includes(v) : x[g] === v);
    const on = st[g].includes(v);
    return `<label class="check"><input type="checkbox" data-group="${g}" value="${v}"${on ? ' checked' : ''}${!n && !on ? ' disabled' : ''}><span>${esc(label(v))}</span><span class="n">${num(n)}</span></label>`;
  }).join('');
}
function renderFilters() {
  $('#filter-body').innerHTML = `
<fieldset><legend>고르기</legend>
<label class="check"><input type="checkbox" id="f-notext"${st.notext ? ' checked' : ''}><span>글자 없는 컷만</span><span class="n">${num(count('notext', (x) => !x.ocr_has_text))}</span></label>
<label class="check"><input type="checkbox" id="f-rep"${st.rep ? ' checked' : ''}><span>위키 대표 이미지만</span><span class="n">${num(count('rep', (x) => x.is_rep))}</span></label></fieldset>
<fieldset><legend>제품</legend>${checks('product', PRODS.map((p) => p.slug), (v) => s._idx.prod[v].label)}</fieldset>
<fieldset><legend>플랫폼</legend>${checks('platform', ['blog', 'insta'], (v) => (v === 'blog' ? '블로그' : '인스타그램'))}</fieldset>
<fieldset><legend>방향</legend>${checks('orient', ['landscape', 'portrait', 'square'], (v) => ORIENT_LABEL[v])}</fieldset>
<fieldset><legend>종류</legend>${checks('kind', Object.keys(KIND_LABEL), (v) => KIND_LABEL[v])}</fieldset>
<fieldset><legend>인플루언서</legend><label class="field select"><span class="sr">인플루언서</span><select id="f-inf"><option value="">전체 ${infs.length}명</option>${
  infs.map((i) => `<option value="${esc(i.slug)}"${st.influencer === i.slug ? ' selected' : ''}>${esc(i.display_name)} (${count('influencer', (x) => x.influencer === i.slug)})</option>`).join('')}</select></label></fieldset>`;
}

function tile(x, i) {
  const on = basket.has(x.path);
  return `<button type="button" class="tile" data-i="${i}" aria-pressed="${on}" aria-label="${esc(x.label)}, ${esc(s._idx.post[x.stem]?.influencer_display_name || x.influencer)}, ${x.published_at}${x.is_rep ? ', 대표 이미지' : ''}"><span class="tph"><img src="${thumb(x.thumb)}" alt="" loading="lazy" decoding="async" width="${x.w}" height="${x.h}"></span><span class="tl"><span class="box" aria-hidden="true"></span><span>${esc(x.label.replace(/^동영상 01 /, ''))}</span></span></button>`;
}
function groupHead(x, n) {
  const p = s._idx.post[x.stem];
  return `<div class="group-h"><a href="${postHref(x.stem)}">${esc(p ? postLine(p) : x.stem).slice(0, 60)}${p && postLine(p).length > 60 ? '…' : ''}</a><span>${x.published_at}</span><span>${esc(p?.influencer_display_name || x.influencer)}</span><span>${FORMAT_LABEL[x.format]}</span><span>${x.products.map((v) => prodShort(s, v)).join(', ')}</span><span class="n">${n}장</span></div>`;
}
function renderMore() {
  if (rendered >= shown.length) return;
  const grid = $('#grid');
  const end = Math.min(shown.length, rendered + BATCH);
  let html = '';
  if (st.group) {
    // 게시물 단위로 묶어 그린다. 묶음이 배치 경계에 걸리면 끝까지 그린다
    let i = rendered;
    while (i < shown.length && (i < end || shown[i].stem === shown[i - 1]?.stem)) {
      const stem = shown[i].stem; const start = i;
      while (i < shown.length && shown[i].stem === stem) i++;
      const contd = rendered > 0 && start === rendered && shown[start - 1]?.stem === stem;
      html += `<section class="group">${contd ? '' : groupHead(shown[start], shown.filter((y) => y.stem === stem).length)}<div class="tiles">${shown.slice(start, i).map((x, k) => tile(x, start + k)).join('')}</div></section>`;
    }
    rendered = i;
  } else {
    html = `<div class="tiles">${shown.slice(rendered, end).map((x, k) => tile(x, rendered + k)).join('')}</div>`;
    rendered = end;
  }
  grid.insertAdjacentHTML('beforeend', html);
}
function update() {
  shown = ITEMS.filter((x) => match(x));
  rendered = 0; lastClicked = -1;
  $('#grid').innerHTML = shown.length ? '' : `<div class="empty"><p>조건에 맞는 사진이 없습니다.</p><button type="button" class="btn" id="empty-clear">필터 지우기</button></div>`;
  $('#empty-clear')?.addEventListener('click', clearAll);
  renderMore();
  const f = shown.length !== ITEMS.length;
  $('#count').innerHTML = f ? `<strong>${num(shown.length)}장</strong> <span class="muted">전체 ${num(ITEMS.length)}장 중</span>` : `<strong>${num(ITEMS.length)}장</strong> <span class="muted">전체</span>`;
  const sel = $('#select-shown');
  sel.disabled = !shown.length || shown.length > 120;
  sel.textContent = `보이는 사진 모두 담기 (${num(shown.length)}장)`;
  sel.title = shown.length > 120 ? '120장 이하로 걸러야 한꺼번에 담을 수 있습니다' : '';
  renderFilters();
  syncUrl();
  if (shown.length) loupe(0);
}
function clearAll() { Object.assign(st, { product: [], platform: [], kind: [], orient: [], influencer: '', notext: false, rep: false }); update(); }

// ---------- 루페 ----------
function loupe(i) {
  const x = shown[i]; if (!x) return;
  curIdx = i;
  $$('.tile.is-cur').forEach((t) => t.classList.remove('is-cur'));
  $(`.tile[data-i="${i}"]`)?.classList.add('is-cur');
  if (!wide.matches) return;
  const p = s._idx.post[x.stem];
  const on = basket.has(x.path);
  $('#loupe').innerHTML = `<div class="loupe-ph"><img src="${thumb(x.thumb)}" alt="${esc(x.label)}, ${esc(p?.influencer_display_name || x.influencer)} 게시물" width="${x.w}" height="${x.h}"></div>
<div class="loupe-meta"><p class="lname">${esc(x.label)}</p><dl>
<dt>게시물</dt><dd><a href="${postHref(x.stem)}">${esc(p?.alias || x.stem)}</a></dd>
<dt>인플루언서</dt><dd>${esc(p?.influencer_display_name || x.influencer)}</dd>
<dt>게시일</dt><dd>${x.published_at}</dd><dt>형식</dt><dd>${FORMAT_LABEL[x.format]}</dd>
<dt>종류</dt><dd>${KIND_LABEL[x.kind]}${x.time != null ? `, ${clock(x.time)}` : ''}</dd>
<dt>크기</dt><dd>${x.w}×${x.h} ${ORIENT_LABEL[x.orient]}</dd>
<dt>글자</dt><dd>${x.ocr_has_text ? '있음' : '없음'}</dd><dt>대표 이미지</dt><dd>${x.is_rep ? '예' : '아니오'}</dd>
<dt>협찬 표기</dt><dd>${p ? (p.disclosure ? '있음' : '없음') : ''}</dd></dl>
<div class="acts row"><button type="button" class="btn" id="l-take" aria-pressed="${on}">${on ? '담음, 빼기' : '담기'}</button><button type="button" class="btn" data-copy="${esc(x.path)}"><span class="lbl">경로 복사</span></button><a class="btn" href="${raw(x.path)}" target="_blank" rel="noopener">원본 열기<span class="sr">새 창</span></a></div>
<p class="path mono">${esc(x.path)}</p></div>`;
  $('#l-take').addEventListener('click', () => { toggle(i); loupe(i); });
}

// ---------- 담기 ----------
function toggle(i, force) {
  const x = shown[i];
  const on = basket.toggle(basketItem(x, s._idx.post[x.stem]), force);
  const t = $(`.tile[data-i="${i}"]`); if (t) t.setAttribute('aria-pressed', String(on));
  return on;
}
function renderBasket() {
  const list = basket.all();
  $('#basket').innerHTML = `<div class="hrow"><h2 id="h-basket">담은 사진</h2><span class="n">${num(list.length)}장</span></div>
${list.length ? `<ol>${list.map((x) => `<li><span class="bph"><img src="${thumb(x.thumb)}" alt="" loading="lazy" width="32" height="32"></span><span class="bt"><b>${esc(x.label)}</b><span>${esc(s._idx.post[x.stem]?.influencer_display_name || x.influencer)}, ${esc(x.published_at || '')}</span></span><button type="button" class="icon-btn" data-out="${esc(x.path)}" aria-label="${esc(x.label)} 빼기"><span class="ico i-x" aria-hidden="true"></span></button></li>`).join('')}</ol>
<div class="acts"><button type="button" class="btn-primary" id="copy-list"><span class="lbl">목록 복사</span></button><button type="button" class="btn-text" id="clear-basket">모두 빼기</button></div>
<p class="hint">파일 경로, 위치, 게시물 링크, 인플루언서, 게시일, 협찬 표기를 마크다운 표로 복사합니다. create-content 요청에 그대로 붙여 넣습니다.</p>`
    : `<p class="hint">아직 담은 사진이 없습니다. 격자에서 사진을 누르면 여기에 쌓입니다. 블로그 상세의 "보드에 담기"도 같은 목록에 들어옵니다.</p>`}`;
  $('#copy-list')?.addEventListener('click', (e) => copyText(basketMarkdown(basket.all(), B.basis), e.currentTarget));
  $('#clear-basket')?.addEventListener('click', () => { basket.clear(); $$('.tile[aria-pressed="true"]').forEach((t) => t.setAttribute('aria-pressed', 'false')); });
  $('#basket-bar-n').textContent = `담은 사진 ${num(list.length)}장`;
}
addEventListener('basket', renderBasket);
$('#basket').addEventListener('click', (e) => {
  const b = e.target.closest('[data-out]'); if (!b) return;
  const path = b.dataset.out;
  basket.toggle({ path }, false);
  const i = shown.findIndex((x) => x.path === path);
  if (i >= 0) $(`.tile[data-i="${i}"]`)?.setAttribute('aria-pressed', 'false');
});

// ---------- 사진 보기 (좁은 화면) ----------
const viewer = $('#viewer');
$('#viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
function openViewer(i) {
  const x = shown[i]; const p = s._idx.post[x.stem];
  $('#viewer-title').textContent = x.label;
  const img = $('#viewer-img'); img.src = thumb(x.thumb); img.width = x.w; img.height = x.h; img.alt = `${x.label}, ${p?.influencer_display_name || x.influencer} 게시물`;
  const on = basket.has(x.path);
  $('#viewer-foot').innerHTML = `<span>${esc(p?.influencer_display_name || x.influencer)}</span><span>${x.published_at}</span><span>${KIND_LABEL[x.kind]}</span><span class="acts"><button type="button" class="btn" id="v-prev" aria-label="이전 사진"${i ? '' : ' disabled'}><span class="ico i-left" aria-hidden="true"></span></button><button type="button" class="btn" id="v-next" aria-label="다음 사진"${i < shown.length - 1 ? '' : ' disabled'}><span class="ico i-right" aria-hidden="true"></span></button><button type="button" class="btn-primary" id="v-take" aria-pressed="${on}">${on ? '담음, 빼기' : '담기'}</button></span>`;
  $('#v-take').addEventListener('click', () => { toggle(i); openViewer(i); });
  $('#v-prev').addEventListener('click', () => openViewer(i - 1));
  $('#v-next').addEventListener('click', () => { if (i + 1 >= rendered) renderMore(); openViewer(i + 1); });
  if (!viewer.open) viewer.showModal();
}

// ---------- 격자 이벤트 ----------
const grid = $('#grid');
grid.addEventListener('click', (e) => {
  const t = e.target.closest('.tile'); if (!t) return;
  const i = +t.dataset.i;
  if (!wide.matches) { openViewer(i); return; }
  if (e.shiftKey && lastClicked >= 0) {
    const want = !basket.has(shown[i].path);
    const [a, z] = [Math.min(lastClicked, i), Math.max(lastClicked, i)];
    const list = basket.all().filter((x) => !shown.slice(a, z + 1).some((y) => y.path === x.path));
    if (want) for (let k = a; k <= z; k++) list.push(basketItem(shown[k], s._idx.post[shown[k].stem]));
    basket.save(list);
    for (let k = a; k <= z; k++) $(`.tile[data-i="${k}"]`)?.setAttribute('aria-pressed', String(want));
  } else toggle(i);
  lastClicked = i;
  loupe(i);
});
grid.addEventListener('mouseover', (e) => { const t = e.target.closest('.tile'); if (t && +t.dataset.i !== curIdx) loupe(+t.dataset.i); });
grid.addEventListener('focusin', (e) => { const t = e.target.closest('.tile'); if (t) loupe(+t.dataset.i); });
grid.addEventListener('keydown', (e) => {
  const t = e.target.closest('.tile'); if (!t) return;
  const tiles = $$('.tile', grid); const k = tiles.indexOf(t);
  let n = null;
  if (e.key === 'ArrowRight') n = tiles[k + 1];
  else if (e.key === 'ArrowLeft') n = tiles[k - 1];
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const r = t.getBoundingClientRect(); const cx = r.left + r.width / 2; const down = e.key === 'ArrowDown';
    let best = null; let bestRow = null;
    for (const o of tiles) {
      const q = o.getBoundingClientRect();
      if (down ? q.top <= r.top + 2 : q.top >= r.top - 2) continue;
      if (bestRow == null || (down ? q.top < bestRow - 2 : q.top > bestRow + 2)) { bestRow = q.top; best = o; }
      else if (Math.abs(q.top - bestRow) <= 2 && Math.abs(q.left + q.width / 2 - cx) < Math.abs(best.getBoundingClientRect().left + best.getBoundingClientRect().width / 2 - cx)) best = o;
    }
    n = best;
  }
  if (n) { e.preventDefault(); n.focus(); n.scrollIntoView({ block: 'nearest' }); if (+n.dataset.i >= rendered - 30) renderMore(); }
});
new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) renderMore(); }, { rootMargin: '1200px' }).observe($('#sentinel'));

// ---------- 필터 이벤트 ----------
$('#filter-body').addEventListener('change', (e) => {
  const t = e.target;
  let focusSel = null;
  if (t.dataset.group) { const g = t.dataset.group; st[g] = t.checked ? [...st[g], t.value] : st[g].filter((v) => v !== t.value); focusSel = `input[data-group="${g}"][value="${t.value}"]`; }
  else if (t.id === 'f-inf') { st.influencer = t.value; focusSel = '#f-inf'; }
  else if (t.id === 'f-notext') { st.notext = t.checked; focusSel = '#f-notext'; }
  else if (t.id === 'f-rep') { st.rep = t.checked; focusSel = '#f-rep'; }
  update();
  if (focusSel) $(focusSel)?.focus();
});
$('#clear').addEventListener('click', clearAll);
$('#group').checked = st.group;
$('#group').addEventListener('change', (e) => { st.group = e.target.checked; update(); });
$('#select-shown').addEventListener('click', () => {
  const list = basket.all().filter((x) => !shown.some((y) => y.path === x.path));
  basket.save([...list, ...shown.map((x) => basketItem(x, s._idx.post[x.stem]))]);
  $$('.tile').forEach((t) => t.setAttribute('aria-pressed', 'true'));
});
const ft = $('#filter-toggle');
ft.addEventListener('click', () => { const on = !$('#filters').classList.contains('is-open'); $('#filters').classList.toggle('is-open', on); ft.setAttribute('aria-expanded', String(on)); });
const bo = $('#basket-open');
bo.addEventListener('click', () => { const on = !$('#side').classList.contains('is-open'); $('#side').classList.toggle('is-open', on); bo.setAttribute('aria-expanded', String(on)); bo.textContent = on ? '닫기' : '담은 목록'; });
wide.addEventListener('change', () => { if (curIdx >= 0) loupe(curIdx); });

renderBasket();
update();
