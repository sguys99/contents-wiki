// /_data/posts.vpe, /_data/board.vpe, /_data/versions.json (03 6절, 7-9).
// 밑줄로 시작하는 폴더는 Astro 페이지 경로에서 빠지므로 매개변수로 만든다. 바이트는 data-files.ts가 만든다.
import type { APIRoute, GetStaticPaths } from "astro";
import { dataBundle } from "../../lib/data-files.ts";

export const getStaticPaths = (async () => {
  const { files } = await dataBundle(import.meta.env.BASE_URL);
  return [...files.keys()].map((file) => ({ params: { dir: "_data", file } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const { files } = await dataBundle(import.meta.env.BASE_URL);
  const body = files.get(String(params.file));
  if (!body) return new Response(null, { status: 404 });
  const type = String(params.file).endsWith(".json") ? "application/json" : "application/octet-stream";
  return new Response(body as unknown as BodyInit, { headers: { "Content-Type": type } });
};
