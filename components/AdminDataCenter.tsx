"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, LoaderCircle, Search, X } from "lucide-react";
import { fetchWithTimeout } from "@/lib/client";

// Admin Data Center: full read access to platform data (admin-only API,
// every view/export audit-logged server-side).
//   GET /api/admin/data?section=...   GET /api/admin/export?dataset=...
// Student-card images are never shown here; message bodies never leave
// the server (counts only).

type Section = "overview" | "users" | "applications" | "opportunities" | "content" | "audit";
type Row = Record<string, any>;

const SECTIONS: [Section, string][] = [
  ["overview", "Overview"],
  ["users", "Users"],
  ["applications", "Applications"],
  ["opportunities", "Opportunities"],
  ["content", "Content"],
  ["audit", "Audit log"],
];

const PAGE_SIZE = 50;

function fmtDate(value: unknown): string {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Cell({ children }: { children: React.ReactNode }) {
  return <td className="whitespace-nowrap px-3 py-2 align-top text-slate-700">{children ?? "—"}</td>;
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-2 font-bold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function Badge({ value }: { value: unknown }) {
  const text = String(value ?? "—");
  const tone =
    ["approved", "accepted", "funded", "released", "resolved"].includes(text)
      ? "bg-emerald-50 text-emerald-700"
      : ["pending", "pending_verification", "submitted", "applied", "open"].includes(text)
        ? "bg-amber-50 text-amber-700"
        : ["rejected", "banned", "removed", "refunded"].includes(text)
          ? "bg-red-50 text-red-700"
          : "bg-slate-100 text-slate-600";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tone}`}>{text}</span>;
}

function Breakdown({ title, data }: { title: string; data?: Record<string, number> }) {
  const entries = Object.entries(data || {});
  if (!entries.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <ul className="mt-2 space-y-1 text-sm text-slate-600">
        {entries.map(([key, value]) => (
          <li key={key} className="flex justify-between gap-4">
            <span className="capitalize">{key.replace(/_/g, " ")}</span>
            <strong className="text-slate-900">{Number(value).toLocaleString()}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminDataCenter() {
  const [section, setSection] = useState<Section>("overview");
  const [data, setData] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [institute, setInstitute] = useState("");
  const [offset, setOffset] = useState(0);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ section, limit: String(PAGE_SIZE), offset: String(offset) });
      if (q.trim()) params.set("q", q.trim());
      if (role) params.set("role", role);
      if (status) params.set("status", status);
      if (institute.trim()) params.set("institute", institute.trim());
      const response = await fetchWithTimeout(`/api/admin/data?${params}`, { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as Row | null;
      if (!response.ok || !payload) {
        throw new Error(payload?.error || "Could not load data center.");
      }
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load data center.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [section, q, role, status, institute, offset]);

  useEffect(() => {
    const timer = setTimeout(load, q || institute ? 350 : 0);
    return () => clearTimeout(timer);
  }, [load, q, institute]);

  const openUser = async (userId: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      const response = await fetchWithTimeout(
        `/api/admin/data?section=user&user_id=${encodeURIComponent(userId)}`,
        { cache: "no-store" },
      );
      const payload = (await response.json().catch(() => null)) as Row | null;
      if (!response.ok || !payload) throw new Error(payload?.error || "Could not load user.");
      setDetail(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load user.");
    } finally {
      setDetailLoading(false);
    }
  };

  const switchSection = (next: Section) => {
    setSection(next);
    setOffset(0);
    setStatus("");
    setData(null);
  };

  const total = typeof data?.total === "number" ? data.total : null;

  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Data center</h2>
          <p className="mt-1 text-sm text-slate-500">
            Full platform data for the admin. Every view and export is audit-logged.
            Student-card images and message bodies are never shown here.
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {SECTIONS.map(([value, label]) => (
          <button
            key={value}
            onClick={() => switchSection(value)}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold ${
              section === value ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ExportPanel />

      {section !== "overview" && section !== "content" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setOffset(0); }}
              placeholder={
                section === "users" || section === "applications"
                  ? "Search name, email, phone, roll number…"
                  : section === "opportunities"
                    ? "Search title or organization…"
                    : "Search action, admin email, target…"
              }
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-slate-400"
            />
          </div>
          {section === "users" && (
            <>
              <select value={role} onChange={(e) => { setRole(e.target.value); setOffset(0); }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">
                <option value="">All roles</option>
                {["Student", "Client", "Professor", "Admin"].map((r) => <option key={r}>{r}</option>)}
              </select>
              <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">
                <option value="">All statuses</option>
                <option value="banned">Banned</option>
                <option value="verified">Verified</option>
                <option value="pending_card">Pending student card</option>
                <option value="pending_company">Pending company</option>
                <option value="email_unverified">Email unverified</option>
              </select>
              <input value={institute} onChange={(e) => { setInstitute(e.target.value); setOffset(0); }}
                placeholder="Institute filter"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400" />
            </>
          )}
          {section === "applications" && (
            <>
              <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">
                <option value="">All statuses</option>
                {["submitted", "applied", "shortlisted", "accepted", "rejected", "withdrawn"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input value={institute} onChange={(e) => { setInstitute(e.target.value); setOffset(0); }}
                placeholder="Applicant institute"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400" />
            </>
          )}
          {section === "opportunities" && (
            <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">
              <option value="">All statuses</option>
              {["pending", "approved", "rejected", "removed"].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>
      )}

      <div className="mt-4">
        {loading && !data ? (
          <p className="flex items-center gap-2 p-6 text-sm font-semibold text-slate-500">
            <LoaderCircle className="h-4 w-4 animate-spin" /> Loading…
          </p>
        ) : data ? (
          <>
            {section === "overview" && <Overview data={data} />}
            {section === "users" && <UsersTable rows={data.users || []} onOpen={openUser} />}
            {section === "applications" && <ApplicationsTable rows={data.applications || []} onOpen={openUser} />}
            {section === "opportunities" && <OpportunitiesTable rows={data.opportunities || []} onOpen={openUser} />}
            {section === "content" && <ContentView data={data} />}
            {section === "audit" && <AuditTable rows={data.audit || []} />}
          </>
        ) : null}
      </div>

      {total !== null && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>
            {total === 0 ? "No rows" : `Showing ${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${total.toLocaleString()}`}
          </span>
          <span className="flex gap-2">
            <button disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40">
              Previous
            </button>
            <button disabled={offset + PAGE_SIZE >= total || loading} onClick={() => setOffset(offset + PAGE_SIZE)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40">
              Next
            </button>
          </span>
        </div>
      )}

      {(detail || detailLoading) && (
        <UserDrawer detail={detail} loading={detailLoading} onClose={() => setDetail(null)} />
      )}
    </section>
  );
}

function ExportPanel() {
  const datasets: [string, string][] = [
    ["users", "Users"],
    ["applications", "Applications"],
    ["opportunities", "Opportunities"],
  ];
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Download className="h-4 w-4" /> Export data
      </h3>
      <p className="mt-1 text-[13px] text-slate-500">
        Full export includes email, phone, institute and roll number.
        Anonymized export hashes name/email/roll/id and drops phone numbers —
        use that one for model training or sharing. Every export is audit-logged.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {datasets.map(([dataset, label]) => (
          <div key={dataset} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-sm font-bold text-slate-800">{label}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([
                ["Full CSV", `dataset=${dataset}&format=csv`],
                ["Full JSON", `dataset=${dataset}&format=json`],
                ["Anonymized CSV", `dataset=${dataset}&format=csv&anonymized=1`],
                ["Anonymized JSON", `dataset=${dataset}&format=json&anonymized=1`],
              ] as [string, string][]).map(([text, query]) => (
                <a key={text} href={`/api/admin/export?${query}`} download
                  className="rounded-md bg-slate-900 px-2.5 py-1.5 text-[12px] font-bold text-white hover:bg-slate-700">
                  {text}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Overview({ data }: { data: Row }) {
  const cards: [string, number][] = [
    ["Users", data.users?.total ?? 0],
    ["Signups (7d)", data.users?.signups_7d ?? 0],
    ["Posts & gigs", data.posts?.total ?? 0],
    ["Opportunities", data.opportunities?.total ?? 0],
    ["Applications", data.applications?.total ?? 0],
    ["Messages", data.messages?.total ?? 0],
    ["Open reports", data.reports?.open ?? 0],
    ["Pending cards", data.users?.pending_student_cards ?? 0],
    ["Pending companies", data.users?.pending_companies ?? 0],
    ["Banned users", data.users?.banned ?? 0],
    ["Connections", data.connections ?? 0],
    ["Follows", data.follows ?? 0],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[13px] text-slate-500">{label}</p>
            <strong className="mt-1 block font-display text-2xl text-slate-900">
              {Number(value).toLocaleString()}
            </strong>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Breakdown title="Users by role" data={data.users?.by_role} />
        <Breakdown title="Posts by type" data={data.posts?.by_type} />
        <Breakdown title="Opportunities by status" data={data.opportunities?.by_status} />
        <Breakdown title="Opportunities by type" data={data.opportunities?.by_type} />
        <Breakdown title="Escrow by status" data={data.escrow?.by_status} />
        <Breakdown title="Escrow amount (PKR) by status" data={data.escrow?.amount_pkr_by_status} />
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Top institutes</h3>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {(data.top_institutes || []).map((r: Row) => (
              <li key={r.institute} className="flex justify-between gap-4">
                <span className="truncate">{r.institute}</span>
                <strong className="text-slate-900">{r.users}</strong>
              </li>
            ))}
            {!data.top_institutes?.length && <li>No institute data yet.</li>}
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Top skills</h3>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {(data.top_skills || []).map((r: Row) => (
              <li key={r.skill} className="flex justify-between gap-4">
                <span className="truncate">{r.skill}</span>
                <strong className="text-slate-900">{r.users}</strong>
              </li>
            ))}
            {!data.top_skills?.length && <li>No skills yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

function UsersTable({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="p-6 text-sm text-slate-500">No users match these filters.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <Table head={["User", "Contact", "Role", "Institute / company", "Verification", "Skills", "CGPA", "Posts", "Apps", "Msgs", "Joined"]}>
        {rows.map((u) => (
          <tr key={u.id} className="hover:bg-slate-50">
            <Cell>
              <button onClick={() => onOpen(u.id)} className="font-bold text-slate-900 underline-offset-2 hover:underline">
                {u.name}
              </button>
              {u.banned && <span className="ml-2"><Badge value="banned" /></span>}
              {u.username && <span className="block text-[12px] text-slate-400">@{u.username}</span>}
            </Cell>
            <Cell>{u.email}<span className="block text-[12px] text-slate-400">{u.phone || "no phone"}</span></Cell>
            <Cell>{u.role}</Cell>
            <Cell>
              {u.institute || u.company_name || "—"}
              <span className="block text-[12px] text-slate-400">
                {[u.degree, u.semester && `Sem ${u.semester}`, u.roll_number, u.city].filter(Boolean).join(" · ")}
              </span>
            </Cell>
            <Cell>
              <Badge value={u.student_verification_status !== "not_required" ? u.student_verification_status : u.company_status} />
              <span className="block text-[12px] text-slate-400">
                {u.student_verification_method || ""}{u.verified ? " · verified" : ""}{u.email_verified ? "" : " · email unverified"}
              </span>
            </Cell>
            <Cell><span className="block max-w-[180px] truncate">{(u.skills || []).join(", ") || "—"}</span></Cell>
            <Cell>{u.cgpa ?? "—"}</Cell>
            <Cell>{u.counts?.posts ?? 0}</Cell>
            <Cell>{u.counts?.applications ?? 0}</Cell>
            <Cell>{u.counts?.messages_sent ?? 0}</Cell>
            <Cell>{fmtDate(u.created_at)}</Cell>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function ApplicationsTable({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="p-6 text-sm text-slate-500">No applications match these filters.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <Table head={["Applicant", "Contact", "Institute / roll", "Applied to", "Kind", "Status", "Date"]}>
        {rows.map((a) => (
          <tr key={`${a.kind}-${a.id}`} className="hover:bg-slate-50">
            <Cell>
              <button onClick={() => onOpen(a.applicant.id)} className="font-bold text-slate-900 underline-offset-2 hover:underline">
                {a.applicant.name || "Unknown"}
              </button>
              <span className="block text-[12px] text-slate-400">{a.applicant.role}</span>
            </Cell>
            <Cell>{a.applicant.email}<span className="block text-[12px] text-slate-400">{a.applicant.phone || "no phone"}</span></Cell>
            <Cell>{a.applicant.institute || "—"}<span className="block text-[12px] text-slate-400">{a.applicant.roll_number || ""}</span></Cell>
            <Cell>
              <span className="block max-w-[260px] truncate font-semibold text-slate-800">{a.target_title || "—"}</span>
              <span className="block text-[12px] text-slate-400">
                {[a.organization, a.owner_name, a.target_type].filter(Boolean).join(" · ")}
              </span>
            </Cell>
            <Cell>{a.kind}</Cell>
            <Cell><Badge value={a.status} /></Cell>
            <Cell>{fmtDate(a.created_at)}</Cell>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function OpportunitiesTable({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="p-6 text-sm text-slate-500">No opportunities match these filters.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <Table head={["Opportunity", "Type", "Status", "Deadline", "Applications", "Poster", "Eligibility", "Posted"]}>
        {rows.map((o) => (
          <tr key={o.id} className="hover:bg-slate-50">
            <Cell>
              <span className="block max-w-[260px] truncate font-semibold text-slate-800">{o.title}</span>
              <span className="block text-[12px] text-slate-400">{o.organization || ""}</span>
            </Cell>
            <Cell>{o.type}</Cell>
            <Cell><Badge value={o.status} /></Cell>
            <Cell>{fmtDate(o.deadline)}</Cell>
            <Cell>{o.applications}</Cell>
            <Cell>
              <button onClick={() => onOpen(o.poster.id)} className="font-bold text-slate-900 underline-offset-2 hover:underline">
                {o.poster.name || "Unknown"}
              </button>
              <span className="block text-[12px] text-slate-400">{o.poster.email}</span>
            </Cell>
            <Cell>
              <span className="block max-w-[220px] truncate text-[12px]">
                {[
                  o.eligibility?.gender && o.eligibility.gender !== "all" ? o.eligibility.gender : null,
                  o.eligibility?.province, o.eligibility?.city, o.eligibility?.degree,
                  o.eligibility?.minCgpa ? `CGPA ≥ ${o.eligibility.minCgpa}` : null,
                ].filter(Boolean).join(" · ") || "Open to all"}
              </span>
            </Cell>
            <Cell>{fmtDate(o.created_at)}</Cell>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function ContentView({ data }: { data: Row }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Breakdown title="Posts by type" data={data.posts?.by_type} />
        <Breakdown title="Escrow by status" data={data.escrow?.by_status} />
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Messages (counts only)</h3>
          <p className="mt-2 text-sm text-slate-600">
            Total <strong className="text-slate-900">{Number(data.messages?.total || 0).toLocaleString()}</strong>
          </p>
          <ul className="mt-2 space-y-1 text-[13px] text-slate-600">
            {(data.messages?.per_day_14d || []).slice(-7).map((r: Row) => (
              <li key={r.day} className="flex justify-between"><span>{r.day}</span><strong className="text-slate-900">{r.count}</strong></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h3 className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">Recent posts & gigs</h3>
        <Table head={["Title", "Type", "Author", "Price", "Likes", "Comments", "Date"]}>
          {(data.posts?.recent || []).map((p: Row) => (
            <tr key={p.id}>
              <Cell><span className="block max-w-[280px] truncate font-semibold text-slate-800">{p.title || "(no title)"}</span></Cell>
              <Cell>{p.post_type}</Cell>
              <Cell>{p.author_name}<span className="block text-[12px] text-slate-400">{p.author_email}</span></Cell>
              <Cell>{p.price != null ? `PKR ${Number(p.price).toLocaleString()}` : "—"}</Cell>
              <Cell>{p.likes}</Cell>
              <Cell>{p.comments}</Cell>
              <Cell>{fmtDate(p.created_at)}</Cell>
            </tr>
          ))}
        </Table>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h3 className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">Recent escrow orders</h3>
        <Table head={["Post", "Buyer", "Seller", "Amount", "Method / TID", "Status", "Date"]}>
          {(data.escrow?.recent || []).map((e: Row) => (
            <tr key={e.id}>
              <Cell><span className="block max-w-[220px] truncate">{e.post_title || "—"}</span></Cell>
              <Cell>{e.buyer_name}<span className="block text-[12px] text-slate-400">{e.buyer_email}</span></Cell>
              <Cell>{e.seller_name}<span className="block text-[12px] text-slate-400">{e.seller_email}</span></Cell>
              <Cell>PKR {Number(e.amount_pkr).toLocaleString()}</Cell>
              <Cell>{e.method}<span className="block text-[12px] text-slate-400">{e.tid}</span></Cell>
              <Cell><Badge value={e.status} /></Cell>
              <Cell>{fmtDate(e.created_at)}</Cell>
            </tr>
          ))}
        </Table>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h3 className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">Recent reports</h3>
        <Table head={["Target", "Reason", "Reporter", "Status", "Date"]}>
          {(data.reports || []).map((r: Row) => (
            <tr key={r.id}>
              <Cell>{r.target_type}<span className="block max-w-[200px] truncate text-[12px] text-slate-400">{r.target_title || r.target_id}</span></Cell>
              <Cell><span className="block max-w-[300px] truncate">{r.reason}</span></Cell>
              <Cell>{r.reporter_name}<span className="block text-[12px] text-slate-400">{r.reporter_email}</span></Cell>
              <Cell><Badge value={r.status} /></Cell>
              <Cell>{fmtDate(r.created_at)}</Cell>
            </tr>
          ))}
        </Table>
        {!data.reports?.length && <p className="p-4 text-sm text-slate-500">No reports.</p>}
      </div>
    </div>
  );
}

function AuditTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="p-6 text-sm text-slate-500">No audit entries yet.</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <Table head={["When", "Admin", "Action", "Target", "Details", "IP"]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Cell>{fmtDate(r.created_at)}</Cell>
            <Cell>{r.admin_email || r.admin_id}</Cell>
            <Cell><span className="font-semibold text-slate-800">{r.action}</span></Cell>
            <Cell>{r.target_type || "—"}<span className="block max-w-[160px] truncate text-[12px] text-slate-400">{r.target_id || ""}</span></Cell>
            <Cell><span className="block max-w-[320px] truncate text-[12px]">{JSON.stringify(r.details)}</span></Cell>
            <Cell>{r.ip || "—"}</Cell>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function UserDrawer({ detail, loading, onClose }: { detail: Row | null; loading: boolean; onClose: () => void }) {
  const u = detail?.user;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside
        className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-slate-900">
            {loading ? "Loading user…" : u?.name || "User"}
          </h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50">
            <X className="h-4 w-4" />
          </button>
        </div>
        {loading && <LoaderCircle className="mt-6 h-5 w-5 animate-spin text-slate-400" />}
        {u && detail && (
          <div className="mt-4 space-y-5 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              {([
                ["Email", u.email], ["Phone", u.phone || "—"], ["Role", u.role],
                ["Username", u.username ? `@${u.username}` : "—"],
                ["Institute", u.institute || "—"], ["Roll number", u.roll_number || "—"],
                ["Degree / semester", [u.degree, u.semester].filter(Boolean).join(" · ") || "—"],
                ["City / province", [u.city, u.province].filter(Boolean).join(" · ") || "—"],
                ["Company", u.company_name || "—"], ["Company status", u.company_status],
                ["Verification", `${u.student_verification_method || "none"} / ${u.student_verification_status}`],
                ["Student card on file", u.has_student_card ? "Yes (view in Student cards tab)" : "No"],
                ["CGPA", u.cgpa ?? "—"], ["Skills", (u.skills || []).join(", ") || "—"],
                ["Verified / banned", `${u.verified ? "verified" : "not verified"} / ${u.banned ? "BANNED" : "active"}`],
                ["Joined", fmtDate(u.created_at)], ["Last active", fmtDate(u.last_active_at)],
                ["Posts / applications / messages sent",
                  `${u.counts?.posts ?? 0} / ${u.counts?.applications ?? 0} / ${u.counts?.messages_sent ?? 0}`],
                ["Followers / following / connections",
                  `${detail.social?.followers ?? 0} / ${detail.social?.following ?? 0} / ${detail.social?.connections ?? 0}`],
                ["Conversations", detail.messages?.conversations ?? 0],
              ] as [string, unknown][]).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</dt>
                  <dd className="mt-0.5 break-words text-slate-800">{String(value)}</dd>
                </div>
              ))}
            </dl>

            <DrawerList title={`Applications (${detail.applications?.length || 0})`}
              empty="No applications yet."
              items={(detail.applications || []).map((a: Row) => ({
                key: `${a.kind}-${a.id}`,
                main: a.target_title || "—",
                sub: `${a.kind} · ${a.status} · ${fmtDate(a.created_at)}`,
              }))} />
            <DrawerList title={`Posts (${detail.posts?.length || 0})`}
              empty="No posts yet."
              items={(detail.posts || []).map((p: Row) => ({
                key: p.id,
                main: p.title || "(no title)",
                sub: `${p.post_type} · ${p.likes} likes · ${p.comments} comments · ${fmtDate(p.created_at)}`,
              }))} />
            <DrawerList title={`Escrow (${detail.escrows?.length || 0})`}
              empty="No escrow orders."
              items={(detail.escrows || []).map((e: Row) => ({
                key: e.id,
                main: `${e.post_title || "—"} — PKR ${Number(e.amount_pkr).toLocaleString()}`,
                sub: `${e.role} · ${e.status} · TID ${e.tid} · ${fmtDate(e.created_at)}`,
              }))} />
            <DrawerList title={`Reports against this user (${detail.reports_against?.length || 0})`}
              empty="No reports against this user."
              items={(detail.reports_against || []).map((r: Row) => ({
                key: r.id, main: r.reason,
                sub: `${r.status} · by ${r.reporter_email || "unknown"} · ${fmtDate(r.created_at)}`,
              }))} />
            <DrawerList title={`Reports by this user (${detail.reports_by?.length || 0})`}
              empty="This user has not reported anything."
              items={(detail.reports_by || []).map((r: Row) => ({
                key: r.id, main: r.reason,
                sub: `${r.target_type} · ${r.status} · ${fmtDate(r.created_at)}`,
              }))} />
          </div>
        )}
      </aside>
    </div>
  );
}

function DrawerList({ title, empty, items }: {
  title: string; empty: string;
  items: { key: string; main: string; sub: string }[];
}) {
  return (
    <div>
      <h4 className="text-sm font-bold text-slate-900">{title}</h4>
      {items.length ? (
        <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100">
          {items.map((item) => (
            <li key={item.key} className="px-3 py-2">
              <p className="font-semibold text-slate-800">{item.main}</p>
              <p className="text-[12px] text-slate-400">{item.sub}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-slate-500">{empty}</p>
      )}
    </div>
  );
}
