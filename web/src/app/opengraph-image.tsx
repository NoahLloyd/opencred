import { renderSiteOgImage } from "./api/og/site-card";

export const alt = "opencred - Everyone on X has a track record now";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderSiteOgImage();
}
