"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fetchWithTimeout } from "@/lib/client";

type ReferralData = {
  code: string;
  link: string;
  counts: { invited: number; joined: number; verified: number; flagged: number };
  badge: string | null;
  premium_until: string | null;
  premium_days_granted: number;
  leaderboard_opt_in: boolean;
  milestones: { verified: number; badge: string; premiumDays: number; reached: boolean }[];
  next_milestone: { verified: number; badge: string; premiumDays: number; remaining: number } | null;
  referrals: { id: string; name: string; avatar_url: string | null; place: string; status: string; joined_at: string | null }[];
  leaderboard: { id: string; name: string; avatar_url: string | null; place: string; verified: number; badge: string | null; is_me: boolean }[];
};

const statusLabel: Record<string, string> = {
  verified: "Verified",
  joined: "Joined — verification pending",
  under_review: "Under review",
  not_counted: "Not counted",
};

export default function ReferralPage() {
  const [data, setData] = useState<ReferralData | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [signedOut, setSignedOut] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithTimeout("/api/referral");
      if (res.status === 401) { setSignedOut(true); return; }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load referrals.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load referrals.");
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const copyLink = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable: link is visible to copy manually */ }
  };

  const toggleLeaderboard = async (value: boolean) => {
    if (!data) return;
    setData({ ...data, leaderboard_opt_in: value });
    try {
      await fetchWithTimeout("/api/referral", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaderboard_opt_in: value }),
      });
      load();
    } catch { load(); }
  };

  if (signedOut) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Invite friends to Talaash</h1>
        <p className="mt-3 text-neutral-600">Sign in to get your personal invite link and earn badges and Premium days when friends verify.</p>
        <Link href="/auth" className="mt-6 inline-block rounded-full bg-neutral-900 px-6 py-3 text-white">Sign in</Link>
      </main>
    );
  }
  if (error) return <main className="mx-auto max-w-2xl px-4 py-16 text-center"><p>{error}</p><button onClick={load} className="mt-4 underline">Try again</button></main>;
  if (!data) return <main className="mx-auto max-w-2xl px-4 py-16 text-center text-neutral-500">Loading your invite link…</main>;

  const whatsappText = encodeURIComponent(
    `Assalamualaikum! Main Talaash par hoon — Pakistani students ke liye verified scholarships, internships aur pehli jobs, profile se hi apply. Mere invite link se join karo: ${data.link}`,
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold">Invite friends, earn rewards</h1>
      <p className="mt-2 text-neutral-600">
        Share your link. When a friend joins and verifies their account, it counts toward your badge and Premium days. No cash — just recognition and Premium time.
      </p>

      <section className="mt-8 rounded-2xl border p-5">
        <p className="text-sm text-neutral-500">Your invite link · code <span className="font-mono font-semibold">{data.code}</span></p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input readOnly value={data.link} onFocus={(e) => e.target.select()} className="w-full rounded-xl border px-4 py-3 font-mono text-sm" />
          <button onClick={copyLink} className="shrink-0 rounded-xl bg-neutral-900 px-5 py-3 text-white">{copied ? "Copied" : "Copy link"}</button>
          <a href={`https://wa.me/?text=${whatsappText}`} target="_blank" rel="noreferrer" className="shrink-0 rounded-xl bg-green-600 px-5 py-3 text-center text-white">WhatsApp</a>
        </div>
        {data.badge && <p className="mt-4">Your badge: <strong>{data.badge}</strong>{data.premium_until ? ` · Premium until ${new Date(data.premium_until).toLocaleDateString()}` : ""}</p>}
      </section>

      <section className="mt-6 grid grid-cols-3 gap-3 text-center">
        {([["Invited", data.counts.invited], ["Joined", data.counts.joined], ["Verified", data.counts.verified]] as const).map(([label, n]) => (
          <div key={label} className="rounded-2xl border p-5">
            <p className="text-3xl font-bold">{n}</p>
            <p className="mt-1 text-sm text-neutral-500">{label}</p>
          </div>
        ))}
      </section>
      {data.counts.flagged > 0 && (
        <p className="mt-3 text-sm text-amber-700">{data.counts.flagged} referral{data.counts.flagged > 1 ? "s are" : " is"} under a quick review before counting.</p>
      )}

      <section className="mt-8 rounded-2xl border p-5">
        <h2 className="text-lg font-semibold">Rewards</h2>
        {data.next_milestone && (
          <p className="mt-1 text-sm text-neutral-600">
            {data.next_milestone.remaining} more verified friend{data.next_milestone.remaining > 1 ? "s" : ""} to reach <strong>{data.next_milestone.badge}</strong>
            {data.next_milestone.premiumDays > 0 ? ` (+${data.next_milestone.premiumDays} Premium days)` : ""}.
          </p>
        )}
        <ul className="mt-4 space-y-2">
          {data.milestones.map((m) => (
            <li key={m.badge} className={`flex justify-between rounded-xl px-4 py-3 ${m.reached ? "bg-green-50" : "bg-neutral-50"}`}>
              <span>{m.reached ? "✓ " : ""}{m.badge} — {m.verified} verified</span>
              <span className="text-neutral-500">{m.premiumDays > 0 ? `+${m.premiumDays} Premium days` : "Badge"}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 rounded-2xl border p-5">
        <h2 className="text-lg font-semibold">Your referrals</h2>
        {data.referrals.length === 0 ? (
          <p className="mt-2 text-neutral-600">No one has joined with your link yet. Share it on WhatsApp with your class group — verified friends count toward your rewards.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {data.referrals.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">{r.name}</p>
                  {r.place && <p className="text-sm text-neutral-500">{r.place}</p>}
                </div>
                <span className="text-sm">{statusLabel[r.status] || r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 rounded-2xl border p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Referral leaderboard</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={data.leaderboard_opt_in} onChange={(e) => toggleLeaderboard(e.target.checked)} />
            Show me
          </label>
        </div>
        {!data.leaderboard_opt_in ? (
          <p className="mt-2 text-neutral-600">The leaderboard is opt-in. Tick “Show me” to appear with your verified count.</p>
        ) : data.leaderboard.length === 0 ? (
          <p className="mt-2 text-neutral-600">No verified referrals yet — be the first on the board.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {data.leaderboard.map((u, i) => (
              <li key={u.id} className={`flex justify-between rounded-xl px-4 py-3 ${u.is_me ? "bg-green-50 font-medium" : "bg-neutral-50"}`}>
                <span>{i + 1}. {u.name}{u.badge ? ` · ${u.badge}` : ""}{u.place ? ` — ${u.place}` : ""}</span>
                <span>{u.verified} verified</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
