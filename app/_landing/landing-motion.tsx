"use client";

import { useEffect } from "react";
import "./motion.css";

// Sections that settle into place the first time they come into view. Not the FAQ (its own
// interactions), not the counters (already animated), never single paragraphs.
const SECTIONS = ".lp main > section.sec:not(#questions)";
// Reveal when a section's top passes 92% of the screen height: early enough that nobody sees
// an empty block, late enough that the movement is seen.
const ROOT_MARGIN = "0px 0px -8% 0px";

// Adds the landing page's scroll reveals to the server-rendered page. The hero entrance is
// plain CSS (motion.css), so it never waits for hydration. Renders nothing.
export default function LandingMotion() {
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || !("IntersectionObserver" in window)) return;

    // Only sections wholly below the screen wait for a reveal. Anything already on screen or
    // above it (a restored scroll position, a link to #cost) stays exactly as rendered, so
    // nothing the reader can see ever disappears.
    const pending = new Set<Element>();
    for (const el of document.querySelectorAll(SECTIONS)) {
      if (el.getBoundingClientRect().top > window.innerHeight) {
        el.classList.add("reveal");
        pending.add(el);
      }
    }
    if (pending.size === 0) return;

    const tidy = (e: Event) => {
      const el = e.currentTarget as Element;
      if (e.target !== el || (e as TransitionEvent).propertyName !== "transform") return;
      el.classList.remove("reveal", "reveal-in");
      el.removeEventListener("transitionend", tidy);
    };
    const show = (el: Element) => {
      if (!pending.delete(el)) return;
      io.unobserve(el);
      el.addEventListener("transitionend", tidy);
      el.classList.add("reveal-in");
    };
    // A fast scroll or a jump can carry a section past the screen between observer callbacks:
    // whatever is now above the fold is shown too, so nothing is left hidden behind the reader.
    const catchUp = () => {
      for (const el of [...pending]) {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.92) show(el);
      }
    };
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target);
      catchUp();
    }, { rootMargin: ROOT_MARGIN });
    for (const el of pending) io.observe(el);

    // Motion switched off with the page open: show everything at rest now.
    const stop = () => {
      if (!motion.matches) return;
      for (const el of [...pending]) show(el);
    };
    window.addEventListener("hashchange", catchUp);
    motion.addEventListener("change", stop);

    return () => {
      io.disconnect();
      window.removeEventListener("hashchange", catchUp);
      motion.removeEventListener("change", stop);
      // Strict Mode and route changes: never leave a section hidden behind us.
      for (const el of document.querySelectorAll(".lp .reveal")) {
        el.classList.remove("reveal", "reveal-in");
      }
    };
  }, []);

  return null;
}
