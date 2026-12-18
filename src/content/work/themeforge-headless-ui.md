---
title: ThemeForge Headless UI
publishDate: 2026-01-01
description: |
  An unstyled Angular component library that meets WCAG 2.2 AA accessibility out of the box.
tags:
  - Angular
  - TypeScript
  - Accessibility
  - Design systems
  - Testing
---

ThemeForge Headless UI is a proprietary, unstyled Angular component library that meets WCAG 2.2 AA accessibility out of the box. I develop it on my own. It is closed source for now, and the latest version is being tested before a stable release.

## What it provides

24 accessible components, including accordion, tabs, menu, combobox, select, dialog, popover, tooltip, tree, grid, slider, date picker and toast. Each one follows its WAI-ARIA Authoring Practices pattern, with full keyboard support and correct ARIA.

## How it's built

The components are Angular 22 standalone directives built with signals. They wrap Angular Aria where it already has the pattern, and build on the Angular CDK otherwise. Shared accessibility utilities live in a single `core` entry point.

## Headless by design

The library ships no CSS. Components expose their state through `data-*` attributes, and the styling comes from separate theme packages (`base`, `aurora`, `ember` and `concrete`) built on `--tf-*` design tokens. Optional motion hooks come with a GSAP adapter, and themes can be switched at runtime.

## Quality gates

Every change has to pass:

- unit tests, with over 90% coverage;
- axe-core accessibility checks on every demo;
- zoom and reflow tests;
- bundle-size budgets;
- public API checks.

## Distribution

The packages are published privately to GitHub Packages as `@themeforge-dev/headless-ui` and `@themeforge-dev/theme-*`, and installed with a read-only token. The current release is `1.0.0-next.0`, and the docs site runs locally for now.

## Tech stack

- **Core:** Angular 22 (standalone, signals, zoneless), TypeScript 6, Angular Aria, Angular CDK, RxJS
- **Packaging:** Angular Package Format (ng-packagr), npm workspaces, private GitHub Packages
- **Theming and motion:** CSS custom properties as design tokens, GSAP as an optional animation adapter
- **Docs site:** Angular with static prerendering (Angular SSR)
- **Testing:** Vitest with jsdom and V8 coverage, Playwright for end-to-end tests, axe-core for automated accessibility checks
- **Code quality:** ESLint with angular-eslint (including template accessibility rules), Prettier, generated public API reports, bundle-size budgets
- **CI/CD and releases:** GitHub Actions, Changesets for versioning and changelogs, Dependabot
- **Standards:** WCAG 2.2 AA, WAI-ARIA Authoring Practices
