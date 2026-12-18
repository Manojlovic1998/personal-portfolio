# Nemanja's Portfolio Website

## 🧞 Commands

Requires Node.js 22.23.4 or newer (CI uses Node 24).

All commands are run from the root of the project, from a terminal:

| Command                | Action                                           |
| :--------------------- | :----------------------------------------------- |
| `npm install`          | Installs dependencies                            |
| `npm run dev`          | Starts local dev server at `localhost:4321`      |
| `npm run build`        | Build your production site to `./dist/`          |
| `npm run preview`      | Preview your build locally, before deploying     |
| `npm run check`        | Type-check `.astro` and `.ts` files              |
| `npm run astro ...`    | Run CLI commands like `astro add`, `astro check` |
| `npm run astro --help` | Get help using the Astro CLI                     |

## Developer Notes

## Technologies Used

- [Astro](https://astro.build/)
  - Astro is all-in-one web framewrok which was used to create this project.
- [Tailwind](https://tailwindcss.com/)
  - CSS framework, that is fully flexible and allows developers to build truly responsive and reusable components.
- [Threejs](https://threejs.org/docs/)
  - Library built on top of WebGL. In this project it is used to handle rendering of 3D Objects.
- [DRACO](https://github.com/google/draco)
  - Decoder for compressed 3D objects intended to improve the storage and transmission of 3D graphics.
  - The decoder is self-hosted in `public/decoders/draco/`. After upgrading `three`, refresh it with
    `cp node_modules/three/examples/jsm/libs/draco/gltf/draco_{decoder.wasm,wasm_wrapper.js} public/decoders/draco/`.
- [imagemagick](https://imagemagick.org/index.php)
  - Used to convert between image formats and do quick image edits.
