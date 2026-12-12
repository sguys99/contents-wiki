// zod 스키마 (03 3절). 기준은 .claude/skills/write-wiki/references/schema.md 2·3절이고 이 파일은 그 복사본이다.
// 둘이 다르면 schema.md를 먼저 고치고 여기와 scripts/lint_wiki.py를 함께 고친다.
// 모든 객체는 .strict()(L2). null 허용 키도 키는 있어야 하므로 .optional()을 쓰지 않는다(schema.md 1절 2).
import { z } from "astro/zod";

// YAML의 따옴표 없는 날짜는 Date(UTC 자정)로 읽힌다 → "YYYY-MM-DD" 문자열로 되돌린다
const isoDate = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
);
const wikiRef = (kind: string) => z.string().regex(new RegExp(`^\\[\\[wiki/${kind}/[^\\]|#]+\\]\\]$`));
export const STEM = /^(\d{8})-(blog-[a-z0-9_-]+-\d+|insta-[a-z0-9._]+-[A-Za-z0-9_-]+)$/;
const uniq = <T extends z.ZodType>(t: T) => z.array(t).refine((a) => new Set(a).size === a.length, "중복 항목");
const shortTitle = z.string().refine((s) => {
  const n = s.normalize("NFC");
  return [...n].length <= 24 && n === n.trim() && !/[\n"'“”‘’!?]/.test(n) && !/[\p{So}️]/u.test(n);
}, "L30 short_title");

export const CONTENT_TYPES = ["recipe", "review", "promo", "lifestyle", "gift", "info"] as const;

type PostShape = {
  stem: string;
  platform: "blog" | "insta";
  format: string;
  published_at: string;
  collected_at: string;
  date_source: string;
  content_type: string;
  dish: string | null;
  notion_url: string | null;
  campaign_no: number | null;
  route: string | null;
  sponsored_qty: number | null;
  raw: string;
};

/** C1(한 항목 안에서 보는 부분), C2~C6, C8. C1의 본문 조건(## 레시피)과 C7(허브 handles)은 빌드 점검 E3·E1 */
export function postRules(p: PostShape, ctx: z.RefinementCtx) {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (p.content_type === "recipe" && p.dish === null) issue("C1: recipe이면 dish가 필요합니다");
  if (p.platform === "blog" && p.format !== "blog-post") issue("C2: blog이면 format은 blog-post");
  if (p.platform === "insta" && !["carousel", "reel", "single-image"].includes(p.format)) issue("C3: insta format");
  if (p.date_source === "collected" && p.published_at !== p.collected_at) issue("C4: 수집일 대체면 published_at == collected_at");
  const m = STEM.exec(p.stem);
  if (m && m[1] !== p.published_at.replaceAll("-", "")) issue("C5: stem 날짜와 published_at이 다릅니다");
  if (m && !m[2].startsWith(`${p.platform}-`)) issue("C6: stem 플랫폼과 platform이 다릅니다");
  if (p.raw !== `raw/${p.platform}/${p.stem}/`) issue("C6: raw는 raw/{platform}/{stem}/");
  if (p.notion_url === null && (p.campaign_no !== null || p.route !== null || p.sponsored_qty !== null))
    issue("C8: notion_url이 null이면 campaign_no·route·sponsored_qty도 null");
}

export const post = z
  .object({
    type: z.literal("post"),
    title: z.string().nullable(),
    short_title: shortTitle, // 필수(Y), L30
    stem: z.string().regex(STEM),
    platform: z.enum(["blog", "insta"]),
    format: z.enum(["blog-post", "carousel", "reel", "single-image"]),
    url: z.url(),
    published_at: isoDate,
    collected_at: isoDate,
    date_source: z.enum(["published", "collected"]),
    influencer: wikiRef("influencers"),
    products: uniq(z.string()), // slug 실재는 빌드 점검 E1
    content_type: z.enum(CONTENT_TYPES),
    tags: uniq(z.string().regex(/^[^#\s]+$/)),
    dish: z.string().nullable(),
    campaign_no: z.number().int().positive().nullable(),
    route: z.string().nullable(),
    sponsored_qty: z.number().int().positive().nullable(),
    notion_url: z.url().nullable(),
    disclosure: z.boolean().nullable(),
    metrics: z
      .object({ likes: z.number().int().nullable(), comments: z.number().int().nullable(), views: z.number().int().nullable() })
      .strict(),
    raw: z.string().regex(/^raw\/(blog|insta)\/[^/]+\/$/),
  })
  .strict()
  .superRefine(postRules);

export const influencer = z
  .object({
    type: z.literal("influencer"),
    slug: z.string().regex(/^[a-z0-9._-]+$/),
    display_name: z.string().nullable(),
    handles: z
      .object({ blog: z.string().nullable(), insta: z.string().nullable() })
      .strict()
      .refine((h) => h.blog !== null || h.insta !== null, "L14"),
  })
  .strict();

export const product = z
  .object({
    type: z.literal("product"),
    slug: z.string(),
    brand: z.string(),
    name: z.string(),
    category: z.enum(["엑스트라버진 올리브오일", "발사믹 식초"]),
    sizes: z.array(z.string()).min(1),
    prices: z.record(z.string(), z.number().int().nullable()),
    aliases: z.array(z.string()).min(1),
    notion_tag: z.enum(["트로피코", "EG200", "MG200"]).nullable(),
  })
  .strict()
  .refine((p) => {
    const keys = Object.keys(p.prices).sort();
    const sizes = [...p.sizes].sort();
    return keys.length === sizes.length && keys.every((k, i) => k === sizes[i]);
  }, "L16: prices 키 집합 == sizes");

export const overview = z
  .object({ type: z.literal("overview"), title: z.string(), updated_at: isoDate, sources: uniq(z.string().regex(STEM)).min(1) })
  .strict();

export const company = z
  .object({
    type: z.literal("company"),
    slug: z.string(),
    name: z.string(),
    updated_at: isoDate,
    sources: z.array(z.string().startsWith("references/")).min(1),
  })
  .strict();

// create-content SKILL.md 5절
export const draft = z
  .object({
    type: z.literal("draft"),
    output: z.enum(["blog", "carousel", "caption", "reel", "detail", "ad"]),
    products: z.array(z.string()),
    topic: z.string(),
    created_at: isoDate,
    status: z.literal("draft"),
    handoff: z.string(),
  })
  .strict();

export const SCHEMAS = { posts: post, influencers: influencer, products: product, overviews: overview, company, drafts: draft } as const;
