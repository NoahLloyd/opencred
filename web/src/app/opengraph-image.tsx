import { renderSiteOgImage } from "./api/og/site-card";

export const alt = "opencred - See how often people on X turn out right";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderSiteOgImage();
}
