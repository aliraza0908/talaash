"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { inputCls, btnCls, ghostCls } from "@/components/marketplace";
import { apiFetch } from "@/lib/gigs";
import { GIG_CATEGORIES, pkr } from "@/lib/marketplace";

export default function BriefsPage() {
  const [briefs, setBriefs] = useState<any[]>([]); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ title: "", description: "", category: GIG_CATEGORIES[4] as string, budget_pkr: "", deadline_days: "" });
  const [offerForms, setOfferForms] = useState<Record<string, any>>({});
  const load = () => apiFetch<any>("/api/briefs").then((d) => setBriefs(d.briefs || []))
    .catch((e) => { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); });
  useEffect(() => { load(); }, []);
  const post = async () => {
    setError("");
    try { await apiFetch("/api/briefs", { method: "POST", body: JSON.stringify({ ...form, budget_pkr: Number(form.budget_pkr), deadline_days: Number(form.deadline_days) }) });
      setForm({ ...form, title: "", description: "" }); setNotice("Your request is live. Sellers can now send offers."); load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not post."); }
  };
  const offer = async (b: any) => {
    const f = offerForms[b.id] || {};
    try { await apiFetch(`/api/briefs/${b.id}/offers`, { method: "POST", body: JSON.stringify({ price_pkr: Number(f.price), delivery_days: Number(f.days), message: f.message }) });
      setNotice("Offer sent."); load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not send offer."); }
  };
  const accept = async (b: any, offerId: string) => {
    try { const d = await apiFetch<any>(`/api/briefs/${b.id}/offers`, { method: "PATCH", body: JSON.stringify({ offer_id: offerId }) });
      window.location.href = `/orders/${d.order_id}`; }
    catch (e) { setError(e instanceof Error ? e.message : "Could not accept."); }
  };
  return (
    <AppShell active="Briefs">
      <main className="mx-auto max-w-[900px] px-3 py-6 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-[#3d2f45]">Buyer requests</h1>
        <p className="mt-1 text-sm text-slate-600">Describe what you need. Sellers send offers; you pick one and pay safely through escrow.</p>
        {notice && <p className="mt-4 rounded-xl bg-[#dfe8d4] p-3 text-sm font-semibold">{notice}</p>}
        {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <section className="mt-5 rounded-3xl border border-[#e3ddd0] bg-white p-5">
          <h2 className="font-display text-lg font-bold">Post a request</h2>
          <input className={inputCls + " mt-3"} placeholder="What do you need? e.g. Logo for my clothing brand" maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <textarea className={inputCls + " mt-2"} rows={3} maxLength={3000} placeholder="Details, style, deadline, anything the seller should know…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{GIG_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            <input className={inputCls} placeholder="Budget (PKR)" inputMode="numeric" value={form.budget_pkr} onChange={(e) => setForm({ ...form, budget_pkr: e.target.value.replace(/\D/g, "") })} />
            <input className={inputCls} placeholder="Deadline (days)" inputMode="numeric" value={form.deadline_days} onChange={(e) => setForm({ ...form, deadline_days: e.target.value.replace(/\D/g, "") })} />
          </div>
          <button className={btnCls + " mt-3"} onClick={post}>Post request</button>
        </section>
        <div className="mt-6 space-y-4">
          {briefs.length === 0 && <p className="rounded-3xl border border-dashed border-[#c9c4b8] bg-white/60 p-8 text-center text-sm text-slate-600">No open requests yet. Post the first one above.</p>}
          {briefs.map((b) => { const f = offerForms[b.id] || {}; return (
            <article key={b.id} className="rounded-3xl border border-[#e3ddd0] bg-white p-5">
              <div className="flex flex-wrap gap-2"><b className="min-w-0 flex-1">{b.title}</b>
                {b.budget_pkr && <span className="rounded-full bg-[#efe9dc] px-3 py-1 text-xs font-bold">Budget {pkr(b.budget_pkr)}</span>}
                {b.deadline_days && <span className="rounded-full bg-[#efe9dc] px-3 py-1 text-xs font-bold">{b.deadline_days} days</span>}</div>
              <p className="mt-1 text-sm text-slate-600">{b.buyer.name} · {b.category || "General"}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{b.description}</p>
              {b.offers.length > 0 && <div className="mt-3 space-y-2"><h3 className="text-sm font-bold">Offers ({b.offers.length})</h3>
                {b.offers.map((o: any) => <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#fbf9f4] p-3 text-sm">
                  <span className="min-w-0 flex-1"><b>{o.seller.name}</b> · {pkr(o.price_pkr)} · {o.delivery_days} days<p className="text-slate-600">{o.message}</p></span>
                  {b.mine && o.status === "pending" && <button className={btnCls} onClick={() => accept(b, o.id)}>Accept & order</button>}
                  {o.status !== "pending" && <span className="font-bold capitalize">{o.status}</span>}
                </div>)}</div>}
              {!b.mine && !b.offers.some((o: any) => o.mine) && <div className="mt-3 grid gap-2 sm:grid-cols-[140px_120px_1fr_auto]">
                <input className={inputCls} placeholder="Price PKR" inputMode="numeric" value={f.price || ""} onChange={(e) => setOfferForms({ ...offerForms, [b.id]: { ...f, price: e.target.value.replace(/\D/g, "") } })} />
                <input className={inputCls} placeholder="Days" inputMode="numeric" value={f.days || ""} onChange={(e) => setOfferForms({ ...offerForms, [b.id]: { ...f, days: e.target.value.replace(/\D/g, "") } })} />
                <input className={inputCls} placeholder="Why you are right for this (20+ characters)" maxLength={2000} value={f.message || ""} onChange={(e) => setOfferForms({ ...offerForms, [b.id]: { ...f, message: e.target.value } })} />
                <button className={ghostCls} onClick={() => offer(b)}>Send offer</button></div>}
            </article>); })}
        </div>
      </main>
    </AppShell>
  );
}
