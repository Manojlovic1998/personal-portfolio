import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const work = defineCollection({
  // Entry ids mirror the file path (e.g. "nebulr/nblocks"), keeping URLs unchanged.
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/work" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string(),
      publishDate: z.coerce.date(),
      tags: z.array(z.string()),
      /** Cover image at the top of the case study. */
      img: image().optional(),
      /** Logo shown on the project cards. */
      img_preview: image().optional(),
      /** Alt text for the cover image. */
      img_alt: z.string().optional(),
    }),
});

export const collections = { work };
