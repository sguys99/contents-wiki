// 게시물 상세 동작 (01 5.4, 02 5절, 시안 pagePost). 미디어 칸과 본문 참조, 사진 보기, 장면 대화상자.
// - 961px 이상: 본문의 이미지·슬라이드·장면 참조를 누르면 옆 칸만 바뀐다(scrollY 불변). 칸 테두리 700ms 강조, 누른 참조에 is-target
// - 960px 이하: 이미지·슬라이드는 사진 크게 보기, 장면은 장면 대화상자(02 4절)
// - 칸 상태는 해시(#img-007, #slide-3, #scene-6)에 replaceState로 남고, 그 해시로 들어오면 칸만 맞춘다(02 6.2)
// - 영상은 preload="none". 메타데이터 전에 장면을 누르면 시각을 기억했다가 loadedmetadata에서 옮긴다
import { $, $$, esc, mmss, narrow, reduceMotion, trapTab } from "./live.ts";
import { openViewer, openPageFull, type ViewerItem } from "./viewer.ts";
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

interface UiItem { k: number; label: string; n: string; m: string; path: string; w: number | null; h: number | null; text: boolean | null; gif: boolean; video: string | null }
interface UiScene { id: number; start: number; end: number; ocr: string | null }
interface UiVideo { dir: string; label: string; m: string; src: string; poster: string | null; w: number; h: number; summary: string; scenes: UiScene[] }
interface Ui {
  stem: string;
  kind: "blog" | "carousel" | "reel" | "single";
  title: string;
  start: number;
  items: UiItem[];
  cover: { m: string; path: string } | null;
  videos: UiVideo[];
  notes: Record<string, { time: string; screen: string; sub: string }>;
  paths: Record<string, string>;
  pageFull: { m: string; tiles: number } | null;
  extra: Record<string, { label: string; html: string }>;
}
interface IslandScene { id: number; kf: string | null }
interface Island { videos: Array<{ dir: string; scenes: IslandScene[] }> }

const uiEl = $("#vp-ui");
if (uiEl) init(JSON.parse(uiEl.textContent || "{}") as Ui, JSON.parse($("#vp-post")?.textContent || "{}") as Island);

