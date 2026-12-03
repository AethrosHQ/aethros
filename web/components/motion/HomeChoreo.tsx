"use client";
import { gsap, initGsap, SplitText, useGSAP } from "@/lib/gsap";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * Landing-page choreography: section titles ([data-split]) reveal line by line on scroll, their
 * characters rising out of a mask and sharpening from a blur.
 */
export function HomeChoreo() {
  useGSAP(() => {
    initGsap();
    const titles = gsap.utils.toArray<HTMLElement>("[data-split]");
    if (prefersReducedMotion()) {
      gsap.set(titles, { visibility: "visible" });
      return;
    }
    titles.forEach((el) => {
      SplitText.create(el, {
        type: "lines,words,chars",
        mask: "lines",
        linesClass: "split-line",
        autoSplit: true,
        onSplit(self) {
          gsap.set(el, { visibility: "visible" });
          return gsap.from(self.chars, {
            yPercent: 118,
            opacity: 0,
            filter: "blur(10px)",
            rotate: 4,
            duration: 1.15,
            ease: "expo.out",
            stagger: 0.016,
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        },
      });
    });
  });
  return null;
}
