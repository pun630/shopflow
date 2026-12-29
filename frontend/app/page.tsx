import Link from "next/link";
import { HeroMotion } from "../components/HeroMotion";
import { ProductCollection } from "../components/ProductCollection";
import { DeliveryIcon } from "../components/StoreArt";

export default function Home() {
  return (
    <>
      <link rel="preload" as="image" type="image/webp" href="/shopflow-hero-paper.webp" fetchPriority="high" />
      <link rel="preload" as="image" type="image/webp" href="/shopflow-hero-market-mobile.webp"
        media="(max-width: 450px) and (min-resolution: 1.5dppx) and (max-resolution: 2.5dppx)" fetchPriority="high" />
      <link rel="preload" as="image" type="image/webp" href="/shopflow-hero-market-780.webp"
        media="(min-width: 1200px) and (max-width: 1560px) and (max-resolution: 1.5dppx)" fetchPriority="high" />
      <link rel="preload" as="image" type="image/webp" href="/shopflow-hero-market-640.webp"
        media="(max-width: 450px) and (max-resolution: 1.5dppx)" fetchPriority="high" />
      <link rel="preload" as="image" type="image/webp" href="/shopflow-hero-market-780.webp"
        imageSrcSet="/shopflow-hero-market-640.webp 640w, /shopflow-hero-market-780.webp 780w, /shopflow-hero-market-1024.webp 1024w, /shopflow-hero-market-1672.webp 1672w"
        imageSizes="(max-width: 720px) 100vw, 54vw" media="(min-width: 451px)" fetchPriority="high" />
      <section className="hero" aria-labelledby="hero-heading">
        <div className="hero-art">
          <picture>
            <source type="image/webp"
              media="(max-width: 450px) and (min-resolution: 1.5dppx) and (max-resolution: 2.5dppx)"
              srcSet="/shopflow-hero-market-mobile.webp 640w" sizes="100vw" />
            <source type="image/webp"
              srcSet="/shopflow-hero-market-640.webp 640w, /shopflow-hero-market-780.webp 780w, /shopflow-hero-market-1024.webp 1024w, /shopflow-hero-market-1672.webp 1672w"
              sizes="(max-width: 720px) 100vw, 54vw" />
            <img className="hero-image" src="/shopflow-hero-market.jpg" width={1672} height={941}
              alt="A plush woodland shopkeeper holding up a ceramic mug in a sunlit shop"
              loading="eager" fetchPriority="high" decoding="async" />
          </picture>
        </div>
        <HeroMotion />
        <div className="hero-copy">
          <p className="eyebrow">Thoughtful goods for everyday living</p>
          <h1 id="hero-heading">
            <span>Make room for</span>{" "}
            <span>the good things.</span>
          </h1>
          <p className="hero-sub">Curated home goods that bring comfort, beauty, and a little more ease to daily life.</p>
          <div className="hero-actions">
            <Link className="button button-dark hero-button" href="/shop">Explore the collection</Link>
            <span className="hero-trail" aria-hidden="true">✦</span>
          </div>
          <p className="hero-note"><DeliveryIcon /> Free shipping on orders $75+</p>
        </div>
      </section>
      <ProductCollection mode="home" />
    </>
  );
}
