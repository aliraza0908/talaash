"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { Sheet } from "@/components/actionmap";
import { Bookmark, Settings2, X } from "lucide-react";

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
  const [tracker, setTracker] = useState<"all" | "recommended" | "saved" | "applied">("all");
  const [detail, setDetail] = useState<any>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState<any>({ types: [], keywords: "", alerts: false });
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [stipendOnly, setStipendOnly] = useState(false);
  const [sortBy, setSortBy] = useState("for_you");
  const [profilePrompt, setProfilePrompt] = useState<any>(null);
  const [form, setForm] = useState<any>({ type: "internship", title: "", description: "", organization: "", deadline: "", fee_pkr: 0, stipend_pkr: "", external_url: "", source_url: "", eligibility: { gender: "all", province: "", city: "", min_cgpa: "", degree: "", min_semester: "", max_semester: "" } });

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ scope }); if (type !== "all") q.set("type", type);
      if (search.trim()) q.set("q", search.trim());
      if (city.trim()) q.set("city", city.trim());
      if (province) q.set("province", province);
      if (freeOnly) q.set("free", "1");
      if (stipendOnly) q.set("stipend", "1");
      const r = await fetch(`/api/opportunities?${q}`, { cache: "no-store" });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not load.");
      setItems(d.opportunities || []); setReports(d.reports || []); setIsAdmin(Boolean(d.is_admin)); if (d.prefs) setPrefs(d.prefs); setProfilePrompt(d.profile_prompt || null); setError("");
      const ra = await fetch("/api/opportunities?scope=applications", { cache: "no-store" });
      if (ra.ok) { const da = await ra.json(); setReceived(da.received || []); setMyApps(da.mine || []); }
    } catch (e: any) { setError(e.message); }
  }, [scope, type, search, city, province, freeOnly, stipendOnly]);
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

  const visibleItems = items
    .filter((o) => tracker === "all" ? !o.dismissed : tracker === "saved" ? o.saved : tracker === "applied" ? o.applied : o.recommended && !o.dismissed)
    .sort((a, b) => sortBy === "newest" ? String(b.created_at || "").localeCompare(String(a.created_at || "")) : sortBy === "stipend" ? (b.stipend_pkr || 0) - (a.stipend_pkr || 0) : sortBy === "for_you" ? (b.match_score || 0) - (a.match_score || 0) || String(a.deadline).localeCompare(String(b.deadline)) : String(a.deadline).localeCompare(String(b.deadline)));
  const savedCount = items.filter((o) => o.saved).length;
  const appliedCount = myApps.length || items.filter((o) => o.applied).length;

  return (
    <AppShell active="Opportunities">
    <main className="mx-auto max-w-5xl px-4 py-8 pb-28 lg:pb-10">
      <h1 className="text-3xl font-bold">Opportunities</h1>
      <p className="mt-2 text-sm text-neutral-600">Scholarships, internships, jobs and gigs with real deadlines. Expired opportunities are hidden automatically.</p>
      <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">
        ⚠️ Never pay for an internship or scholarship. If anyone asks for money, report the post — it is not allowed on Talaash.
      </div>
      {profilePrompt && (
        <div className="mt-4 rounded-xl border border-[#deddd8] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3"><strong className="text-sm">Your profile is {profilePrompt.percent}% complete</strong><span className="text-xs font-bold text-[#756548]">{profilePrompt.done} of {profilePrompt.total}</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#efeee9]"><div className="h-full rounded-full bg-[#756548]" style={{ width: `${profilePrompt.percent}%` }} /></div>
          <p className="mt-2 text-sm text-neutral-600">Companies see your profile as your CV. Next: {profilePrompt.next?.label}. Still missing: {profilePrompt.missing.join(", ").toLowerCase()}.</p>
          <a href="/profile" className="mt-3 inline-block rounded-full bg-[#403653] px-4 py-2 text-sm font-bold text-white">Complete my profile</a>
        </div>
      )}
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <div className="mt-6 flex flex-wrap gap-2">
        {TYPES.map((t) => <button key={t} onClick={() => setType(t)} className={`rounded-full px-4 py-2 text-sm capitalize ${type === t ? "bg-[#403653] text-white" : "bg-neutral-100"}`}>{t}</button>)}
        {[["public", "Live"], ["mine", "My posts"]].map(([v, l]) => <button key={v} onClick={() => setScope(v)} className={`rounded-full px-4 py-2 text-sm ${scope === v ? "bg-[#5b7a4e] text-white" : "bg-neutral-100"}`}>{l}</button>)}
        {isAdmin && <button onClick={() => setScope("admin")} className={`rounded-full px-4 py-2 text-sm ${scope === "admin" ? "bg-red-700 text-white" : "bg-red-50"}`}>Admin: pending / expired / reports</button>}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" role="tablist" aria-label="My tracker">
        {([["all", "All"], ["recommended", "Recommended"], ["saved", `Saved (${savedCount})`], ["applied", `Applied (${appliedCount})`]] as const).map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tracker === value} onClick={() => setTracker(value)} className={`rounded-full px-4 py-2 text-sm font-bold ${tracker === value ? "bg-[#5b7a4e] text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200"}`}>{label}</button>
        ))}
        <button onClick={() => setPrefsOpen(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#c9c4b8] bg-white px-4 py-2 text-sm font-bold text-[#55525b]"><Settings2 className="h-4 w-4" />Preferences &amp; alerts{prefs.alerts ? " · on" : ""}</button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} placeholder="Search title, organization…" aria-label="Search opportunities" className="col-span-2 rounded-lg border bg-white p-2.5 text-sm lg:col-span-1" />
        <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} placeholder="City" aria-label="Filter by city" className="rounded-lg border bg-white p-2.5 text-sm" />
        <select value={province} onChange={(e) => setProvince(e.target.value)} aria-label="Filter by province" className="rounded-lg border bg-white p-2.5 text-sm">
          <option value="">All provinces</option>
          {PROVINCES.filter(Boolean).map((prov) => <option key={prov} value={prov}>{prov}</option>)}
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort opportunities" className="rounded-lg border bg-white p-2.5 text-sm">
          <option value="for_you">For you — field, semester, university first</option>
          <option value="deadline">Deadline soonest</option>
          <option value="newest">Newest first</option>
          <option value="stipend">Highest stipend</option>
        </select>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="h-4 w-4 accent-[#4c6b3c]" />Free only</label>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={stipendOnly} onChange={(e) => setStipendOnly(e.target.checked)} className="h-4 w-4 accent-[#4c6b3c]" />With stipend</label>
      </div>

      <section className="mt-8 space-y-4">
        {visibleItems.length === 0 && items.length > 0 && <div className="rounded-xl bg-neutral-50 p-6 text-neutral-600"><p className="font-semibold text-neutral-800">{tracker === "saved" ? "No saved opportunities yet. Tap Save on any opportunity." : tracker === "applied" ? "You have not applied yet." : tracker === "recommended" ? "No recommendations match your preferences and skills yet. Set Preferences & alerts above." : "Nothing matches these filters."}</p></div>}
        {items.length === 0 && <div className="rounded-xl bg-neutral-50 p-6 text-neutral-600"><p className="font-semibold text-neutral-800">No live opportunities here yet.</p><p className="mt-1 text-sm">New verified scholarships, internships and jobs are added with real deadlines. Follow companies and complete your profile skills — matching opportunities will notify you.</p><div className="mt-4 flex flex-wrap gap-2"><a href="/companies" className="rounded-full bg-[#403653] px-4 py-2 text-sm font-bold text-white">Follow companies</a><a href="/profile" className="rounded-full border px-4 py-2 text-sm font-bold">Complete my profile</a></div></div>}
        {visibleItems.map((o) => (
          <article key={o.id} className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-[#efe9f5] px-3 py-1 font-semibold capitalize">{o.type}</span>
              <span className={`rounded-full px-3 py-1 font-semibold ${o.expired ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>{o.expired ? "Expired" : o.deadline_label}</span>
              {o.status !== "approved" && <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold capitalize">{o.status}</span>}
              {o.verified_at && <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold">Verified {new Date(o.verified_at).toLocaleDateString()}</span>}
              <span className="text-neutral-500">Deadline: {new Date(o.deadline).toLocaleDateString()}</span>
            </div>
            <h2 className="mt-3 text-xl font-bold"><button type="button" onClick={() => setDetail(o)} className="text-left hover:underline">{o.title}</button>{o.recommended && <span className="ml-2 align-middle rounded-full bg-[#eef4e8] px-2.5 py-1 text-[11px] font-bold text-[#2f5d3a]">Recommended for you</span>}</h2>
            <p className="text-sm text-neutral-500">{o.organization || o.poster?.name} · {o.applications_count} application{o.applications_count === 1 ? "" : "s"}</p>
            {o.match_reasons?.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{o.match_reasons.map((r: string) => <span key={r} className="rounded-full bg-[#eef4e8] px-2.5 py-1 text-[11px] font-bold text-[#2f5d3a]">{r}</span>)}</div>}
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
              <button onClick={() => act({ action: "save", opportunity_id: o.id }, o.saved ? "Removed from saved." : "Saved to your tracker.")} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${o.saved ? "bg-[#eef4e8] text-[#2f5d3a]" : "bg-neutral-100 text-neutral-700"}`}><Bookmark className={`h-4 w-4 ${o.saved ? "fill-current" : ""}`} />{o.saved ? "Saved" : "Save"}</button>
              <button onClick={() => act({ action: "dismiss", opportunity_id: o.id }, o.dismissed ? "Restored." : "Dismissed. You will not see it in Recommended.")} className="inline-flex items-center gap-1 rounded-full bg-neutral-50 px-4 py-2 text-sm font-semibold text-neutral-500"><X className="h-4 w-4" />{o.dismissed ? "Undo dismiss" : "Dismiss"}</button>
              <button onClick={() => setDetail(o)} className="rounded-full bg-[#efe9f5] px-4 py-2 text-sm font-semibold text-[#403653]">View details</button>
              {!o.expired && o.status === "approved" && !o.mine && (
                <button disabled={o.applied || Boolean(busy)} onClick={() => act({ action: "apply", opportunity_id: o.id })}
                  className="rounded-full bg-[#403653] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {o.applied ? "Applied ✓" : "Apply with my Talaash profile"}
                </button>)}
              {prefs.whatsapp_reminders && o.saved && !o.applied && !o.expired && <a href={`https://wa.me/?text=${encodeURIComponent(`Reminder: "${o.title}" on Talaash closes on ${new Date(o.deadline).toLocaleDateString()}. Apply: https://talaash.microx.tech/opportunities`)}`} target="_blank" rel="noreferrer" className="rounded-full bg-[#e7f6ec] px-4 py-2 text-sm font-semibold text-[#1d6b3a]">WhatsApp reminder to myself</a>}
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
        <section className="mt-10"><h2 className="text-xl font-bold">My tracker — where each application has reached</h2>
          {myApps.map((a) => {
            const steps = ["applied", "viewed", "shortlisted", a.status === "rejected" ? "rejected" : "accepted"];
            const reached = new Set((a.status_history || []).map((h: any) => h.status));
            if (a.status === "accepted" || a.status === "rejected") reached.add(a.status);
            const when = (st: string) => { const h = (a.status_history || []).find((x: any) => x.status === st); return h?.at ? new Date(h.at).toLocaleDateString() : ""; };
            return (
              <div key={a.id} className="mt-3 rounded-2xl border bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">{a.opportunity?.title}</strong>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${a.status === "accepted" ? "bg-green-100 text-green-800" : a.status === "rejected" ? "bg-red-100 text-red-700" : a.status === "shortlisted" ? "bg-blue-100 text-blue-800" : "bg-neutral-100 text-neutral-700"}`}>{a.status === "viewed" ? "Viewed by company" : a.status}</span>
                </div>
                <p className="mt-1 text-xs text-neutral-500">{[a.opportunity?.organization, a.opportunity?.deadline ? `Deadline ${new Date(a.opportunity.deadline).toLocaleDateString()}` : ""].filter(Boolean).join(" · ")}</p>
                <ol className="mt-3 flex flex-wrap items-center gap-y-2">
                  {steps.map((st, i) => (
                    <li key={st} className="flex items-center">
                      <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ${reached.has(st) ? st === "rejected" ? "bg-red-600 text-white" : "bg-[#2f5d3a] text-white" : "bg-neutral-100 text-neutral-400"}`}>{reached.has(st) ? "✓ " : ""}{st === "viewed" ? "Viewed" : st}{when(st) ? ` · ${when(st)}` : ""}</span>
                      {i < steps.length - 1 && <span className="mx-1 h-px w-4 bg-neutral-300" aria-hidden="true" />}
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-xs text-neutral-500">{a.status === "applied" ? "Sent. You will be notified when the company views it." : a.status === "viewed" ? "The company has seen your profile. You will be notified if you are shortlisted." : a.status === "shortlisted" ? "Shortlisted. Keep your profile and messages ready." : a.status === "accepted" ? "Accepted. The company can message you on Talaash." : "Not selected this time. New matches for your field are listed above."}</p>
              </div>
            );
          })}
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
      {detail && (
        <Sheet title={detail.title} onClose={() => setDetail(null)} wide>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-[#efe9f5] px-3 py-1 font-semibold capitalize">{detail.type}</span>
            <span className={`rounded-full px-3 py-1 font-semibold ${detail.expired ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>{detail.expired ? "Expired" : detail.deadline_label}</span>
            <span className="px-1 py-1 text-neutral-500">Deadline: {new Date(detail.deadline).toLocaleDateString()}</span>
          </div>
          <p className="mt-3 text-sm text-neutral-500">{detail.organization || detail.poster?.name} · {detail.applications_count} applications</p>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-7">{detail.description}</p>
          <div className="mt-4 rounded-lg bg-neutral-50 p-3 text-sm">
            <strong>Eligibility</strong>
            <ul className="mt-1 list-disc pl-5">
              <li>Gender: {detail.eligibility?.gender === "all" ? "Everyone" : detail.eligibility?.gender}</li>
              {detail.eligibility?.province && <li>Province: {detail.eligibility.province}</li>}
              {detail.eligibility?.city && <li>City: {detail.eligibility.city}</li>}
              {detail.eligibility?.minCgpa != null && <li>Minimum CGPA: {detail.eligibility.minCgpa}</li>}
              {detail.eligibility?.degree && <li>Degree: {detail.eligibility.degree}</li>}
              <li>Fee: {detail.fee_pkr ? `PKR ${detail.fee_pkr}` : "Free"}{detail.stipend_pkr ? ` · Stipend PKR ${detail.stipend_pkr}` : ""}</li>
            </ul>
            {detail.eligibility_reasons?.length > 0 && <p className="mt-2 font-medium text-red-700">{detail.eligibility_reasons.join(" ")}</p>}
          </div>
          {detail.source_url && <p className="mt-3 text-sm">Source: <a className="underline" href={detail.source_url} target="_blank" rel="noreferrer">{detail.source_url}</a></p>}
          <div className="sticky bottom-0 -mx-5 mt-5 flex gap-2 border-t border-[#e3ddd0] bg-white px-5 py-3">
            <button onClick={() => act({ action: "save", opportunity_id: detail.id }, detail.saved ? "Removed from saved." : "Saved.")} className={`flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-bold ${detail.saved ? "bg-[#eef4e8] text-[#2f5d3a]" : "border border-[#c9c4b8] text-[#55525b]"}`}><Bookmark className={`h-4 w-4 ${detail.saved ? "fill-current" : ""}`} />{detail.saved ? "Saved" : "Save"}</button>
            {!detail.expired && detail.status === "approved" && !detail.mine && (
              <button disabled={detail.applied || Boolean(busy)} onClick={() => act({ action: "apply", opportunity_id: detail.id })} className="flex-1 rounded-full bg-[#403653] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{detail.applied ? "Applied ✓" : "Apply with my Talaash profile"}</button>
            )}
            {detail.external_url && <a href={detail.external_url} target="_blank" rel="noreferrer" className="rounded-full bg-neutral-100 px-5 py-2.5 text-sm font-bold">Official link</a>}
          </div>
        </Sheet>
      )}
      {prefsOpen && (
        <Sheet title="Opportunity preferences" onClose={() => setPrefsOpen(false)}>
          <p className="text-sm leading-6 text-neutral-600">Recommended opportunities and alerts use these preferences plus your profile skills.</p>
          <p className="mt-4 text-sm font-bold">Types I want</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {["scholarship", "internship", "job", "gig"].map((t) => (
              <button key={t} type="button" onClick={() => setPrefs((cur: any) => ({ ...cur, types: cur.types.includes(t) ? cur.types.filter((x: string) => x !== t) : [...cur.types, t] }))}
                className={`rounded-full px-4 py-2 text-sm font-bold capitalize ${prefs.types.includes(t) ? "bg-[#403653] text-white" : "bg-neutral-100 text-neutral-600"}`}>{t}</button>
            ))}
          </div>
          <label className="mt-4 block text-sm font-bold">Keywords<input value={prefs.keywords} onChange={(e) => setPrefs({ ...prefs, keywords: e.target.value })} maxLength={200} placeholder="e.g. react, design, lahore" className="mt-1 w-full rounded-lg border p-3 text-sm font-normal" /></label>
          <label className="mt-4 flex cursor-pointer items-center justify-between rounded-xl bg-[#fbf9f4] p-3 text-sm font-bold">
            Alert me about matching opportunities
            <input type="checkbox" checked={Boolean(prefs.alerts)} onChange={(e) => setPrefs({ ...prefs, alerts: e.target.checked })} className="h-4 w-4 accent-[#4c6b3c]" />
          </label>
          <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl bg-[#fbf9f4] p-3 text-sm font-bold">
            Deadline reminders (2 days and 1 day before, email + in-app)
            <input type="checkbox" checked={prefs.deadline_reminders !== false} onChange={(e) => setPrefs({ ...prefs, deadline_reminders: e.target.checked })} className="h-4 w-4 accent-[#4c6b3c]" />
          </label>
          <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl bg-[#fbf9f4] p-3 text-sm font-bold">
            <span>WhatsApp reminder link in my reminder email<span className="block text-xs font-normal text-neutral-500">Opt-in only. Talaash never sends bulk WhatsApp — the link lets you send the reminder to yourself.</span></span>
            <input type="checkbox" checked={Boolean(prefs.whatsapp_reminders)} onChange={(e) => setPrefs({ ...prefs, whatsapp_reminders: e.target.checked })} className="h-4 w-4 shrink-0 accent-[#4c6b3c]" />
          </label>
          <button onClick={async () => { await act({ action: "prefs", ...prefs }, "Preferences saved."); setPrefsOpen(false); }} className="mt-5 w-full rounded-full bg-[#403653] py-3 text-sm font-bold text-white">Save preferences</button>
        </Sheet>
      )}
    </main>
    </AppShell>
  );
}
