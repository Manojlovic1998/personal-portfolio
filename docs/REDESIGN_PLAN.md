# Portfolio v2: Migration and Rebuild Plan

Integration branch: `v2` (release candidate for GitHub Pages; `main` stays the live site until launch)
Base framework: **Astro** (kept)
Status: **Phases 1–3 done** (stack upgrade; shared 3D engine; design system and every page restyled). **Phase 4 core done**: avatar clips, reactions and scroll choreography, theme-aware 3D lighting, project-model interactions and the interactive background. Open: NorthWhistle screen cycling (needs app screenshots), card-to-page 3D transition and the stretch items; then Phase 5.

### Branching

- `main`: the live site. Untouched until launch.
- `v2`: the new site. Each piece of work lands here through a pull request, so `v2` always builds and can be previewed.
- `feature/<topic>`: one branch and one PR into `v2` per piece of work, always branched from the latest `v2`. PRs are not stacked: a PR based on another feature branch merges into that branch, not into `v2`, unless the first branch is deleted before it merges.

---

## 1. Where the site is today

| Area         | Current                                                           | Latest available (Dec 2026)                                                               |
| ------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Astro        | 3.0                                                               | 7.5                                                                                       |
| @astrojs/mdx | 1.1                                                               | 8.2                                                                                       |
| Tailwind     | 3.3 via `@astrojs/tailwind` (deprecated)                          | 4.3 via `@tailwindcss/vite`, CSS-first config                                             |
| three.js     | r156                                                              | r187 (WebGPU renderer with automatic WebGL2 fallback, TSL shaders)                        |
| Dates        | `moment` (in maintenance mode)                                    | `Intl.DateTimeFormat`, no dependency needed                                               |
| Blog         | Hashnode GraphQL fetched **at build time** with `graphql-request` | same API, plain `fetch`                                                                   |
| Deploy       | `withastro/action@v0`, `checkout@v3`, `deploy-pages@v2`, Node 20  | latest majors of `withastro/action`, `actions/checkout`, `actions/deploy-pages`; Node 22+ |

Last content commit: March 2024.

### Pages and content

- `/` Hero + 3D avatar, Skills strip, Selected Work (4 latest), Blog Posts (Hashnode), Hobbies photo grid
- `/about` long-form CV-style page (8 sections)
- `/work` all projects, `/work/[...slug]` project pages from the `work` content collection (2 `.md` + 2 `.mdx`)
- `/404`
- Newsletter popup posting to a Cloudflare Worker
- Dark/light theme toggle, custom "pop" reveal animation via IntersectionObserver

### Three.js today

Three scenes, each with its **own** `WebGLRenderer`, loop and `OrbitControls`:

| Component                  | Model                                                                      | Interaction                                                   |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `Avatar3D`                 | `avatarAnim.glb` (1.7 MB, 1 Mixamo idle clip, 17 textures, no compression) | neck/waist bones follow the mouse on desktop; orbit on mobile |
| `Nblocks3DLogo`            | `nblocks.glb` (115 KB, Draco, glass/transmission material)                 | auto-rotate + orbit                                           |
| `Northwhistle3DPhoneMocup` | `northwhistle.glb` (425 KB, Draco)                                         | auto-rotate + orbit                                           |

### Problems found in the current code

1. **Wrong canvas targeted.** Every scene calls `document.getElementsByClassName("scene")[0]`, so on a page with more than one scene they all change the touch-action of the _first_ canvas.
2. **Render loops never pause.** All scenes render 60 fps forever, even off-screen or in a background tab.
3. **One WebGL context per scene.** Costly on phones; browsers cap the number of live contexts.
4. **Leaks.** `Resizer` and `matchMedia` listeners are never removed; nothing is disposed.
5. **Bone tracking snaps.** Neck/waist rotation is set directly from the mouse with no easing, and the clamp returns `+limit` for both directions (`degrees.x < -limit` becomes `+limit`).
6. **Uncapped pixel ratio.** `setPixelRatio(window.devicePixelRatio)` renders 9x the pixels on 3x phones.
7. **Third-party decoder.** Draco decoder is pulled from `gstatic.com` at runtime.
8. **Avatar is not optimized.** 1.7 MB with uncompressed geometry and PNG/JPG textures.
9. **No reduced-motion or no-WebGL fallback.**
10. **Blog posts go stale.** They only refresh when something is pushed.
11. Images are plain `<img>` from `public/`, so no responsive `srcset` and no width/height (layout shift).

