import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import satori from "satori";
import sharp from "sharp";

/**
 * Share images (Open Graph / Twitter cards), drawn at build time with satori
 * (layout + text to SVG) and sharp (SVG to PNG). Same colours and fonts as
 * the site, so every page gets a card that matches it.
 */

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export interface OgCard {
  /** Small label above the title, e.g. "Case study · 2024". */
  eyebrow: string;
  title: string;
  description?: string;
}

const require = createRequire(import.meta.url);
const fontFile = (pkg: string, file: string) =>
  readFile(require.resolve(`@fontsource/${pkg}/files/${file}`));

// satori reads TTF, OTF and WOFF (not WOFF2), so the static Fontsource
// packages are used here; the site itself loads the variable WOFF2 fonts.
let fonts: Promise<Parameters<typeof satori>[1]["fonts"]> | undefined;
const loadFonts = () =>
  (fonts ??= Promise.all([
    fontFile("space-grotesk", "space-grotesk-latin-600-normal.woff"),
    fontFile("inter", "inter-latin-400-normal.woff"),
    fontFile("inter", "inter-latin-500-normal.woff"),
  ]).then(([display, body, bodyMedium]) => [
    { name: "Space Grotesk", data: display, weight: 600, style: "normal" },
    { name: "Inter", data: body, weight: 400, style: "normal" },
    { name: "Inter", data: bodyMedium, weight: 500, style: "normal" },
  ]));

const LOGO = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" rx="20" fill="#5500FF"/><path d="M64 192L48 160L64 128L80 96L96 64H128L144.002 96L160.002 128H128L112 96L96 128L80 160H112L96 192H64Z" fill="#fff"/><path d="M160.002 128L176 96H144.002L160.002 64H192.002L208 96L192.002 128L176 160L160.002 192H128L112 160L96.0001 128H128L144.002 160L160.002 128Z" fill="#fff"/></svg>`,
).toString("base64")}`;

// A minimal element factory in the shape satori expects (no React needed).
type Node = { type: string; props: Record<string, unknown> };
const h = (
  type: string,
  props: Record<string, unknown>,
  ...children: (Node | string | false | undefined)[]
): Node => ({
  type,
  props: { ...props, children: children.filter(Boolean) },
});

const card = ({ eyebrow, title, description }: OgCard) =>
  h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        // satori sizes boxes without padding by default, which pushed the
        // footer off the card.
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: "64px 72px",
        backgroundColor: "#0c0b12",
        backgroundImage: [
          "radial-gradient(circle at 92% -8%, rgba(112,40,255,0.55), transparent 48%)",
          "radial-gradient(circle at 4% 0%, rgba(255,111,174,0.28), transparent 38%)",
          "radial-gradient(circle at 60% 120%, rgba(79,216,200,0.2), transparent 45%)",
        ].join(", "),
        color: "#faf9fc",
        fontFamily: "Inter",
      },
    },
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 18 } },
      h("img", { src: LOGO, width: 52, height: 52 }),
      h(
        "div",
        { style: { fontSize: 28, fontWeight: 500, color: "#e7e4ef" } },
        "Nemanja Manojlovic",
      ),
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flexGrow: 1,
        },
      },
      h(
        "div",
        {
          style: {
            fontSize: 26,
            fontWeight: 500,
            color: "#b48fff",
            textTransform: "uppercase",
            letterSpacing: 3,
          },
        },
        eyebrow,
      ),
      h(
        "div",
        {
          style: {
            marginTop: 18,
            fontFamily: "Space Grotesk",
            fontWeight: 600,
            fontSize: title.length > 40 ? 62 : 76,
            lineHeight: 1.05,
            letterSpacing: -1.5,
            maxWidth: 1000,
          },
        },
        title,
      ),
      description &&
        h(
          "div",
          {
            style: {
              marginTop: 24,
              fontSize: 30,
              lineHeight: 1.4,
              color: "#a7a2b6",
              maxWidth: 940,
            },
          },
          description,
        ),
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 24,
          color: "#7b768c",
        },
      },
      h("div", {}, "nemanjamanojlovic.com"),
      h("div", {
        style: {
          width: 220,
          height: 6,
          borderRadius: 3,
          backgroundImage: "linear-gradient(90deg, #7028ff, #ff6fae)",
        },
      }),
    ),
  );

export const renderOgImage = async (input: OgCard) => {
  const svg = await satori(card(input) as never, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: await loadFonts(),
  });
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
};
