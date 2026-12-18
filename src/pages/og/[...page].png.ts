import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import { type OgCard, renderOgImage } from "../../lib/og-image";
import { PAGES, workCard } from "../../lib/seo";

// One share image per page: /og/index.png, /og/work.png, /og/work/<id>.png…
export const getStaticPaths = (async () => {
  const work = await getCollection("work");
  return [
    ...Object.entries(PAGES).map(([page, { card }]) => ({
      params: { page },
      props: { card },
    })),
    ...work.map((entry) => ({
      params: { page: `work/${entry.id}` },
      props: { card: workCard(entry) },
    })),
  ];
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ card: OgCard }> = async ({ props }) =>
  new Response(new Uint8Array(await renderOgImage(props.card)), {
    headers: { "Content-Type": "image/png" },
  });
