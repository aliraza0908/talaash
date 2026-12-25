"use client";

import { useEffect, useState } from "react";
import { fetchWithTimeout } from "@/lib/client";

// "For you today" retention panel: real matched opportunities, followed
// company posts, connection activity, daily prompt + streak, weekly top
// projects, onboarding checklist, opt-in leaderboard, notification prefs.
// Everything shown comes from /api/retention real records with reasons.

type Item = {
  id: string; kind: string; title?: string | null; body?: string;
  organization?: string | null; type?: string; post_type?: string;
  author?: { id: string; name: string; company_name?: string | null };
  likes?: number; comments?: number; reasons?: string[]; link: string;
  created_at?: string | null; deadline?: string | null;
};
type Data = {
  today: { matched_opportunities: Item[]; followed_company_posts: Item[]; connection_activity: Item[] };
  top_projects_week: Item[];
  daily_prompt: { id: number; text: string; day: string; done_today: boolean; my_answer: string | null; streak: number };
  checklist: { key: string; label: string; done: boolean; href: string }[];
  checklist_progress: { done: number; total: number; percent: number; complete: boolean };
  profile_complete: boolean;
  settings: { leaderboard_opt_in: boolean; email_digest: string; instant_matched: boolean };
  leaderboard: { id: string; name: string; avatar_url: string | null; score: number; is_me: boolean; breakdown: Record<string, number> }[];
  leaderboard_note: string;
};

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

function ItemRow({ item }: { item: Item }) {
  return (
    <a href={item.link} className="block rounded-xl bg-[#fbfaf7] p-3 transition hover:bg-[#f4f3ec]">
      <strong className="block text-sm">{item.title || item.body || "Update"}</strong>
      {item.organization && <span className="block text-xs text-slate-500">{item.organization}{item.type ? ` · ${item.type}` : ""}</span>}
      {item.author && <span className="block text-xs text-slate-500">{item.author.company_name || item.author.name}</span>}
      {(item.reasons || []).map((reason) => (
        <span key={reason} className="mt-1 block text-xs font-semibold text-[#756548]">★ {reason}</span>
      ))}
    </a>
  );
}

