"use client";

import { ReactNode, useEffect, useState } from "react";
import { fetchWithTimeout } from "@/lib/client";
import Link from "next/link";
import { Bell, BriefcaseBusiness, Grid2X2, Home, Menu, MessageCircle, PlusCircle, Search, Sparkles, Users, X } from "lucide-react";
import { RecentSearches, saveRecentSearch, useHideOnScroll } from "@/components/actionmap";
import NotificationBell from "@/components/NotificationBell";
import AccountMenu from "@/components/AccountMenu";

const links = [
  { href: "/feed", label: "My feed", icon: Home },
  { href: "/opportunities", label: "Opportunities", icon: BriefcaseBusiness },
  { href: "/saved", label: "Saved", icon: Grid2X2 },
  { href: "/network", label: "My network", icon: Users },
  { href: "/messages", label: "Messages", icon: MessageCircle },
];

// LinkedIn-style top nav in Talaash plum/sage/cream:
// Home · Network · Opportunities · Messaging · Notifications · Me
const topNav = [
  { href: "/feed", label: "Home", icon: Home, match: ["My feed", "Feed", "Home"] },
  { href: "/network", label: "Network", icon: Users, match: ["My network", "Network"] },
  { href: "/opportunities", label: "Opportunities", icon: BriefcaseBusiness, match: ["Opportunities"] },
  { href: "/gigs", label: "Gigs", icon: Sparkles, match: ["Gigs", "Orders", "Seller", "Briefs"] },
  { href: "/messages", label: "Messaging", icon: MessageCircle, match: ["Messages", "Messaging"] },
];

