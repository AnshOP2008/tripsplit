/**
 * Shrink a photo in the browser so it can be stored inside a chat message (no file storage
 * needed). Tries smaller sizes / lower quality until it fits under `maxBytes`.
 */
export async function compressImage(file: File, maxBytes = 300_000): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't an image");
  const img = await createImageBitmap(file);
  for (const [dim, q] of [
    [1280, 0.72],
    [1024, 0.65],
    [800, 0.6],
    [640, 0.55],
    [480, 0.5],
  ] as const) {
    const scale = Math.min(1, dim / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", q);
    if (url.length <= maxBytes) return url;
  }
  throw new Error("That image is too large even after shrinking it");
}
