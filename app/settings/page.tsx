"use client";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import AppShell from "@/components/AppShell";
import { fetchWithTimeout } from "@/lib/client";
import {
  accountDeletionRemoves, accountDeletionRetains, DELETE_CONFIRMATION,
} from "@/lib/account-deletion";

// Settings — permanent account deletion. English only. Three proofs are
// required: password, a 6-digit email code, and typing DELETE. There is
// no grace period and no undo; active escrow/orders block deletion with
// a clear reason until they are resolved.

export default function SettingsPage() {
  const [blockers, setBlockers] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetchWithTimeout("/api/account/delete", { cache: "no-store" });
        if (r.status === 401) { window.location.href = "/auth?next=/settings"; return; }
        const j = await r.json().catch(() => ({}));
        if (!r.ok) setError(j.error || "Your account status could not be loaded.");
        else setBlockers(Array.isArray(j.blockers) ? j.blockers : []);
      } catch {
        setError("Your account status could not be loaded. Check your connection and refresh.");
      }
    })();
  }, []);

  async function requestCode() {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetchWithTimeout("/api/account/delete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-code" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error || "The code could not be sent. Please try again.");
      else { setCodeSent(true); setNotice(j.message || "A 6-digit code was sent to your email."); }
    } catch {
      setError("The code could not be sent. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  async function deleteAccount() {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetchWithTimeout("/api/account/delete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, code: code.trim(), confirm: confirm.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(j.error || "Your account could not be deleted. Nothing was deleted; please try again.");
        if (Array.isArray(j.blockers)) setBlockers(j.blockers);
        return;
      }
      setDeleted(true);
      setPassword(""); setCode(""); setConfirm("");
      await signOut({ callbackUrl: "/" });
    } catch {
      setError("Your account could not be deleted. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  const ready = password.length > 0 && /^\d{6}$/.test(code.trim()) && confirm.trim() === DELETE_CONFIRMATION;
  const blocked = blockers !== null && blockers.length > 0;

  return (
    <AppShell active="Settings">
      <main className="mx-auto max-w-3xl px-4 py-8 pb-24">
        <h1 className="font-display text-3xl font-bold">Settings</h1>
        <p className="mt-2 text-sm text-[#625f69]">Manage your account. Deleting your account is permanent and cannot be undone.</p>

        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
        {notice && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</p>}
        {deleted && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Your account and data have been permanently deleted.</p>}

        <section className="mt-6 rounded-2xl border border-red-200 bg-white p-5 shadow-sm" aria-label="Delete account">
          <h2 className="text-xl font-bold text-red-700">Delete account permanently</h2>
          <p className="mt-2 text-sm leading-6 text-[#625f69]">
            This deletes your account and your data from our database everywhere, immediately.
            There is no waiting period and no way to recover it.
          </p>

          <h3 className="mt-5 text-sm font-bold">Deleted immediately</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#625f69]">
            {accountDeletionRemoves.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <h3 className="mt-5 text-sm font-bold">Kept only as an anonymized ledger</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#625f69]">
            {accountDeletionRetains.map((item) => <li key={item}>{item}</li>)}
          </ul>

          {blockers === null && !error && <p className="mt-5 text-sm">Checking whether your account can be deleted…</p>}
          {blocked && (
            <div role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">
              <p>Your account cannot be deleted yet:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {blockers.map((b) => <li key={b}>{b}</li>)}
              </ul>
            </div>
          )}

          {!blocked && blockers !== null && !deleted && (
            <div className="mt-6 space-y-4">
              <div>
                <label htmlFor="delete-password" className="text-sm font-bold">1. Enter your password</label>
                <input id="delete-password" type="password" autoComplete="current-password" value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#deddd8] px-4 py-3 text-sm" placeholder="Your password" />
              </div>
              <div>
                <label htmlFor="delete-code" className="text-sm font-bold">2. Enter the 6-digit code from your email</label>
                <div className="mt-2 flex flex-wrap gap-3">
                  <input id="delete-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    className="w-40 rounded-xl border border-[#deddd8] px-4 py-3 text-sm tracking-[0.3em]" placeholder="000000" />
                  <button type="button" disabled={busy} onClick={() => void requestCode()}
                    className="rounded-xl border border-[#3d2f45] px-4 py-3 text-sm font-bold text-[#3d2f45] disabled:opacity-50">
                    {codeSent ? "Send a new code" : "Email me the code"}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="delete-confirm" className="text-sm font-bold">3. Type DELETE to confirm</label>
                <input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#deddd8] px-4 py-3 text-sm" placeholder="DELETE" />
              </div>
              <button type="button" disabled={busy || !ready} onClick={() => void deleteAccount()}
                className="w-full rounded-xl bg-red-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                {busy ? "Deleting permanently…" : "Delete my account permanently"}
              </button>
              <p className="text-xs leading-5 text-[#625f69]">You will be signed out as soon as deletion finishes. Signing up again later creates a brand-new, empty account.</p>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