---

## 2. Goals for v2

1. Modern stack: latest Astro, Tailwind 4, three.js, TypeScript strict.
2. A fresh visual identity (not a reskin): bolder typography, a 3D-first hero, motion with purpose.
3. **Keep and upgrade the three.js visuals** and make them _interactive_: things you click, drag, hover or scroll should cause something to happen in 3D.
4. Fast anyway: Lighthouse ≥ 90 performance on mobile, ≥ 95 a11y/SEO/best-practices. 3D never blocks first paint.
5. Accessible: works without WebGL, respects `prefers-reduced-motion`, keyboard reachable.
6. Same hosting: GitHub Pages, custom domain `nemanjamanojlovic.com`.

---

## 3. Target stack

| Concern          | Choice                                                                             | Why                                                                         |
| ---------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Framework        | **Astro 7** (static output)                                                        | Kept as requested; islands keep JS only where 3D lives                      |
| Styling          | **Tailwind 4** + CSS variables for theme tokens                                    | Replaces `tailwind.config.cjs` with an `@theme` block in CSS                |
| 3D               | **three.js r187**, vanilla TS (no React)                                           | Matches current code style; no framework runtime cost                       |
| Renderer         | `WebGLRenderer` by default, `WebGPURenderer` behind a flag                         | WebGL2 is the safe target for Pages traffic; WebGPU path can be tried later |
| Picking          | `three-mesh-bvh`                                                                   | Fast raycasts on the skinned avatar for hover/click                         |
| Post-processing  | three's `EffectComposer` (bloom, SMAA), quality-gated                              | Only on capable devices                                                     |
| Motion (DOM)     | **GSAP 3** (now fully free incl. ScrollTrigger/SplitText)                          | Scroll-linked camera moves and text reveals in sync with 3D                 |
| Smooth scroll    | **Lenis** (optional, off for reduced-motion)                                       | Makes scroll-driven 3D feel smooth                                          |
| Page transitions | Astro `<ClientRouter />` (View Transitions)                                        | Animated nav between pages; the 3D canvas persists across pages             |
| Images           | `astro:assets` `<Image>` / `<Picture>`                                             | AVIF/WebP, `srcset`, intrinsic sizes                                        |
| Dates            | `Intl.DateTimeFormat`                                                              | Drop `moment`                                                               |
| Model pipeline   | `@gltf-transform/cli` (Meshopt + KTX2/WebP textures)                               | Avatar 1.7 MB down to roughly 300–500 KB                                    |
| Quality          | `astro check`, Prettier, ESLint flat config, Playwright smoke tests, Lighthouse CI | Catch regressions on every PR                                               |

Dropped: `@astrojs/tailwind`, `moment`, `graphql`, `graphql-request`, `@graphql-typed-document-node/core`, `tailwind-merge` (only if unused after rewrite).

---

## 4. 3D architecture (the core of the rebuild)

### 4.1 One renderer, many views

Replace "one `World` per component" with a single **Stage**:

- One full-viewport, fixed, transparent `<canvas>` behind the page, mounted once in the layout and kept alive across View Transitions (`transition:persist`).
- Each 3D spot on the page is a `<View3D scene="avatar" />` placeholder `div`. The Stage reads each placeholder's rectangle every frame and draws that scene into it with `setViewport` + `setScissor`.
- Result: one WebGL context, shared loaders/textures, 3D that can move _between_ sections (e.g. a model flying from the hero into a project card) because it's all one canvas.

```
src/three/
  core/
    Stage.ts            single renderer, rAF loop, scissor views, DPR cap, visibility pause
    View.ts             binds a DOM placeholder to a scene + camera
    Assets.ts           cached GLTF loader with Draco + Meshopt (decoders bundled by Vite)
    Input.ts            unified pointer (mouse+touch), normalized per view, raycaster + BVH
    Quality.ts          tiering from GPU/DPR/FPS probe; reduced-motion; no-WebGL detection
    Tween.ts            damped springs (critically-damped lerp) for smooth bone/camera motion
  scenes/
    AvatarScene.ts
    ProjectScene.ts     generic: any project model + interactions from frontmatter
    BackgroundField.ts  ambient interactive background
  islands/
    View3D.astro        placeholder + static poster image fallback
```

