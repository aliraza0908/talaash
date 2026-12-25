// Avatar/media uploads go to Cloudinary (already used by the Flutter app:
// cloud iysyi8as, unsigned preset talaash_unsigned, test upload confirmed
// 15 Dec 2026). These are public identifiers, not secrets. Override via env.
import { compressImage, fetchWithTimeout, validateUploadFile } from "@/lib/client";

const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "iysyi8as";
const PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "talaash_unsigned";

export async function uploadToCloudinary(
  file: File,
  kind: "media" | "attachment" = "media",
): Promise<string> {
  // Compress big photos first so a 15 MB phone photo becomes uploadable.
  const prepared = await compressImage(file);
  const invalid = await validateUploadFile(prepared, kind);
  if (invalid) throw new Error(invalid);
  const form = new FormData();
  form.append("file", prepared);
  form.append("upload_preset", PRESET);
  form.append("folder", "talaash-web");
  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${CLOUD}/auto/upload`, { method: "POST", body: form }, 60000);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.secure_url) {
    throw new Error(payload?.error?.message || "Upload failed. Please try again.");
  }
  const url = payload.secure_url as string;
  fetch("/api/uploads/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => {});
  return url;
}

/**
 * Upload a chat attachment. Photos go through the normal image pipeline.
 * PDFs: this Cloudinary account blocks delivery of .pdf files (401) until
 * "Allow delivery of PDF and ZIP files" is enabled in Cloudinary security
 * settings, so the exact PDF bytes are stored as a raw .txt file and the
 * client restores them as application/pdf when opening/downloading.
 */
export async function uploadAttachmentToCloudinary(file: File): Promise<string> {
  const invalid = await validateUploadFile(file, "attachment");
  if (invalid) throw new Error(invalid);
  if (file.type !== "application/pdf") return uploadToCloudinary(file, "attachment");
  const renamed = new File([file], "document.txt", { type: "text/plain" });
  const form = new FormData();
  form.append("file", renamed);
  form.append("upload_preset", PRESET);
  form.append("folder", "talaash-web");
  const response = await fetchWithTimeout(
    `https://api.cloudinary.com/v1_1/${CLOUD}/raw/upload`,
    { method: "POST", body: form },
    60000,
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.secure_url) {
    throw new Error(payload?.error?.message || "PDF upload failed. Please try again.");
  }
  return payload.secure_url as string;
}

/** Fetch stored PDF bytes and download them under the real file name. */
export async function downloadPdfAttachment(url: string, name: string): Promise<void> {
  const response = await fetchWithTimeout(url, {}, 60000);
  if (!response.ok) throw new Error("This PDF could not be downloaded. Please try again.");
  const bytes = await response.arrayBuffer();
  const blob = new Blob([bytes], { type: "application/pdf" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "document.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

/** Student-card photo: PRIVATE storage via our server, never a public
 * URL. Returns the claim reference registration must present. */
export async function uploadStudentCard(file: File): Promise<{ upload_id: string; token: string }> {
  const invalid = await validateUploadFile(file, "image");
  if (invalid) throw new Error(invalid);
  const form = new FormData();
  form.append("file", file);
  const response = await fetchWithTimeout("/api/student-card-upload", { method: "POST", body: form }, 60000);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.upload_id) throw new Error(payload?.error || "Student card upload failed. Please try again.");
  return { upload_id: payload.upload_id, token: payload.token };
}