export default function RetentionPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const response = await fetchWithTimeout("/api/retention", { cache: "no-store" });
      if (!response.ok) return; // signed out or transient: panel stays hidden
      setData(await response.json());
    } catch { /* feed still works without the panel */ }
  }
  useEffect(() => { void load(); }, []);

  if (!data) return null;
  const { today, daily_prompt: prompt, checklist, checklist_progress: progress, settings } = data;
  const hasToday = today.matched_opportunities.length + today.followed_company_posts.length + today.connection_activity.length > 0;

  async function submitPrompt() {
    if (busy || answer.trim().length < 10) return;
    setBusy(true); setError(""); setNotice("");
    const response = await fetchWithTimeout("/api/retention", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "daily_prompt", body: answer.trim() }),
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) setError(payload.error || "Your answer could not be posted.");
    else {
      setNotice(payload.already_done ? "You already answered today's prompt." : `Posted to your feed. Streak: ${payload.streak} day${payload.streak === 1 ? "" : "s"}.`);
      setAnswer("");
      void load();
    }
  }

  async function updateSettings(patch: Record<string, unknown>) {
    setError("");
    const response = await fetchWithTimeout("/api/retention", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "settings", ...patch }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.error || "Settings could not be saved.");
    else setData((current) => current ? { ...current, settings: payload.settings } : current);
    if (patch.leaderboard_opt_in !== undefined) void load();
  }

  return (
    <div className="mb-5 space-y-5">
      <section className={card} aria-label="For you today">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold">For you today</h2>
          {data.profile_complete && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ Profile complete</span>}
        </div>
        {!hasToday && (
          <p className="mt-2 text-sm text-slate-500">
            Nothing new matched you in the last 7 days. Add skills to your profile, follow companies and connect with people so this section can find real matches for you.
          </p>
        )}
        {today.matched_opportunities.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">New opportunities that match you</h3>
            <div className="mt-2 space-y-2">{today.matched_opportunities.map((item) => <ItemRow key={item.id} item={item} />)}</div>
          </div>
        )}
        {today.followed_company_posts.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">From companies you follow</h3>
            <div className="mt-2 space-y-2">{today.followed_company_posts.map((item) => <ItemRow key={item.id} item={item} />)}</div>
          </div>
        )}
        {today.connection_activity.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Your connections</h3>
            <div className="mt-2 space-y-2">{today.connection_activity.map((item) => <ItemRow key={`${item.kind}-${item.id}`} item={item} />)}</div>
          </div>
        )}
      </section>

      <section className={card} aria-label="Daily prompt">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold">Daily prompt</h2>
          <span className="rounded-full bg-[#eff0df] px-3 py-1 text-xs font-bold text-[#756548]">
            {prompt.streak > 0 ? `${prompt.streak}-day streak` : "No streak yet"}
          </span>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">{prompt.text}</p>
        {prompt.done_today ? (
          <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            Done for today. Your answer is on your feed. Come back tomorrow for the next prompt.
          </p>
        ) : (
          <div className="mt-3">
            <textarea
              value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={1000}
              placeholder="Write a few honest lines. This posts to your feed with the prompt."
              className="min-h-20 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-[#756548]"
            />
            <button
              onClick={() => void submitPrompt()} disabled={busy || answer.trim().length < 10}
              className="mt-2 rounded-xl bg-[#756548] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? "Posting..." : "Post today's answer"}
            </button>
          </div>
        )}
        {notice && <p className="mt-3 text-sm font-semibold text-emerald-700">{notice}</p>}
        {error && <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
      </section>

      {data.top_projects_week.length > 0 && (
        <section className={card} aria-label="Top projects this week">
          <h2 className="font-display text-xl font-bold">Top projects this week</h2>
          <p className="mt-1 text-xs text-slate-500">Ranked by real likes + comments on projects shared in the last 7 days.</p>
          <div className="mt-3 space-y-2">
            {data.top_projects_week.map((item, index) => (
              <a key={item.id} href={item.link} className="flex items-center gap-3 rounded-xl bg-[#fbfaf7] p-3 transition hover:bg-[#f4f3ec]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eff0df] text-sm font-bold text-[#756548]">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm">{item.title}</strong>
                  <span className="block text-xs text-slate-500">{item.author?.company_name || item.author?.name} · {item.likes} like{item.likes === 1 ? "" : "s"} · {item.comments} comment{item.comments === 1 ? "" : "s"}</span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {!progress.complete && (
        <section className={card} aria-label="Getting started checklist">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Getting started</h2>
            <span className="text-sm font-bold text-[#756548]">{progress.done}/{progress.total} · {progress.percent}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#efeee9]">
            <div className="h-full rounded-full bg-[#756548]" style={{ width: `${progress.percent}%` }} />
          </div>
          <ul className="mt-3 space-y-2">
            {checklist.map((item) => (
              <li key={item.key} className="flex items-center gap-2 text-sm">
                <span className={item.done ? "font-bold text-emerald-700" : "text-slate-400"}>{item.done ? "✓" : "○"}</span>
                {item.done
                  ? <span className="text-slate-500 line-through">{item.label}</span>
                  : <a href={item.href} className="font-semibold text-[#756548] hover:underline">{item.label}</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={card} aria-label="Leaderboard and notification settings">
        <h2 className="font-display text-xl font-bold">Weekly leaderboard</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">{data.leaderboard_note}</p>
        {data.leaderboard.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nobody has opted in yet. Be the first — only members who opt in ever appear.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {data.leaderboard.map((row, index) => (
              <li key={row.id} className="flex items-center gap-3 rounded-xl bg-[#fbfaf7] p-3 text-sm">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eff0df] font-bold text-[#756548]">{index + 1}</span>
                <a href={`/u/${row.id}`} className="min-w-0 flex-1 truncate font-bold hover:underline">{row.name}{row.is_me ? " (you)" : ""}</a>
                <span className="text-xs text-slate-500">
                  {row.breakdown.posts} posts · {row.breakdown.comments} comments · {row.breakdown.daily_prompts} prompts
                </span>
                <strong className="text-[#756548]">{row.score}</strong>
              </li>
            ))}
          </ol>
        )}
        <label className="mt-4 flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox" checked={settings.leaderboard_opt_in}
            onChange={(e) => void updateSettings({ leaderboard_opt_in: e.target.checked })}
          />
          Show me on the leaderboard (opt-in, off by default)
        </label>

        <h3 className="mt-6 font-display text-lg font-bold">Notifications</h3>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox" checked={settings.instant_matched}
            onChange={(e) => void updateSettings({ instant_matched: e.target.checked })}
          />
          Instant alert when a new opportunity or gig matches my profile
        </label>
        <label className="mt-3 block text-sm font-semibold">
          Email digest
          <select
            value={settings.email_digest}
            onChange={(e) => void updateSettings({ email_digest: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#756548] sm:w-64"
          >
            <option value="instant">Instant emails (no digest)</option>
            <option value="daily">Daily digest email</option>
            <option value="weekly">Weekly email: new matching opportunities</option>
            <option value="off">No digest email</option>
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">
            Digest emails summarise your unread Talaash notifications. In-app notifications always appear in the bell.
          </span>
        </label>
      </section>
    </div>
  );
}
