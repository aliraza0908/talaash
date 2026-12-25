"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Heart, LoaderCircle, MessageCircle, UserPlus } from "lucide-react";
import { ApiError, apiFetch, timeAgo } from "@/lib/gigs";
import { sizedImage } from "@/lib/client";

type Notice = {
  id: string;
  type: string;
  text: string;
  link: string | null;
  read: boolean;
  created_at: string;
  actor: { id: string; name: string; avatar_url: string | null } | null;
};

function normalizeNotice(raw: unknown): Notice {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id ?? r._id ?? ""),
    type: String(r.type ?? ""),
    text: String(r.text ?? r.message ?? ""),
    link: typeof r.link === "string" && r.link ? r.link : null,
    read: Boolean(r.read),
    created_at: String(r.created_at ?? r.createdAt ?? ""),
    actor:
      r.actor && typeof r.actor === "object"
        ? {
            id: String((r.actor as Record<string, unknown>).id ?? ""),
            name: String((r.actor as Record<string, unknown>).name ?? "Member"),
            avatar_url:
              typeof (r.actor as Record<string, unknown>).avatar_url === "string"
                ? ((r.actor as Record<string, unknown>).avatar_url as string)
                : null,
          }
        : null,
  };
}

export default function NotificationBell() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<{ notifications?: unknown[]; unread?: number }>(
        "/api/notifications"
      );
      const next = (payload.notifications || []).map(normalizeNotice).filter((n) => n.id);
      setNotices(next);
      setUnread(
        typeof payload.unread === "number"
          ? payload.unread
          : next.filter((notice) => !notice.read).length
      );
      setSignedOut(false);
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSignedOut(true);
        setNotices([]);
        setUnread(0);
      } else {
        setError(err instanceof Error ? err.message : "Notifications could not be loaded.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function markRead(id: string) {
    setNotices((current) =>
      current.map((notice) => (notice.id === id ? { ...notice, read: true } : notice))
    );
    setUnread((current) => Math.max(0, current - 1));
    try {
      await apiFetch("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ id }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark that notification as read.");
      void load();
    }
  }

  async function markAllRead() {
    if (!notices.some((notice) => !notice.read)) return;
    setNotices((current) => current.map((notice) => ({ ...notice, read: true })));
    setUnread(0);
    try {
      await apiFetch("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ all: true }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark notifications as read.");
      void load();
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-label="Notifications"
        onClick={() => {
          setOpen(!open);
          if (!open) void load();
        }}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed right-2 top-16 z-[90] w-80 max-w-[calc(100vw-16px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:right-0 sm:top-12">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <strong>Notifications</strong>
            {!signedOut && (
              <button onClick={() => void markAllRead()} className="text-xs font-bold text-emerald-700">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-auto">
            {signedOut ? (
              <p className="p-6 text-center text-sm text-slate-500">
                Sign in to see your notifications.{" "}
                <a href="/auth" className="font-bold text-emerald-700">
                  Sign in
                </a>
              </p>
            ) : loading ? (
              <p className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
                <LoaderCircle className="h-4 w-4 animate-spin" /> Loading...
              </p>
            ) : notices.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">You are all caught up.</p>
            ) : (
              notices.map((notice) => (
                <a
                  key={notice.id}
                  href={notice.link || "#"}
                  onClick={(event) => {
                    if (!notice.link) event.preventDefault();
                    if (!notice.read) void markRead(notice.id);
                    setOpen(false);
                  }}
                  className={`flex gap-3 border-b border-slate-100 p-4 text-sm hover:bg-slate-50 ${
                    notice.read ? "" : "bg-emerald-50/50"
                  }`}
                >
                  {notice.actor ? (
                    <span className="relative shrink-0">
                      <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">
                        {notice.actor.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(notice.actor.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" className="h-full w-full object-cover" />
                        ) : (
                          notice.actor.name.slice(0, 1)
                        )}
                      </span>
                      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white shadow">
                        {notice.type === "message" ? (
                          <MessageCircle className="h-3 w-3 text-emerald-700" />
                        ) : notice.type === "like" || notice.type === "comment" ? (
                          <Heart className="h-3 w-3 text-emerald-700" />
                        ) : (
                          <UserPlus className="h-3 w-3 text-emerald-700" />
                        )}
                      </span>
                    </span>
                  ) : notice.type === "message" ? (
                    <MessageCircle className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : notice.type === "like" || notice.type === "comment" ? (
                    <Heart className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : (
                    <UserPlus className="h-4 w-4 shrink-0 text-emerald-700" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block">{notice.text}</span>
                    {notice.created_at && (
                      <small className="mt-1 block text-xs text-slate-400">
                        {timeAgo(notice.created_at)}
                      </small>
                    )}
                  </span>
                  {!notice.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-600" />}
                </a>
              ))
            )}
          </div>
          {error && (
            <p className="border-t border-red-100 bg-red-50 p-3 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
