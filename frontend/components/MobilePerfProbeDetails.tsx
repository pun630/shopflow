"use client";

import { useEffect, useState } from "react";

type ProbeResult = {
  durationMs: number;
  userAgent: string;
  viewport: string;
  dpr: number;
  heroLoaded: boolean;
  heroEndMs: number | null;
  visibleProducts: number;
  loadedProducts: number;
  lcpMs: number | null;
  lcpElement: string | null;
  cls: number;
  firstCanvasMs: number | null;
  rafFps: number | null;
  greetingCanvasFps: number | null;
  greetingP95Ms: number | null;
  greetingFramesOver33Ms: number;
  greetingMaxGapMs: number | null;
  longTasks: number;
  longestTaskMs: number;
  memoryMb: number | null;
};

export function MobilePerfProbeDetails() {
  const [result, setResult] = useState<ProbeResult | null>(null);

  useEffect(() => {
    let running = true;
    const start = performance.now();
    const rafs: number[] = [];
    const greetingDraws: number[] = [];
    const firstFrameMark = performance.getEntriesByName("shopflow-hero-toast:first-frame").at(0);
    let firstCanvasMs: number | null = firstFrameMark?.startTime ?? null;
    let lastVersion = -1;
    let lcpMs: number | null = null;
    let lcpElement: string | null = null;
    let cls = 0;
    let longTasks = 0;
    let longestTaskMs = 0;
    const observers: PerformanceObserver[] = [];
    const observe = (type: string, callback: (entries: PerformanceEntry[]) => void) => {
      try {
        const observer = new PerformanceObserver(list => callback(list.getEntries()));
        observer.observe({ type, buffered: true });
        observers.push(observer);
      } catch { /* This browser does not expose the entry type. */ }
    };
    observe("largest-contentful-paint", entries => {
      const entry = entries.at(-1) as (PerformanceEntry & { element?: Element }) | undefined;
      if (entry) { lcpMs = entry.startTime; lcpElement = entry.element?.tagName ?? null; }
    });
    observe("layout-shift", entries => {
      for (const entry of entries as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) cls += entry.value;
      }
    });
    observe("longtask", entries => {
      longTasks += entries.length;
      for (const entry of entries) longestTaskMs = Math.max(longestTaskMs, entry.duration);
    });

    const sample = (time: number) => {
      if (!running) return;
      rafs.push(time);
      const canvas = document.querySelector<HTMLCanvasElement>(".hero-toast-actor") as (HTMLCanvasElement & { __heroToastFrameVersion?: number }) | null;
      const version = canvas?.__heroToastFrameVersion ?? -1;
      if (version >= 0 && version !== lastVersion) {
        if (firstCanvasMs === null) firstCanvasMs = time;
        if (time <= firstCanvasMs + 2900) greetingDraws.push(time);
        lastVersion = version;
      }
      if (time - start < 10_000) requestAnimationFrame(sample);
      else finish();
    };
    const finish = () => {
      if (!running) return;
      running = false;
      observers.forEach(observer => observer.disconnect());
      const hero = document.querySelector<HTMLImageElement>(".hero-image");
      const visible = [...document.querySelectorAll<HTMLImageElement>(".product-image")].filter(image => {
        const rect = image.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight;
      });
      const differences = greetingDraws.slice(1).map((time, index) => time - greetingDraws[index]);
      const sorted = [...differences].sort((a, b) => a - b);
      const heroResource = performance.getEntriesByType("resource").find(entry => entry.name === hero?.currentSrc) as PerformanceResourceTiming | undefined;
      const rafFps = rafs.length > 1 ? (rafs.length - 1) * 1000 / (rafs.at(-1)! - rafs[0]) : null;
      const greetingCanvasFps = greetingDraws.length > 1 ? (greetingDraws.length - 1) * 1000 / (greetingDraws.at(-1)! - greetingDraws[0]) : null;
      const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
      setResult({
        durationMs: Math.round(performance.now() - start), userAgent: navigator.userAgent,
        viewport: `${innerWidth}×${innerHeight}`, dpr: devicePixelRatio,
        heroLoaded: !!hero?.complete && hero.naturalWidth > 0,
        heroEndMs: heroResource?.responseEnd ?? null,
        visibleProducts: visible.length, loadedProducts: visible.filter(image => image.complete && image.naturalWidth > 0).length,
        lcpMs: lcpMs === null ? null : Math.round(lcpMs), lcpElement, cls: Number(cls.toFixed(4)),
        firstCanvasMs: firstCanvasMs === null ? null : Math.round(firstCanvasMs),
        rafFps: rafFps === null ? null : Math.round(rafFps * 10) / 10,
        greetingCanvasFps: greetingCanvasFps === null ? null : Math.round(greetingCanvasFps * 10) / 10,
        greetingP95Ms: sorted.length ? Math.round(sorted[Math.ceil(sorted.length * .95) - 1] * 10) / 10 : null,
        greetingFramesOver33Ms: differences.filter(delta => delta > 33.3).length,
        greetingMaxGapMs: differences.length ? Math.round(Math.max(...differences) * 10) / 10 : null,
        longTasks, longestTaskMs: Math.round(longestTaskMs),
        memoryMb: memory === undefined ? null : Math.round(memory / 1024 / 1024),
      });
    };
    requestAnimationFrame(sample);
    return () => { running = false; observers.forEach(observer => observer.disconnect()); };
  }, []);

  return <aside className="mobile-perf-probe" aria-live="polite">
    <strong>ผลตรวจประสิทธิภาพบนอุปกรณ์นี้</strong>
    {result ? <pre>{JSON.stringify(result, null, 2)}</pre> : <p>กำลังเก็บผล 10 วินาที กรุณาเปิดหน้านี้ค้างไว้</p>}
    <small>ข้อมูลนี้แสดงบนอุปกรณ์และไม่ได้ส่งออกจากหน้านี้</small>
  </aside>;
}
