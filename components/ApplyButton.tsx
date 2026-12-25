"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/gigs";

// One-click apply: the student's profile is sent as their CV.
export default function ApplyButton({
  postId,
  applied,
  applicationCount,
  isOwner,
  viewerRole,
  signedOut,
  onApplied,
  onError,
  onNotice,
  className,
}: {
  postId: string;
  applied?: boolean;
  applicationCount?: number;
  isOwner?: boolean;
  viewerRole?: string | null;
  signedOut?: boolean;
  onApplied?: () => void;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(Boolean(applied));
  const base =
    className ||
    "rounded-lg bg-[#756548] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#5f5238] disabled:opacity-60";

  if (isOwner) {
    return (
      <a href="/profile#applications" className={base}>
        Applicants{typeof applicationCount === "number" ? ` (${applicationCount})` : ""}
      </a>
    );
  }
  if (signedOut) {
    return (
      <a href="/auth" className={base}>
        Sign in to apply
      </a>
    );
  }
  if (viewerRole && viewerRole !== "Student") return null;
  if (done || applied) {
    return (
      <span className="rounded-lg bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800">
        Applied with your profile ✓
      </span>
    );
  }

  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      await apiFetch("/api/applications", {
        method: "POST",
        body: JSON.stringify({ post_id: postId }),
      });
      setDone(true);
      onApplied?.();
      onNotice?.("Applied. Your profile was sent as your CV.");
      onError?.("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Application could not be sent.";
      if (/already applied/i.test(message)) setDone(true);
      onError?.(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" disabled={busy} onClick={() => void apply()} className={base}>
      {busy ? "Applying..." : "Apply with my profile"}
    </button>
  );
}
