import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

const WORK_DIR = "src/content/work";

const contentFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? contentFiles(join(dir, entry.name))
      : /\.mdx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

/** Every case study's URL, from the files in src/content/work/. */
export const caseStudies = contentFiles(WORK_DIR).map(
  (file) => `/work/${relative(WORK_DIR, file).replace(/\.mdx?$/, "")}/`,
);

export const routes = ["/", "/work/", "/about/", ...caseStudies];
