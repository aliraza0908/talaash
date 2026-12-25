"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { btnCls } from "@/components/marketplace";
import { apiFetch } from "@/lib/gigs";
import { ORDER_LABELS, countdownLabel, pkr, type OrderStatus } from "@/lib/marketplace";

export default function OrdersPage() {
  const [tab, setTab] = useState<"buyer" | "seller">("buyer");
  const [orders, setOrders] = useState<any[]>([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => { setLoading(true);
    apiFetch<any>(`/api/orders?role=${tab}`).then((d) => { setOrders(d.orders || []); setError(""); })
      .catch((e) => { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); })
      .finally(() => setLoading(false));
  }, [tab]);
  return (
    <AppShell active="Orders">
      <main className="mx-auto max-w-[1000px] px-3 py-6 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-[#3d2f45]">Orders</h1>
        <div className="mt-4 flex gap-2">
          {(["buyer", "seller"] as const).map((t) => <button key={t} onClick={() => setTab(t)}
            className={`rounded-full px-5 py-2 text-sm font-bold capitalize ${tab === t ? "bg-[#3d2f45] text-white" : "bg-white border border-[#ddd6c8]"}`}>{t === "buyer" ? "Buying" : "Selling"}</button>)}
          <Link href="/seller" className="ml-auto text-sm font-bold text-[#5c7350] underline">Seller dashboard</Link>
        </div>
        {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="py-14 text-center text-slate-500">Loading orders…</p> :
          orders.length === 0 ? <div className="mt-6 rounded-3xl border border-dashed border-[#c9c4b8] bg-white/60 p-10 text-center">
            <h2 className="font-display text-xl font-bold">No {tab === "buyer" ? "purchases" : "sales"} yet</h2>
            <p className="mt-2 text-sm text-slate-600">{tab === "buyer" ? "Find a service and place your first order." : "Create a gig so buyers can order from you."}</p>
            <Link href={tab === "buyer" ? "/gigs" : "/gigs/new"} className={btnCls + " mt-4 inline-block"}>{tab === "buyer" ? "Browse gigs" : "Create a gig"}</Link></div> :
          <div className="mt-5 space-y-3">{orders.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="block rounded-3xl border border-[#e3ddd0] bg-white p-5 transition hover:shadow-md">
              <div className="flex flex-wrap items-center gap-2">
                <b className="min-w-0 flex-1 truncate">{o.gig_title || "Order"}</b>
                <span className="rounded-full bg-[#efe9dc] px-3 py-1 text-xs font-bold">{ORDER_LABELS[o.status as OrderStatus] || o.status}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{o.package?.name} package · {pkr(o.total_pkr)} · {tab === "buyer" ? `Seller: ${o.seller?.name || ""}` : `Buyer: ${o.buyer?.name || ""}`}
                {o.due_at && !["completed", "cancelled"].includes(o.status) ? ` · ${countdownLabel(o.due_at)}` : ""}</p>
            </Link>))}</div>}
      </main>
    </AppShell>
  );
}
