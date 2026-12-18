import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  site: "https://nemanjamanojlovic.com",
  integrations: [mdx()],
  vite: {
    plugins: [tailwindcss()],
  },
});
