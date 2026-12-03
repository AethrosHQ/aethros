"use client";
import gsap from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { onLenis } from "./motion";

// GSAP is only imported by the landing page's client components, so other routes never load it.
let ready = false;
export function initGsap() {
  if (ready || typeof window === "undefined") return;
  ready = true;
  gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, MotionPathPlugin, ScrambleTextPlugin, useGSAP);
  // Keep ScrollTrigger in step with Lenis' smoothed scroll position.
  let off: (() => void) | null = null;
  onLenis((l) => {
    off?.();
    off = null;
    if (!l) return;
    const update = () => ScrollTrigger.update();
    l.on("scroll", update);
    off = () => l.off("scroll", update);
    ScrollTrigger.refresh();
  });
}

export { gsap, ScrollTrigger, SplitText, useGSAP };
