"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, LoaderCircle, MessageCircle, Search, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { sizedImage } from "@/lib/client";
import { apiFetch } from "@/lib/gigs";
import { INDUSTRIES } from "@/lib/profile-options";

type Company = {
  id: string;
  name: string;
  company_name: string;
  company_type: string | null;
  industry: string | null;
  city: string | null;
  description: string | null;
  avatar_url: string | null;
  follower_count: number;
  people_count: number;
  is_following: boolean;
  is_own: boolean;
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [query, setQuery] = useState("");
  const [industry, setIndustry] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (q: string, ind: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (ind) params.set("industry", ind);
      const payload = await apiFetch<{ companies?: Company[] }>(
        `/api/companies${params.toString() ? `?${params.toString()}` : ""}`,
      );
      setCompanies(payload.companies || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Companies could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(query, industry), query || industry ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [query, industry, load]);

  async function toggleFollow(company: Company) {
    if (busyId) return;
    setBusyId(company.id);
    try {
      const result = await apiFetch<{ follower_count?: number; is_following?: boolean }>(
        company.is_following ? `/api/follows?user=${company.id}` : "/api/follows",
        company.is_following
          ? { method: "DELETE" }
          : { method: "POST", body: JSON.stringify({ user_id: company.id }) },
      );
      setCompanies((rows) =>
        rows.map((row) =>
          row.id === company.id
            ? { ...row, is_following: Boolean(result.is_following), follower_count: result.follower_count ?? row.follower_count }
            : row,
        ),
      );
      setNotice(result.is_following ? `Following ${company.company_name}. New posts will notify you.` : `Unfollowed ${company.company_name}.`);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Follow could not be updated.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell active="Companies">
      <main className="mx-auto max-w-5xl px-5 py-12 pb-28 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[.22em] text-[#756548]">Company pages</p>
        <h1 className="mt-4 text-4xl font-normal leading-tight tracking-[-.04em] sm:text-5xl">Discover companies.</h1>
        <p className="mt-4 max-w-2xl text-lg leading-8 text-[#77747b]">
          Follow a company to get notified when it posts a gig or project. Open its page to see its people and work.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <label className="relative min-w-56 flex-1">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8a91]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={100}
              placeholder="Search company, industry or city..."
              aria-label="Search companies"
              className="w-full rounded-xl border border-[#deddd8] bg-white py-3 pl-11 pr-4 text-sm outline-none focus:border-[#756548]"
            />
          </label>
          <select
            value={industry}
            onChange={(event) => setIndustry(event.target.value)}
            aria-label="Filter by industry"
            className="rounded-xl border border-[#deddd8] bg-white px-4 py-3 text-sm outline-none focus:border-[#756548]"
          >
            <option value="">All industries</option>
            {INDUSTRIES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </div>

        {error && <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        {notice && !error && <p className="mt-5 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}

        {loading ? (
          <LoaderCircle className="mt-10 h-6 w-6 animate-spin text-[#756548]" />
        ) : companies.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-dashed border-[#deddd8] bg-white p-10 text-center text-sm text-[#77747b]">
            {query || industry ? "No companies match your search." : "No company pages yet. Companies that join Talaash will appear here."}
          </p>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {companies.map((company) => (
              <article key={company.id} className="rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm">
                <div className="flex items-start gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#302b36] text-xl font-bold text-[#d6cba3]">
                    {company.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(company.avatar_url, 112)} width={56} height={56} loading="lazy" alt="" className="h-full w-full object-cover" />
                    ) : (
                      company.company_name.slice(0, 1) || <Building2 className="h-6 w-6" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-bold">
                      <Link href={`/u/${company.id}`} className="hover:underline">{company.company_name}</Link>
                    </h2>
                    <p className="truncate text-xs text-[#8b8890]">
                      {["Company", company.company_type, company.industry, company.city].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-1 flex items-center gap-3 text-xs font-semibold text-[#756548]">
                      <span>{company.follower_count.toLocaleString()} follower{company.follower_count === 1 ? "" : "s"}</span>
                      <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{company.people_count} {company.people_count === 1 ? "person" : "people"}</span>
                    </p>
                  </div>
                </div>
                {company.description && <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#77747b]">{company.description}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/u/${company.id}`} className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">View company page</Link>
                  {!company.is_own && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === company.id}
                        onClick={() => void toggleFollow(company)}
                        className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-60 ${company.is_following ? "bg-[#eff0df] text-[#756548]" : "bg-[#302b36] text-white"}`}
                      >
                        {busyId === company.id ? "..." : company.is_following ? "Following" : "Follow"}
                      </button>
                      <Link href={`/messages?to=${company.id}`} className="flex items-center gap-1 rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white">
                        <MessageCircle className="h-3 w-3" /> Message
                      </Link>
                    </>
                  )}
                  {company.is_own && <span className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">Your company page</span>}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </AppShell>
  );
}
