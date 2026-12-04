import type { Metadata } from "next";

const SITE_NAME = "opencred";
const SITE_DESCRIPTION = "Public track records, verified by open agents.";

/** The site's preview card, served by opengraph-image.tsx and twitter-image.tsx; the alt text is the one those files export. */
const SITE_CARD_ALT = "opencred - Everyone on X has a track record now";

/**
 * A page's metadata with its canonical link and og:url, both resolved against the public origin
 * (metadataBase in the root layout). A page that sets `openGraph` replaces the root layout's whole
 * `openGraph` object, including the preview image the opengraph-image file gives it, so the title,
 * description, site name and image are all set here. `image` names a page's own preview image;
 * without it the page uses the site's card.
 *
 * `title` is the page's own name ("About"); leave it out on the home page.
 */
export function pageMetadata({
  path,
  title,
  description = SITE_DESCRIPTION,
  type = "website",
  image,
}: {
  path: `/${string}`;
  title?: string;
  description?: string;
  type?: "website" | "profile";
  image?: { url: string; alt: string };
}): Metadata {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  // The home page sits beside the image files, which supply its image tags themselves.
  if (path !== "/") image ??= { url: "/opengraph-image", alt: SITE_CARD_ALT };
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      title: fullTitle,
      description,
      siteName: SITE_NAME,
      type,
      url: path,
      ...(image ? { images: [{ url: image.url, width: 1200, height: 630, alt: image.alt }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}),
    },
  };
}
