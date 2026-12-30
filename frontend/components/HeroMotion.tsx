"use client";

import { useEffect, useRef } from "react";

const fallingLeaves = [
  { left: "7%", animationDelay: "-7s", animationDuration: "28s" },
  { left: "84%", animationDelay: "-19s", animationDuration: "32s" },
  { left: "94%", animationDelay: "-12s", animationDuration: "30s" },
];

export function HeroMotion() {
  const pointer = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const trail = pointer.current;
    const hero = trail?.closest(".hero");
    if (!hero) return;
    let inViewport = true;
    const pauseForInactivePage = () => hero.classList.toggle("hero-motion-paused", document.hidden || !inViewport);
    const observer = new IntersectionObserver(([entry]) => {
      inViewport = entry.isIntersecting;
      pauseForInactivePage();
    }, { threshold: 0 });
    observer.observe(hero);
    document.addEventListener("visibilitychange", pauseForInactivePage);
    pauseForInactivePage();
    if (!trail || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
      return () => {
        observer.disconnect();
        document.removeEventListener("visibilitychange", pauseForInactivePage);
        hero.classList.remove("hero-motion-paused");
      };
    }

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
      observer.disconnect();
      document.removeEventListener("visibilitychange", pauseForInactivePage);
      hero.classList.remove("hero-motion-paused");
    };
  }, []);

  return (
    <div className="hero-motion" aria-hidden="true">
      {fallingLeaves.map(style => <span className="falling-leaf" key={style.left} style={style} />)}
      <span className="cursor-trail" ref={pointer} />
    </div>
  );
}
