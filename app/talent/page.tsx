"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle, MessageCircle, Search, UserPlus } from "lucide-react";
import AppShell from "@/components/AppShell";
import { sizedImage } from "@/lib/client";
import { apiFetch } from "@/lib/gigs";
import { fetchOwnProfile } from "@/lib/profile";

type Student = {
  id: string;
  name: string;
  avatar_url: string | null;
  institute: string | null;
  degree: string | null;
  semester: string | null;
  cgpa: number | null;
  city: string | null;
  skills: string[];
  bio: string | null;
  work_wanted: string | null;
  projects_count: number;
  internships_count: number;
  verified: boolean;
  verification_badge: string | null;
  connection_status: string;
};

export default function TalentPage() {
  const [role, setRole] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [skill, setSkill] = useState("");
  const [city, setCity] = useState("");
  const [institute, setInstitute] = useState("");
  const [loading, setLoading] = useState(true);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function search(nextSkill = skill, nextCity = city, nextInstitute = institute) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (nextSkill.trim()) params.set("skill", nextSkill.trim());
      if (nextCity.trim()) params.set("city", nextCity.trim());
      if (nextInstitute.trim()) params.set("institute", nextInstitute.trim());
      const payload = await apiFetch<{ students?: Student[] }>(
        `/api/talent${params.toString() ? `?${params.toString()}` : ""}`,
      );
      setStudents(payload.students || []);
      setSearched(true);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Talent search failed.");
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      const result = await fetchOwnProfile();
      setRole(result.profile?.role || null);
      if (result.profile?.role === "Client" || result.profile?.role === "Admin") {
        await search("", "", "");
      } else {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void search();
  }

  async function connect(student: Student) {
    if (busyId) return;
    setBusyId(student.id);
    try {
      await apiFetch("/api/connections", {
        method: "POST",
        body: JSON.stringify({ receiver_id: student.id }),
      });
      setStudents((rows) =>
        rows.map((row) => (row.id === student.id ? { ...row, connection_status: "pending_sent" } : row)),
      );
      setNotice(`Connection request sent to ${student.name}.`);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection request could not be sent.");
    } finally {
      setBusyId(null);
    }
  }

  const isCompany = role === "Client" || role === "Admin";
  const inputClass = "w-full rounded-xl border border-[#deddd8] bg-white px-4 py-3 text-sm outline-none focus:border-[#756548]";

  return (
    <AppShell active="Talent">
      <main className="mx-auto max-w-5xl px-5 py-12 pb-28 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[.22em] text-[#756548]">For company pages</p>
        <h1 className="mt-4 text-4xl font-normal leading-tight tracking-[-.04em] sm:text-5xl">Find student talent.</h1>
        <p className="mt-4 max-w-2xl text-lg leading-8 text-[#77747b]">
          Search students by skill, city and institute. Their profile is their CV — projects, internships and skills included.
        </p>

        {role && !isCompany ? (
          <div className="mt-8 rounded-2xl border border-[#deddd8] bg-white p-8 text-center shadow-sm">
            <p className="font-bold">Talent search is for company pages.</p>
            <p className="mt-2 text-sm text-[#77747b]">As a student, discover companies and apply to gigs and projects with your profile.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link href="/companies" className="rounded-lg bg-[#756548] px-4 py-2.5 text-sm font-bold text-white">Discover companies</Link>
              <Link href="/explore" className="rounded-lg bg-[#eff0df] px-4 py-2.5 text-sm font-bold text-[#756548]">Explore gigs</Link>
            </div>
          </div>
        ) : (
          <>
            <form onSubmit={submit} className="mt-8 grid gap-3 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm sm:grid-cols-3">
              <label className="block text-sm font-semibold">Skill<input value={skill} onChange={(event) => setSkill(event.target.value)} maxLength={100} placeholder="e.g. React" className={`${inputClass} mt-1`} /></label>
              <label className="block text-sm font-semibold">City<input value={city} onChange={(event) => setCity(event.target.value)} maxLength={100} placeholder="e.g. Sahiwal" className={`${inputClass} mt-1`} /></label>
              <label className="block text-sm font-semibold">Institute<input value={institute} onChange={(event) => setInstitute(event.target.value)} maxLength={100} placeholder="e.g. COMSATS" className={`${inputClass} mt-1`} /></label>
              <button disabled={loading} className="flex items-center justify-center gap-2 rounded-xl bg-[#756548] px-5 py-3 text-sm font-bold text-white disabled:opacity-60 sm:col-span-3">
                {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Search students
              </button>
            </form>

            {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
            {notice && !error && <p className="mt-5 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}

            {loading ? (
              <LoaderCircle className="mt-10 h-6 w-6 animate-spin text-[#756548]" />
            ) : students.length === 0 ? (
              <p className="mt-8 rounded-2xl border border-dashed border-[#deddd8] bg-white p-10 text-center text-sm text-[#77747b]">
                {searched ? "No students match this search. Try a wider skill or city." : "Search to see students."}
              </p>
            ) : (
              <>
                <p className="mt-6 text-sm font-semibold text-[#77747b]">{students.length} student{students.length === 1 ? "" : "s"} found</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {students.map((student) => (
                    <article key={student.id} className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm">
                      <div className="flex items-start gap-4">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#eff0df] text-xl font-bold text-[#756548]">
                          {student.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(student.avatar_url, 112)} width={56} height={56} loading="lazy" alt="" className="h-full w-full object-cover" />
                          ) : (
                            student.name.slice(0, 1)
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h2 className="truncate text-lg font-bold">
                            <Link href={`/u/${student.id}`} className="hover:underline">{student.name}</Link>
                            {student.verified ? " ✓" : ""}
                          </h2>
                          <p className="text-xs leading-5 text-[#8b8890]">
                            {[student.degree?.replace("Other: ", ""), student.semester ? `${student.semester} semester` : null, student.institute?.replace("Other: ", ""), student.city, typeof student.cgpa === "number" ? `CGPA ${student.cgpa.toFixed(2)}` : null].filter(Boolean).join(" · ")}
                          </p>
                          {student.verification_badge && <p className="mt-1 text-xs font-bold text-emerald-700">✓ {student.verification_badge}</p>}
                        </div>
                      </div>
                      {student.skills.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {student.skills.slice(0, 8).map((item) => (
                            <span key={item} className="rounded-full bg-[#eff0df] px-2.5 py-1 text-xs font-semibold text-[#756548]">{item}</span>
                          ))}
                        </div>
                      )}
                      <p className="mt-3 text-sm text-[#77747b]">
                        {student.projects_count} project{student.projects_count === 1 ? "" : "s"} · {student.internships_count} internship{student.internships_count === 1 ? "" : "s"}
                      </p>
                      {(student.work_wanted || student.bio) && <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#77747b]">{student.work_wanted || student.bio}</p>}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Link href={`/u/${student.id}`} className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">View profile</Link>
                        <Link href={`/messages?to=${student.id}`} className="flex items-center gap-1 rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white">
                          <MessageCircle className="h-3 w-3" /> Message
                        </Link>
                        {student.connection_status === "accepted" ? (
                          <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">Connected</span>
                        ) : student.connection_status === "pending_sent" ? (
                          <span className="rounded-lg bg-[#efeee9] px-3 py-2 text-xs font-bold text-[#625f69]">Requested</span>
                        ) : student.connection_status === "pending_received" ? (
                          <Link href="/network" className="rounded-lg bg-[#302b36] px-3 py-2 text-xs font-bold text-white">Respond in network</Link>
                        ) : (
                          <button type="button" disabled={busyId === student.id} onClick={() => void connect(student)} className="flex items-center gap-1 rounded-lg bg-[#302b36] px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
                            <UserPlus className="h-3 w-3" /> {busyId === student.id ? "Sending..." : "Connect"}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </main>
    </AppShell>
  );
}
