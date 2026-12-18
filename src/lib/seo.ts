import type { CollectionEntry } from "astro:content";
import type { OgCard } from "./og-image";

/**
 * Titles, descriptions and share-card text for the site's fixed pages, in
 * one place so the pages and their generated share images agree.
 */
export const SITE_NAME = "Nemanja Manojlovic";

export const PAGES = {
  index: {
    title: "Nemanja Manojlovic | Software Engineer in Stockholm",
    description:
      "Nemanja Manojlovic is a software engineer in Stockholm, Sweden, building enterprise messaging platforms at HORISEN with Angular and TypeScript, plus open-source developer tools and accessible UI libraries.",
    card: {
      eyebrow: "Software engineer · Stockholm",
      title: "Hello, my name is Nemanja Manojlovic",
      description:
        "Software engineer at HORISEN, building with Angular and TypeScript. Selected work, writing and more.",
    },
  },
  work: {
    title: "My Work | Nemanja Manojlovic",
    description:
      "Selected projects by Nemanja Manojlovic: case studies of client work and products, from development to project planning and CI/CD.",
    card: {
      eyebrow: "Work",
      title: "Selected projects",
      description:
        "See my most recent projects to get an idea of my past experience.",
    },
  },
  about: {
    title: "About | Nemanja Manojlovic",
    description:
      "About Nemanja Manojlovic: background, experience, skills and hobbies of a software engineer based in Stockholm, Sweden.",
    card: {
      eyebrow: "About",
      title: "Nemanja Manojlovic",
      description: "Background, experience, skills and hobbies.",
    },
  },
} satisfies Record<
  string,
  { title: string; description: string; card: OgCard }
>;

/** Case-study titles may start with an emoji; leave it out of titles and cards. */
export const plainTitle = (title: string) =>
  title.replace(/^\p{Extended_Pictographic}\s*/u, "");

export const workCard = (entry: CollectionEntry<"work">): OgCard => ({
  eyebrow: `Case study · ${entry.data.publishDate.getFullYear()}`,
  title: plainTitle(entry.data.title),
  description: entry.data.description.trim(),
});

/** Where the generated share image for a page lives (see src/pages/og/). */
export const ogImagePath = (key: string) =>
  `${import.meta.env.BASE_URL}og/${key}.png`;
