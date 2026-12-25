"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import AppShell from "@/components/AppShell";
import { inputCls, btnCls, ghostCls } from "@/components/marketplace";
import { apiFetch } from "@/lib/gigs";
import { ORDER_LABELS, countdownLabel, pkr, type OrderStatus } from "@/lib/marketplace";
import { ESCROW_NUMBER_DISPLAY, ESCROW_ACCOUNT_TITLE } from "@/lib/payment";
import { uploadToCloudinary } from "@/lib/cloudinary";

export default function OrderPage({ params }: { params: { id: string } }) {
  const [order, setOrder] = useState<any>(null); const [role, setRole] = useState(""); const [review, setReview] = useState<any>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(""); const [files, setFiles] = useState<any[]>([]);
  const [method, setMethod] = useState("jazzcash"); const [tid, setTid] = useState(""); const [payer, setPayer] = useState("");
  const [rating, setRating] = useState(5); const [subs, setSubs] = useState({ communication: 5, quality: 5, value: 5 }); const [reviewText, setReviewText] = useState("");
  const load = () => apiFetch<any>(`/api/orders/${params.id}`).then((d) => { setOrder(d.order); setRole(d.my_role); setReview(d.review); })
    .catch((e) => { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); });
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [params.id]);
  const act = async (action: string, extra: any = {}) => {
    setBusy(true); setError("");
    try { const d = await apiFetch<any>(`/api/orders/${params.id}`, { method: "PATCH", body: JSON.stringify({ action, ...extra }) });
      if (d.order) setOrder(d.order); if (action === "review") load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  };
  if (!order) return <AppShell active="Orders"><main className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-500">{error || "Loading order…"}</main></AppShell>;
  const revisionsLeft = (order.package?.revisions ?? 1) - (order.revisions_used || 0);
  return (
    <AppShell active="Orders">
      <main className="mx-auto max-w-[900px] px-3 py-6 sm:px-6">
        <p className="text-sm text-slate-500"><Link href="/orders" className="hover:underline">Orders</Link> · {role === "buyer" ? "Buying" : role === "seller" ? "Selling" : "Admin"}</p>
        <div className="mt-3 rounded-3xl border border-[#e3ddd0] bg-white p-6">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1"><h1 className="font-display text-2xl font-bold">{order.gig_title || "Order"}</h1>
              <p className="mt-1 text-sm text-slate-600">{order.package?.name} package · {pkr(order.total_pkr)} · Buyer {order.buyer?.name} · Seller {order.seller?.name}</p></div>
            <span className="rounded-full bg-[#efe9dc] px-3 py-1.5 text-sm font-bold">{ORDER_LABELS[order.status as OrderStatus]}</span>
          </div>
          {!["completed", "cancelled"].includes(order.status) && order.due_at &&
            <p className="mt-3 rounded-xl bg-[#fbf9f4] p-3 text-sm font-bold">Delivery due {new Date(order.due_at).toLocaleDateString("en-GB")} · {countdownLabel(order.due_at)}</p>}
          {order.extras?.length > 0 && <p className="mt-2 text-sm text-slate-600">Extras: {order.extras.map((e: any) => e.title).join(", ")}</p>}
          {order.requirement_answers?.length > 0 && <div className="mt-4 space-y-2"><h2 className="font-bold">Requirements</h2>
            {order.requirement_answers.map((a: any, i: number) => <div key={i} className="rounded-xl bg-[#fbf9f4] p-3 text-sm"><b>{a.question}</b><p className="mt-1 whitespace-pre-wrap text-slate-700">{a.answer}</p></div>)}</div>}
          {order.delivery?.message && <div className="mt-4 rounded-2xl bg-[#dfe8d4] p-4"><h2 className="font-bold">Delivery</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm">{order.delivery.message}</p>
            {(order.delivery.files || []).map((f: any) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className="mt-2 block text-sm font-bold text-[#3d2f45] underline">{f.name || "Download file"}</a>)}
            {order.status === "delivered" && <p className="mt-2 text-xs text-slate-600">If the buyer does not respond within 3 days, this order completes automatically.</p>}</div>}
          {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

          {role === "buyer" && order.status === "pending_payment" && (
            <section className="mt-5 rounded-2xl border border-[#e3ddd0] p-4">
              <h2 className="font-bold">Pay {pkr(order.total_pkr)} into escrow</h2>
              <p className="mt-1 text-sm text-slate-600">Send via JazzCash or Easypaisa to <b>{ESCROW_NUMBER_DISPLAY}</b> ({ESCROW_ACCOUNT_TITLE}), then submit the Transaction ID. Work starts after an admin verifies it.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">{["jazzcash", "easypaisa"].map((m) => (
                <button key={m} onClick={() => setMethod(m)} className={`rounded-xl border py-2 font-bold capitalize ${method === m ? "border-[#3d2f45] bg-[#efe9dc]" : "border-[#ddd6c8]"}`}>{m}</button>))}</div>
              <input className={inputCls + " mt-2"} placeholder="Transaction ID (TID)" value={tid} onChange={(e) => setTid(e.target.value)} maxLength={30} />
              <input className={inputCls + " mt-2"} placeholder="Number you paid from (03XX-XXXXXXX)" value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={15} />
              <button className={btnCls + " mt-3"} disabled={busy} onClick={() => act("pay", { method, tid, payer_number: payer })}>Submit payment</button>
            </section>)}
          {role === "seller" && ["in_progress", "revision_requested"].includes(order.status) && (
            <section className="mt-5 rounded-2xl border border-[#e3ddd0] p-4">
              <h2 className="font-bold">Deliver your work</h2>
              <textarea className={inputCls + " mt-2"} rows={4} maxLength={3000} placeholder="What you delivered, how to use it…" value={note} onChange={(e) => setNote(e.target.value)} />
              <input type="file" multiple className="mt-2 block text-sm" onChange={async (e) => {
                if (!e.target.files) return; setBusy(true);
                try { for (const f of Array.from(e.target.files).slice(0, 6)) { const url = await uploadToCloudinary(f); setFiles((x) => [...x, { url, name: f.name }]); } }
                catch (err) { setError(err instanceof Error ? err.message : "Upload failed."); } finally { setBusy(false); } }} />
              {files.map((f) => <p key={f.url} className="mt-1 text-sm font-semibold">{f.name}</p>)}
              <button className={btnCls + " mt-3"} disabled={busy} onClick={() => act("deliver", { message: note, files })}>Deliver order</button>
            </section>)}
          {role === "buyer" && order.status === "delivered" && (
            <section className="mt-5 flex flex-wrap gap-2">
              <button className={btnCls} disabled={busy} onClick={() => act("accept")}>Accept delivery</button>
              <button className={ghostCls} disabled={busy || revisionsLeft <= 0} onClick={() => act("revision", { note })}>
                Request revision ({revisionsLeft} left)</button>
              <input className={inputCls + " !w-auto flex-1"} placeholder="What should change? (for revision/dispute)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </section>)}
          {["in_progress", "delivered", "revision_requested"].includes(order.status) && role !== "admin" && (
            <button className="mt-4 text-sm font-bold text-rose-700 underline" disabled={busy}
              onClick={() => { const reason = note || window.prompt("Why are you opening a dispute?") || ""; if (reason) act("dispute", { reason }); }}>Open a dispute</button>)}
          {role === "admin" && order.status === "disputed" && (
            <section className="mt-5 flex gap-2">
              <button className={btnCls} disabled={busy} onClick={() => act("resolve_complete")}>Release to seller</button>
              <button className={ghostCls} disabled={busy} onClick={() => act("resolve_refund")}>Refund buyer</button>
            </section>)}
          {role === "buyer" && order.status === "completed" && !review && (
            <section className="mt-5 rounded-2xl border border-[#e3ddd0] p-4">
              <h2 className="font-bold">Review this order</h2>
              <div className="mt-2 flex gap-1">{[1, 2, 3, 4, 5].map((n) => (
                <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)}><Star className={`h-7 w-7 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} /></button>))}</div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">{(["communication", "quality", "value"] as const).map((k) => (
                <label key={k} className="text-sm font-bold capitalize">{k}
                  <select className={inputCls + " mt-1"} value={subs[k]} onChange={(e) => setSubs({ ...subs, [k]: Number(e.target.value) })}>
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></label>))}</div>
              <textarea className={inputCls + " mt-3"} rows={3} maxLength={1500} placeholder="How was the work?" value={reviewText} onChange={(e) => setReviewText(e.target.value)} />
              <button className={btnCls + " mt-3"} disabled={busy} onClick={() => act("review", { rating, ...subs, text: reviewText })}>Publish review</button>
            </section>)}
          {review && <p className="mt-5 rounded-2xl bg-[#fbf9f4] p-4 text-sm"><b>Your review: {review.rating} / 5.</b> {review.text}</p>}
        </div>
        <section className="mt-5 rounded-3xl border border-[#e3ddd0] bg-white p-6">
          <h2 className="font-display text-xl font-bold">Timeline</h2>
          <ol className="mt-4 space-y-4">{(order.timeline || []).map((t: any, i: number) => (
            <li key={i} className="flex gap-3"><span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-[#8fa77a]" />
              <div><b className="capitalize">{String(t.event).replace(/_/g, " ")}</b>
                {t.note && <p className="text-sm text-slate-600">{t.note}</p>}
                <p className="text-xs text-slate-500">{t.at ? new Date(t.at).toLocaleString("en-GB") : ""}</p></div></li>))}</ol>
        </section>
      </main>
    </AppShell>
  );
}
