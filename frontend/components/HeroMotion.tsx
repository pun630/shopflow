"use client";

import { useEffect, useRef } from "react";

const fallingLeaves = [
  { left: "6%", animationDelay: "-5s", animationDuration: "19s" },
  { left: "19%", animationDelay: "-20s", animationDuration: "23s" },
  { left: "34%", animationDelay: "-11s", animationDuration: "20s" },
  { left: "46%", animationDelay: "-4s", animationDuration: "21s" },
  { left: "50%", animationDelay: "-13s", animationDuration: "25s" },
];

export function HeroMotion() {
  const pointer = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const trail = pointer.current;
    const hero = trail?.closest(".hero");
    if (!trail || !hero || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;

    let frame = 0;
    function follow(event: Event) {
      const { clientX, clientY } = event as PointerEvent;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = hero!.getBoundingClientRect();
        trail!.style.transform = `translate3d(${clientX - bounds.left}px, ${clientY - bounds.top}px, 0)`;
        trail!.style.opacity = ".75";
      });
    }
    function hide() {
      cancelAnimationFrame(frame);
      trail!.style.opacity = "0";
    }

    hero.addEventListener("pointermove", follow);
    hero.addEventListener("pointerleave", hide);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeEventListener("pointermove", follow);
      hero.removeEventListener("pointerleave", hide);
    };
  }, []);

  return (
    <div className="hero-motion" aria-hidden="true">
      {fallingLeaves.map(style => <span className="falling-leaf" key={style.left} style={style} />)}
      <span className="cursor-trail" ref={pointer} />
    </div>
  );
}
