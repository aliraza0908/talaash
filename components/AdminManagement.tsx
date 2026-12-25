"use client";
import { useCallback, useEffect, useState } from "react";

type AdminRow = { id: string; name: string; email: string; level: string; permissions: string[]; permanent: boolean; banned: boolean };
type Invite = { id: string; email: string; level: string; permissions: string[]; expires_at: string };
type Candidate = { id: string; name: string; email: string; role: string };
const LABELS: Record<string, string> = {
  verification: "Student & company verification", moderation: "Content moderation",
  escrow: "Escrow payments", opportunities: "Opportunities", referrals: "Referrals",
  data_center: "Data center", data_export: "Data export",
};
const DEFAULTS = ["verification", "moderation", "escrow", "opportunities", "referrals"];

export default function AdminManagement() {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [allPerms, setAllPerms] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState("admin");
  const [perms, setPerms] = useState<string[]>(DEFAULTS);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (q = "") => {
    const res = await fetch(`/api/admin/admins${q ? `?q=${encodeURIComponent(q)}` : ""}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(data.error || "Could not load admins."); return; }
    setAdmins(data.admins || []); setInvites(data.invites || []);
    setAllPerms(data.permissions || []); setCandidates(data.candidates || []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (query.trim().length < 2) { setCandidates([]); return; }
    const t = setTimeout(() => void load(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query, load]);

  async function act(body: Record<string, unknown>, method = "POST", ok = "Done.") {
    setBusy(true); setErr(""); setMsg("");
    try {
      const res = await fetch("/api/admin/admins", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error || "Something went wrong."); return false; }
      setMsg(data.invited ? `Invite sent${data.email_sent ? "" : " (email could not be sent — share the signup link yourself)"}.` : ok);
      await load(); return true;
    } finally { setBusy(false); }
  }
  const toggle = (p: string) => setPerms((cur) => cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]);

  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="font-display text-xl font-bold">Admins</h2>
      <p className="mt-1 text-sm text-slate-500">Only super admins can add or remove admins. Every change is written to the audit log. The last super admin cannot be removed.</p>
      {msg && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{err}</p>}

      <div className="mt-5 space-y-3">
        {admins.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{a.name} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-bold ${a.level === "super" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{a.level === "super" ? "Super admin" : "Admin"}</span></p>
              <p className="truncate text-sm text-slate-500">{a.email}</p>
              <p className="mt-1 text-xs text-slate-400">{a.level === "super" ? "All permissions" : (a.permissions.map((p) => LABELS[p] || p).join(", ") || "Default permissions")}</p>
            </div>
            {a.permanent ? <span className="text-xs font-bold text-slate-400">Permanent</span> : (
              <>
                <select aria-label={`Role for ${a.name}`} value={a.level} disabled={busy}
                  onChange={(e) => void act({ action: "update", user_id: a.id, level: e.target.value, permissions: a.permissions.length ? a.permissions : DEFAULTS }, "PATCH", "Role updated.")}
                  className="rounded-lg border border-slate-200 px-2 py-2 text-sm font-semibold">
                  <option value="admin">Admin</option><option value="super">Super admin</option>
                </select>
                <button disabled={busy} onClick={() => { if (window.confirm(`Remove admin access for ${a.name}?`)) void act({ action: "revoke", user_id: a.id }, "PATCH", "Admin access removed."); }}
                  className="rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-700">Remove</button>
              </>
            )}
          </div>
        ))}
      </div>

      {invites.length > 0 && (
        <div className="mt-6">
          <h3 className="font-bold">Pending invites</h3>
          {invites.map((i) => (
            <div key={i.id} className="mt-2 flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm">
              <span className="flex-1 font-semibold">{i.email} <span className="text-slate-400">({i.level})</span></span>
              <button disabled={busy} onClick={() => void act({ action: "revoke_invite", invite_id: i.id }, "PATCH", "Invite revoked.")}
                className="font-bold text-red-700">Revoke</button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-8 border-t border-slate-100 pt-6">
        <h3 className="font-bold">Add an admin</h3>
        <label className="mt-3 block text-sm font-semibold">Search existing users
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or email"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5" />
        </label>
        {candidates.map((c) => (
          <div key={c.id} className="mt-2 flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <span className="flex-1"><strong>{c.name}</strong> <span className="text-slate-500">{c.email} · {c.role}</span></span>
            <button disabled={busy} onClick={() => void act({ user_id: c.id, level, permissions: perms }, "POST", `${c.name} is now an admin.`)}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white">Make admin</button>
          </div>
        ))}
        <label className="mt-4 block text-sm font-semibold">Or invite by email
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="person@example.com" type="email"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5" />
        </label>
        <label className="mt-4 block text-sm font-semibold">Role
          <select value={level} onChange={(e) => setLevel(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5">
            <option value="admin">Admin</option><option value="super">Super admin</option>
          </select>
        </label>
        {level === "admin" && (
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold">Permissions</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {allPerms.map((p) => (
                <label key={p} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium">
                  <input type="checkbox" checked={perms.includes(p)} onChange={() => toggle(p)} className="h-4 w-4 accent-emerald-700" />
                  {LABELS[p] || p}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <button disabled={busy || !email.trim()} onClick={() => void act({ email: email.trim(), level, permissions: perms })}
          className="mt-5 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">
          Send invite
        </button>
      </div>
    </section>
  );
}
