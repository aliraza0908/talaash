"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AtSign, Bell, BriefcaseBusiness, Heart, LoaderCircle, MessageCircle, MoreHorizontal, Repeat2, Sparkles, Trash2, UserPlus } from "lucide-react";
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

export const NOTIF_FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "opportunities", label: "Opportunities" },
  { key: "messages", label: "Messages" },
  { key: "myposts", label: "My posts" },
  { key: "mentions", label: "Mentions" },
] as const;
export function notifMatches(notice: Notice, filter: string): boolean {
  if (filter === "all") return true;
  if (filter === "unread") return !notice.read;
  if (filter === "messages") return notice.type === "message";
  if (filter === "opportunities") return ["opportunity", "opportunity_match", "matched_opportunity", "application", "application_sent", "escrow"].includes(notice.type);
  if (filter === "myposts") return ["like", "comment", "repost", "client_post", "client_digest", "follow"].includes(notice.type);
  if (filter === "mentions") return notice.type === "mention";
  return true;
}
export function NotifIcon({ type }: { type: string }) {
  const cls = "h-3 w-3 text-[#4c6b3c]";
  if (type === "message") return <MessageCircle className={cls} />;
  if (type === "mention") return <AtSign className={cls} />;
  if (type === "repost") return <Repeat2 className={cls} />;
  if (["opportunity", "opportunity_match", "matched_opportunity", "application", "application_sent", "escrow"].includes(type)) return <BriefcaseBusiness className={cls} />;
  if (type.startsWith("recommendation")) return <Sparkles className={cls} />;
  if (type === "like" || type === "comment") return <Heart className={cls} />;
  return <UserPlus className={cls} />;
}
export type { Notice };
export { normalizeNotice };

export default function NotificationBell() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [menuId, setMenuId] = useState<string>("");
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

  async function deleteNotice(id: string) {
    setMenuId("");
    setNotices((current) => current.filter((n) => n.id !== id));
    try {
      const payload = await apiFetch<{ unread?: number }>(`/api/notifications?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (typeof payload.unread === "number") setUnread(payload.unread);
    } catch { void load(); }
  }
  const visibleNotices = notices.filter((n) => notifMatches(n, filter));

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
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 px-3 py-2">
            {NOTIF_FILTERS.map((f) => (
              <button key={f.key} type="button" onClick={() => setFilter(f.key)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${filter === f.key ? "bg-[#3d2f45] text-white" : "bg-[#fbf9f4] text-[#55525b] ring-1 ring-[#e3ddd0]"}`}>{f.label}</button>
            ))}
            <a href="/notifications" className="ml-auto shrink-0 px-2 py-1 text-xs font-bold text-[#4c6b3c] hover:underline">See all</a>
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
            ) : visibleNotices.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">{filter === "all" ? "You are all caught up." : "Nothing in this filter yet."}</p>
            ) : (
              visibleNotices.map((notice) => (
                <a
                  key={notice.id}
                  href={notice.link || "#"}
                  onClick={(event) => {
                    if (!notice.link) event.preventDefault();
                    if (!notice.read) void markRead(notice.id);
                    setOpen(false);
                  }}
                  className={`relative flex gap-3 border-b border-slate-100 p-4 pr-10 text-sm hover:bg-slate-50 ${
                    notice.read ? "text-slate-600" : "bg-[#eef4e8] font-semibold text-[#29282d]"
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
                        <NotifIcon type={notice.type} />
                      </span>
                    </span>
                  ) : (<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eef4e8]"><NotifIcon type={notice.type} /></span>)}
                  <span className="min-w-0 flex-1">
                    <span className="block">{notice.text}</span>
                    {notice.created_at && (
                      <small className="mt-1 block text-xs text-slate-400">
                        {timeAgo(notice.created_at)}
                      </small>
                    )}
                  </span>
                  {!notice.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-600" />}
                  <span className="absolute right-2 top-2">
                    <button type="button" aria-label="Notification options" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setMenuId(menuId === notice.id ? "" : notice.id); }} className="rounded-full p-1 text-slate-400 hover:bg-white"><MoreHorizontal className="h-4 w-4" /></button>
                    {menuId === notice.id && (
                      <span className="absolute right-0 top-7 z-10 block w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                        {!notice.read && <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setMenuId(""); void markRead(notice.id); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-slate-50">Mark as read</button>}
                        <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void deleteNotice(notice.id); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" />Delete notification</button>
                      </span>
                    )}
                  </span>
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