function init(ui: Ui, island: Island) {
  const base = document.body.dataset.base ?? "/";
  const pane = $("#pane");
  const pp = $("[data-pp]");
  const pv = $("[data-pv]");
  const video = pv ? $<HTMLVideoElement>("video", pv) : null;
  const items = ui.items;
  const byM = new Map(items.map((it) => [it.m, it]));
  const videoByM = new Map(ui.videos.map((v) => [v.m, v]));
  const videoByDir = new Map(ui.videos.map((v) => [v.dir, v]));
  const kfScene = new Map<string, { dir: string; id: number }>();
  for (const v of island.videos ?? []) for (const s of v.scenes) if (s.kf) kfScene.set(s.kf, { dir: v.dir, id: s.id });
  const PANE_SIZES = "(min-width: 80rem) 30rem, (min-width: 60rem) 24rem, 100vw";

  // ---- 사진 요소 찾기(갤러리·번호 띠의 <picture>를 복제해 쓴다) ----
  const pictureOf = (k: number): Element | null =>
    $(`[data-gal="${k}"] picture, [data-gal="${k}"] video`) ?? $(`[data-pp-go="${k}"] picture, [data-pp-go="${k}"] video`);
  const extraEl = (id: string): Element | null => {
    const x = ui.extra?.[id];
    if (!x) return null;
    const t = document.createElement("template");
    t.innerHTML = x.html;
    return t.content.firstElementChild;
  };
  const itemRows = (it: UiItem): Array<[string, string]> => {
    const rows: Array<[string, string]> = [];
    if (it.w && it.h) rows.push(["크기", `${it.w} × ${it.h}`]);
    if (it.gif) rows.push(["종류", "GIF"]);
    else if (it.text != null) rows.push(["사진 속 글자", it.text ? "있음" : "없음"]);
    if (it.video) rows.push(["종류", "영상 슬라이드(표지)"]);
    return rows;
  };
  const galleryItems = (): ViewerItem[] => items.map((it) => ({ label: it.label, source: () => pictureOf(it.k), path: it.path, rows: itemRows(it) }));

  // ---- 칸 강조와 해시 ----
  const flash = () => {
    if (!pane) return;
    pane.classList.remove("is-flash");
    void pane.offsetWidth;
    pane.classList.add("is-flash");
    window.setTimeout(() => pane.classList.remove("is-flash"), 700);
  };
  const setHash = (h: string) => history.replaceState(history.state, "", `${location.pathname}${location.search}#${h}`);
  const target = (el: Element | null) => {
    $$(".is-target").forEach((x) => x.classList.remove("is-target"));
    el?.classList.add("is-target");
  };

  // ---- 탭(블로그: 사진 / 영상) ----
  const tabs = pane ? $$<HTMLButtonElement>('[role="tab"]', pane) : [];
  const setTab = (which: "ph" | "pv", focus = false) => {
    if (!tabs.length) return;
    for (const t of tabs) {
      const on = t.id === `tab-${which}`;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls")!);
      if (panel) panel.hidden = !on;
      if (on && focus) t.focus();
    }
    if (which === "ph" && video && !video.paused) video.pause();
  };
  pane?.addEventListener("keydown", (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[role="tab"]');
    if (!t || e.isComposing) return;
    const i = tabs.indexOf(t);
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tabs.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setTab(tabs[n].id === "tab-pv" ? "pv" : "ph", true);
  });

  // ---- 영상과 장면 ----
  let curVideo: UiVideo | null = video ? (videoByDir.get(video.dataset.dir ?? ".") ?? ui.videos[0] ?? null) : null;
  let cur = -1;
  let pending: number | null = null;
  const scLabel = pv ? $("[data-sc-label]", pv) : null;
  const sceneAt = (t: number) => {
    const sc = curVideo?.scenes ?? [];
    const j = sc.findIndex((s) => t >= s.start && t < s.end);
    return j < 0 ? sc.length - 1 : j;
  };
  const showScene = (j: number, force = false) => {
    if (!pv || !curVideo || (!force && j === cur) || j < 0) return;
    cur = j;
    const sc = curVideo.scenes[j];
    const note = ui.kind === "reel" ? ui.notes[String(sc.id)] : undefined;
    scLabel!.textContent = `장면 ${sc.id}`;
    $("[data-sc-time]", pv)!.textContent = `${mmss(sc.start)}~${mmss(sc.end)}`;
    const sub = $("[data-sc-sub]", pv)!;
    const scr = $("[data-sc-scr]", pv)!;
    if (ui.kind === "reel") {
      sub.textContent = note?.sub ?? "";
      sub.hidden = !note;
      scr.textContent = note ? note.screen : "위키에 이 장면의 자막 정리가 없습니다.";
    }
    $("[data-sc-ocr]", pv)!.textContent = sc.ocr ?? "읽힌 글자가 없습니다.";
    const strip = $(`[data-chips="${CSS.escape(curVideo.dir)}"]`, pv);
    $$("[data-scene]", strip ?? pv).forEach((b, i) => {
      b.setAttribute("aria-current", String(Number(b.dataset.scene) === sc.id));
      // 띠의 현재 장면 ±4 키프레임은 바로 받는다(사진 띠와 같은 규칙)
      if (Math.abs(i - j) <= 4) for (const img of b.querySelectorAll("img")) if (img.loading !== "eager") img.loading = "eager";
    });
    const cb = strip ? $<HTMLElement>(`[data-scene="${sc.id}"]`, strip) : null;
    if (cb && strip && strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: cb.offsetLeft - strip.clientWidth / 2 + cb.offsetWidth / 2, behavior: reduceMotion() ? "auto" : "smooth" });
    $<HTMLButtonElement>('[data-scene-step="-1"]', pv)!.disabled = j === 0;
    $<HTMLButtonElement>('[data-scene-step="1"]', pv)!.disabled = j === curVideo.scenes.length - 1;
  };
  const setVideo = (dir: string) => {
    const v = videoByDir.get(dir);
    if (!v || !video || !pv) return;
    if (curVideo?.dir !== v.dir) {
      video.pause();
      curVideo = v;
      cur = -1;
      pending = null;
      const src = $<HTMLSourceElement>("source", video);
      if (src) src.src = v.src;
      if (v.poster) video.poster = v.poster;
      else video.removeAttribute("poster");
      video.width = v.w;
      video.height = v.h;
      video.classList.toggle("is-wide", v.w > v.h);
      video.dataset.dir = v.dir;
      video.dataset.media = v.m;
      video.setAttribute("aria-label", `${v.label}, ${ui.title}`);
      video.preload = "none";
      video.load();
      $("[data-pv-label]", pv)!.textContent = v.label;
      $("[data-pv-sum]", pv)!.textContent = v.summary;
      $$<HTMLElement>("[data-chips]", pv).forEach((ol) => (ol.hidden = ol.dataset.chips !== v.dir));
      $$("[data-pv-pick]", pv).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pvPick === v.dir)));
      showScene(0, true);
    }
  };
  const seek = (t: number) => {
    if (!video || !curVideo) return;
    const to = t + 0.05;
    pending = to;
    if (video.readyState === 0) {
      if (video.preload === "none") {
        video.preload = "metadata";
        video.load();
      }
    } else video.currentTime = to;
    showScene(sceneAt(to));
  };
  if (video) {
    video.addEventListener("loadedmetadata", () => {
      if (pending != null) video.currentTime = pending;
    });
    video.addEventListener("seeked", () => {
      pending = null;
      showScene(sceneAt(video.currentTime));
    });
    video.addEventListener("timeupdate", () => {
      if (pending == null && !video.paused) showScene(sceneAt(video.currentTime));
    });
    // 재생 중에는 현재 장면 줄을 알리지 않는다(02 5절). 사용자가 장면을 고를 때만
    video.addEventListener("play", () => {
      pending = null;
      scLabel?.setAttribute("aria-live", "off");
    });
    video.addEventListener("pause", () => scLabel?.setAttribute("aria-live", "polite"));
    video.addEventListener("error", () => video.closest(".pv-frame")?.classList.add("is-failed"), true);
    $("source", video)?.addEventListener("error", () => video.closest(".pv-frame")?.classList.add("is-failed"));
  }
  pv?.addEventListener("click", (e) => {
    const el = e.target as Element;
    const chip = el.closest<HTMLElement>("[data-scene]");
    if (chip && curVideo) {
      const sc = curVideo.scenes.find((s) => s.id === Number(chip.dataset.scene));
      if (sc) {
        seek(sc.start);
        setHash(`scene-${sc.id}`);
      }
      return;
    }
    const step = el.closest<HTMLButtonElement>("[data-scene-step]");
    if (step && curVideo) {
      const j = Math.max(0, Math.min(curVideo.scenes.length - 1, cur + Number(step.dataset.sceneStep)));
      seek(curVideo.scenes[j].start);
      setHash(`scene-${curVideo.scenes[j].id}`);
      if (step.disabled) $<HTMLButtonElement>(`[data-scene-step="${-Number(step.dataset.sceneStep)}"]`, pv)?.focus();
      return;
    }
    const pick = el.closest<HTMLElement>("[data-pv-pick]");
    if (pick) setVideo(pick.dataset.pvPick!);
  });

  // ---- 사진 칸 ----
  let k = ui.start;
  const refs = new Map<string, Array<{ id: string; section: string }>>();
  {
    let section = "";
    for (const el of $$(".prose h2, .prose .imgref[id], .prose .emb")) {
      if (el.tagName === "H2") {
        section = el.textContent ?? "";
        continue;
      }
      const m = el.dataset.media;
      if (!m || !el.id) continue;
      const arr = refs.get(m) ?? [];
      arr.push({ id: el.id, section });
      refs.set(m, arr);
    }
  }
  const showPhoto = (j: number, from: Element | null = null) => {
    if (!pp || !items.length) return;
    k = Math.max(0, Math.min(items.length - 1, j));
    const it = items[k];
    const frame = $<HTMLButtonElement>("[data-pp-open]", pp)!;
    if (it.video && ui.kind === "carousel") {
      frame.hidden = true;
      if (pv) pv.hidden = false;
      setVideo(it.video);
    } else {
      frame.hidden = false;
      if (ui.kind === "carousel" && pv) {
        pv.hidden = true;
        video?.pause();
      }
      const src = pictureOf(k);
      if (src) {
        const c = src.cloneNode(true) as HTMLElement;
        for (const s of c.querySelectorAll("source, img")) if (s.hasAttribute("sizes")) s.setAttribute("sizes", PANE_SIZES);
        const img = c.querySelector("img");
        if (img) img.loading = "eager";
        if (c.tagName === "VIDEO") {
          c.setAttribute("autoplay", "");
          if (reduceMotion()) c.removeAttribute("autoplay");
          // 저절로 도는 GIF 루프는 5초 안에 멈춘다(WCAG 2.2.2, media.ts와 같은 규칙, 8-5)
          else window.setTimeout(() => (c as HTMLVideoElement).pause(), 5000);
        }
        frame.replaceChildren(c);
      }
      frame.setAttribute("aria-label", `${it.label} 크게 보기`);
    }
    $("[data-pp-n]", pp)!.textContent = it.label;
    $("[data-pp-s]", pp)!.textContent = it.video ? "영상" : it.gif ? "GIF" : it.text == null ? "" : it.text ? "글자 있음" : "글자 없음";
    $("[data-pp-of]", pp)!.textContent = `${k + 1} / ${items.length}`;
    $<HTMLButtonElement>('[data-pp-step="-1"]', pp)!.disabled = k === 0;
    $<HTMLButtonElement>('[data-pp-step="1"]', pp)!.disabled = k === items.length - 1;
    const rs = refs.get(it.m) ?? [];
    const back = $("[data-pp-back]", pp)!;
    back.innerHTML = rs.length
      ? `<span>본문</span>${rs.map((r) => `<a href="#${r.id}">${esc(r.section || "위치")}</a>`).join("")}`
      : `<span>본문에서 번호로 가리키지 않는 ${ui.kind === "blog" ? "사진" : "슬라이드"}</span>`;
    $$("[data-pp-go]", pp).forEach((b) => {
      const n = Number(b.dataset.ppGo);
      b.setAttribute("aria-current", String(n === k));
      // 띠의 현재 장 ±4는 바로 받는다(스크롤 영역 안 lazy 사진이 늦게 떠 빈 칸으로 보이지 않게, 7-8b)
      if (Math.abs(n - k) <= 4) for (const img of b.querySelectorAll("img")) if (img.loading !== "eager") img.loading = "eager";
    });
    const cb = $<HTMLElement>(`[data-pp-go="${k}"]`, pp);
    const strip = cb?.closest<HTMLElement>(".pp-strip");
    if (cb && strip) strip.scrollTo({ left: cb.offsetLeft - strip.clientWidth / 2 + cb.offsetWidth / 2, behavior: reduceMotion() ? "auto" : "smooth" });
    target(from);
  };
  const hashOf = (it: UiItem) => (ui.kind === "blog" ? `img-${it.n}` : `slide-${it.n}`);
  pp?.addEventListener("click", (e) => {
    const el = e.target as Element;
    const go = el.closest<HTMLElement>("[data-pp-go]");
    if (go) {
      showPhoto(Number(go.dataset.ppGo));
      setHash(hashOf(items[k]));
      return;
    }
    const st = el.closest<HTMLButtonElement>("[data-pp-step]");
    if (st) {
      showPhoto(k + Number(st.dataset.ppStep));
      setHash(hashOf(items[k]));
      if (st.disabled) $<HTMLButtonElement>(`[data-pp-step="${-Number(st.dataset.ppStep)}"]`, pp)?.focus();
      return;
    }
    if (el.closest("[data-pp-open]")) {
      openViewer(galleryItems(), k, { title: ui.title, onMove: (i) => showPhoto(i) });
      return;
    }
    const a = el.closest<HTMLAnchorElement>(".pp-back a");
    if (a) {
      e.preventDefault();
      const t = document.getElementById(a.getAttribute("href")!.slice(1));
      if (!t) return;
      target(t);
      t.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
      t.focus({ preventScroll: true });
    }
  });
  pane?.addEventListener("click", (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[role="tab"]');
    if (t) setTab(t.id === "tab-pv" ? "pv" : "ph");
  });

  // ---- 좁은 화면: 장면 대화상자 ----
  const sceneDialog = (v: UiVideo, t: number) => {
    const sc = v.scenes.find((s) => t + 0.05 >= s.start && t + 0.05 < s.end) ?? v.scenes[0];
    if (!sc) return;
    const note = ui.kind === "reel" && v.dir === "." ? ui.notes[String(sc.id)] : undefined;
    const back = document.activeElement as HTMLElement | null;
    const dlg = document.createElement("dialog");
    dlg.className = "viewer scene-dlg";
    dlg.setAttribute("aria-labelledby", "scene-dlg-h");
    dlg.innerHTML = `<div class="viewer-in">
      <div class="viewer-head"><h2 id="scene-dlg-h">장면 ${sc.id}</h2><button class="tool viewer-close" type="button" aria-label="닫기"><span class="ic i-x" aria-hidden="true"></span></button></div>
      <div class="viewer-photo"><video controls playsinline preload="metadata" ${v.poster ? `poster="${esc(v.poster)}"` : ""} aria-label="${esc(`장면 ${sc.id}부터, ${v.label}`)}"><source src="${esc(v.src)}#t=${t}" type="video/mp4"></video></div>
      <div class="viewer-side"><p class="status num">${mmss(sc.start)}~${mmss(sc.end)}, ${esc(v.label)}</p>
      ${note ? `<p class="sub-text">${esc(note.sub)}</p><p class="status">${esc(note.screen)}</p>` : ""}
      <details><summary>화면 글자 인식 결과</summary><p class="ocr">${esc(sc.ocr ?? "읽힌 글자가 없습니다.")}</p></details></div></div>`;
    document.body.append(dlg);
    trapTab(dlg);
    dlg.addEventListener("close", () => {
      $<HTMLVideoElement>("video", dlg)?.pause();
      dlg.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || (e.target as Element).closest(".viewer-close")) dlg.close();
    });
    dlg.showModal();
    $<HTMLButtonElement>(".viewer-close", dlg)!.focus();
  };

  // ---- 본문 참조 ----
  const goScene = (v: UiVideo, t: number, from: Element | null) => {
    if (narrow()) {
      sceneDialog(v, t);
      return;
    }
    if (ui.kind === "carousel") {
      const slide = items.find((it) => it.video === v.dir);
      if (slide) showPhoto(slide.k);
    }
    setTab("pv");
    setVideo(v.dir);
    scLabel?.setAttribute("aria-live", "polite");
    seek(t);
    const j = sceneAt(t + 0.05);
    if (v.scenes[j]) setHash(`scene-${v.scenes[j].id}`);
    target(from);
    flash();
  };
  const goPhoto = (it: UiItem, from: Element | null) => {
    if (narrow()) {
      openViewer(galleryItems(), it.k, { title: ui.title });
      return;
    }
    setTab("ph");
    showPhoto(it.k, from);
    setHash(hashOf(it));
    flash();
  };
  document.addEventListener("click", (e) => {
    const el = e.target as Element;
    const pf = el.closest<HTMLElement>("[data-page-full], .page-full");
    if (pf && ui.pageFull) {
      openPageFull(base, ui.pageFull.m, ui.pageFull.tiles, ui.title);
      return;
    }
    const ref = el.closest<HTMLElement>(".prose button.seek, .prose button.imgref, .prose button.emb");
    if (ref) {
      const m = ref.dataset.media ?? "";
      if (ref.classList.contains("seek")) {
        const v = videoByM.get(m);
        if (v) goScene(v, Number(ref.dataset.t ?? 0), ref);
        return;
      }
      const it = byM.get(m);
      if (it) return goPhoto(it, ref);
      const kf = kfScene.get(m);
      if (kf) {
        const v = videoByDir.get(kf.dir);
        const sc = v?.scenes.find((s) => s.id === kf.id);
        if (v && sc) goScene(v, sc.start, ref);
        return;
      }
      // 표지·자막 프레임 등 칸 목록에 없는 사진: 그 한 장만 크게 보기
      const own = ref.querySelector("picture, video");
      const label = ref.getAttribute("aria-label")?.replace(/ 보기$/, "") || ref.textContent || "사진";
      openViewer([{ label: ui.extra?.[m]?.label ?? label, source: () => own ?? extraEl(m), path: ui.paths[m] ?? null }], 0, { title: ui.title });
      return;
    }
    const g = el.closest<HTMLElement>("[data-gal]");
    if (g) openViewer(galleryItems(), Number(g.dataset.gal), { title: ui.title, onMove: (i) => showPhoto(i) });
  });

  // ---- 첫 상태: 해시로 들어오면 칸만 맞추고 스크롤하지 않는다 ----
  const h = decodeURIComponent(location.hash.slice(1));
  let m: RegExpExecArray | null;
  if (pp && items.length) {
    const want = (m = /^img-(\d{3})$/.exec(h)) ? items.find((it) => ui.kind === "blog" && it.n === m![1]) : (m = /^slide-(\d+)$/.exec(h)) ? items.find((it) => ui.kind !== "blog" && it.n === m![1]) : null;
    showPhoto(want ? want.k : ui.start);
  }
  if (curVideo && (m = /^scene-(\d+)$/.exec(h))) {
    const main = videoByDir.get(".") ?? curVideo;
    const sc = main.scenes.find((s) => s.id === Number(m![1]));
    if (sc) {
      setTab("pv");
      setVideo(main.dir);
      showScene(main.scenes.indexOf(sc), true);
      seek(sc.start);
    }
  } else if (curVideo) showScene(0, true);
}
