// 콘텐츠 컬렉션 (03 2절). glob() 로더가 레포의 원본 폴더를 직접 읽는다(base는 site/ 기준 상대 경로).
// id는 파일명 원형: 기본 generateId(github-slugger)는 인스타 shortcode 대소문자를 없앤다(W3).
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { SCHEMAS } from "./lib/schemas.ts";

const keepCase = ({ entry }: { entry: string }) => entry.replace(/\.md$/, "").normalize("NFC");
const folderId = ({ entry }: { entry: string }) => entry.replace(/\/draft\.md$/, "").normalize("NFC");

const wiki = (dir: string) => glob({ base: `../wiki/${dir}`, pattern: "*.md", generateId: keepCase });

export const collections = {
  posts: defineCollection({ loader: wiki("posts"), schema: SCHEMAS.posts }),
  influencers: defineCollection({ loader: wiki("influencers"), schema: SCHEMAS.influencers }),
  products: defineCollection({ loader: wiki("products"), schema: SCHEMAS.products }),
  overviews: defineCollection({ loader: wiki("overviews"), schema: SCHEMAS.overviews }),
  company: defineCollection({ loader: wiki("company"), schema: SCHEMAS.company }),
  drafts: defineCollection({ loader: glob({ base: "../outputs", pattern: "*/draft.md", generateId: folderId }), schema: SCHEMAS.drafts }),
};
