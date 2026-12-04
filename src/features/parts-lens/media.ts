import type { LensFrame } from "./contracts";

export function encodeLensImage(
  source: CanvasImageSource,
  width: number,
  height: number,
): string {
  if (!width || !height) throw new Error("Image not ready");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.7, 0.5, 0.3, 0.12]) {
    const image = canvas.toDataURL("image/jpeg", quality);
    if (image.length <= 180_000 && image.startsWith("data:image/jpeg;base64,"))
      return image;
  }
  throw new Error("Image too detailed");
}
export async function loadLensPhoto(file: File): Promise<LensFrame> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw new Error("Unsupported file");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      image: encodeLensImage(image, image.naturalWidth, image.naturalHeight),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
