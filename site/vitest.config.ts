// 단위 테스트(vitest). Astro 설정 없이 src/lib만 시험한다. 실제 위키를 읽는 시험은 레포 루트를 찾아 쓴다.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
