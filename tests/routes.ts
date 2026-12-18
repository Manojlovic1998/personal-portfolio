import { readFileSync, readdirSync } from "node:fs";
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

const toRoute = (file: string) =>
  `/work/${relative(WORK_DIR, file).replace(/\.mdx?$/, "")}/`;

/** Every case study's URL, from the files in src/content/work/. */
export const caseStudies = contentFiles(WORK_DIR).map(toRoute);

/** Case studies that show a 3D view (they use one of the *3D*.astro components). */
export const caseStudiesWith3D = contentFiles(WORK_DIR)
  .filter((file) => /3D\w*\.astro/.test(readFileSync(file, "utf8")))
  .map(toRoute);

export const routes = ["/", "/work/", "/about/", ...caseStudies];