### 4.2 Performance rules

- Scenes initialize lazily when their placeholder is within one viewport of the screen (`IntersectionObserver`), and render only while visible.
- Loop stops on `visibilitychange` hidden; render on demand when nothing animates.
- `pixelRatio = min(devicePixelRatio, quality.tier === "high" ? 2 : 1.5)`; adaptive downgrade if FPS stays below ~45.
- Every listener and GPU resource registered with a disposer; cleaned on `astro:before-swap`.
- Static poster `<Picture>` is shown first and cross-faded to the live canvas once the model is ready, so LCP is an image, not WebGL.

### 4.3 Fallbacks

- No WebGL, or `prefers-reduced-motion: reduce`: posters only (reduced-motion users still get a "Play 3D" toggle).
- All interactions also reachable by keyboard (focusable view, Enter/Space triggers the same action as a click, arrow keys orbit).

---

## 5. Interactive 3D ideas (proposed)

### 5.1 Hero avatar (upgraded)

| Trigger                                | Reaction                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Cursor moves (desktop)                 | Head, then spine, then eyes follow with spring easing and correct clamping (fixes the snapping)                   |
| Device tilt (mobile, after permission) | Same look-at using `deviceorientation`; fallback: follows touch drag                                              |
| Hover over avatar                      | Rim-light / fresnel outline fades in, cursor becomes "pointer"                                                    |
| Click / tap avatar                     | Plays a reaction clip (wave, nod, thumbs-up, shrug, cycling), blended over idle with `AnimationMixer.crossFadeTo` |
| Click repeatedly                       | Escalating reactions; after 5 quick clicks a small easter egg                                                     |
| Idle 10 s                              | Avatar glances around / checks a watch                                                                            |
| Scroll down                            | Avatar turns to watch the page scroll, camera dollies out and the avatar settles into a smaller "companion" pose  |
| Theme toggle                           | Scene lighting animates from daylight to a neon/night setup                                                       |

