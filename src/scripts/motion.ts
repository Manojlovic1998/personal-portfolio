import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

/**
 * Page motion, driven by data attributes so markup stays declarative:
 *
 * - `data-hero` on a container: intro timeline for its `data-hero-item`
 *   children (in DOM order). A `data-hero-split` heading reveals line by line.
 * - `data-reveal`: fades and rises into view when scrolled to.
 *   `data-reveal-delay="0.2"` adds a delay in seconds.
 * - `data-reveal-group`: same, for each direct child, staggered.
 * - `data-parallax="0.2"`: drifts vertically while scrolling (fraction of
 *   its height; negative moves the other way).
 * - `data-marquee`: its first child scrolls horizontally forever. The child
 *   must contain the content twice for a seamless loop.
 * - `data-magnetic`: leans toward the pointer (fine pointers only).
 *
 * With `prefers-reduced-motion: reduce` everything is shown immediately and
 * nothing moves.
 */

gsap.registerPlugin(ScrollTrigger, SplitText);

const root = document.documentElement;

const heroIntro = () => {
  for (const hero of document.querySelectorAll<HTMLElement>("[data-hero]")) {
    const timeline = gsap.timeline({ defaults: { ease: "expo.out" } });

    for (const item of hero.querySelectorAll<HTMLElement>("[data-hero-item]")) {
      if (item.hasAttribute("data-hero-split")) {
        gsap.set(item, { opacity: 1 });
        // autoSplit re-splits when web fonts load or the width changes, so
        // lines always match the final text layout.
        SplitText.create(item, {
          type: "lines",
          mask: "lines",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.lines, {
              yPercent: 110,
              duration: 1.2,
              stagger: 0.09,
              ease: "expo.out",
              delay: 0.1,
            }),
        });
      } else {
        timeline.fromTo(
          item,
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: 1 },
          "<0.12",
        );
      }
    }
  }
};

const scrollReveals = () => {
  for (const element of document.querySelectorAll<HTMLElement>(
    "[data-reveal]",
  )) {
    gsap.fromTo(
      element,
      { opacity: 0, y: 32 },
      {
        opacity: 1,
        y: 0,
        duration: 1,
        ease: "expo.out",
        delay: Number(element.dataset.revealDelay ?? 0),
        scrollTrigger: { trigger: element, start: "top 88%", once: true },
      },
    );
  }

  for (const group of document.querySelectorAll<HTMLElement>(
    "[data-reveal-group]",
  )) {
    gsap.fromTo(
      group.children,
      { opacity: 0, y: 32 },
      {
        opacity: 1,
        y: 0,
        duration: 1,
        ease: "expo.out",
        stagger: 0.08,
        scrollTrigger: { trigger: group, start: "top 85%", once: true },
      },
    );
  }
};

const parallax = () => {
  for (const element of document.querySelectorAll<HTMLElement>(
    "[data-parallax]",
  )) {
    const amount = Number(element.dataset.parallax) || 0.15;
    gsap.fromTo(
      element,
      { yPercent: amount * 50 },
      {
        yPercent: amount * -50,
        ease: "none",
        scrollTrigger: {
          trigger: element,
          start: "top bottom",
          end: "bottom top",
          scrub: true,
        },
      },
    );
  }
};

const marquees = () => {
  for (const marquee of document.querySelectorAll<HTMLElement>(
    "[data-marquee]",
  )) {
    const track = marquee.firstElementChild;
    if (!track) continue;
    const tween = gsap.to(track, {
      xPercent: -50,
      ease: "none",
      duration: Number(marquee.dataset.marquee) || 40,
      repeat: -1,
    });
    // Ease to a stop on hover so items can be read.
    marquee.addEventListener("pointerenter", () =>
      gsap.to(tween, { timeScale: 0, duration: 0.6 }),
    );
    marquee.addEventListener("pointerleave", () =>
      gsap.to(tween, { timeScale: 1, duration: 0.6 }),
    );
  }
};

const magnetic = () => {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  for (const element of document.querySelectorAll<HTMLElement>(
    "[data-magnetic]",
  )) {
    const x = gsap.quickTo(element, "x", { duration: 0.5, ease: "power3" });
    const y = gsap.quickTo(element, "y", { duration: 0.5, ease: "power3" });
    element.addEventListener("pointermove", (event) => {
      const rect = element.getBoundingClientRect();
      x((event.clientX - rect.left - rect.width / 2) * 0.25);
      y((event.clientY - rect.top - rect.height / 2) * 0.35);
    });
    element.addEventListener("pointerleave", () => {
      x(0);
      y(0);
    });
  }
};

export const initMotion = () => {
  // The safety timeout in <head> already revealed everything statically.
  if (root.classList.contains("motion-fallback")) return;
  root.classList.add("motion-ready");

  const media = gsap.matchMedia();
  media.add(
    {
      motion: "(prefers-reduced-motion: no-preference)",
      reduce: "(prefers-reduced-motion: reduce)",
    },
    (context) => {
      if (context.conditions?.reduce) return;
      heroIntro();
      scrollReveals();
      parallax();
      marquees();
      magnetic();
    },
  );

  // Web fonts change line breaks and section heights: re-measure once loaded.
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
};
