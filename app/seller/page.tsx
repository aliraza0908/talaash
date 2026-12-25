"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { GigCard, Stars, btnCls, ghostCls } from "@/components/marketplace";
import { apiFetch } from "@/lib/gigs";
import { ORDER_LABELS, pkr, type OrderStatus } from "@/lib/marketplace";

export default function SellerPage() {
  const [data, setData] = useState<any>(null); const [error, setError] = useState("");
  const load = () => apiFetch<any>("/api/seller/dashboard").then(setData)
    .catch((e) => { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); });
  useEffect(() => { load(); }, []);
  const toggle = async (g: any) => {
    await apiFetch(`/api/gigs/${g.id}`, { method: "PATCH", body: JSON.stringify({ status: g.status === "active" ? "paused" : "active" }) }).catch(() => undefined);
    load();
  };
  if (!data) return <AppShell active="Seller"><main className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-500">{error || "Loading dashboard…"}</main></AppShell>;
  const cards = [
    ["Earnings released", pkr(data.earnings.released_pkr)], ["Held in escrow", pkr(data.earnings.held_pkr)],
    ["Pending verification", pkr(data.earnings.pending_verification_pkr)], ["Active orders", data.active_orders],
    ["Completed orders", data.completed_orders], ["Gig saves", data.gig_saves],
  ];
  return (
    <AppShell active="Seller">
      <main className="mx-auto max-w-[1200px] px-3 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="font-display text-3xl font-bold text-[#3d2f45]">Seller dashboard</h1>
            <div className="mt-1"><Stars value={data.rating.average} count={data.rating.count} /></div></div>
          <Link href="/gigs/new" className={btnCls}>Create a gig</Link>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3">{cards.map(([label, value]) => (
          <div key={label as string} className="rounded-3xl border border-[#e3ddd0] bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p><p className="mt-1 font-display text-2xl font-bold">{value}</p></div>))}</div>
        <h2 className="mt-8 font-display text-xl font-bold">My gigs</h2>
        {data.gigs.length === 0 ? <p className="mt-3 rounded-3xl border border-dashed border-[#c9c4b8] bg-white/60 p-8 text-center text-sm text-slate-600">
          No gigs yet. <Link href="/gigs/new" className="font-bold underline">Create your first gig</Link> to start selling.</p> :
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.gigs.map((g: any) => (
            <div key={g.id}><GigCard gig={g} />
              <button className={ghostCls + " mt-2 w-full"} onClick={() => toggle(g)}>{g.status === "active" ? "Pause gig" : "Activate gig"}</button></div>))}</div>}
        <h2 className="mt-8 font-display text-xl font-bold">Recent orders</h2>
        {data.orders.length === 0 ? <p className="mt-3 text-sm text-slate-600">No orders yet. Orders appear here the moment a buyer pays into escrow.</p> :
          <div className="mt-3 space-y-2">{data.orders.map((o: any) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#e3ddd0] bg-white p-4">
              <b className="min-w-0 flex-1 truncate">{o.gig_title}</b><span className="text-sm">{pkr(o.total_pkr)}</span>
              <span className="rounded-full bg-[#efe9dc] px-3 py-1 text-xs font-bold">{ORDER_LABELS[o.status as OrderStatus]}</span></Link>))}</div>}
      </main>
    </AppShell>
  );
}