export default function AppShell({ children, active = "My feed" }: { children: ReactNode; active?: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [meName, setMeName] = useState<string | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState(false);
  const [searchFocus, setSearchFocus] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const barsHidden = useHideOnScroll();
  useEffect(() => {
    fetchWithTimeout("/api/profile", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = await response.json().catch(() => ({}));
        const profile = payload.profile || {};
        setMeName(profile.name);
        setIsAdmin(Boolean(profile.is_admin));
        setVerificationPending((profile.role === "Student" && !profile.verification_badge) || (profile.role === "Client" && profile.company_status !== "approved") || profile.email_verified === false);
      })
      .catch(() => undefined);
  }, []);
  return <div className="min-h-screen bg-[#f4f1ea] text-[#29282d]">
    <header className={`sticky top-0 z-30 border-b transition-transform duration-300 ${barsHidden ? "-translate-y-full md:translate-y-0" : "translate-y-0"}  border-[#e3ddd0] bg-[#fbf9f4]/95 shadow-[0_2px_14px_rgba(61,47,69,.06)] backdrop-blur`}>
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
        <button aria-label="Open menu" onClick={() => setMenuOpen(true)} className="rounded-lg p-2 text-[#625f69] transition hover:bg-white lg:hidden"><Menu className="h-6 w-6" /></button>
        <Link href="/feed" className="shrink-0 font-display text-lg sm:text-[22px] font-bold tracking-tight text-[#3d2f45]">talaash<span className="text-[#8fa77a]">.</span></Link>
        <div className="relative min-w-0 max-w-xs flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8a91]" />
          <form onSubmit={(event) => { event.preventDefault(); saveRecentSearch(searchTerm); window.location.href = `/network?q=${encodeURIComponent(searchTerm)}`; }}>
            <input name="q" maxLength={100} aria-label="Search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              onFocus={() => setSearchFocus(true)} onBlur={() => window.setTimeout(() => setSearchFocus(false), 180)}
              placeholder="Search" className="h-10 w-full rounded-lg border border-[#e3ddd0] bg-[#efe9dc] pl-9 pr-3 text-sm outline-none transition focus:border-[#8fa77a] focus:bg-white" />
          </form>
          {searchFocus && !searchTerm && (
            <div className="absolute left-0 right-0 top-12 z-50 min-w-64 overflow-hidden rounded-xl border border-[#e3ddd0] bg-white shadow-xl">
              <RecentSearches onPick={(term) => { setSearchTerm(term); saveRecentSearch(term); window.location.href = `/network?q=${encodeURIComponent(term)}`; }} />
            </div>
          )}
        </div>
        <nav aria-label="Primary" className="ml-auto hidden items-stretch gap-1 md:flex">
          {topNav.map(({ href, label, icon: Icon, match }) => {
            const isActive = match.includes(active);
            return <Link key={href} href={href} aria-current={isActive ? "page" : undefined} className={`flex min-w-[72px] flex-col items-center justify-center gap-0.5 border-b-2 px-2 py-1.5 text-[11px] font-semibold transition ${isActive ? "border-[#3d2f45] text-[#3d2f45]" : "border-transparent text-[#6d6874] hover:text-[#3d2f45]"}`}><Icon className="h-5 w-5" /><span>{label}</span></Link>;
          })}
          <div className="flex min-w-[72px] flex-col items-center justify-center border-b-2 border-transparent px-2 py-1.5 text-[11px] font-semibold text-[#6d6874]"><NotificationBell /><span className="-mt-0.5">Notifications</span></div>
          <div className="flex min-w-[56px] flex-col items-center justify-center border-b-2 border-transparent px-1 py-1.5 text-[11px] font-semibold text-[#6d6874]"><AccountMenu isAdmin={isAdmin} name={meName} /><span className="-mt-0.5">Me</span></div>
        </nav>
        <div className="ml-auto flex items-center gap-1 md:hidden">
          <a href="/messages" aria-label="Messaging" className="flex h-10 w-10 items-center justify-center rounded-full text-[#625f69] hover:bg-white"><MessageCircle className="h-6 w-6" /></a>
          <AccountMenu isAdmin={isAdmin} name={meName} />
        </div>
      </div>
    </header>
    {verificationPending && <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm font-semibold text-amber-900">Your verification is not complete yet. <a href="/verification" className="underline">See what is left and finish it</a></div>}
    <div className="mx-auto max-w-[1200px]">{children}</div>
    <nav aria-label="Mobile" className={`fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[#e3ddd0] bg-[#fbf9f4] px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 shadow-[0_-8px_24px_rgba(61,47,69,.08)] transition-transform duration-300 md:hidden ${barsHidden ? "translate-y-full" : "translate-y-0"}`}>
      {[{ href: "/feed", label: "Home", icon: Home, match: ["My feed", "Feed", "Home"] }, { href: "/network", label: "Network", icon: Users, match: ["My network", "Network"] }, { href: "/feed?compose=1", label: "Post", icon: PlusCircle, match: [] as string[] }, { href: "/notifications", label: "Notifications", icon: Bell, match: ["Notifications"] }, { href: "/opportunities", label: "Opportunities", icon: BriefcaseBusiness, match: ["Opportunities"] }].map(({ href, label, icon: Icon, match }) => <Link key={label} href={href} aria-current={match.includes(active) ? "page" : undefined} className={`flex min-w-0 flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${match.includes(active) ? "text-[#3d2f45]" : "text-[#9b9ba4]"}`}><Icon className="h-6 w-6" /><span className="max-w-full truncate">{label}</span></Link>)}
    </nav>
    {menuOpen && <div className="fixed inset-0 z-50 bg-[#29242f]/45" onClick={() => setMenuOpen(false)}><aside onClick={(event) => event.stopPropagation()} className="flex h-full w-[min(84vw,396px)] flex-col overflow-y-auto bg-[#29242f] px-7 py-8 text-[#f4f0e9] shadow-2xl">
      <div className="mb-9 flex items-start justify-between"><div><div className="flex items-center gap-3 text-3xl font-semibold">◉ <span>talaash<span className="text-[#d6cba3]">.</span></span></div><p className="mt-3 pl-10 text-[10px] uppercase tracking-[.2em] text-[#afa8bd]">Turn your skills into opportunity.</p></div><button onClick={() => setMenuOpen(false)} aria-label="Close menu"><X className="h-6 w-6" /></button></div>
      <p className="mb-3 text-[10px] uppercase tracking-[.22em] text-[#aaa1b5]">My workspace</p>
      <div className="space-y-1">{links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`flex items-center gap-4 rounded-xl px-4 py-4 text-base ${active === label ? "bg-[#4b4054] text-white" : "text-[#d1ccd7] hover:bg-[#3a3342]"}`}><Icon className="h-6 w-6" />{label}{label === "Opportunities" && <span className="ml-auto rounded border border-[#b8adbf] px-1 text-[9px] uppercase">Explore</span>}</Link>)}</div>
      <p className="mb-3 mt-10 text-[10px] uppercase tracking-[.22em] text-[#aaa1b5]">Your next chapter</p>
      <div className="space-y-1 text-[#d1ccd7]"><Link href="/companies" className="flex items-center gap-4 px-4 py-4"><BriefcaseBusiness className="h-6 w-6" />Companies</Link><Link href="/talent" className="flex items-center gap-4 px-4 py-4"><Search className="h-6 w-6" />Find talent</Link><Link href="/gigs" className="flex items-center gap-4 px-4 py-4"><Sparkles className="h-6 w-6" />Gigs marketplace</Link><Link href="/orders" className="flex items-center gap-4 px-4 py-4"><BriefcaseBusiness className="h-6 w-6" />My orders</Link><Link href="/seller" className="flex items-center gap-4 px-4 py-4"><Users className="h-6 w-6" />Seller dashboard</Link><Link href="/briefs" className="flex items-center gap-4 px-4 py-4"><Search className="h-6 w-6" />Buyer requests</Link><Link href="/saved" className="flex items-center gap-4 px-4 py-4"><BriefcaseBusiness className="h-6 w-6" />Saved posts & gigs</Link><Link href="/profile" className="flex items-center gap-4 px-4 py-4"><Users className="h-6 w-6" />My profile</Link><Link href="/verification" className="flex items-center gap-4 px-4 py-4"><Sparkles className="h-6 w-6" />Verification checklist</Link></div>
      <div className="mt-auto rounded-2xl border border-[#66576f] bg-gradient-to-br from-[#4d3d58] to-[#332b3d] p-6"><Sparkles className="h-7 w-7 text-[#e2d5a5]" /><h3 className="mt-6 text-xl">You have the skills.<br />Let your work speak.</h3><p className="mt-5 text-xs leading-5 text-[#bcb2c3]">Students and companies, one profile at a time.</p><Link href="/profile" className="mt-6 block border-t border-[#66576f] pt-4 text-sm">Complete my profile ↗</Link></div>
      <Link href="/profile" className="mt-8 block border-t border-[#4c4451] pt-5 text-sm text-[#d1ccd7]">◯ &nbsp; Your profile</Link>
    </aside></div>}
  </div>;
}
