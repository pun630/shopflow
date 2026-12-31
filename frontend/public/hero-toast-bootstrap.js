(() => {
  performance.mark("shopflow-hero-toast:bootstrap");
  if (window.__shopflowHeroToastBootstrap) return;
  window.__shopflowHeroToastBootstrap = true;
  let activeHero = null;
  let cleanupActiveHero = null;
  let cleanPlatePromise = null;

  function loadCleanPlate() {
    cleanPlatePromise ??= (async () => {
      const plate = new Image();
      plate.decoding = "async";
      const displayWidth = window.innerWidth <= 720 ? window.innerWidth : window.innerWidth * .54;
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const needsHighDprPlate = window.innerWidth <= 720 ? dpr > 2 : dpr > 1;
      plate.src = needsHighDprPlate
        ? "/shopflow-hero-market-clean-v2-1170.webp"
        : "/shopflow-hero-market-clean-v2-780.webp";
      await plate.decode();
      return plate;
    })();
    return cleanPlatePromise;
  }

  function mount(hero) {
    const art = hero.querySelector(".hero-art");
    const image = art?.querySelector(".hero-image");
    const actorCanvas = art?.querySelector(".hero-toast-actor");
    const bearButton = art?.querySelector(".hero-bear-hitbox");
    const trailCanvas = hero.querySelector(".hero-toast-trail");
    const cta = hero.querySelector(".hero-button");
    if (!art || !image || !actorCanvas || !bearButton || !trailCanvas || !cta) return () => {};

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let engineModulePromise = reduceMotion.matches ? null : import("/hero-toast-engine.js");
    // Start the clean plate request alongside the hero image decode and module download.
    // Waiting to request it until after createImageBitmap added avoidable startup latency.
    const backgroundPromise = reduceMotion.matches ? null : loadCleanPlate();
    let engine = null;
    let textureBitmap = null;
    let disposed = false;
    let initializing = false;
    let frameRequest = 0;
    let previous = 0;
    let elapsed = 0;
    let inViewport = true;
    let replayRequested = false;

    const canRun = () => !disposed && !reduceMotion.matches && !document.hidden && inViewport;
    function publishState() {
      actorCanvas.__heroToastPlaybackState = {
        hidden: document.hidden,
        reducedMotion: reduceMotion.matches,
        inViewport,
        engineReady: Boolean(engine),
        timerActive: Boolean(frameRequest),
        elapsed,
      };
    }
    function clearFrame() {
      if (frameRequest) window.cancelAnimationFrame(frameRequest);
      frameRequest = 0;
      previous = 0;
      publishState();
    }
    function queueFrame() {
      if (engine && !frameRequest && canRun()) frameRequest = window.requestAnimationFrame(drawFrame);
      publishState();
    }
    function drawFrame(timestamp) {
      frameRequest = 0;
      if (!engine || !canRun()) {
        previous = 0;
        return;
      }
      const now = Number.isFinite(timestamp) ? timestamp : performance.now();
      if (previous) elapsed += (now - previous) / 1000;
      previous = now;
      try {
        engine.render(elapsed);
      } catch (error) {
        actorCanvas.getContext("2d")?.clearRect(0, 0, actorCanvas.width, actorCanvas.height);
        console.error("Hero toast frame could not be drawn.", error);
        clearFrame();
        return;
      }
      queueFrame();
    }
    async function initialize() {
      if (initializing || engine || !canRun()) return;
      initializing = true;
      performance.mark("shopflow-hero-toast:effect");
      try {
        if (!image.complete) {
          await new Promise((resolve, reject) => {
            image.addEventListener("load", resolve, { once: true });
            image.addEventListener("error", () => reject(new Error("Hero image could not be loaded.")), { once: true });
          });
        }
        if (!image.naturalWidth) throw new Error("Hero image could not be decoded.");
        await image.decode();
        performance.mark("shopflow-hero-toast:image-decoded");
        if (disposed || !canRun()) {
          initializing = false;
          return;
        }
        const texturePromise = createImageBitmap(image).then(texture => {
          performance.mark("shopflow-hero-toast:bitmap-ready");
          return texture;
        });
        const [texture, background] = await Promise.all([texturePromise, backgroundPromise ?? loadCleanPlate()]);
        if (disposed || !canRun()) {
          texture.close();
          initializing = false;
          return;
        }
        performance.mark("shopflow-hero-toast:background-ready");
        if (disposed || !canRun()) {
          texture.close();
          initializing = false;
          return;
        }
        const { createHeroToastEngine } = await (engineModulePromise ??= import("/hero-toast-engine.js"));
        performance.mark("shopflow-hero-toast:module-ready");
        if (disposed || !canRun()) {
          texture.close();
          initializing = false;
          return;
        }
        textureBitmap = texture;
        engine = createHeroToastEngine({ art, hero, image: texture, background, cta, actorCanvas, trailCanvas });
        performance.mark("shopflow-hero-toast:engine-ready");
        elapsed = 0;
        previous = 0;
        engine.render(0);
        performance.mark("shopflow-hero-toast:first-frame");
        initializing = false;
        if (replayRequested) {
          replayRequested = false;
          elapsed = 0;
          engine.render(0);
        }
        queueFrame();
      } catch (error) {
        initializing = false;
        textureBitmap?.close();
        textureBitmap = null;
        console.error("Hero toast animation could not start.", error);
      }
    }
    function restart() {
      if (reduceMotion.matches) return;
      replayRequested = true;
      if (!engine) {
        void initialize();
        return;
      }
      replayRequested = false;
      clearFrame();
      elapsed = 0;
      try {
        engine.render(0);
      } catch {
        actorCanvas.getContext("2d")?.clearRect(0, 0, actorCanvas.width, actorCanvas.height);
        return;
      }
      queueFrame();
    }
    function syncPlayback() {
      if (!canRun()) {
      clearFrame();
        publishState();
        return;
      }
      if (!engine) void initialize();
      queueFrame();
    }

    const visibilityChange = () => syncPlayback();
    const motionChange = () => syncPlayback();
    function checkViewport() {
      const rect = hero.getBoundingClientRect();
      const visible = rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
      if (visible === inViewport) return;
      inViewport = visible;
      syncPlayback();
    }
    bearButton.addEventListener("click", restart);
    document.addEventListener("visibilitychange", visibilityChange);
    reduceMotion.addEventListener("change", motionChange);
    const intersection = new IntersectionObserver(() => checkViewport());
    intersection.observe(hero);
    const resize = () => {
      checkViewport();
      if (!engine) return;
      engine.resize();
      if (canRun()) engine.render(elapsed);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(hero);
    resizeObserver.observe(art);
    resizeObserver.observe(cta);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", checkViewport, { passive: true });
    document.addEventListener("scroll", checkViewport, { passive: true, capture: true });
    checkViewport();
    syncPlayback();

    return () => {
      disposed = true;
      clearFrame();
      intersection.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", visibilityChange);
      reduceMotion.removeEventListener("change", motionChange);
      window.removeEventListener("scroll", checkViewport);
      document.removeEventListener("scroll", checkViewport, true);
      window.removeEventListener("resize", resize);
      bearButton.removeEventListener("click", restart);
      textureBitmap?.close();
      textureBitmap = null;
    };
  }

  const scan = () => {
    const hero = document.querySelector(".hero");
    if (hero && (!hero.querySelector(".hero-art .hero-image") || !hero.querySelector(".hero-button"))) return;
    if (hero === activeHero) return;
    cleanupActiveHero?.();
    activeHero = hero;
    cleanupActiveHero = hero ? mount(hero) : null;
  };
  const observer = new MutationObserver(() => queueMicrotask(scan));
  const observeDocument = () => {
    if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
    scan();
  };
  if (document.documentElement) observeDocument();
  else document.addEventListener("DOMContentLoaded", observeDocument, { once: true });
})();
