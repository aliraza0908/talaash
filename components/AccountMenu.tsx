"use client";

import Link from "next/link";
import { fetchWithTimeout, sizedImage } from "@/lib/client";
import { Bookmark, ChevronDown, LoaderCircle, MessageCircle, Settings, ShieldCheck } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { fetchOwnProfile, type ProfileRow } from "@/lib/profile";

export default function AccountMenu({
  isAdmin,
  name,
}: {
  isAdmin?: boolean;
  name?: string;
}) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 8, top: 56 });

  // Fixed positioning clamped inside the viewport at every width
  // (mobile/tablet/laptop/desktop) so the menu can never clip off-screen.
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(224, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      setMenuPos({ left, top: rect.bottom + 8 });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    void fetchOwnProfile().then((result) => {
      if (cancelled) return;
      setProfile(result.profile);
      setSignedOut(result.signedOut);
      if (result.error) setError(result.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      // next-auth/react signOut works without a SessionProvider: it fetches
      // the CSRF token itself and posts to /api/auth/signout.
      await signOut({ callbackUrl: "/auth" });
    } catch {
      // Fallback: manual CSRF + signout POST, then hard-navigate.
      try {
        const csrfResponse = await fetchWithTimeout("/api/auth/csrf", { cache: "no-store" });
        const csrf = (await csrfResponse.json().catch(() => ({}))) as { csrfToken?: string };
        const response = await fetchWithTimeout("/api/auth/signout", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            csrfToken: csrf.csrfToken || "",
            callbackUrl: "/auth",
            json: "true",
          }),
        });
        if (!response.ok) throw new Error("signout failed");
        window.location.href = "/auth";
      } catch {
        setLoggingOut(false);
        setError("Logout failed. Please try again.");
      }
    }
  }

  if (!loading && signedOut && !profile) {
    return (
      <Link
        href="/auth"
        className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
      >
        Sign in
      </Link>
    );
  }

  const displayName = profile?.name || name || "Account";
  const showAdmin = Boolean(isAdmin || profile?.is_admin);

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-slate-600 hover:bg-slate-100"
      >
        <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
          {profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(profile.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" className="h-full w-full object-cover" />
          ) : loading ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            displayName.slice(0, 1)
          )}
        </span>
        <span className="hidden max-w-24 truncate sm:inline">{displayName}</span>
        <ChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" style={{ left: menuPos.left, top: menuPos.top, width: "min(224px, calc(100vw - 16px))" }} className="fixed z-[90] max-h-[calc(100vh-72px)] overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          {profile && (
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="truncate text-sm font-bold text-slate-800">{profile.name}</p>
              <p className="truncate text-xs text-slate-500">
                {profile.email || profile.role}
              </p>
            </div>
          )}
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Profile
          </Link>
          <Link
            href="/saved"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Bookmark className="h-4 w-4" /> Saved
          </Link>
          <Link
            href="/referral"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Invite friends
          </Link>
          <Link
            href="/messages"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <MessageCircle className="h-4 w-4" /> Messages
          </Link>
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-4 w-4" /> Settings
          </Link>
          {showAdmin && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50"
            >
              <ShieldCheck className="h-4 w-4" /> Admin
            </Link>
          )}
          {error && (
            <p className="mx-1 my-2 rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            onClick={() => void logout()}
            disabled={loggingOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-60"
          >
            {loggingOut && <LoaderCircle className="h-4 w-4 animate-spin" />}
            Logout
          </button>
        </div>
      )}
    </div>
  );
}
