import { ogContentType, ogSize, renderOgImage } from "@/lib/og";

export const alt = "Careers at Bodhinox Connect";
export const size = ogSize;
export const contentType = ogContentType;

export default function Image() {
  return renderOgImage({ title: "Careers at Bodhinox Connect", eyebrow: "Careers" });
}
