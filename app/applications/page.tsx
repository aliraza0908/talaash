"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { fetchWithTimeout } from "@/lib/client";

// Applications dashboard: applicants to your gigs/projects/requests and
// the applications you sent. Moved off the profile so the profile stays
// a clean public page (LinkedIn keeps this under Jobs, not the profile).
export default function ApplicationsPage() {
  const [data, setData] = useState<{ received: any[]; sent: any[] }>({ received: [], sent: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetchWithTimeout("/api/applications");
        if (response.status === 401) { window.location.href = "/auth?callbackUrl=/applications"; return; }
        if (!response.ok) throw new Error("Applications could not be loaded.");
        setData(await response.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Applications could not be loaded.");
      } finally { setLoading(false); }
    })();
  }, []);

  return (
    <AppShell active="Opportunities">
      <main className="mx-auto max-w-[900px] px-4 py-6 pb-28 text-[#29282d] sm:px-6 lg:pb-10">
        <h1 className="font-display text-3xl font-bold text-[#3d2f45]">Applications</h1>
        <p className="mt-1 text-sm text-[#77747b]">Applicants to your posts, and the applications you sent with your profile.</p>
        {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
        {loading ? <p className="py-16 text-center text-[#77747b]">Loading applications...</p> : <>
          <section className="mt-6 rounded-xl border border-[#e3ddd0] bg-white p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold text-[#3d2f45]">Applicants to your posts ({data.received.length})</h2>
            {data.received.length === 0
              ? <p className="mt-2 text-sm text-[#77747b]">No applications yet. When a student applies with their profile, they will appear here.</p>
              : <div className="mt-3 space-y-3">{data.received.map((row) => <article key={row.id} className="rounded-xl bg-[#fbfaf7] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <a href={`/u/${row.applicant_id}`} className="font-bold hover:underline">{row.snapshot?.name || "Student"}</a>
                      <p className="mt-1 text-xs text-[#77747b]">Applied to {row.post_title || row.post_type || "your post"}{row.created_at ? ` · ${new Date(row.created_at).toLocaleDateString()}` : ""}</p>
                    </div>
                    <div className="flex gap-2">
                      <a href={`/u/${row.applicant_id}`} className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">View profile</a>
                      <a href={`/messages?to=${row.applicant_id}`} className="rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white">Message</a>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-[#55525b]">{[row.snapshot?.degree?.replace("Other: ", ""), row.snapshot?.semester ? `${row.snapshot.semester} semester` : null, row.snapshot?.institute?.replace("Other: ", ""), row.snapshot?.city, typeof row.snapshot?.cgpa === "number" ? `CGPA ${row.snapshot.cgpa.toFixed(2)}` : null].filter(Boolean).join(" · ")}</p>
                  {Array.isArray(row.snapshot?.skills) && row.snapshot.skills.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{row.snapshot.skills.map((skill: string) => <span key={skill} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#756548] ring-1 ring-[#deddd8]">{skill}</span>)}</div>}
                  {Array.isArray(row.snapshot?.projects) && row.snapshot.projects.length > 0 && <p className="mt-2 text-sm text-[#55525b]">Projects: {row.snapshot.projects.map((item: any) => item.title).join(", ")}</p>}
                  {Array.isArray(row.snapshot?.internships) && row.snapshot.internships.length > 0 && <p className="mt-1 text-sm text-[#55525b]">Internships: {row.snapshot.internships.map((item: any) => `${item.role} at ${item.organization}`).join(", ")}</p>}
                  {row.snapshot?.work_wanted && <p className="mt-2 text-sm text-[#55525b]">Looking for: {row.snapshot.work_wanted}</p>}
                </article>)}</div>}
          </section>
          <section className="mt-4 rounded-xl border border-[#e3ddd0] bg-white p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold text-[#3d2f45]">Your applications ({data.sent.length})</h2>
            {data.sent.length === 0
              ? <p className="mt-2 text-sm text-[#77747b]">You have not applied yet. Find a gig or project and apply with your profile.</p>
              : <div className="mt-3 space-y-2">{data.sent.map((row) => <p key={row.id} className="rounded-xl bg-[#fbfaf7] p-3 text-sm"><strong>{row.post_title || "Post"}</strong> · Applied{row.created_at ? ` on ${new Date(row.created_at).toLocaleDateString()}` : ""} · {row.status}</p>)}</div>}
          </section>
        </>}
      </main>
    </AppShell>
  );
}
