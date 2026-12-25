// Avatar/media uploads go to Cloudinary (already used by the Flutter app:
// cloud iysyi8as, unsigned preset talaash_unsigned, test upload confirmed
// 15 Dec 2026). These are public identifiers, not secrets. Override via env.
import { fetchWithTimeout, validateUploadFile } from "@/lib/client";

const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "iysyi8as";
const PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "talaash_unsigned";

export async function uploadToCloudinary(file: File): Promise<string> {
  const invalid = await validateUploadFile(file, "media");
  if (invalid) throw new Error(invalid);
  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", PRESET);
  form.append("folder", "talaash-web");
  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${CLOUD}/auto/upload`, { method: "POST", body: form }, 60000);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.secure_url) {
    throw new Error(payload?.error?.message || "Upload failed. Please try again.");
  }
  return payload.secure_url as string;
}
