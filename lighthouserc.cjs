// Lighthouse CI: audits the built site (dist/) on every pull request.
// Run locally with `npm run build && npm run lighthouse` (set CHROME_PATH if
// Chrome isn't where Lighthouse looks for it).
// CI machines have no GPU, so this measures the first load with the 3D
// posters (see src/three/core/gpu.ts), not the live 3D scenes.
module.exports = {
  ci: {
    collect: {
      staticDistDir: "./dist",
      url: [
        "http://localhost/",
        "http://localhost/work/",
        "http://localhost/about/",
        "http://localhost/work/nebulr/nblocks/",
      ],
      numberOfRuns: 3,
      settings: {
        // Default mobile emulation with simulated slow 4G.
        chromeFlags: "--no-sandbox --headless=new",
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: 0.9 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.95 }],
        "categories:seo": ["error", { minScore: 0.95 }],
      },
    },
    upload: { target: "filesystem", outputDir: "./.lighthouseci/reports" },
  },
};
