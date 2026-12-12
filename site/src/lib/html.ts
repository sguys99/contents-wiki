// 빌드에서 만든 hast 요소를 Astro 템플릿에 넣는 글자로 (7-8). 사진 마크업은 변환기와 같은 함수(picture)를 쓴다.
import { toHtml } from "hast-util-to-html";
import type { ElementContent } from "hast";
import { picture, gifLoop } from "./remark-vp-wiki.ts";
import type { ResolvedMedia } from "./media.ts";

export const hastHtml = (el: ElementContent) => toHtml(el);

/**
 * <picture> HTML. 틀(.frame)은 부르는 쪽이 감싸므로 기본은 클래스 없음. 움직이는 GIF는 MP4 루프(06 4.2).
 * opts.still: 움직이는 GIF도 첫 프레임 정지 화면(포스터와 같은 480 WebP)으로. 미디어 칸 띠의 작은 칸용(7-8b)
 */
export function pictureHtml(base: string, m: ResolvedMedia, alt: string, opts: { eager?: boolean; loading?: "eager" | "lazy"; still?: boolean; sizes?: string; className?: string[] } = {}): string {
  if (m.media?.recipe === "gif" && m.media.animated && !opts.still) return toHtml(gifLoop(base, m, alt));
  const el = picture(base, m, alt, { ...opts, className: opts.className ?? [] }) as { properties: Record<string, unknown> };
  if (!opts.className?.length) delete el.properties.className;
  return toHtml(el as ElementContent);
}
