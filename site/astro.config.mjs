// 바나플레이스 웹 위키 (06 3절). 정적 출력, 모든 내부 주소는 import.meta.env.BASE_URL 기준.
import { defineConfig } from "astro/config";
import { vpMarkdownProcessor } from "./src/lib/markdown.ts";

const base = process.env.VP_BASE ?? "/contents-wiki-site"; // public 레포 이름(W16, 7-13 확정)

export default defineConfig({
  site: process.env.VP_SITE ?? "https://sguys99.github.io",
  base,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory", assets: "_astro" },
  markdown: { processor: vpMarkdownProcessor({ base }) },
  devToolbar: { enabled: false },
  // 페이지 사이 이동은 일반 링크(02 2절). 미리 받기는 하지 않는다
  prefetch: false,
});
