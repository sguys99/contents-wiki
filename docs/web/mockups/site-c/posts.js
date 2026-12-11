import { cut, site, esc, num, thumb, raw, postHref, postLine, DETAIL, FORMAT_LABEL, TYPE_LABEL, prodShort, $, $$ } from './app.js';

const s = await site();
const ALL = s.posts;
const url = new URL(location.href);
const list = (k) => (url.searchParams.get(k) || '').split(',').filter(Boolean);
const st = {
  product: list('product'), format: list('format'), type: list('type'), tag: list('tag'),
  influencer: url.searchParams.get('influencer') || '', disc: url.searchParams.get('disc') || '',
  from: url.searchParams.get('from') || '', to: url.searchParams.get('to') || '',
  q: url.searchParams.get('q') || '', sort: url.searchParams.get('sort') || 'date-desc',
  view: url.searchParams.get('view') || 'table', open: url.searchParams.get('open') || '',
};
let showAllTags = false;

const FORMATS = ['blog-post', 'carousel', 'reel'];
const TYPES = Object.keys(TYPE_LABEL);
const infs = [...s.influencers].sort((a, b) => a.display_name.localeCompare(b.display_name, 'ko'));
const tagCount = {};
for (const p of ALL) for (const t of p.tags) tagCount[t] = (tagCount[t] || 0) + 1;
const TAGS = Object.entries(tagCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(([t]) => t);

function match(p, except) {
  if (except !== 'product' && st.product.length && !st.product.some((x) => p.products.includes(x))) return false;
  if (except !== 'format' && st.format.length && !st.format.includes(p.format)) return false;
  if (except !== 'type' && st.type.length && !st.type.includes(p.content_type)) return false;
  if (except !== 'tag' && st.tag.length && !st.tag.every((t) => p.tags.includes(t))) return false;
  if (except !== 'influencer' && st.influencer && p.influencer !== st.influencer) return false;
  if (except !== 'disc' && st.disc && String(p.disclosure) !== (st.disc === 'yes' ? 'true' : 'false')) return false;
  if (st.from && p.published_at < st.from) return false;
  if (st.to && p.published_at > st.to) return false;
  if (st.q) {
    const q = st.q.toLowerCase();
    const hay = [p.title, p.topic, p.summary, p.stem, p.handle, p.influencer_display_name, p.dish, ...p.tags].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
const count = (group, fn) => ALL.filter((p) => match(p, group) && fn(p)).length;

function syncUrl() {
  const u = new URL(location.pathname, location.origin);
  const set = (k, v) => { if (v && (!Array.isArray(v) || v.length)) u.searchParams.set(k, Array.isArray(v) ? v.join(',') : v); };
  set('q', st.q); set('product', st.product); set('format', st.format); set('type', st.type); set('tag', st.tag);
  set('influencer', st.influencer); set('disc', st.disc); set('from', st.from); set('to', st.to);
  if (st.sort !== 'date-desc') set('sort', st.sort);
  if (st.view !== 'table') set('view', st.view);
  set('open', st.open);
  history.replaceState(null, '', u.pathname + u.search);
}

function checks(group, items, label, cur) {
  return items.map((v) => {
    const n = count(group, (p) => group === 'product' ? p.products.includes(v) : group === 'format' ? p.format === v : p.content_type === v);
    const on = cur.includes(v);
    return `<label class="check"><input type="checkbox" data-group="${group}" value="${v}"${on ? ' checked' : ''}${!n && !on ? ' disabled' : ''}><span>${esc(label(v))}</span><span class="n">${n}</span></label>`;
  }).join('');
}

function renderFilters() {
  const tags = showAllTags ? TAGS : TAGS.slice(0, 18);
  $('#filter-body').innerHTML = `
<fieldset><legend>제품</legend>${checks('product', s.products.map((p) => p.slug), (v) => s._idx.prod[v].label, st.product)}</fieldset>
<fieldset><legend>플랫폼·형식</legend>${checks('format', FORMATS, (v) => FORMAT_LABEL[v], st.format)}</fieldset>
<fieldset><legend>유형</legend>${checks('type', TYPES, (v) => `${TYPE_LABEL[v]}`, st.type)}</fieldset>
<fieldset><legend>인플루언서</legend><label class="field select"><span class="sr">인플루언서</span><select id="f-inf"><option value="">전체 ${infs.length}명</option>${
  infs.map((i) => { const n = count('influencer', (p) => p.influencer === i.slug); return `<option value="${esc(i.slug)}"${st.influencer === i.slug ? ' selected' : ''}>${esc(i.display_name)} (${n})</option>`; }).join('')}</select></label></fieldset>
<fieldset><legend>태그</legend><div class="tags">${tags.map((t) => {
  const n = count('tag', (p) => p.tags.includes(t)); const on = st.tag.includes(t);
  return `<button type="button" class="chip" data-tag="${esc(t)}" aria-pressed="${on}"${!n && !on ? ' disabled' : ''}>${esc(t)} <span class="n">${n}</span></button>`;
}).join('')}</div><button type="button" class="btn-text more-tags" id="more-tags" aria-expanded="${showAllTags}" >${showAllTags ? '자주 쓴 태그만' : `태그 ${TAGS.length}개 모두`}</button></fieldset>
<fieldset><legend>협찬 표기</legend>${[['', '전체'], ['yes', '있음'], ['no', '없음']].map(([v, l]) => {
  const n = v ? count('disc', (p) => String(p.disclosure) === (v === 'yes' ? 'true' : 'false')) : count('disc', () => true);
  return `<label class="check"><input type="radio" name="disc" value="${v}"${st.disc === v ? ' checked' : ''}><span>${l}</span><span class="n">${n}</span></label>`;
}).join('')}</fieldset>
<fieldset><legend>게시일</legend><div class="date-row"><label class="field"><span class="sr">시작일</span><input type="date" id="f-from" value="${st.from}" min="2025-10-01" max="2026-12-31" aria-label="시작일"></label><label class="field"><span class="sr">끝일</span><input type="date" id="f-to" value="${st.to}" min="2025-10-01" max="2026-12-31" aria-label="끝일"></label></div></fieldset>`;
}

function chips() {
  const out = [];
  const add = (label, fn) => out.push({ label, fn });
  for (const v of st.product) add(prodShort(s, v), () => { st.product = st.product.filter((x) => x !== v); });
  for (const v of st.format) add(FORMAT_LABEL[v], () => { st.format = st.format.filter((x) => x !== v); });
  for (const v of st.type) add(TYPE_LABEL[v], () => { st.type = st.type.filter((x) => x !== v); });
  for (const v of st.tag) add(`#${v}`, () => { st.tag = st.tag.filter((x) => x !== v); });
  if (st.influencer) add(s._idx.inf[st.influencer]?.display_name || st.influencer, () => { st.influencer = ''; });
  if (st.disc) add(`협찬 표기 ${st.disc === 'yes' ? '있음' : '없음'}`, () => { st.disc = ''; });
  if (st.from || st.to) add(`${st.from || '처음'}부터 ${st.to || '지금'}까지`, () => { st.from = ''; st.to = ''; });
  if (st.q) add(`"${st.q}"`, () => { st.q = ''; $('#q').value = ''; });
  $('#active').innerHTML = out.length ? out.map((c, i) => `<button type="button" class="chip" data-chip="${i}" aria-label="${esc(c.label)} 필터 빼기">${esc(c.label)}<span class="ico i-x" aria-hidden="true"></span></button>`).join('') : '';
  $$('[data-chip]').forEach((b) => b.addEventListener('click', () => { out[+b.dataset.chip].fn(); update(); }));
}

function sorted(rows) {
  const [k, dir] = st.sort.split('-');
  const m = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const d = k === 'likes' ? (a.metrics.likes ?? -1) - (b.metrics.likes ?? -1) : k === 'comments' ? (a.metrics.comments ?? -1) - (b.metrics.comments ?? -1) : a.published_at.localeCompare(b.published_at);
    return d * m || b.published_at.localeCompare(a.published_at) || a.stem.localeCompare(b.stem);
  });
}

function sortTh(key, label, cls = '') {
  const [k, dir] = st.sort.split('-');
  const aria = k === key ? ` aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : '';
  return `<th scope="col" class="${cls}"${aria}><button type="button" class="sort" data-sort="${key}">${label}<span class="ico i-down" aria-hidden="true"></span></button></th>`;
}

function peek(p) {
  const imgs = p.rep_images.slice(0, 5);
  return `<tr class="detail-row"><td colspan="10"><div class="peek" id="peek-${esc(p.stem)}">
<div><p>${esc(p.summary || '요약 없음')}</p>
<div class="tags-row">${p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
<div class="acts"><a class="btn" href="${esc(p.url)}" target="_blank" rel="noopener">원문 열기<span class="ico i-ext" aria-hidden="true"></span><span class="sr">새 창</span></a><span class="note">상세 화면은 시안에서 두 건만 만들었습니다. 이 게시물의 위키: <code>${esc(p.wiki)}</code></span></div></div>
<div class="imgs">${imgs.map((im) => `<span><img src="${thumb(im.thumb)}" alt="${esc(im.path.split('/').slice(-1)[0])}" loading="lazy" width="${im.w}" height="${im.h}"></span>`).join('')}</div>
</div></td></tr>`;
}

function renderTable(rows) {
  return `<div class="tbl-wrap"><table class="ledger posts-tbl stack"><caption class="sr">게시물 목록, ${rows.length}건</caption><thead><tr>
<th scope="col" class="cell-ph"><span class="sr">사진</span></th>${sortTh('date', '게시일')}<th scope="col">게시물</th><th scope="col">인플루언서</th><th scope="col">형식</th><th scope="col">제품</th><th scope="col">유형</th>${sortTh('likes', '좋아요', 'num')}${sortTh('comments', '댓글', 'num')}<th scope="col">협찬 표기</th></tr></thead><tbody>${
  rows.map((p) => {
    const open = st.open === p.stem;
    const title = DETAIL[p.stem]
      ? `<a class="t" href="${DETAIL[p.stem]}">${esc(cut(postLine(p)))}</a>`
      : `<span class="t t-exp" data-open="${esc(p.stem)}">${esc(cut(postLine(p)))}</span>`;
    const expBtn = DETAIL[p.stem] ? '<span class="muted">상세 화면 있음</span>' : `<button type="button" class="exp" data-open="${esc(p.stem)}" aria-expanded="${open}" aria-controls="peek-${esc(p.stem)}"><span class="ico i-down" aria-hidden="true"></span><span class="lbl">${open ? '접기' : '요약 보기'}</span><span class="sr">: ${esc(postLine(p)).slice(0, 40)}</span></button>`;
    return `<tr${open ? ' class="is-open"' : ''} id="row-${esc(p.stem)}">
<td class="cell-ph"><div class="pthumb"><img src="${thumb(p.rep_images[0]?.thumb)}" alt="" loading="lazy" width="40" height="50"></div></td>
<td class="nowrap" data-l="게시일">${p.published_at}</td>
<td class="tc">${title}<span class="stem-line"><span class="stem">${esc(p.stem)}</span>${expBtn}</span></td>
<td class="who" data-l="인플루언서" title="${esc(p.influencer)}">${esc(p.influencer_display_name || p.handle)}</td>
<td class="nowrap" data-l="형식">${FORMAT_LABEL[p.format]}</td>
<td class="nowrap" data-l="제품">${p.products.map((x) => esc(prodShort(s, x))).join(', ')}</td>
<td class="nowrap" data-l="유형">${TYPE_LABEL[p.content_type] || esc(p.content_type)}</td>
<td class="num" data-l="좋아요">${num(p.metrics.likes)}</td>
<td class="num" data-l="댓글">${p.metrics.comments == null ? '<span class="muted">없음</span>' : num(p.metrics.comments)}</td>
<td class="nowrap" data-l="협찬 표기">${p.disclosure ? '<span class="yes">있음</span>' : '<span class="no-mark">없음</span>'}</td></tr>${open ? peek(p) : ''}`;
  }).join('')}</tbody></table></div>`;
}

function renderGrid(rows) {
  return `<div class="pgrid">${rows.map((p) => {
    const im = p.rep_images[0];
    return `<article><a class="pf" href="${postHref(p.stem)}" tabindex="-1" aria-hidden="true"><img src="${thumb(im?.thumb)}" alt="" loading="lazy" width="${im?.w || 4}" height="${im?.h || 5}"></a>
<h3><a href="${postHref(p.stem)}">${esc(postLine(p))}</a></h3>
<dl><dt>인플루언서</dt><dd>${esc(p.influencer_display_name || p.handle)}</dd><dt>좋아요</dt><dd>좋아요 ${num(p.metrics.likes)}</dd><dt>게시일</dt><dd>${p.published_at}</dd><dt>형식</dt><dd>${FORMAT_LABEL[p.format]}</dd></dl></article>`;
  }).join('')}</div>`;
}

function update(scrollOpen = false) {
  const rows = sorted(ALL.filter((p) => match(p)));
  const filtered = rows.length !== ALL.length;
  $('#count').innerHTML = filtered ? `<strong>${rows.length}건</strong> <span class="muted">전체 ${ALL.length}건 중</span>` : `<strong>${ALL.length}건</strong> <span class="muted">전체</span>`;
  $('#sort').value = st.sort;
  $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
  renderFilters();
  chips();
  $('#out').innerHTML = rows.length
    ? (st.view === 'grid' ? renderGrid(rows) : renderTable(rows))
    : `<div class="empty"><p>조건에 맞는 게시물이 없습니다.</p><button type="button" class="btn" id="empty-clear">필터 지우기</button></div>`;
  $('#empty-clear')?.addEventListener('click', clearAll);
  syncUrl();
  if (scrollOpen && st.open) document.getElementById(`row-${st.open}`)?.scrollIntoView({ block: 'center' });
}

function clearAll() {
  Object.assign(st, { product: [], format: [], type: [], tag: [], influencer: '', disc: '', from: '', to: '', q: '', open: '' });
  $('#q').value = '';
  update();
}

// 이벤트 위임
$('#filter-body').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.group) {
    const g = t.dataset.group;
    st[g] = t.checked ? [...st[g], t.value] : st[g].filter((x) => x !== t.value);
  } else if (t.id === 'f-inf') st.influencer = t.value;
  else if (t.name === 'disc') st.disc = t.value;
  else if (t.id === 'f-from') st.from = t.value;
  else if (t.id === 'f-to') st.to = t.value;
  const id = t.id || (t.dataset.group ? `${t.dataset.group}:${t.value}` : `disc:${t.value}`);
  update();
  restoreFocus(id);
});
$('#filter-body').addEventListener('click', (e) => {
  const c = e.target.closest('[data-tag]');
  if (c) { const t = c.dataset.tag; st.tag = st.tag.includes(t) ? st.tag.filter((x) => x !== t) : [...st.tag, t]; update(); $(`[data-tag="${CSS.escape(t)}"]`)?.focus(); }
  if (e.target.closest('#more-tags')) { showAllTags = !showAllTags; renderFilters(); $('#more-tags')?.focus(); }
});
function restoreFocus(id) {
  let el = document.getElementById(id);
  if (!el && id.includes(':')) {
    const [g, v] = id.split(':');
    el = g === 'disc' ? $(`input[name="disc"][value="${v}"]`) : $(`input[data-group="${g}"][value="${CSS.escape(v)}"]`);
  }
  el?.focus();
}
$('#clear').addEventListener('click', clearAll);
let qt;
$('#q').value = st.q;
$('#q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value.trim(); update(); }, 160); });
$('#sort').addEventListener('change', (e) => { st.sort = e.target.value; update(); });
$$('[data-view]').forEach((b) => b.addEventListener('click', () => { st.view = b.dataset.view; update(); }));
$('#out').addEventListener('click', (e) => {
  const sb = e.target.closest('[data-sort]');
  if (sb) {
    const k = sb.dataset.sort; const [ck, cd] = st.sort.split('-');
    st.sort = `${k}-${ck === k && cd === 'desc' ? 'asc' : 'desc'}`;
    update(); $(`[data-sort="${k}"]`)?.focus(); return;
  }
  const ob = e.target.closest('[data-open]');
  if (ob) { const stem = ob.dataset.open; st.open = st.open === stem ? '' : stem; update(); $(`button[data-open="${CSS.escape(stem)}"]`)?.focus(); }
});
const ft = $('#filter-toggle');
ft.addEventListener('click', () => { const on = !$('#filters').classList.contains('is-open'); $('#filters').classList.toggle('is-open', on); ft.setAttribute('aria-expanded', String(on)); });

update(true);
