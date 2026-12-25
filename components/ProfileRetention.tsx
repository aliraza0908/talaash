"use client";

import { useEffect, useRef, useState } from "react";
import { fetchWithTimeout, sizedImage } from "@/lib/client";

// Profile retention section: profile-complete badge, skill endorsements by
// connections, who viewed (owner only), onboarding checklist (owner only).
// Viewing someone else's profile records one real view per day; the note
// below says so openly — no hidden tracking.

type Endorsement = {
  skill: string; count: number; endorsed_by_me: boolean;
  endorsers: { id: string; name: string; avatar_url: string | null }[];
};
type Data = {
  is_own: boolean; can_endorse: boolean; endorsements: Endorsement[];
  profile_complete: boolean;
  checklist?: { key: string; label: string; done: boolean; href: string }[];
  checklist_progress: { done: number; total: number; percent: number; complete: boolean };
  viewers?: { id: string; name: string; avatar_url: string | null; role: string | null; institute: string | null; viewed_at: string | null }[];
  view_counts?: { last_7_days: number; last_30_days: number };
};

export default function ProfileRetention({
  profileId, isOwn, skills,
}: {
  profileId: string; isOwn: boolean; skills: string[];
}) {
  const [data, setData] = useState<Data | null>(null);
  const [busySkill, setBusySkill] = useState("");
  const [error, setError] = useState("");
  const recordedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetchWithTimeout(`/api/retention?profile=${profileId}`, { cache: "no-store" });
        if (!response.ok || cancelled) return;
        setData(await response.json());
      } catch { /* profile page still works without this section */ }
    }
    void load();
    if (!isOwn && !recordedRef.current) {
      recordedRef.current = true;
      void fetchWithTimeout("/api/retention", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "profile_view", user_id: profileId }),
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [profileId, isOwn]);

  if (!data) return null;
  const bySkill = new Map(data.endorsements.map((e) => [e.skill.toLowerCase(), e]));

  async function toggleEndorse(skill: string, endorsed: boolean) {
    if (busySkill) return;
    setBusySkill(skill); setError("");
    const response = await fetchWithTimeout("/api/retention", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: endorsed ? "unendorse" : "endorse", user_id: profileId, skill }),
    });
    const payload = await response.json().catch(() => ({}));
    setBusySkill("");
    if (!response.ok) setError(payload.error || "Endorsement could not be saved.");
    else setData((current) => current ? { ...current, endorsements: payload.endorsements } : current);
  }

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm" aria-label="Skill endorsements">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Skill endorsements</h2>
          {data.profile_complete && (
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ Profile complete</span>
          )}
        </div>
        {skills.length === 0 ? (
          <p className="mt-2 text-sm text-[#77747b]">{isOwn ? "Add skills to your profile so connections can endorse them." : "No skills listed yet."}</p>
        ) : (
          <div className="mt-3 space-y-2">
            {skills.map((skill) => {
              const entry = bySkill.get(skill.toLowerCase());
              const count = entry?.count || 0;
              const mine = Boolean(entry?.endorsed_by_me);
              return (
                <div key={skill} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#fbfaf7] p-3">
                  <strong className="text-sm">{skill}</strong>
                  <span className="text-xs font-semibold text-[#756548]">
                    {count} endorsement{count === 1 ? "" : "s"}
                  </span>
                  {entry && entry.endorsers.length > 0 && (
                    <span className="text-xs text-[#77747b]">
                      by {entry.endorsers.map((e) => e.name).join(", ")}{count > entry.endorsers.length ? ` and ${count - entry.endorsers.length} more` : ""}
                    </span>
                  )}
                  {data.can_endorse && (
                    <button
                      onClick={() => void toggleEndorse(skill, mine)}
                      disabled={busySkill === skill}
                      className={`ml-auto rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${mine ? "bg-[#eff0df] text-[#756548]" : "bg-[#756548] text-white"}`}
                    >
                      {busySkill === skill ? "..." : mine ? "Endorsed ✓ (tap to remove)" : "Endorse"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!isOwn && !data.can_endorse && skills.length > 0 && (
          <p className="mt-2 text-xs text-[#77747b]">Only connections can endorse skills. Connect first, then endorse what you have genuinely seen.</p>
        )}
        {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      </section>

      {isOwn && data.view_counts && (
        <section className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm" aria-label="Who viewed your profile">
          <h2 className="font-display text-xl font-bold">Who viewed your profile</h2>
          <p className="mt-1 text-sm text-[#77747b]">
            {data.view_counts.last_7_days} view{data.view_counts.last_7_days === 1 ? "" : "s"} in the last 7 days · {data.view_counts.last_30_days} in the last 30 days. One view per person per day; history is kept for 90 days.
          </p>
          {(!data.viewers || data.viewers.length === 0) ? (
            <p className="mt-3 text-sm text-[#77747b]">No profile views yet. Share a project or apply to a gig so people find you.</p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {data.viewers.map((viewer) => (
                <a key={viewer.id} href={`/u/${viewer.id}`} className="flex items-center gap-3 rounded-xl bg-[#fbfaf7] p-3 hover:underline">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#eff0df] font-bold text-[#756548]">
                    {viewer.avatar_url
                      ? <img src={sizedImage(viewer.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" className="h-full w-full object-cover" />
                      : viewer.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0">
                    <strong className="block truncate text-sm">{viewer.name}</strong>
                    <span className="block truncate text-xs text-[#77747b]">
                      {viewer.role === "Client" ? "Company" : viewer.role || "Member"}
                      {viewer.institute ? ` · ${viewer.institute.replace("Other: ", "")}` : ""}
                      {viewer.viewed_at ? ` · ${new Date(viewer.viewed_at).toLocaleDateString()}` : ""}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {isOwn && data.checklist && !data.checklist_progress.complete && (
        <section className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm" aria-label="Onboarding checklist">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Profile checklist</h2>
            <span className="text-sm font-bold text-[#756548]">{data.checklist_progress.done}/{data.checklist_progress.total} · {data.checklist_progress.percent}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#efeee9]">
            <div className="h-full rounded-full bg-[#756548]" style={{ width: `${data.checklist_progress.percent}%` }} />
          </div>
          <ul className="mt-3 space-y-2">
            {data.checklist.map((item) => (
              <li key={item.key} className="flex items-center gap-2 text-sm">
                <span className={item.done ? "font-bold text-emerald-700" : "text-slate-400"}>{item.done ? "✓" : "○"}</span>
                <span className={item.done ? "text-[#77747b] line-through" : "font-semibold"}>{item.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[#77747b]">Finish every item to earn the Profile complete badge shown on your profile.</p>
        </section>
      )}

      {!isOwn && (
        <p className="text-xs text-[#9b989e]">Profile views on Talaash are visible to the profile owner (one per person per day).</p>
      )}
    </div>
  );
}
