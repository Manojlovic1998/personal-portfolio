import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { SITE_NAME, plainTitle } from "../lib/seo";

// Feed of the case studies. Blog posts have their own feed on Hashnode.
export const GET: APIRoute = async ({ site }) => {
  const work = (await getCollection("work")).sort(
    (a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf(),
  );
  return rss({
    title: `${SITE_NAME}: Work`,
    description: "New case studies from Nemanja Manojlovic's portfolio.",
    site: site!,
    items: work.map((entry) => ({
      title: plainTitle(entry.data.title),
      description: entry.data.description.trim(),
      pubDate: entry.data.publishDate,
      link: `${import.meta.env.BASE_URL}work/${entry.id}/`,
      categories: entry.data.tags,
    })),
  });
};
