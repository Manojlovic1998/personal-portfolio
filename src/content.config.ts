import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const work = defineCollection({
  // Entry ids mirror the file path (e.g. "nebulr/nblocks"), keeping URLs unchanged.
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/work" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    publishDate: z.coerce.date(),
    tags: z.array(z.string()),
    img: z.string().optional(),
    img_preview: z.string().optional(),
    img_alt: z.string().optional(),
  }),
});

export const collections = { work };
