"use client";

import { Highlight, HighlightItem } from "@animate-ui/react/primitives/effects/highlight";
import { useReducedMotion } from "motion/react";
import { useState, type FocusEvent } from "react";

// A soft glide with no overshoot: quick to leave, gentle to settle.
const EASE = [0.22, 1, 0.36, 1] as const;

const links = [
  ["#what", "How it works"],
  ["#cost", "Pricing"],
  ["#questions", "Questions"],
];

export default function AnimatedNav() {
  const reduced = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);

  return (
    <nav className="nav__links" aria-label="Main"
      onPointerLeave={() => setActive(null)}
      onBlur={(event: FocusEvent<HTMLElement>) => {
        // Tabbing from one link to the next should glide, not fade out and back in.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setActive(null);
      }}>
      <Highlight mode="parent" controlledItems click={false} value={active}
        containerClassName="nav__track" className="nav__highlight"
        transition={{ type: "tween", duration: reduced ? 0 : 0.22, ease: EASE }}
        exitDelay={0}>
        {links.map(([href, label]) => (
          <HighlightItem key={href} value={href} asChild>
            <a href={href}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setActive(href);
              }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) setActive(href);
              }}>
              {label}
            </a>
          </HighlightItem>
        ))}
      </Highlight>
    </nav>
  );
}
