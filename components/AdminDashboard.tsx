"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithTimeout } from "@/lib/client";
import AdminDataCenter from "@/components/AdminDataCenter";
import AdminManagement from "@/components/AdminManagement";
import Link from "next/link";
import {
  BadgeCheck,
  Check,
  LoaderCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

// Admin dashboard backed by the MongoDB admin API:
//   GET   /api/admin  -> { stats, users, posts }   (Admin-only)
//   PATCH /api/admin  -> { user_id, banned?, verified? }
// 401/403 renders an honest restricted state; every other failure is
// shown to the admin instead of being swallowed.

type Stats = { users: number; posts: number; gigs: number; messages: number };

type AdminUser = {
  id: string;
  name: string;
  email: string | null;
  role: string;
  verified: boolean;
  banned: boolean;
  email_verified: boolean;
  created_at: string | null;
};

// Serialized post shape is owned by the API; read defensively so a
// field rename there degrades to a missing label, not a crash.
type AdminPost = {
  id: string;
  title?: string | null;
  body?: string | null;
  post_type?: string | null;
  author_id?: string | null;
  authorId?: string | null;
  author_name?: string | null;
  author?: { name?: string | null } | string | null;
  created_at?: string | null;
};

type AdminEscrow = {
  id: string;
  post_title: string | null;
  buyer_name: string | null;
  seller_name: string | null;
  amount_pkr: number;
  method: string;
  payer_number: string;
  tid: string;
  status: string;
  admin_note: string | null;
  created_at: string | null;
};

type AdminStudentCard = {
  user_id: string;
  name: string;
  email: string | null;
  institute: string | null;
  degree: string | null;
  semester: string | null;
  roll_number: string | null;
  card_url: string | null;
  status: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  duplicate_roll: boolean;
};

type AdminCompany = { user_id: string; name: string; email: string | null; company_name: string | null; company_type: string | null; industry: string | null; city: string | null; description: string | null; status: string; rejection_reason: string | null; created_at: string | null };
type AdminReport = { id: string; target_type: string; target_id: string; reason: string; reporter_name: string | null; reporter_email: string | null; created_at: string | null };
type AdminData = {
  stats: Stats;
  users: AdminUser[];
  posts: AdminPost[];
  escrows: AdminEscrow[];
  student_cards: AdminStudentCard[];
  student_cards_pending?: number;
  companies: AdminCompany[];
  reports: AdminReport[];
};
type AdminTab = "users" | "cards" | "companies" | "reports" | "posts" | "escrow" | "team" | "data" | "admins";
type LoadState = "loading" | "ready" | "restricted" | "error";

export default function AdminDashboard() {
  const [tab, setTab] = useState<AdminTab>("users");
  const [data, setData] = useState<AdminData | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyEscrowId, setBusyEscrowId] = useState<string | null>(null);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [selectedCards, setSelectedCards] = useState<Set<string>>(new Set());
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const response = await fetchWithTimeout("/api/admin", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setState("restricted");
        return;
      }
      const payload = (await response.json().catch(() => null)) as
        | (AdminData & { error?: string })
        | null;
      if (!response.ok || !payload) {
        setError(
          payload?.error ||
            `Admin data could not be loaded (HTTP ${response.status}).`
        );
        setState("error");
        return;
      }
      setData({
        stats: payload.stats,
        users: payload.users || [],
        posts: payload.posts || [],
        escrows: payload.escrows || [],
        student_cards: payload.student_cards || [],
        companies: payload.companies || [],
        reports: payload.reports || [],
      });
      setState("ready");
    } catch {
      setError("Admin data could not be loaded. Check your connection and try again.");
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateUser(
    user: AdminUser,
    patch: { banned?: boolean; verified?: boolean }
  ) {
    setBusyUserId(user.id);
    setError("");
    try {
      const response = await fetchWithTimeout("/api/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id, ...patch }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setError(
          payload?.error ||
            `That change could not be saved (HTTP ${response.status}).`
        );
        return;
      }
      setData((current) =>
        current
          ? {
              ...current,
              users: current.users.map((item) =>
                item.id === user.id ? { ...item, ...patch } : item
              ),
            }
          : current
      );
    } catch {
      setError("That change could not be saved. Check your connection and try again.");
    } finally {
      setBusyUserId(null);
    }
  }

  
  async function decideCompany(company: AdminCompany, decision: "approved" | "rejected") {
    let reason = "";
    if (decision === "rejected") {
      reason = window.prompt("Reason for rejecting this company page:") || "";
      if (reason.trim().length < 3) return;
    }
    setBusyCardId(company.user_id);
    try {
      const response = await fetchWithTimeout("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company_user_id: company.user_id, company_decision: decision, company_reason: reason }) });
      if (!response.ok) throw new Error("failed");
      setData((current) => current ? { ...current, companies: current.companies.map((item) => item.user_id === company.user_id ? { ...item, status: decision, rejection_reason: decision === "rejected" ? reason : null } : item) } : current);
    } catch { setError("Company decision could not be saved. Try again."); }
    finally { setBusyCardId(null); }
  }
  async function resolveReport(report: AdminReport) {
    const response = await fetchWithTimeout("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ report_id: report.id }) });
    if (response.ok) setData((current) => current ? { ...current, reports: current.reports.filter((item) => item.id !== report.id) } : current);
  }

async function deletePost(post: AdminPost) {
    if (!window.confirm("Delete this post permanently?")) return;
    setError("");
    try {
      const response = await fetchWithTimeout(`/api/posts/${post.id}`, {
        method: "DELETE",
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setError(payload?.error || `Delete failed (HTTP ${response.status}).`);
        return;
      }
      setData((current) =>
        current
          ? { ...current, posts: current.posts.filter((item) => item.id !== post.id) }
          : current
      );
    } catch {
      setError("Delete failed. Check your connection and try again.");
    }
  }

  async function updateEscrow(order: AdminEscrow, status: string) {
    const note =
      status === "rejected"
        ? window.prompt("Reason shown to the buyer (optional):") || ""
        : "";
    setBusyEscrowId(order.id);
    setError("");
    try {
      const response = await fetchWithTimeout("/api/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          escrow_id: order.id,
          escrow_status: status,
          admin_note: note,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setError(
          payload?.error ||
            `That payment update failed (HTTP ${response.status}).`,
        );
        return;
      }
      setData((current) =>
        current
          ? {
              ...current,
              escrows: current.escrows.map((item) =>
                item.id === order.id ? { ...item, status } : item
              ),
            }
          : current
      );
    } catch {
      setError("That payment update failed. Check your connection and try again.");
    } finally {
      setBusyEscrowId(null);
    }
  }

  async function bulkApproveCards() {
    const ids = [...selectedCards];
    if (!ids.length) return;
    setError("");
    try {
      const response = await fetchWithTimeout("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_card_bulk_approve_ids: ids }) });
      const payload = (await response.json().catch(() => null)) as { error?: string; approved?: number } | null;
      if (!response.ok) { setError(payload?.error || "Bulk approve failed."); return; }
      setData((current) => current ? { ...current, student_cards_pending: Math.max(0, (current.student_cards_pending || 0) - (payload?.approved || 0)), student_cards: current.student_cards.map((item) => ids.includes(item.user_id) ? { ...item, status: "approved", rejection_reason: null } : item) } : current);
      setSelectedCards(new Set());
    } catch { setError("Bulk approve could not be saved. Check your connection and try again."); }
  }

  async function decideCard(card: AdminStudentCard, decision: "approved" | "rejected") {
    const reasonCode = rejectReasons[card.user_id] || "";
    const reason = rejectNotes[card.user_id] || "";
    if (decision === "rejected" && (!reasonCode || (reasonCode === "other" && reason.trim().length < 3))) { setError("Select a rejection reason so the student knows what to fix."); return; }
    setBusyCardId(card.user_id); setError("");
    try {
      const response = await fetchWithTimeout("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_card_user_id: card.user_id, student_card_decision: decision, student_card_reason_code: reasonCode, student_card_reason: reason }) });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) { setError(payload?.error || `That decision failed (HTTP ${response.status}).`); return; }
      setData((current) => current ? { ...current, student_cards: current.student_cards.map((item) => item.user_id === card.user_id ? { ...item, status: decision, rejection_reason: decision === "rejected" ? reason : null } : item) } : current);
    } catch { setError("That decision could not be saved. Check your connection and try again."); }
    finally { setBusyCardId(null); }
  }

  if (state === "restricted") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-12 w-12 text-rose-600" />
          <h1 className="mt-5 font-display text-3xl font-bold text-slate-900">
            Access denied
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            This dashboard is only available to Talaash administrators. Sign in
            with an admin account to continue.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/auth"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
            >
              Sign in
            </Link>
            <Link
              href="/feed"
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700"
            >
              Return to feed
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const users = data?.users || [];
  const posts = data?.posts || [];
  const filtered = users.filter((user) =>
    `${user.name} ${user.email || ""} ${user.role}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="/feed" className="font-display text-2xl font-bold">
            talaash<span className="text-emerald-600">.</span>
          </a>
          <span className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700">
            <ShieldCheck className="h-4 w-4" /> Admin
          </span>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-5 sm:p-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-700">
            Administration
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold">
            Talaash control room
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage members, community content, and moderation.
          </p>
        </div>

        {state === "loading" && (
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-500">
            <LoaderCircle className="h-5 w-5 animate-spin text-emerald-700" />
            Loading admin data...
          </p>
        )}

        {state === "error" && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
            <p className="text-sm font-semibold text-red-700">{error}</p>
            <button
              onClick={() => void load()}
              className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white"
            >
              Try again
            </button>
          </div>
        )}

        {state === "ready" && data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["Total users", data.stats.users],
                  ["Posts", data.stats.posts],
                  ["Gigs", data.stats.gigs],
                  ["Messages", data.stats.messages],
                ] as [string, number][]
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <p className="text-sm text-slate-500">{label}</p>
                  <strong className="mt-3 block font-display text-3xl">
                    {value}
                  </strong>
                </div>
              ))}
            </div>

            <div className="mt-8 flex gap-2 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              {(
                [
                  ["users", "Users"],
                  ["cards", `Student cards${data.student_cards.some((c) => c.status === "pending") ? ` (${data.student_cards.filter((c) => c.status === "pending").length})` : ""}`],
                  ["companies", `Companies${data.companies.some((c) => c.status === "pending") ? ` (${data.companies.filter((c) => c.status === "pending").length})` : ""}`],
                  ["reports", `Reports${data.reports.length ? ` (${data.reports.length})` : ""}`],
                  ["posts", "Recent posts"],
                  ["escrow", "Escrow payments"],
                  ["team", "Team members"],
                  ["data", "Data center"],
                  ["admins", "Admins"],
                ] as [AdminTab, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setTab(value)}
                  className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold ${
                    tab === value
                      ? "bg-slate-900 text-white"
                      : "text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {error && (
              <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}

            {tab === "users" && (
              <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4">
                  <div className="relative max-w-md">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      maxLength={100}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search users"
                      className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
                {filtered.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">
                    {users.length === 0
                      ? "No users yet."
                      : "No users match that search."}
                  </p>
                ) : (
                  filtered.map((user) => (
                    <div
                      key={user.id}
                      className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 last:border-0"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-800">
                        {user.name?.slice(0, 1) || <Users className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-bold">
                          {user.name}
                          {user.verified && (
                            <BadgeCheck
                              className="h-4 w-4 shrink-0 text-emerald-600"
                              aria-label="Verified"
                            />
                          )}
                          {user.banned && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                              Banned
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {user.email || "No email"} · {user.role}
                          {user.email_verified
                            ? " · email verified"
                            : " · email not verified"}
                          {user.created_at
                            ? ` · joined ${formatDate(user.created_at)}`
                            : ""}
                        </p>
                      </div>
                      <button
                        disabled={busyUserId === user.id}
                        onClick={() =>
                          void updateUser(user, { verified: !user.verified })
                        }
                        className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${
                          user.verified
                            ? "bg-slate-100 text-slate-700"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        <BadgeCheck className="mr-1 inline h-3 w-3" />
                        {user.verified ? "Remove tick" : "Verify"}
                      </button>
                      <button
                        disabled={busyUserId === user.id}
                        onClick={() =>
                          void updateUser(user, { banned: !user.banned })
                        }
                        className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${
                          user.banned
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {user.banned ? (
                          <>
                            <Check className="mr-1 inline h-3 w-3" />
                            Unban
                          </>
                        ) : (
                          <>
                            <X className="mr-1 inline h-3 w-3" />
                            Ban
                          </>
                        )}
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "cards" && (
              <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4"><h2 className="font-display text-lg font-bold">Student card verification{data.student_cards_pending ? ` — ${data.student_cards_pending} pending` : ""}</h2><p className="text-sm text-slate-500">Oldest first. Check the card photo against the name, institute and roll number, then approve or reject.</p>{selectedCards.size > 0 && <button onClick={() => void bulkApproveCards()} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">Approve selected ({selectedCards.size})</button>}</div>
                {data.student_cards.length === 0 ? <p className="p-6 text-sm text-slate-500">No student-card applications yet.</p> : <div className="divide-y divide-slate-100">{data.student_cards.map((card) => (
                  <div key={card.user_id} className="flex flex-wrap gap-4 p-4">
                    {card.card_url ? <a href={card.card_url} target="_blank" rel="noreferrer" className="shrink-0"><img src={card.card_url} alt="Student card" className="h-36 w-56 rounded-xl border border-slate-200 object-contain bg-slate-50" /></a> : <div className="flex h-36 w-56 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">No card photo</div>}
                    <div className="min-w-0 flex-1">
                      <label className="flex items-center gap-2"><input type="checkbox" disabled={card.status !== "pending"} checked={selectedCards.has(card.user_id)} onChange={(e) => setSelectedCards((s) => { const n = new Set(s); if (e.target.checked) n.add(card.user_id); else n.delete(card.user_id); return n; })} /><strong>{card.name}</strong></label>
                      <p className="text-sm text-slate-500">{card.email || "No email"} · {card.institute || "No institute"}{card.degree ? ` · ${card.degree}` : ""}{card.semester ? ` · ${card.semester} semester` : ""}</p>
                      <p className="text-sm text-slate-500">Roll number: <strong className="text-slate-800">{card.roll_number || "—"}</strong>{card.submitted_at ? ` · submitted ${formatDate(card.submitted_at)}` : ""}</p>
                      <p className="mt-1 text-sm font-semibold">Status: {card.status}{card.rejection_reason ? ` — ${card.rejection_reason}` : ""}</p>
                      {card.duplicate_roll && <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Warning: another account uses this roll number at this institute.</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button disabled={busyCardId === card.user_id || card.status === "approved"} onClick={() => void decideCard(card, "approved")} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Approve</button>
                        <select aria-label="Rejection reason" value={rejectReasons[card.user_id] || ""} onChange={(e) => setRejectReasons((r) => ({ ...r, [card.user_id]: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
                          <option value="">Select reject reason</option>
                          <option value="blurry_photo">Blurry photo</option>
                          <option value="old_card">Old / expired card</option>
                          <option value="name_mismatch">Name does not match</option>
                          <option value="roll_mismatch">Roll number does not match</option>
                          <option value="other">Other</option>
                        </select>
                        {rejectReasons[card.user_id] === "other" && <input aria-label="Rejection note" placeholder="Write the reason" value={rejectNotes[card.user_id] || ""} onChange={(e) => setRejectNotes((r) => ({ ...r, [card.user_id]: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-2 text-sm" />}
                        <button disabled={busyCardId === card.user_id || card.status === "rejected"} onClick={() => void decideCard(card, "rejected")} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-50">Reject</button>
                      </div>
                    </div>
                  </div>
                ))}</div>}
              </section>
            )}

            {tab === "companies" && (
              <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4"><h2 className="font-display text-lg font-bold">Company approval</h2><p className="text-sm text-slate-500">New company pages wait here. Approve only real businesses; pending companies cannot post opportunities or gigs.</p></div>
                {data.companies.length === 0 ? <p className="p-6 text-sm text-slate-500">No company applications yet.</p> : <div className="divide-y divide-slate-100">{data.companies.map((company) => (
                  <div key={company.user_id} className="p-4">
                    <strong>{company.company_name || company.name}</strong>
                    <p className="text-sm text-slate-500">{company.email || ""} · {company.company_type || ""} · {company.industry || ""} · {company.city || ""}</p>
                    {company.description && <p className="mt-1 text-sm text-slate-600">{company.description}</p>}
                    <p className="mt-1 text-sm font-semibold">Status: {company.status}{company.rejection_reason ? ` — ${company.rejection_reason}` : ""}</p>
                    <div className="mt-3 flex gap-2">
                      <button disabled={busyCardId === company.user_id || company.status === "approved"} onClick={() => void decideCompany(company, "approved")} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Approve</button>
                      <button disabled={busyCardId === company.user_id || company.status === "rejected"} onClick={() => void decideCompany(company, "rejected")} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-50">Reject</button>
                    </div>
                  </div>
                ))}</div>}
              </section>
            )}
            {tab === "reports" && (
              <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4"><h2 className="font-display text-lg font-bold">Reports</h2><p className="text-sm text-slate-500">User and post reports. Ban or delete from Users/Recent posts, then resolve.</p></div>
                {data.reports.length === 0 ? <p className="p-6 text-sm text-slate-500">No open reports.</p> : <div className="divide-y divide-slate-100">{data.reports.map((report) => (
                  <div key={report.id} className="p-4">
                    <strong className="capitalize">{report.target_type} report</strong>
                    <p className="text-sm text-slate-600">{report.reason}</p>
                    <p className="text-sm text-slate-500">By {report.reporter_name || "member"} {report.reporter_email ? `(${report.reporter_email})` : ""} · target {report.target_id}</p>
                    <button onClick={() => void resolveReport(report)} className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-bold">Resolve</button>
                  </div>
                ))}</div>}
              </section>
            )}
            {tab === "posts" && (
              <section className="mt-5 space-y-3">
                {posts.length === 0 ? (
                  <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
                    No posts yet.
                  </p>
                ) : (
                  posts.map((post) => (
                    <article
                      key={post.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <h2 className="font-bold">
                        {post.title || "Untitled post"}
                      </h2>
                      {post.body && (
                        <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                          {post.body}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-slate-400">
                        {postAuthor(post)}
                        {post.post_type ? ` · ${post.post_type}` : ""}
                        {post.created_at
                          ? ` · ${formatDate(post.created_at)}`
                          : ""}
                      </p>
                      <button
                        onClick={() => void deletePost(post)}
                        className="mt-3 rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-bold text-rose-700 hover:bg-rose-50"
                      >
                        Delete post
                      </button>
                    </article>
                  ))
                )}
              </section>
            )}

                        {tab === "escrow" && (
              <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4">
                  <h2 className="font-display text-lg font-bold">
                    JazzCash / Easypaisa TID queue
                  </h2>
                  <p className="text-sm text-slate-500">
                    Verify each TID against the escrow account before marking
                    it funded. Release only after delivery is confirmed.
                  </p>
                </div>
                {(data.escrows || []).length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">
                    No escrow payments yet. When a buyer submits a TID it
                    will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.escrows.map((order) => (
                      <div key={order.id} className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <strong>
                              PKR {order.amount_pkr.toLocaleString("en-US")} ·{" "}
                              {order.method === "jazzcash"
                                ? "JazzCash"
                                : "Easypaisa"}
                            </strong>
                            <p className="text-sm text-slate-500">
                              {order.post_title || "Gig"} · Buyer{" "}
                              {order.buyer_name || "unknown"} → Seller{" "}
                              {order.seller_name || "unknown"}
                            </p>
                            <p className="text-sm text-slate-500">
                              TID {order.tid} · Paid from {order.payer_number}
                              {order.created_at
                                ? ` · ${formatDate(order.created_at)}`
                                : ""}
                            </p>
                            <p className="mt-1 text-sm font-semibold">
                              Status: {order.status.replace(/_/g, " ")}
                              {order.admin_note ? ` — ${order.admin_note}` : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {order.status === "pending_verification" && (
                              <>
                                <button
                                  disabled={busyEscrowId === order.id}
                                  onClick={() => void updateEscrow(order, "funded")}
                                  className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                                >
                                  Verify &amp; fund
                                </button>
                                <button
                                  disabled={busyEscrowId === order.id}
                                  onClick={() => void updateEscrow(order, "rejected")}
                                  className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {order.status === "funded" && (
                              <>
                                <button
                                  disabled={busyEscrowId === order.id}
                                  onClick={() => void updateEscrow(order, "released")}
                                  className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                                >
                                  Release to seller
                                </button>
                                <button
                                  disabled={busyEscrowId === order.id}
                                  onClick={() => void updateEscrow(order, "refunded")}
                                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"
                                >
                                  Refund buyer
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

{tab === "team" && (
              <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-display text-xl font-bold">Team members</h2>
                <p className="mt-2 text-sm text-slate-500">
                  The homepage team section is managed in code, not in the
                  database.
                </p>
                <a
                  href="/admin/team"
                  className="mt-5 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
                >
                  Open Team members
                </a>
              </section>
            )}

            {tab === "data" && <AdminDataCenter />}
            {tab === "admins" && <AdminManagement />}
          </>
        )}
      </div>
    </main>
  );
}

function postAuthor(post: AdminPost) {
  if (post.author_name) return post.author_name;
  if (typeof post.author === "string" && post.author) return post.author;
  if (post.author && typeof post.author === "object" && post.author.name) {
    return post.author.name;
  }
  return "Unknown author";
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}
