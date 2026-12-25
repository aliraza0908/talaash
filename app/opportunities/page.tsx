"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TYPES = ["all", "scholarship", "internship", "job", "gig"] as const;
const PROVINCES = ["", "Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Gilgit-Baltistan", "Azad Kashmir", "Islamabad"];

export default function OpportunitiesPage() {
  const [items, setItems] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [received, setReceived] = useState<any[]>([]);
  const [myApps, setMyApps] = useState<any[]>([]);
  const [type, setType] = useState<string>("all");
  const [scope, setScope] = useState("public");
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState<any>({ type: "internship", title: "", description: "", organization: "", deadline: "", fee_pkr: 0, stipend_pkr: "", external_url: "", source_url: "", eligibility: { gender: "all", province: "", city: "", min_cgpa: "", degree: "", min_semester: "", max_semester: "" } });

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ scope }); if (type !== "all") q.set("type", type);
      const r = await fetch(`/api/opportunities?${q}`, { cache: "no-store" });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not load.");
      setItems(d.opportunities || []); setReports(d.reports || []); setIsAdmin(Boolean(d.is_admin)); setError("");
      const ra = await fetch("/api/opportunities?scope=applications", { cache: "no-store" });
      if (ra.ok) { const da = await ra.json(); setReceived(da.received || []); setMyApps(da.mine || []); }
    } catch (e: any) { setError(e.message); }
  }, [scope, type]);
  useEffect(() => { load(); }, [load]);

  async function act(body: any, okMsg?: string) {
    setBusy(JSON.stringify(body).slice(0, 40)); setError(""); setNotice("");
    try {
      const r = await fetch("/api/opportunities", { method: body._patch ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Failed.");
      setNotice(okMsg || d.message || "Done."); await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(""); }
  }
  const setF = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const setE = (k: string, v: any) => setForm((f: any) => ({ ...f, eligibility: { ...f.eligibility, [k]: v } }));

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold">Opportunities</h1>
      <p className="mt-2 text-sm text-neutral-600">Scholarships, internships, jobs and gigs with real deadlines. Expired opportunities are hidden automatically.</p>
      <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">
        ⚠️ Never pay for an internship or scholarship. If anyone asks for money, report the post — it is not allowed on Talaash.
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <div className="mt-6 flex flex-wrap gap-2">
        {TYPES.map((t) => <button key={t} onClick={() => setType(t)} className={`rounded-full px-4 py-2 text-sm capitalize ${type === t ? "bg-[#403653] text-white" : "bg-neutral-100"}`}>{t}</button>)}
        {[["public", "Live"], ["mine", "My posts"]].map(([v, l]) => <button key={v} onClick={() => setScope(v)} className={`rounded-full px-4 py-2 text-sm ${scope === v ? "bg-[#5b7a4e] text-white" : "bg-neutral-100"}`}>{l}</button>)}
        {isAdmin && <button onClick={() => setScope("admin")} className={`rounded-full px-4 py-2 text-sm ${scope === "admin" ? "bg-red-700 text-white" : "bg-red-50"}`}>Admin: pending / expired / reports</button>}
      </div>

      <section className="mt-8 space-y-4">
        {items.length === 0 && <div className="rounded-xl bg-neutral-50 p-6 text-neutral-600"><p className="font-semibold text-neutral-800">No live opportunities here yet.</p><p className="mt-1 text-sm">New verified scholarships, internships and jobs are added with real deadlines. Follow companies and complete your profile skills — matching opportunities will notify you.</p><div className="mt-4 flex flex-wrap gap-2"><a href="/companies" className="rounded-full bg-[#403653] px-4 py-2 text-sm font-bold text-white">Follow companies</a><a href="/profile" className="rounded-full border px-4 py-2 text-sm font-bold">Complete my profile</a></div></div>}
        {items.map((o) => (
          <article key={o.id} className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-[#efe9f5] px-3 py-1 font-semibold capitalize">{o.type}</span>
              <span className={`rounded-full px-3 py-1 font-semibold ${o.expired ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>{o.expired ? "Expired" : o.deadline_label}</span>
              {o.status !== "approved" && <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold capitalize">{o.status}</span>}
              {o.verified_at && <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold">Verified {new Date(o.verified_at).toLocaleDateString()}</span>}
              <span className="text-neutral-500">Deadline: {new Date(o.deadline).toLocaleDateString()}</span>
            </div>
            <h2 className="mt-3 text-xl font-bold">{o.title}</h2>
            <p className="text-sm text-neutral-500">{o.organization || o.poster?.name} · {o.applications_count} application{o.applications_count === 1 ? "" : "s"}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm">{o.description}</p>
            <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-sm">
              <strong>Eligibility — check before you apply:</strong>
              <ul className="mt-1 list-disc pl-5">
                <li>Gender: {o.eligibility?.gender === "all" ? "Everyone" : o.eligibility?.gender}</li>
                {o.eligibility?.province && <li>Province: {o.eligibility.province}</li>}
                {o.eligibility?.city && <li>City: {o.eligibility.city}</li>}
                {o.eligibility?.minCgpa != null && <li>Minimum CGPA: {o.eligibility.minCgpa}</li>}
                {o.eligibility?.degree && <li>Degree: {o.eligibility.degree}</li>}
                {(o.eligibility?.minSemester || o.eligibility?.maxSemester) && <li>Semester: {o.eligibility.minSemester || 1}–{o.eligibility.maxSemester || 12}</li>}
                <li>Fee: {o.fee_pkr ? `PKR ${o.fee_pkr}` : "Free"}{o.stipend_pkr ? ` · Stipend PKR ${o.stipend_pkr}` : ""}</li>
              </ul>
              {o.eligibility_reasons?.length > 0 && <p className="mt-2 font-medium text-red-700">{o.eligibility_reasons.join(" ")}</p>}
            </div>
            {o.source_url && <p className="mt-2 text-sm">Source: <a className="underline" href={o.source_url} target="_blank" rel="noreferrer">{o.source_url}</a></p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {!o.expired && o.status === "approved" && !o.mine && (
                <button disabled={o.applied || Boolean(busy)} onClick={() => act({ action: "apply", opportunity_id: o.id })}
                  className="rounded-full bg-[#403653] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {o.applied ? "Applied ✓" : "Apply with my Talaash profile"}
                </button>)}
              {o.external_url && <a href={o.external_url} target="_blank" rel="noreferrer" className="rounded-full bg-neutral-100 px-5 py-2 text-sm">Official link</a>}
              <button onClick={() => { const reason = prompt("Why are you reporting this opportunity?"); if (reason) act({ action: "report", opportunity_id: o.id, reason }); }}
                className="rounded-full bg-red-50 px-5 py-2 text-sm text-red-700">Report</button>
              {scope === "admin" && <>
                <button onClick={() => act({ _patch: 1, opportunity_id: o.id, decision: "approved" }, "Approved and live.")} className="rounded-full bg-green-600 px-4 py-2 text-sm text-white">Approve</button>
                <button onClick={() => { const reason = prompt("Reason?"); if (reason) act({ _patch: 1, opportunity_id: o.id, decision: "rejected", reason }); }} className="rounded-full bg-amber-600 px-4 py-2 text-sm text-white">Reject</button>
                <button onClick={() => { const reason = prompt("Remove reason?"); if (reason) act({ _patch: 1, opportunity_id: o.id, decision: "removed", reason }); }} className="rounded-full bg-red-600 px-4 py-2 text-sm text-white">Remove</button>
                <button onClick={() => { if (confirm("Ban the poster and remove this?")) act({ _patch: 1, opportunity_id: o.id, decision: "ban_poster" }, "Poster banned, post removed."); }} className="rounded-full bg-black px-4 py-2 text-sm text-white">Ban poster</button>
              </>}
            </div>
          </article>
        ))}
      </section>

      {scope === "admin" && reports.length > 0 && (
        <section className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5">
          <h2 className="font-bold">Open reports ({reports.length})</h2>
          {reports.map((r) => <div key={r.id} className="mt-2 flex justify-between gap-3 text-sm"><span><strong>{r.opportunity?.title}</strong> — {r.reason} <span className="text-neutral-500">by {r.reporter?.name}</span></span>
            <button className="underline" onClick={() => act({ _patch: 1, report_id: r.id }, "Report resolved.")}>Resolve</button></div>)}
        </section>
      )}

      {received.length > 0 && (
        <section className="mt-10"><h2 className="text-xl font-bold">Applications received</h2>
          {received.map((a) => <div key={a.id} className="mt-3 rounded-xl border bg-white p-4 text-sm">
            <strong>{a.applicant?.name}</strong> — {a.opportunity?.title} · <span className="capitalize">{a.status}</span>
            <p className="text-neutral-600">{[a.applicant?.institute, a.applicant?.degree, a.applicant?.semester, a.applicant?.cgpa != null ? `CGPA ${a.applicant.cgpa}` : "", a.applicant?.city].filter(Boolean).join(" · ")}</p>
            {a.applicant?.skills?.length > 0 && <p>Skills: {a.applicant.skills.join(", ")}</p>}
            <div className="mt-2 flex gap-2">{["shortlisted", "accepted", "rejected"].map((s) =>
              <button key={s} onClick={() => act({ _patch: 1, application_id: a.id, application_status: s }, `Application ${s}.`)} className="rounded-full bg-neutral-100 px-3 py-1 capitalize">{s}</button>)}
              {a.applicant?.id && <Link className="rounded-full bg-[#efe9f5] px-3 py-1" href={`/u/${a.applicant.id}`}>View profile (CV)</Link>}</div>
          </div>)}
        </section>
      )}
      {myApps.length > 0 && (
        <section className="mt-10"><h2 className="text-xl font-bold">My applications</h2>
          {myApps.map((a) => <p key={a.id} className="mt-2 rounded-lg bg-neutral-50 p-3 text-sm">{a.opportunity?.title} — <span className="capitalize font-semibold">{a.status}</span></p>)}
        </section>
      )}

      <section className="mt-12 rounded-2xl border bg-white p-5">
        <h2 className="text-xl font-bold">Post an opportunity {isAdmin ? "(admin: add a real verified opportunity)" : "(company accounts)"}</h2>
        <p className="mt-1 text-sm text-neutral-600">Deadline is required. Internships and scholarships must be free. {isAdmin ? "Add the official source link — it is marked verified with today's date." : "Your first posts are reviewed by Talaash before going public."}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <select className="rounded-lg border p-3" value={form.type} onChange={(e) => setF("type", e.target.value)}>
            {["scholarship", "internship", "job", "gig"].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input className="rounded-lg border p-3" placeholder="Title" maxLength={120} value={form.title} onChange={(e) => setF("title", e.target.value)} />
          <input className="rounded-lg border p-3" placeholder="Organization" maxLength={120} value={form.organization} onChange={(e) => setF("organization", e.target.value)} />
          <label className="text-sm">Deadline<input type="date" className="mt-1 w-full rounded-lg border p-3" value={form.deadline} onChange={(e) => setF("deadline", e.target.value)} /></label>
          <textarea className="rounded-lg border p-3 sm:col-span-2" rows={4} placeholder="Description (who, what, how to apply)" maxLength={3000} value={form.description} onChange={(e) => setF("description", e.target.value)} />
          <input className="rounded-lg border p-3" type="number" min={0} placeholder="Fee PKR (0 for internship/scholarship)" value={form.fee_pkr} onChange={(e) => setF("fee_pkr", Number(e.target.value))} />
          <input className="rounded-lg border p-3" type="number" min={0} placeholder="Stipend PKR (optional)" value={form.stipend_pkr} onChange={(e) => setF("stipend_pkr", e.target.value)} />
          <input className="rounded-lg border p-3" placeholder="Official / external link (optional)" value={form.external_url} onChange={(e) => setF("external_url", e.target.value)} />
          <input className="rounded-lg border p-3" placeholder="Source link (official announcement)" value={form.source_url} onChange={(e) => setF("source_url", e.target.value)} />
          <select className="rounded-lg border p-3" value={form.eligibility.gender} onChange={(e) => setE("gender", e.target.value)}>
            <option value="all">Everyone</option><option value="female">Female only</option><option value="male">Male only</option>
          </select>
          <select className="rounded-lg border p-3" value={form.eligibility.province} onChange={(e) => setE("province", e.target.value)}>
            {PROVINCES.map((p) => <option key={p} value={p}>{p || "All provinces"}</option>)}
          </select>
          <input className="rounded-lg border p-3" placeholder="City (optional)" value={form.eligibility.city} onChange={(e) => setE("city", e.target.value)} />
          <input className="rounded-lg border p-3" type="number" step="0.01" min={0} max={4} placeholder="Minimum CGPA (optional)" value={form.eligibility.min_cgpa} onChange={(e) => setE("min_cgpa", e.target.value)} />
          <input className="rounded-lg border p-3" placeholder="Degree (optional, e.g. BS Computer Science)" value={form.eligibility.degree} onChange={(e) => setE("degree", e.target.value)} />
          <div className="flex gap-2">
            <input className="w-full rounded-lg border p-3" type="number" min={1} max={12} placeholder="Min semester" value={form.eligibility.min_semester} onChange={(e) => setE("min_semester", e.target.value)} />
            <input className="w-full rounded-lg border p-3" type="number" min={1} max={12} placeholder="Max semester" value={form.eligibility.max_semester} onChange={(e) => setE("max_semester", e.target.value)} />
          </div>
        </div>
        <button disabled={Boolean(busy)} onClick={() => act({ action: "create", ...form })}
          className="mt-4 rounded-full bg-[#403653] px-6 py-3 font-semibold text-white disabled:opacity-50">Submit opportunity</button>
      </section>
    </main>
  );
}
