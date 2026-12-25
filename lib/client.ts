// Client robustness helpers: request timeouts, sized Cloudinary images,
// and upload validation. Used across the app so a dropped connection or
// a slow/huge image never leaves a page hanging.

/** fetch with a hard timeout; GETs retry once on network failure. */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15000,
): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  const attempts = method === "GET" ? 2 : 1;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastError instanceof DOMException && lastError.name === "AbortError") {
    throw new Error("The request timed out. Check your connection and try again.");
  }
  throw new Error("No connection. Check your internet and try again.");
}

/**
 * Ask Cloudinary for a sized, auto-format, auto-quality version instead
 * of the full original — the main reason avatars/post images felt slow.
 * Non-Cloudinary URLs pass through unchanged.
 */
export function sizedImage(url: string | null | undefined, width: number): string {
  if (!url) return "";
  const marker = "/image/upload/";
  const index = url.indexOf(marker);
  if (!url.includes("res.cloudinary.com") || index === -1) return url;
  const rest = url.slice(index + marker.length);
  if (/^(f_auto|q_auto|w_\d+)/.test(rest)) return url;
  return `${url.slice(0, index + marker.length)}f_auto,q_auto,w_${width},c_limit/${rest}`;
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Validate an upload before it leaves the device: supported format,
 * size limit, and (for images) that the file actually decodes, so a
 * corrupted file fails here with a clear message, not after upload.
 */
export async function validateUploadFile(
  file: File,
  kind: "image" | "media" | "attachment" = "media",
): Promise<string | null> {
  const isImage = IMAGE_TYPES.includes(file.type);
  const isVideo = VIDEO_TYPES.includes(file.type);
  const isPdf = file.type === "application/pdf";
  if (kind === "attachment") {
    if (!isImage && !isPdf) return "Only PDF files and JPG, PNG or WebP photos can be attached.";
    if (isPdf && file.size > 10 * 1024 * 1024) return "PDF files must be 10 MB or smaller.";
    if (isImage && file.size > IMAGE_MAX_BYTES) return "Each photo must be 5 MB or smaller.";
    if (file.size === 0) return "That file is empty or corrupted. Please choose another.";
    return null;
  }
  if (kind === "image" && !isImage) {
    return "Please choose a JPG, PNG or WebP image.";
  }
  if (kind === "media" && !isImage && !isVideo && !isPdf) {
    return "Only JPG, PNG or WebP photos, MP4/WebM videos and PDF documents are supported.";
  }
  if (isPdf && file.size > 10 * 1024 * 1024) return "PDF documents must be 10 MB or smaller.";
  if (isImage && file.size > IMAGE_MAX_BYTES) return "Each photo must be 5 MB or smaller.";
  if (isVideo && file.size > VIDEO_MAX_BYTES) return "Each video must be 50 MB or smaller.";
  if (file.size === 0) return "That file is empty or corrupted. Please choose another.";
  // Magic-byte check: renamed files (exe -> .jpg/.pdf) are rejected.
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
    const isJpeg = starts(0xff, 0xd8, 0xff);
    const isPng = starts(0x89, 0x50, 0x4e, 0x47);
    const isWebp = starts(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45;
    const isPdfMagic = starts(0x25, 0x50, 0x44, 0x46); // %PDF
    if (isPdf && !isPdfMagic) return "That file is not a real PDF. Please choose a PDF file.";
    if (file.type === "image/jpeg" && !isJpeg) return "That image looks corrupted. Please choose another.";
    if (file.type === "image/png" && !isPng) return "That image looks corrupted. Please choose another.";
    if (file.type === "image/webp" && !isWebp) return "That image looks corrupted. Please choose another.";
  } catch { /* header read failure falls through to decode check */ }
  if (isImage && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
    } catch {
      return "That image looks corrupted and could not be opened. Please choose another.";
    }
  }
  return null;
}

/**
 * Auto-compress a large photo before upload: max 1600px, JPEG q0.82.
 * Small files pass through untouched. Slow connections thank us.
 */
export async function compressImage(file: File): Promise<File> {
  if (!IMAGE_TYPES.includes(file.type) || file.size < 800 * 1024) return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|webp)$/i, ".jpg"), { type: "image/jpeg" });
  } catch { return file; }
}