**Done:** six Mixamo clips (wave, nod, thumbs-up, shrug, look-around, point) are in `models-src/clips/`. `scripts/build-avatar-clips.mjs` retargets them onto the avatar (its bind pose is an A-pose and Blender re-oriented some bones, so they can't be copied as-is); `npm run models:optimize` runs it.

### 5.2 Project models (Nblocks, Northwhistle, future ones)

- **Drag to spin with inertia** (instead of OrbitControls), snaps back to a hero angle when released.
- **Hover tilt**: the model leans toward the cursor like a physical card.
- **Northwhistle phone**: the screen becomes a live texture showing the app's screenshots or a short looping video; clicking it cycles the screens.
- **Nblocks logo**: click "explodes" the blocks apart along their normals and reassembles them; the glass material gets refraction that reacts to the background.
- **Project card to 3D**: on the work grid, hovering a card brings that project's model up out of the card; clicking it animates into the project page (shared element via View Transitions + persistent canvas).
- Configured per project in frontmatter so new projects need no new code:
  ```yaml
  model:
    src: ./northwhistle.glb
    interaction: screen # screen | explode | spin
    screens: [./screen-1.webp, ./screen-2.webp]
  ```

### 5.3 Ambient interactive background

A lightweight GPU particle or noise field behind the whole site:

- particles drift and **part around the cursor**, ripple on click;
- color shifts per section (hero / work / blog / hobbies) as you scroll;
- in dark mode they glow softly (bloom on the high tier only).
  Kept cheap: one instanced draw call, a few thousand points, paused when tab hidden.

### 5.4 Skills as a 3D playground (optional, stretch)

Tech stack logos as small 3D tiles in a physics box (Rapier WASM, about 400 KB lazy-loaded only when the section is reached). Drag, throw, shake on mobile. Optional because of weight; I'd build it last.

### 5.5 Hobbies gallery (optional, stretch)

Photos rendered as planes on a gently curved 3D strip; drag or scroll to rotate, click to open full size. The DOM grid stays as the accessible/no-JS version.

---

## 6. Visual redesign direction

Proposal (to confirm in section 10):

- **Typography:** a bold display font for headings (e.g. _Space Grotesk_, _Clash Display_ or _Geist_) + a readable body font, self-hosted with Astro's font API.
- **Layout:** big hero with the avatar as the centerpiece, asymmetric project showcase with large 3D/visual cards, "bento" grid for skills and about-highlights.
- **Color:** keep your current brand hues so it still feels like you, but replace the raster background PNG/WEBPs with CSS gradients + the live 3D background (fewer image requests, crisp on any screen).
- **Dark mode first,** light mode fully supported; theme toggle animates the 3D lighting too.
- **Motion:** text split reveals on scroll, magnetic buttons, cursor-aware hover states; everything disabled under reduced-motion.

Before coding the full UI I'll publish a **design mockup of the home page** for you to react to.

---

## 7. Information architecture

| Route                            | v2 content                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/`                              | Hero (avatar) → short intro + highlights → Selected work (3D cards) → Latest writing → Hobbies → Contact |
| `/work`                          | Filterable grid (by tag) of all projects                                                                 |
| `/work/[slug]`                   | Case study layout: hero model/visual, role, stack, timeline, outcome; MDX body                           |
| `/about`                         | Story, experience timeline, skills, CV download, photo                                                   |
| `/blog` (optional)               | Full Hashnode list instead of linking out only                                                           |
| `/404`                           | Fun 3D 404 (avatar shrugs)                                                                               |
| `/rss.xml`, `/sitemap-index.xml` | via `@astrojs/rss`, `@astrojs/sitemap`                                                                   |

Content collections move to the Astro 5+ **Content Layer API** (`src/content.config.ts`, `glob()` loader), with images referenced through `image()` so they're optimized. The Hashnode posts become a **custom loader**, so the blog is a typed collection like the rest.

---

## 8. Migration steps (phased, each phase = reviewable commits on the branch)

### Phase 0: Groundwork

- Make the plan (this file) and agree on the open questions.
- Create the `v2` integration branch from `main`; keep `main` untouched until launch.

### Phase 1: Stack upgrade, no visual changes

1. Upgrade Astro 3 → 7 (follow each major's upgrade guide: content collections → Content Layer, `getEntryBySlug` removal, `Astro.glob` removal, image service, etc.).
2. Tailwind 3 → 4: run `@tailwindcss/upgrade`, move `tailwind.config.cjs` into `@theme`, swap to `@tailwindcss/vite`.
3. three r156 → r187; fix import paths/types; self-host Draco/Meshopt/KTX2 decoders.
4. Replace `moment` with `Intl`, `graphql-request` with `fetch`.
5. Update GitHub Actions versions; add `astro check` + build on every PR.
6. **Checkpoint:** site builds and looks the same as today. Good safety net and an easy diff to review.

### Phase 2: 3D engine

1. Build `src/three/core` (Stage, View, Assets, Input, Quality, Tween).
2. Port the three existing scenes onto it with their current behaviour (fixing bugs 1–6 above).
3. Optimize models with gltf-transform; generate poster images for fallbacks.
4. **Checkpoint:** same visuals, one WebGL context, paused off-screen, much lighter.

**Phase 2 notes (as built):**

- Core is `Stage.ts`, `assets.ts`, `math.ts` (damping) and `types.ts`; pointer raycasting (`Input`, `three-mesh-bvh`) moves to Phase 4, where clicks on models first need it.
- Reduced motion keeps the live 3D but still (no auto-rotate, no idle animation, no fades) instead of a "Play 3D" toggle; posters are used only without WebGL.
- Model textures use WebP rather than KTX2: much simpler, and the models are already 1.0 MB in total (was 2.3 MB).
- Mouse-wheel zoom and panning on the product models are off: zoom hijacked page scrolling.

### Phase 3: Design system + new UI

1. Design mockup published for your feedback.
2. Tokens (color, type scale, spacing, radius, motion) in CSS; base components (Button, Card, Tag, Section, Nav, Footer, ThemeToggle).
3. Rebuild pages with the new layout; View Transitions between pages.
4. Migrate images to `astro:assets`.

### Phase 4: Interactions

1. Avatar: spring look-at, hover highlight, click reactions, idle behaviour, scroll choreography, theme lighting.
2. Project models: drag/inertia, hover tilt, phone screens, Nblocks explode, card-to-page transition.
3. Interactive background field.
4. Stretch: skills physics playground, 3D photo strip.

### Phase 5: Content, SEO, polish

- Refresh copy (you'll want to update the text: role, location, newer projects).
- OG images per page (generated at build), sitemap, RSS, `robots.txt`, JSON-LD `Person`.
- Accessibility pass (axe), keyboard pass, reduced-motion pass.
- Playwright smoke tests (each route renders, no console errors, 3D falls back when WebGL is disabled).
- Lighthouse CI budget in the workflow.

### Phase 6: Launch

1. Deploy the branch to a **preview** first (see section 9).
2. You review on real devices.
3. Merge `v2` into `main`; the existing Pages workflow publishes to `nemanjamanojlovic.com`.
4. Old version stays reachable via the `v1` git tag for rollback.

#### Launch checklist

Still needed from you before launch:

- [ ] HORISEN start date (the About page shows "Present" with no start).
- [ ] The months for AgentDock and ThemeForge (both are placeholders set to January 2026).
- [ ] About page content: background, skills, hobbies and tone.
- [ ] Choose how to preview (section 9). The CI build artifact already works as option 2.
- [ ] In the repository's Pages settings, confirm the custom domain is set. `.public/CNAME` can then be deleted.

Launch steps:

- [ ] Tag the current `main` as `v1` (I can push the tag once you say so).
- [ ] Merge `v2` into `main`; the Pages workflow publishes it.
- [ ] Check the live site, its share images, `sitemap-index.xml` and `rss.xml`.
- [ ] Delete merged `feature/*` branches.

Saved for later (privacy):

- Commits from April 2023 to March 2024 show a personal email address as the author. The repository is public, so anyone can see it in the history. "Keep my email addresses private" is on, so new commits made on github.com are covered. Also turn on "Block command line pushes that expose my email", and set `git config --global user.email` to the `…@users.noreply.github.com` address on each computer. Removing the address from the old commits would mean rewriting the whole history and force-pushing every branch, which isn't recommended.

---

## 9. Deployment on GitHub Pages

- Static output (`output: "static"`), `site: "https://nemanjamanojlovic.com"`, no `base` needed with the custom domain.
- Workflow updated to current action versions and Node 22+.
- **Preview of the branch:** GitHub Pages only serves one site per repo. Options:
  1. Temporarily let the workflow deploy from this branch via `workflow_dispatch` (replaces the live site while active: not ideal).
  2. Upload the built `dist/` as a workflow **artifact** on each push for you to download and preview locally.
  3. Deploy previews to a second repo (e.g. `portfolio-preview`) Pages site under `username.github.io/portfolio-preview` (then `base` is set for that build only).
     My recommendation: **3** for real-device testing, **2** as the zero-setup default.
- **Blog freshness:** add a scheduled run (e.g. daily `cron`) so new Hashnode posts appear without a push.
- Move `.public/CNAME`: with Actions-based Pages deploys the custom domain lives in repo settings, so the file isn't needed. I'll confirm the setting and delete the stray folder.

---

## 10. Open questions for you

1. ~~**Mixamo clips**~~: done, six clips added.
2. **Design direction:** keep your current brand colors, or open to a new palette? Any sites you like the feel of?
3. **Scope of stretch features:** skills physics playground and 3D photo strip, in or out?
4. **Blog:** keep linking out to Hashnode, or add an on-site `/blog` list?
5. **Preview hosting:** OK to create a second repo for previews (option 3 in section 9)?
6. **Content:** is the copy still accurate (Stockholm, "Software Engineer", projects)? New projects to add?

---

## 11. Rough effort

| Phase           | Size |
| --------------- | ---- |
| 1 Stack upgrade | S–M  |
| 2 3D engine     | M    |
| 3 Design + UI   | L    |
| 4 Interactions  | L    |
| 5 Polish        | M    |
| 6 Launch        | S    |

Phases 1 and 2 don't depend on your answers and can start immediately.
