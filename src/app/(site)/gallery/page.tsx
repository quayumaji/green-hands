import type { Metadata } from "next";
import { GalleryGrid } from "@/components/gallery/GalleryGrid";
import { Reveal } from "@/components/Reveal";
import { getGallery, withFallback } from "@/lib/api";
import { FALLBACK_GALLERY, LOCAL_GALLERY_IMAGES } from "@/data/fallback";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Gallery",
  description: "Explore the dining room and welcoming interior of Green Hands African Restaurant.",
  openGraph: {
    type: "website",
    siteName: "Green Hands African Restaurant",
    title: "Gallery | Green Hands African Restaurant",
    description: "Explore the dining room and welcoming interior of Green Hands African Restaurant.",
    images: [
      {
        url: "/images/green-hands-image/WhatsApp%20Image%202026-11-22%20at%2015.54.56.jpeg",
        alt: "Dining room interior at Green Hands African Restaurant",
      },
    ],
  },
};

export default async function GalleryPage() {
  const { data } = await withFallback(() => getGallery(), FALLBACK_GALLERY, "gallery");
  const gallery = {
    categories: FALLBACK_GALLERY.categories,
    images: [
      ...data.images.filter((image) => image.category === "interior"),
      ...LOCAL_GALLERY_IMAGES.filter(
        (localImage) => !data.images.some((image) => image.url === localImage.url && image.category === "interior"),
      ),
    ],
  };

  return (
    <>
      <section className="page-hero gallery-hero" aria-labelledby="gallery-page-title">
        <div className="container page-hero-inner">
          <p className="eyebrow hero-reveal">A seat at our table</p>
          <h1 className="hero-reveal" id="gallery-page-title">
            A little look<span>.</span>
          </h1>
          <p className="hero-reveal">A closer look at the dining room and welcoming space at Green Hands.</p>
        </div>
        <span className="page-hero-mark" aria-hidden="true">✳</span>
      </section>
      <section className="gallery-section section-pad" aria-labelledby="gallery-title">
        <div className="container">
          <Reveal className="gallery-heading">
            <div>
              <p className="eyebrow">Our restaurant</p>
              <h2 id="gallery-title">Inside Green Hands.</h2>
            </div>
            <p>Tap any photo to see it up close.</p>
          </Reveal>
          <GalleryGrid images={gallery.images} categories={gallery.categories} />
        </div>
      </section>
    </>
  );
}
