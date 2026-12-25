"use client";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { fetchWithTimeout } from "@/lib/client";
import { uploadStudentCard } from "@/lib/cloudinary";
import { SUPPORT_EMAIL, verificationProgress, verificationSteps, type VerificationProfile } from "@/lib/verification-checklist";

const badge: Record<string, string> = {
  done: "bg-emerald-100 text-emerald-800", pending: "bg-amber-100 text-amber-900",
  rejected: "bg-red-100 text-red-700", todo: "bg-[#efe9dc] text-[#756548]",
};
const label: Record<string, string> = { done: "Done", pending: "Under review", rejected: "Needs action", todo: "To do" };

export default function VerificationPage() {
  const [profile, setProfile] = useState<VerificationProfile | null>(null);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [cardFile, setCardFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  async function load() {
    const r = await fetchWithTimeout("/api/profile", { cache: "no-store" });
    if (r.status === 401) { window.location.href = "/auth?next=/verification"; return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setError(j.error || "Your verification status could not be loaded.");
    else setProfile(j.profile);
  }
  useEffect(() => { void load(); }, []);
  async function submitCard() {
    if (!profile || !cardFile) { setError("Please choose a clear photo of the front of your student card."); return; }
    if (!profile.roll_number) { setError("Add and save your roll number on your profile first, then upload your card."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const ref = await uploadStudentCard(cardFile);
      const r = await fetchWithTimeout("/api/student-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_card_upload_id: ref.upload_id, student_card_token: ref.token, roll_number: profile.roll_number, institute: profile.institute || undefined }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error || "Your student card could not be submitted.");
      else { setNotice("Student card submitted. It is now under review; we will email you the result."); setCardFile(null); await load(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Your student card could not be uploaded."); }
    finally { setBusy(false); }
  }
  const steps = profile ? verificationSteps(profile) : [];
  const progress = verificationProgress(steps);
  const showCard = profile?.role === "Student" && !profile.verification_badge;
  return <AppShell active="Verification">
    <main className="mx-auto max-w-3xl px-4 py-8 pb-24">
      <h1 className="font-display text-3xl font-bold">Verification checklist</h1>
      <p className="mt-2 text-sm text-[#625f69]">Everything left to fully activate your account, in one place. Finish each step below — nothing is hidden.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
      {notice && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</p>}
      {!profile && !error && <p className="mt-8 text-sm">Loading your checklist…</p>}
      {profile && <>
        <section className="mt-6 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between"><strong>{progress.complete ? "You are fully verified" : "Your progress"}</strong><span className="font-bold text-[#756548]">{progress.percent}% · {progress.done} of {progress.total} done</span></div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-[#efeee9]"><div className="h-full rounded-full bg-[#8fa77a] transition-all" style={{ width: `${progress.percent}%` }} /></div>
          {progress.complete && <p className="mt-3 text-sm text-emerald-800">All steps are complete. Your account is fully active.</p>}
        </section>
        <ol className="mt-5 space-y-4">
          {steps.map((s, i) => <li key={s.key} className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3d2f45] font-bold text-white">{s.status === "done" ? "✓" : i + 1}</span>
              <h2 className="text-lg font-bold">{s.title}</h2><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${badge[s.status]}`}>{label[s.status]}</span></div>
            <p className="mt-2 text-sm leading-6 text-[#625f69]">{s.detail}</p>
            {s.actionLabel && s.actionHref && <a href={s.actionHref} className="mt-4 inline-block rounded-xl bg-[#3d2f45] px-4 py-2.5 text-sm font-bold text-white">{s.actionLabel}</a>}
          </li>)}
        </ol>
        {showCard && <section id="student-card" className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-display text-xl font-bold text-amber-950">{profile.student_verification_status === "rejected" ? "Upload your student card again" : "Upload your student card"}</h2>
          <p className="mt-2 text-sm text-amber-900">Use a clear photo of the front of your card. Your name and roll number must be readable.</p>
          {!profile.roll_number && <p className="mt-2 text-sm font-semibold text-amber-900">First <a className="underline" href="/profile">add your roll number on your profile</a> and save it.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input aria-label="Student card photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCardFile(e.target.files?.[0] || null)} className="text-sm" />
            <button type="button" disabled={busy || !cardFile} onClick={() => void submitCard()} className="rounded-xl bg-[#756548] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Submitting…" : profile.student_card_submitted ? "Resubmit student card" : "Submit student card"}</button>
          </div>
        </section>}
        <section className="mt-5 rounded-2xl border border-[#deddd8] bg-white p-5 text-sm">
          <h2 className="font-bold">Stuck on a step?</h2>
          <p className="mt-1 text-[#625f69]">Email support and tell us which step is not working. We reply to your account email.</p>
          <a className="mt-3 inline-block rounded-xl border border-[#3d2f45] px-4 py-2.5 font-bold text-[#3d2f45]" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Talaash verification help")}`}>Contact support</a>
        </section>
      </>}
    </main>
  </AppShell>;
}
