"use client";
/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Clock, RefreshCw, Heart, Share2, ChevronDown, BadgeCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import { Stars, inputCls, btnCls, ghostCls } from "@/components/marketplace";
import { apiFetch, toggleSavedApi } from "@/lib/gigs";
import { pkr } from "@/lib/marketplace";
import { ESCROW_NUMBER_DISPLAY, ESCROW_ACCOUNT_TITLE } from "@/lib/payment";

export default function GigDetailPage({ params }: { params: { id: string } }) {
  const [gig, setGig] = useState<any>(null); const [reviews, setReviews] = useState<any[]>([]);
  const [pkgIdx, setPkgIdx] = useState(0); const [imgIdx, setImgIdx] = useState(0);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [checkout, setCheckout] = useState(false); const [extras, setExtras] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]); const [method, setMethod] = useState("jazzcash");
  const [tid, setTid] = useState(""); const [payer, setPayer] = useState(""); const [busy, setBusy] = useState(false);
  const [reviewQ, setReviewQ] = useState(""); const [reviewSort, setReviewSort] = useState("recent");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const load = async (rq = reviewQ, rs = reviewSort) => {
    try {
      const data = await apiFetch<any>(`/api/gigs/${params.id}?review_q=${encodeURIComponent(rq)}&review_sort=${rs}`);
      setGig(data.gig); setReviews(data.reviews || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Gig could not be loaded."); }
  };
  useEffect(() => { load("", "recent"); /* eslint-disable-next-line */ }, [params.id]);
  if (!gig) return <AppShell active="Gigs"><main className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-500">{error || "Loading gig…"}</main></AppShell>;
  const pkg = gig.packages[pkgIdx];
  const chosenExtras = gig.extras.filter((e: any) => extras.includes(e.title));
  const total = pkg.price_pkr + chosenExtras.reduce((a: number, e: any) => a + e.price_pkr, 0);
  const images = gig.media.filter((m: any) => m.type === "image");
  const placeOrder = async () => {
    setBusy(true); setError("");
    try {
      const data = await apiFetch<any>("/api/orders", { method: "POST", body: JSON.stringify({
        gig_id: gig.id, package: pkg.name, extras, requirement_answers: answers, method, tid, payer_number: payer }) });
      window.location.href = `/orders/${data.order.id}`;
    } catch (e: any) { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); setBusy(false); }
  };
  const packageBox = (
    <div className="rounded-2xl border border-[#e3ddd0] bg-white shadow-sm">
      <div className="grid grid-cols-3 border-b border-[#efe9dc]">
        {gig.packages.map((p: any, i: number) => (
          <button key={p.name} onClick={() => setPkgIdx(i)}
            className={`py-3 text-sm font-bold ${i === pkgIdx ? "border-b-2 border-[#3d2f45] text-[#3d2f45]" : "text-slate-500"}`}>{p.name}</button>))}
      </div>
      <div className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-2"><div><b>{pkg.title}</b><p className="text-sm text-slate-600">{pkg.description}</p></div><b className="whitespace-nowrap">{pkr(pkg.price_pkr)}</b></div>
        <div className="flex gap-4 text-sm font-semibold text-slate-700">
          <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" />{pkg.delivery_days} day{pkg.delivery_days > 1 ? "s" : ""} delivery</span>
          <span className="inline-flex items-center gap-1"><RefreshCw className="h-4 w-4" />{pkg.revisions} revision{pkg.revisions === 1 ? "" : "s"}</span>
        </div>
        <ul className="space-y-1.5 text-sm">{pkg.features.map((f: string) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#8fa77a]" />{f}</li>)}</ul>
        <button className={btnCls + " w-full !py-3"} onClick={() => setCheckout(true)}>Continue ({pkr(pkg.price_pkr)})</button>
        <Link href={`/messages?to=${gig.seller.id}`} className={ghostCls + " block text-center"}>Contact seller</Link>
        <p className="text-center text-xs text-slate-500">Payment is held in Talaash escrow until you accept the delivery.</p>
      </div>
    </div>
  );
  return (
    <AppShell active="Gigs">
      <main className="mx-auto max-w-[1200px] px-3 py-6 pb-28 sm:px-6 lg:pb-10">
        <p className="text-sm text-slate-500"><Link href="/gigs" className="hover:underline">Gigs</Link> · {gig.category}{gig.subcategory ? ` · ${gig.subcategory}` : ""}</p>
        <div className="mt-3 grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0 space-y-8">
            <section>
              <h1 className="font-display text-2xl font-bold leading-tight text-[#29282d] sm:text-3xl">{gig.title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <Link href={`/u/${gig.seller.id}`} className="flex items-center gap-2 font-bold hover:underline">
                  {gig.seller.avatar_url ? <img src={gig.seller.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#efe9dc] font-bold">{(gig.seller.name || "T")[0]}</span>}
                  {gig.seller.company_name || gig.seller.name}{gig.seller.verified && <BadgeCheck className="h-4 w-4 text-[#8fa77a]" />}
                </Link>
                <Stars value={gig.rating.average} count={gig.rating.count} />
                {gig.completed_orders > 0 && <span className="text-slate-500">{gig.completed_orders} orders completed</span>}
                <span className="ml-auto flex gap-2">
                  <button aria-label="Save gig" className="rounded-full border border-[#ddd6c8] bg-white p-2" onClick={async () => { try { await toggleSavedApi(gig.id, gig.saved); setGig({ ...gig, saved: !gig.saved }); } catch { window.location.href = "/auth"; } }}>
                    <Heart className={`h-4 w-4 ${gig.saved ? "fill-rose-500 text-rose-500" : ""}`} /></button>
                  <button aria-label="Copy gig link" className="rounded-full border border-[#ddd6c8] bg-white p-2" onClick={() => { navigator.clipboard?.writeText(window.location.href); setNotice("Link copied."); }}><Share2 className="h-4 w-4" /></button>
                </span>
              </div>
              {notice && <p className="mt-2 text-sm text-[#5c7350]">{notice}</p>}
              <div className="mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-[#3d2f45] to-[#8fa77a]">
                {images[imgIdx] ? <img src={images[imgIdx].url} alt="" className="aspect-[16/10] w-full object-cover" /> :
                  <div className="flex aspect-[16/10] items-center justify-center px-8 text-center font-display text-2xl font-bold text-white/90">{gig.category}</div>}
              </div>
              {images.length > 1 && <div className="mt-2 flex gap-2">{images.map((m: any, i: number) => (
                <button key={m.url} onClick={() => setImgIdx(i)} className={`overflow-hidden rounded-lg border-2 ${i === imgIdx ? "border-[#3d2f45]" : "border-transparent"}`}>
                  <img src={m.url} alt="" className="h-14 w-20 object-cover" /></button>))}</div>}
            </section>
            <section><h2 className="font-display text-xl font-bold">About this gig</h2>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700">{gig.description}</p>
              {gig.skills.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{gig.skills.map((s: string) => <span key={s} className="rounded-full bg-white px-3 py-1 text-xs font-bold border border-[#e3ddd0]">{s}</span>)}</div>}
            </section>
            <section className="rounded-3xl border border-[#e3ddd0] bg-white p-5">
              <h2 className="font-display text-xl font-bold">About the seller</h2>
              <div className="mt-3 flex items-center gap-3">
                {gig.seller.avatar_url ? <img src={gig.seller.avatar_url} alt="" className="h-16 w-16 rounded-full object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#efe9dc] text-xl font-bold">{(gig.seller.name || "T")[0]}</span>}
                <div><Link href={`/u/${gig.seller.id}`} className="font-bold hover:underline">{gig.seller.company_name || gig.seller.name}</Link>
                  <p className="text-sm text-slate-600">{gig.seller.headline || gig.seller.institute || gig.seller.role}</p>
                  <Stars value={gig.rating.average} count={gig.rating.count} /></div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div><dt className="text-slate-500">From</dt><dd className="font-bold">{gig.seller.city || "Pakistan"}</dd></div>
                <div><dt className="text-slate-500">Member since</dt><dd className="font-bold">{gig.seller.joined_at ? new Date(gig.seller.joined_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "—"}</dd></div>
                <div><dt className="text-slate-500">Orders completed</dt><dd className="font-bold">{gig.completed_orders}</dd></div>
                <div><dt className="text-slate-500">Verification</dt><dd className="font-bold">{gig.seller.verified ? "Verified" : "Email verified"}</dd></div>
              </dl>
              {gig.seller.bio && <p className="mt-3 text-sm text-slate-700">{gig.seller.bio}</p>}
              <Link href={`/messages?to=${gig.seller.id}`} className={ghostCls + " mt-4 inline-block"}>Contact me</Link>
            </section>
            {gig.faqs.length > 0 && <section><h2 className="font-display text-xl font-bold">Frequently asked questions</h2>
              <div className="mt-3 divide-y divide-[#e3ddd0] rounded-3xl border border-[#e3ddd0] bg-white">
                {gig.faqs.map((f: any, i: number) => <div key={i}>
                  <button className="flex w-full items-center justify-between px-5 py-4 text-left font-bold" onClick={() => setOpenFaq(openFaq === i ? null : i)}>{f.question}<ChevronDown className={`h-4 w-4 transition ${openFaq === i ? "rotate-180" : ""}`} /></button>
                  {openFaq === i && <p className="px-5 pb-4 text-sm text-slate-700">{f.answer}</p>}</div>)}
              </div></section>}
            <section>
              <h2 className="font-display text-xl font-bold">Reviews</h2>
              {gig.rating.count > 0 ? <>
                <div className="mt-3 grid gap-3 rounded-3xl border border-[#e3ddd0] bg-white p-5 sm:grid-cols-4">
                  <div><Stars value={gig.rating.average} count={gig.rating.count} /><p className="text-xs text-slate-500">Overall</p></div>
                  {[["Communication", gig.rating.communication], ["Quality", gig.rating.quality], ["Value", gig.rating.value]].map(([label, v]: any) =>
                    <div key={label}><b>{v ? Number(v).toFixed(1) : "—"}</b><p className="text-xs text-slate-500">{label}</p></div>)}
                </div>
                <div className="mt-3 flex gap-2">
                  <input className={inputCls} placeholder="Search reviews" value={reviewQ} onChange={(e) => { setReviewQ(e.target.value); load(e.target.value, reviewSort); }} />
                  <select className={inputCls + " !w-44"} value={reviewSort} onChange={(e) => { setReviewSort(e.target.value); load(reviewQ, e.target.value); }} aria-label="Sort reviews">
                    <option value="recent">Most recent</option><option value="helpful">Most helpful</option>
                    <option value="highest">Highest rated</option><option value="lowest">Lowest rated</option></select>
                </div>
                <div className="mt-3 space-y-3">{reviews.map((r) => (
                  <article key={r.id} className="rounded-3xl border border-[#e3ddd0] bg-white p-5">
                    <div className="flex items-center gap-2 text-sm"><b>{r.buyer.name}</b><Stars value={r.rating} count={1} />
                      <span className="ml-auto text-xs text-slate-500">{new Date(r.created_at).toLocaleDateString("en-GB")}</span></div>
                    <p className="mt-2 text-sm text-slate-700">{r.text || "No written review."}</p>
                    <p className="mt-2 text-xs text-slate-500">Communication {r.communication || "—"} · Quality {r.quality || "—"} · Value {r.value || "—"}</p>
                  </article>))}</div>
              </> : <p className="mt-3 rounded-3xl border border-dashed border-[#c9c4b8] bg-white/60 p-6 text-sm text-slate-600">No reviews yet. Reviews appear here after real completed orders — never before.</p>}
            </section>
          </div>
          <aside className="hidden lg:block"><div className="sticky top-24">{packageBox}</div></aside>
        </div>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e3ddd0] bg-white/95 p-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3">
          <div className="text-sm"><span className="text-slate-500">From </span><b>{pkr(gig.from_price_pkr)}</b></div>
          <button className={btnCls + " flex-1 !py-3"} onClick={() => setCheckout(true)}>Continue</button>
        </div>
      </div>
      {checkout && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Order checkout">
          <div className="mx-auto my-6 max-w-lg rounded-3xl bg-[#fbf9f4] p-6">
            <div className="flex items-start justify-between"><h2 className="font-display text-xl font-bold">Order {pkg.name}</h2>
              <button aria-label="Close checkout" className="text-xl" onClick={() => setCheckout(false)}>✕</button></div>
            <div className="mt-3 lg:hidden">{packageBox}</div>
            {gig.extras.length > 0 && <fieldset className="mt-4"><legend className="font-bold">Extras</legend>
              {gig.extras.map((e: any) => <label key={e.title} className="mt-2 flex items-center gap-2 rounded-xl bg-white p-3 text-sm">
                <input type="checkbox" checked={extras.includes(e.title)} onChange={(ev) => setExtras(ev.target.checked ? [...extras, e.title] : extras.filter((x) => x !== e.title))} />
                <span className="flex-1">{e.title}{e.extra_days ? ` (+${e.extra_days} days)` : ""}</span><b>{pkr(e.price_pkr)}</b></label>)}</fieldset>}
            {gig.requirements.length > 0 && <div className="mt-4 space-y-3"><h3 className="font-bold">The seller needs this to start</h3>
              {gig.requirements.map((q: string, i: number) => <label key={q} className="block text-sm font-semibold">{q}
                <textarea className={inputCls + " mt-1"} rows={2} maxLength={2000} value={answers[i] || ""}
                  onChange={(e) => { const next = [...answers]; next[i] = e.target.value; setAnswers(next); }} /></label>)}</div>}
            <div className="mt-4 rounded-2xl bg-white p-4 text-sm">
              <p className="font-bold">Pay {pkr(total)} to Talaash escrow</p>
              <p className="mt-1 text-slate-600">Send via JazzCash or Easypaisa to <b>{ESCROW_NUMBER_DISPLAY}</b> ({ESCROW_ACCOUNT_TITLE}), then enter your Transaction ID. An admin verifies it before work starts. Your money is released only after you accept the delivery.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {["jazzcash", "easypaisa"].map((m) => <button key={m} onClick={() => setMethod(m)}
                  className={`rounded-xl border py-2 font-bold capitalize ${method === m ? "border-[#3d2f45] bg-[#efe9dc]" : "border-[#ddd6c8] bg-white"}`}>{m}</button>)}
              </div>
              <input className={inputCls + " mt-2"} placeholder="Transaction ID (TID)" value={tid} onChange={(e) => setTid(e.target.value)} maxLength={30} />
              <input className={inputCls + " mt-2"} placeholder="Number you paid from (03XX-XXXXXXX)" value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={15} />
            </div>
            {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <button className={btnCls + " mt-4 w-full !py-3"} disabled={busy} onClick={placeOrder}>{busy ? "Placing order…" : `Place order · ${pkr(total)}`}</button>
          </div>
        </div>)}
    </AppShell>
  );
}
