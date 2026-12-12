// 바나플레이스 웹 위키 (06 3절). 정적 출력, 모든 내부 주소는 import.meta.env.BASE_URL 기준.
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import { vpMarkdownProcessor } from "./src/lib/markdown.ts";
import { DEFAULT_BASE } from "./src/lib/site-base.ts";

const base = process.env.VP_BASE ?? DEFAULT_BASE; // 레포 이름 contents-wiki(W16 변경, 7-13). src/lib/site-base.ts
const here = path.dirname(fileURLToPath(import.meta.url));
// VP_DIST: 출력 폴더 이름(기본 dist). check.mjs·media.mjs --publish와 같은 값. 여러 빌드를 나란히 돌릴 때 캐시도 따로 둔다
const dist = process.env.VP_DIST;

/** dev 서버 전용: /m/{id}-{변형}을 site/.cache/media에서 바로 준다(빌드에서는 6b 단계가 dist/m으로 복사) */
const devMedia = {
  name: "vp-dev-media",
  configureServer(server) {
    const dir = path.join(here, ".cache", "media");
    const TYPES = { avif: "image/avif", webp: "image/webp", mp4: "video/mp4" };
    server.middlewares.use((req, res, next) => {
      const name = /\/m\/([0-9a-f]{20}-[\w.]+)$/.exec(decodeURIComponent((req.url ?? "").split("?")[0]))?.[1];
      const file = name ? path.join(dir, name) : "";
      if (!name || !existsSync(file)) return next();
      res.setHeader("Content-Type", TYPES[name.split(".").pop()] ?? "application/octet-stream");
      res.setHeader("Content-Length", statSync(file).size);
      createReadStream(file).pipe(res);
    });
  },
};

export default defineConfig({
  site: process.env.VP_SITE ?? "https://sguys99.github.io",
  base,
  output: "static",
  // dev 서버는 /_data/*.vpe 같은 파일 엔드포인트를 끝 / 없이 받도록 ignore(빌드 출력은 always)
  trailingSlash: process.argv.includes("dev") ? "ignore" : "always",
  ...(dist ? { outDir: `./${dist}`, cacheDir: `./node_modules/.astro-${dist}` } : {}),
  build: { format: "directory", assets: "_astro" },
  markdown: { processor: vpMarkdownProcessor({ base }) },
  devToolbar: { enabled: false },
  // 페이지 사이 이동은 일반 링크(02 2절). 미리 받기는 하지 않는다
  prefetch: false,
  vite: { plugins: [devMedia] },
});
