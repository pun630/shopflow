import type { Metadata } from "next";
import Link from "next/link";
import { OliveSprig } from "../../components/StoreArt";

export const metadata: Metadata = {
  title: "About",
  description: "Discover how thoughtful shapes, natural textures, and small everyday rituals shape ShopFlow.",
};

const principles = [
  {
    number: "01",
    title: "Useful by nature",
    text: "The best things earn their place in your home. We look for simple forms that make everyday routines feel a little easier.",
    image: "/products/lifestyle/maple-desk-tray.jpg",
    alt: "A maple tray resting on a sunlit wooden table",
  },
  {
    number: "02",
    title: "Good to live with",
    text: "Soft linen, tactile stoneware, honest wood. Natural colors and materials bring warmth without asking for attention.",
    image: "/products/lifestyle/everyday-linen-throw.jpg",
    alt: "A woven oatmeal linen throw draped over a chair",
  },
  {
    number: "03",
    title: "Details worth keeping",
    text: "A pleasant weight, a thoughtful edge, a shape that feels right in the hand. Small details can make daily objects feel personal.",
    image: "/products/lifestyle/olive-stoneware-vase.jpg",
    alt: "An olive stoneware vase with flowering branches",
  },
];

export default function AboutPage() {
  return (
    <>
      <link rel="preload" as="image" type="image/avif"
        imageSrcSet="/shopflow-about-story-640.avif 640w, /shopflow-about-story-960.avif 960w, /shopflow-about-story-1170.avif 1170w, /shopflow-about-story-1440.avif 1440w, /shopflow-about-story-1672.avif 1672w"
        imageSizes="100vw" fetchPriority="high" />
      <section className="about-hero" aria-labelledby="about-heading">
        <picture className="about-hero-picture">
          <source type="image/avif"
            srcSet="/shopflow-about-story-640.avif 640w, /shopflow-about-story-960.avif 960w, /shopflow-about-story-1170.avif 1170w, /shopflow-about-story-1440.avif 1440w, /shopflow-about-story-1672.avif 1672w"
            sizes="100vw" />
          <source type="image/webp"
            srcSet="/shopflow-about-story-640.webp 640w, /shopflow-about-story-960.webp 960w, /shopflow-about-story-1170.webp 1170w, /shopflow-about-story-1440.webp 1440w, /shopflow-about-story-1672.webp 1672w"
            sizes="100vw" />
          <img className="about-hero-image" src="/shopflow-about-story.jpg" width={1672} height={941}
            alt="A sunlit oak table with a handmade olive vase, soft linen, a maple tray, and a brass lamp"
            fetchPriority="high" />
        </picture>
        <div className="about-hero-copy">
          <p className="eyebrow">A softer point of view</p>
          <h1 id="about-heading">Make home feel <em>more like you.</em></h1>
          <p>We believe the little things you reach for each day can bring a little more ease, warmth, and character into a room.</p>
          <Link className="button button-dark" href="/shop">Explore the collection</Link>
        </div>
        <span className="about-image-caption">At home with the everyday</span>
      </section>

      <section className="about-belief" aria-labelledby="belief-heading">
        <OliveSprig className="about-divider-sprig" />
        <p className="eyebrow">Our way of choosing</p>
        <h2 id="belief-heading">A home is shaped by what you use, love, and keep close.</h2>
        <p>We bring together considered home goods with gentle colors, natural texture, and a practical place in everyday life. Nothing complicated. Just good things to live with.</p>
      </section>

      <section className="about-principles" aria-labelledby="principles-heading">
        <div className="about-section-heading">
          <p className="eyebrow">The things we look for</p>
          <h2 id="principles-heading">Small details. A lasting place.</h2>
        </div>
        <div className="about-principle-grid">
          {principles.map(principle => (
            <article className="about-principle" key={principle.number}>
              <div className="about-principle-art">
                <img src={principle.image} alt={principle.alt} loading="lazy" decoding="async" />
                <span>{principle.number}</span>
              </div>
              <div className="about-principle-copy">
                <h3>{principle.title}</h3>
                <p>{principle.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="about-market" aria-labelledby="market-heading">
        <div className="about-market-image">
          <img src="/shopflow-market-table.jpg" alt="Handmade olive stoneware and neatly folded linen on a warm wooden counter"
            loading="lazy" decoding="async" />
          <span>Objects for the everyday</span>
        </div>
        <div className="about-market-copy">
          <OliveSprig className="about-market-sprig" />
          <p className="eyebrow">A collection with room to breathe</p>
          <h2 id="market-heading">Good design should work hard, quietly.</h2>
          <p>From a tray for the things that tend to wander to a lamp for a slower evening, our collection is here to find its own rhythm in your home.</p>
          <Link className="shop-text-link" href="/popular">Meet the best-loved pieces <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </>
  );
}
