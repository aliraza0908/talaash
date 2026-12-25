"use client";

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, MoreHorizontal, Trash2 } from "lucide-react";
import AppShell from "@/components/AppShell";
import { NOTIF_FILTERS, NotifIcon, normalizeNotice, notifMatches, type Notice } from "@/components/NotificationBell";
import { apiFetch, timeAgo } from "@/lib/gigs";
import { sizedImage } from "@/lib/client";

export default function NotificationsPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [menuId, setMenuId] = useState("");

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<{ notifications?: unknown[] }>("/api/notifications");
      setNotices((payload.notifications || []).map(normalizeNotice).filter((n) => n.id));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Notifications could not be loaded.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function markRead(id: string) {
    setNotices((cur) => cur.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try { await apiFetch("/api/notifications", { method: "PATCH", body: JSON.stringify({ id }) }); } catch { void load(); }
  }
  async function markAll() {
    setNotices((cur) => cur.map((n) => ({ ...n, read: true })));
    try { await apiFetch("/api/notifications", { method: "PATCH", body: JSON.stringify({ all: true }) }); } catch { void load(); }
  }
  async function remove(id: string) {
    setMenuId("");
    setNotices((cur) => cur.filter((n) => n.id !== id));
    try { await apiFetch(`/api/notifications?id=${encodeURIComponent(id)}`, { method: "DELETE" }); } catch { void load(); }
  }
  const visible = notices.filter((n) => notifMatches(n, filter));
  const unread = notices.filter((n) => !n.read).length;
  const groupOf = (iso: string) => {
    const d = new Date(iso); if (Number.isNaN(d.getTime())) return "Earlier";
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
    return diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7 ? "This week" : "Earlier";
  };
  const groups = ["Today", "Yesterday", "This week", "Earlier"]
    .map((label) => ({ label, items: visible.filter((n) => groupOf(n.created_at) === label) }))
    .filter((g) => g.items.length > 0);

  return (
    <AppShell active="Notifications">
      <main className="mx-auto max-w-2xl px-4 py-5 pb-28 sm:px-6 lg:pb-10">
        <section className="overflow-hidden rounded-xl border border-[#e3ddd0] bg-white shadow-sm">
          <div className="flex items-center justify-between px-5 pt-5">
            <h1 className="font-display text-xl font-bold text-[#3d2f45]">Notifications{unread > 0 ? ` (${unread} unread)` : ""}</h1>
            {unread > 0 && <button type="button" onClick={() => void markAll()} className="text-sm font-bold text-[#4c6b3c] hover:underline">Mark all read</button>}
          </div>
          <div className="flex gap-1.5 overflow-x-auto px-5 py-3">
            {NOTIF_FILTERS.map((f) => {
              const count = notices.filter((n) => !n.read && notifMatches(n, f.key)).length;
              return (
              <button key={f.key} type="button" onClick={() => setFilter(f.key)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold ${filter === f.key ? "bg-[#3d2f45] text-white" : "bg-[#fbf9f4] text-[#55525b] ring-1 ring-[#e3ddd0]"}`}>{f.label}{count > 0 ? ` (${count})` : ""}</button>
              );
            })}
          </div>
          {error && <p className="mx-5 mb-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
          {loading ? <p className="flex items-center gap-2 p-6 text-sm text-[#77747b]"><LoaderCircle className="h-4 w-4 animate-spin" />Loading…</p>
          : visible.length === 0 ? <p className="p-8 text-center text-sm text-[#77747b]">{filter === "all" ? "You are all caught up." : "Nothing in this filter yet."}</p>
          : groups.map((group) => (
            <div key={group.label}>
              <p className="border-t border-[#f0ece2] bg-[#fbf9f4] px-5 py-2 text-xs font-bold uppercase tracking-wide text-[#9b989e]">{group.label}</p>
              {group.items.map((notice) => (
            <div key={notice.id} className={`relative flex gap-3 border-t border-[#f0ece2] p-4 pr-12 text-sm ${notice.read ? "text-[#55525b]" : "bg-[#eef4e8] font-semibold text-[#29282d]"}`}>
              <a href={notice.link || "#"} onClick={(e) => { if (!notice.link) e.preventDefault(); if (!notice.read) void markRead(notice.id); }} className="flex min-w-0 flex-1 gap-3">
                {notice.actor ? (
                  <span className="relative shrink-0">
                    <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-[#efe9dc] font-bold text-[#3d2f45]">
                      {notice.actor.avatar_url ? <img src={sizedImage(notice.actor.avatar_url, 88)} alt="" className="h-full w-full object-cover" /> : notice.actor.name.slice(0, 1)}
                    </span>
                    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow"><NotifIcon type={notice.type} /></span>
                  </span>
                ) : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eef4e8]"><NotifIcon type={notice.type} /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block leading-6">{notice.text}</span>
                  {notice.created_at && <small className="mt-0.5 block text-xs font-normal text-[#9b989e]">{timeAgo(notice.created_at)}</small>}
                </span>
                {!notice.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-600" />}
              </a>
              <div className="absolute right-2 top-2">
                <button type="button" aria-label="Notification options" onClick={() => setMenuId(menuId === notice.id ? "" : notice.id)} className="rounded-full p-1.5 text-[#9b989e] hover:bg-white"><MoreHorizontal className="h-5 w-5" /></button>
                {menuId === notice.id && (
                  <div className="absolute right-0 top-9 z-10 w-48 rounded-xl border border-[#e3ddd0] bg-white p-1.5 shadow-xl">
                    {!notice.read && <button type="button" onClick={() => { setMenuId(""); void markRead(notice.id); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-[#fbf9f4]">Mark as read</button>}
                    <button type="button" onClick={() => void remove(notice.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" />Delete notification</button>
                  </div>
                )}
              </div>
            </div>
              ))}
            </div>
          ))}
        </section>
      </main>
    </AppShell>
  );
}
