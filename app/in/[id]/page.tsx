import { redirect } from "next/navigation";

// Legacy/app QR profile links use /in/<username>; the web profile
// route is /u/<username>. Redirect so scanned QR codes never 404.
export default function LegacyProfileRedirect({ params }: { params: { id: string } }) {
  redirect(`/u/${encodeURIComponent(params.id)}`);
}
