"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { GigCard, inputCls, btnCls, type Gig } from "@/components/marketplace";
import { apiFetch, toggleSavedApi } from "@/lib/gigs";
import { GIG_CATEGORIES } from "@/lib/marketplace";

export default function GigsPage() {
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [q, setQ] = useState(""); const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest"); const [maxPrice, setMaxPrice] = useState("");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const requestSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const params = new URLSearchParams({ sort });
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (maxPrice) params.set("max_price", maxPrice);
    try { const data = await apiFetch<{ gigs: Gig[] }>(`/api/gigs?${params}`); if (seq !== requestSeq.current) return; setGigs(data.gigs || []); setError(""); }
    catch (e) { if (seq !== requestSeq.current) return; setError(e instanceof Error ? e.message : "Could not load gigs."); }
    finally { if (seq === requestSeq.current) setLoading(false); }
  }, [q, category, sort, maxPrice]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  const save = async (g: Gig) => {
    try { await toggleSavedApi(g.id, g.saved); setGigs((xs) => xs.map((x) => x.id === g.id ? { ...x, saved: !x.saved } : x)); }
    catch { window.location.href = "/auth"; }
  };
  return (
    <AppShell active="Gigs">
      <main className="mx-auto max-w-[1200px] px-3 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="font-display text-3xl font-bold text-[#3d2f45]">Find a service</h1>
          <p className="mt-1 text-sm text-slate-600">Verified students and companies. Pay safely through Talaash escrow.</p></div>
          <div className="flex gap-2"><Link href="/briefs" className={btnCls + " !bg-white !text-[#3d2f45] border border-[#c9c4b8]"}>Post a request</Link>
          <Link href="/gigs/new" className={btnCls}>Create a gig</Link></div>
        </div>
        <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setCategory("")} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${!category ? "bg-[#3d2f45] text-white" : "bg-white border border-[#ddd6c8]"}`}>All</button>
          {GIG_CATEGORIES.map((c) => <button key={c} onClick={() => setCategory(c === category ? "" : c)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${category === c ? "bg-[#3d2f45] text-white" : "bg-white border border-[#ddd6c8]"}`}>{c}</button>)}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_180px]">
          <input className={inputCls} placeholder="Search services, skills…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} />
          <input className={inputCls} placeholder="Max price (PKR)" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))} />
          <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort gigs">
            <option value="newest">Newest first</option><option value="rating">Highest rated</option>
            <option value="orders">Most completed orders</option><option value="price_low">Price: low to high</option>
            <option value="price_high">Price: high to low</option>
          </select>
        </div>
        {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="py-16 text-center text-slate-500">Loading gigs…</p> :
          gigs.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-dashed border-[#c9c4b8] bg-white/60 p-10 text-center">
              <h2 className="font-display text-xl font-bold">No gigs here yet</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">Be the first seller in this category, or post a request and let sellers come to you.</p>
              <div className="mt-5 flex justify-center gap-2"><Link href="/gigs/new" className={btnCls}>Create a gig</Link><Link href="/briefs" className={btnCls + " !bg-[#8fa77a]"}>Post a request</Link></div>
            </div>) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {gigs.map((g) => <GigCard key={g.id} gig={g} onSave={save} />)}
            </div>)}
      </main>
    </AppShell>
  );
}
