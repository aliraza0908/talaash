"use client";
import Link from "next/link";
import { Heart, Star, BadgeCheck } from "lucide-react";
import { pkr } from "@/lib/marketplace";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Gig = any;
export function Stars({ value, count }: { value: number | null; count: number }) {
  if (!value || !count) return <span className="text-xs font-semibold text-[#8fa77a]">New seller · No reviews yet</span>;
  return <span className="inline-flex items-center gap-1 text-sm font-bold text-[#29282d]"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{value.toFixed(1)} <span className="font-normal text-slate-500">({count})</span></span>;
}
export function GigCard({ gig, onSave }: { gig: Gig; onSave?: (g: Gig) => void }) {
  const cover = gig.media?.find((m: any) => m.type === "image")?.url;
  return (
    <article className="overflow-hidden rounded-2xl border border-[#e3ddd0] bg-white shadow-sm transition hover:shadow-md">
      <div className="relative aspect-[16/10] bg-gradient-to-br from-[#3d2f45] to-[#8fa77a]">
        {cover ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={cover} alt="" className="h-full w-full object-cover" /> :
          <div className="flex h-full items-center justify-center px-6 text-center font-display text-lg font-bold text-white/90">{gig.category}</div>}
        <button aria-label={gig.saved ? "Remove from saved" : "Save gig"} onClick={() => onSave?.(gig)}
          className="absolute right-3 top-3 rounded-full bg-white/95 p-2 shadow">
          <Heart className={`h-4 w-4 ${gig.saved ? "fill-rose-500 text-rose-500" : "text-slate-600"}`} />
        </button>
        {gig.status !== "active" && <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2 py-1 text-xs font-bold capitalize text-white">{gig.status}</span>}
      </div>
      <div className="space-y-2 p-4">
        <div className="flex items-center gap-2 text-sm">
          {gig.seller.avatar_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={gig.seller.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" /> :
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#efe9dc] text-xs font-bold">{(gig.seller.name || "T")[0]}</span>}
          <Link href={`/u/${gig.seller.id}`} className="font-bold hover:underline">{gig.seller.company_name || gig.seller.name}</Link>
          {gig.seller.verified && <BadgeCheck className="h-4 w-4 text-[#8fa77a]" />}
        </div>
        <Link href={`/gigs/${gig.id}`} className="block font-semibold leading-snug hover:text-[#5c7350]">{gig.title}</Link>
        <Stars value={gig.rating?.average} count={gig.rating?.count || 0} />
        <div className="flex items-end justify-between border-t border-[#efe9dc] pt-3">
          <span className="text-xs text-slate-500">{gig.completed_orders ? `${gig.completed_orders} completed` : gig.category}</span>
          <span className="text-sm"><span className="text-slate-500">From </span><b>{pkr(gig.from_price_pkr)}</b></span>
        </div>
      </div>
    </article>
  );
}
export const inputCls = "w-full rounded-xl border border-[#ddd6c8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#8fa77a]";
export const btnCls = "rounded-full bg-[#3d2f45] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#54436a] disabled:opacity-50";
export const ghostCls = "rounded-full border border-[#c9c4b8] px-5 py-2.5 text-sm font-bold text-[#55525b] transition hover:bg-white disabled:opacity-50";
