"use client";

import * as React from "react";
import { sizedImage, validateUploadFile } from "@/lib/client";
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bookmark,
  Check,
  FileImage,
  Heart,
  Home,
  ImagePlus,
  Link2,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Network,
  Newspaper,
  PencilLine,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Video,
  X,
} from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import RetentionPanel from "@/components/RetentionPanel";
import ApplyButton from "@/components/ApplyButton";
import AccountMenu from "@/components/AccountMenu";
import { fetchOwnProfile, type ProfileRow } from "@/lib/profile";
import { uploadToCloudinary } from "@/lib/cloudinary";
import {
  ApiError,
  apiFetch,
  fetchPosts,
  normalizeComment,
  normalizePerson,
  normalizePost,
  timeAgo,
  toggleSavedApi,
  type ApiPost,
  type Author,
  type MediaItem,
  type Person,
  type PostType,
} from "@/lib/gigs";

type Post = ApiPost;
const filters: { label: string; value: "all" | PostType }[] = [
  { label: "All", value: "all" },
  { label: "Projects", value: "project" },
  { label: "Gigs", value: "gig" },
  { label: "Requests", value: "request" },
];
const typeLabels: Record<PostType, string> = {
  post: "Post",
  project: "Project",
  gig: "Gig",
  request: "Company request",
};
const typeStyles: Record<PostType, string> = {
  post: "border-slate-200",
  project: "border-primary/30 bg-primarySoft/30",
  gig: "border-amber-300 bg-amber-50/30",
  request: "border-blue-300 bg-blue-50/30",
};

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function RealFeed() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [filter, setFilter] = useState<"all" | PostType>("all");
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<PostType>("post");
  const [composerArticle, setComposerArticle] = useState(false);
  const [feedTab, setFeedTab] = useState<"foryou" | "network">("foryou");
  const [sort, setSort] = useState<"top" | "recent">("recent");
  const [suggestions, setSuggestions] = useState<Person[]>([]);
  const tabRef = useRef<"foryou" | "network">("foryou");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [searchPeople, setSearchPeople] = useState<Person[]>([]);
  const [searchPosts, setSearchPosts] = useState<Post[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [error, setError] = useState("");
  const composerOpenRef = useRef(false);
  composerOpenRef.current = composerOpen;
  const mineRef = useRef(false);

  const loadPosts = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const next = await fetchPosts(mineRef.current ? { mine: true } : tabRef.current === "network" ? { network: true } : {});
      setPosts(next);
      if (!quiet) setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && mineRef.current) {
        setSignedOut(true);
        setPosts([]);
        setError("");
      } else if (!quiet) {
        setError(`We could not load the feed. ${errorMessage(err, "Please try again.")}`);
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const mine = new URLSearchParams(window.location.search).get("mine") === "1";
    mineRef.current = mine;
    setMineOnly(mine);
    async function load() {
      const result = await fetchOwnProfile();
      if (cancelled) return;
      setProfile(result.profile);
      setSignedOut(result.signedOut);
      setAuthChecked(true);
      if (result.error) setError(`Your profile could not be loaded: ${result.error}`);
      await loadPosts();
      if (result.profile) {
        try {
          const payload = await apiFetch<{ users?: unknown[] }>("/api/users/discover");
          setSuggestions((payload.users || []).map(normalizePerson).filter((person) => person.id && person.connection_status !== "accepted").slice(0, 12));
        } catch { /* suggestions are extra */ }
      }
      if (cancelled) return;
      // Deep link: /feed#post-<id> from share / saved.
      const hash = window.location.hash;
      if (hash.startsWith("#post-")) {
        window.setTimeout(() => {
          document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 300);
      }
    }
    void load();
    const timer = window.setInterval(() => {
      // Polling refresh, but never while the composer is open / being typed in.
      if (!composerOpenRef.current && !document.hidden) void loadPosts(true);
    }, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadPosts]);

  const filteredPosts = filter === "all" ? posts : posts.filter((post) => post.post_type === filter);
  const visiblePosts = sort === "top"
    ? [...filteredPosts].sort((a, b) => (b.likes.length + b.comments.length * 2) - (a.likes.length + a.comments.length * 2) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    : [...filteredPosts].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const userId = profile?.id || null;

  useEffect(() => {
    if (!search.trim()) return;
    const timer = window.setTimeout(() => void runSearch(), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function runSearch() {
    const term = search.trim();
    if (!term) {
      setSearchPeople([]);
      setSearchPosts([]);
      setSearchOpen(false);
      return;
    }
    setSearching(true);
    setSearchOpen(true);
    try {
      const payload = await apiFetch<{ people?: unknown[]; posts?: unknown[] }>(
        `/api/search?q=${encodeURIComponent(term)}`
      );
      setSearchPeople((payload.people || []).map(normalizePerson).filter((p) => p.id));
      setSearchPosts((payload.posts || []).map(normalizePost).filter((p) => p.id));
    } catch (err) {
      setSearchPeople([]);
      setSearchPosts([]);
      setError(`Search failed. ${errorMessage(err, "Please try again.")}`);
    } finally {
      setSearching(false);
    }
  }

  function updatePost(next: Post) {
    setPosts((current) => current.map((post) => (post.id === next.id ? next : post)));
  }
  function removePost(id: string) {
    setPosts((current) => current.filter((post) => post.id !== id));
  }
  function openComposer(type: PostType, article = false) {
    if (signedOut || !profile) {
      setNotice("");
      setError("Sign in to publish a post.");
      return;
    }
    setComposerType(type);
    setComposerArticle(article);
    setComposerOpen(true);
  }
  function switchTab(tab: "foryou" | "network") {
    if (tab === feedTab) return;
    if (tab === "network" && (signedOut || !profile)) { setError("Sign in to see your network feed."); return; }
    tabRef.current = tab;
    setFeedTab(tab);
    void loadPosts();
  }
  // Real post impressions: report posts that actually enter the viewport.
  useEffect(() => {
    if (!profile || visiblePosts.length === 0) return;
    const seen = new Set<string>();
    let timer: number | undefined;
    const flush = () => {
      if (!seen.size) return;
      const ids = [...seen];
      seen.clear();
      void fetch("/api/analytics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_ids: ids }) }).catch(() => undefined);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = (entry.target as HTMLElement).dataset.postId;
          if (id) seen.add(id);
        }
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 1500);
    }, { threshold: 0.4 });
    document.querySelectorAll("[data-post-id]").forEach((el) => observer.observe(el));
    return () => { observer.disconnect(); window.clearTimeout(timer); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, visiblePosts.map((post) => post.id).join(",")]);

  return (
    <main className="min-h-screen bg-[#f7f7f2] pb-24 text-[#29282d] lg:pb-8">
      <header className="sticky top-0 z-30 border-b border-[#e6e5df] bg-[#f7f7f2] shadow-[0_2px_14px_rgba(45,42,50,.06)]">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center gap-5 px-4 sm:px-6">
          <a href="/" className="shrink-0 font-display text-2xl font-bold tracking-tight text-[#29282d]">
            talaash<span className="text-[#756548]">.</span>
          </a>
          <div className="relative hidden max-w-xl flex-1 md:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8a91]" />
            <input
              aria-label="Search"
              maxLength={100}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void runSearch();
              }}
              onFocus={() => {
                if (searchPeople.length || searchPosts.length) setSearchOpen(true);
              }}
              placeholder="Search people and posts..."
              className="h-10 w-full rounded-xl border border-[#e1e0e5] bg-[#f0f0f5] pl-10 pr-4 text-sm outline-none transition focus:border-[#756548] focus:bg-white"
            />
            {searchOpen && (
              <div className="absolute left-0 right-0 top-12 z-50 max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                {searching ? (
                  <p className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
                    <LoaderCircle className="h-4 w-4 animate-spin" /> Searching...
                  </p>
                ) : searchPeople.length === 0 && searchPosts.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-slate-500">
                    No people or posts match &ldquo;{search.trim()}&rdquo;.
                  </p>
                ) : (
                  <>
                    {searchPeople.map((person) => (
                      <div
                        key={`person-${person.id}`}
                        className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50"
                      >
                        <a href={`/u/${person.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar author={person} />
                          <span className="min-w-0">
                            <strong className="block truncate">{(person.role === "Client" && person.company_name) || person.name}</strong>
                            <small className="block truncate text-slate-500">
                              {person.role === "Client" ? "Company" : person.role}
                              {person.role === "Client" && person.industry
                                ? ` · ${person.industry}`
                                : person.institute
                                  ? ` · ${person.institute}`
                                  : ""}
                              {person.skills?.length ? ` · ${person.skills.slice(0, 2).join(", ")}` : ""}
                            </small>
                          </span>
                        </a>
                        {profile && person.id !== profile.id && (
                          person.connection_status === "accepted" ? (
                            <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">Connected</span>
                          ) : person.connection_status?.startsWith("pending") ? (
                            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">Requested</span>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiFetch("/api/connections", {
                                    method: "POST",
                                    body: JSON.stringify({ receiver_id: person.id }),
                                  });
                                  setSearchPeople((rows) =>
                                    rows.map((row) =>
                                      row.id === person.id
                                        ? { ...row, connection_status: "pending_sent" }
                                        : row,
                                    ),
                                  );
                                  setNotice(`Connection request sent to ${person.name}.`);
                                } catch (err) {
                                  setError(`Connect failed. ${errorMessage(err, "Please try again.")}`);
                                }
                              }}
                              className="shrink-0 rounded-full bg-[#756548] px-3 py-1.5 text-xs font-bold text-white"
                            >
                              Connect
                            </button>
                          )
                        )}
                      </div>
                    ))}
                    {searchPosts.map((post) => (
                      <a
                        key={`post-${post.id}`}
                        href={post.post_type === "gig" ? `/explore/${post.id}` : `/feed#post-${post.id}`}
                        className="block border-t border-slate-100 px-4 py-3 text-sm hover:bg-slate-50"
                      >
                        <strong className="block truncate">{post.title || post.body.slice(0, 80)}</strong>
                        <small className="text-slate-500">
                          {typeLabels[post.post_type]} · {post.author.name}
                        </small>
                      </a>
                    ))}
                  </>
                )}
                <button
                  onClick={() => setSearchOpen(false)}
                  className="block w-full border-t border-slate-100 px-4 py-2 text-center text-xs font-bold text-slate-400 hover:bg-slate-50"
                >
                  Close search
                </button>
              </div>
            )}
          </div>
          <nav aria-label="Primary" className="ml-auto hidden items-center gap-1 lg:flex">
            <HeaderLink href="/feed" icon={<Home />} label="Home" active />
            <HeaderLink href="/network" icon={<Network />} label="Network" />
            <HeaderLink href="/opportunities" icon={<Sparkles />} label="Opportunities" />
            <HeaderLink href="/messages" icon={<MessageCircle />} label="Messaging" />
            <div className="flex min-w-[72px] flex-col items-center">
              <NotificationBell />
              <span className="-mt-1 text-[10px] font-semibold text-[#77747b]">Notifications</span>
            </div>
            <div className="flex min-w-[52px] flex-col items-center">
              <AccountMenu isAdmin={Boolean(profile?.is_admin)} name={profile?.name} />
              <span className="-mt-1 text-[10px] font-semibold text-[#77747b]">Me</span>
            </div>
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:hidden">
            <NotificationBell />
            <AccountMenu isAdmin={Boolean(profile?.is_admin)} name={profile?.name} />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1200px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)_300px] lg:py-6">
        <aside className="min-w-0">
          <div className="space-y-4 lg:sticky lg:top-24">
            <ProfileCard profile={profile} signedOut={signedOut} />
            <div className="hidden rounded-2xl border border-[#e3ddd0] bg-white p-4 text-sm shadow-sm lg:block">
              <p className="font-bold text-slate-900">Shortcuts</p>
              <a href="/saved" className="mt-4 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <Bookmark className="h-4 w-4" />
                Saved posts &amp; gigs
              </a>
              <a href="/explore?mine=1" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <Sparkles className="h-4 w-4" />
                My gigs
              </a>
              <a href="/feed?mine=1" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <FileImage className="h-4 w-4" />
                My posts
              </a>
              <a href="/explore" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <Sparkles className="h-4 w-4" />
                Explore gigs
              </a>
              <a href="/companies" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <Network className="h-4 w-4" />
                Companies
              </a>
              <a href="/profile#applications" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <FileImage className="h-4 w-4" />
                Applications
              </a>
              <a href="/profile" className="mt-3 flex items-center gap-3 text-slate-500 transition hover:text-primary">
                <UserRound className="h-4 w-4" />
                My profile
              </a>
            </div>
          </div>
        </aside>
        <section className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-full border border-[#e3ddd0] bg-white p-1 shadow-sm" role="tablist" aria-label="Feed">
              {(["foryou", "network"] as const).map((tab) => (
                <button key={tab} role="tab" aria-selected={feedTab === tab} onClick={() => switchTab(tab)} className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${feedTab === tab ? "bg-[#3d2f45] text-white" : "text-[#55525b] hover:bg-[#fbf9f4]"}`}>{tab === "foryou" ? "For you" : "Network"}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-[#77747b]">Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value as "top" | "recent")} className="rounded-lg border border-[#e3ddd0] bg-white px-2 py-1.5 text-sm font-bold text-[#3d2f45] outline-none" aria-label="Sort feed">
                <option value="recent">Recent</option>
                <option value="top">Top</option>
              </select>
            </label>
          </div>
          {mineOnly && <p className="mb-4 text-sm font-semibold text-[#55525b]">Showing your posts. <a href="/feed" className="font-bold text-[#4c6b3c] underline">Back to full feed</a></p>}
          {feedTab === "network" && !mineOnly && <p className="mb-4 text-sm text-[#77747b]">Posts from you, your connections and pages you follow.</p>}
          {authChecked && signedOut && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primarySoft/40 p-4 text-sm shadow-sm">
              <p className="font-semibold text-slate-700">
                You are browsing as a guest. Sign in to post, like, comment, save and message people.
              </p>
              <a href="/auth" className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-primaryDark">
                Sign in
              </a>
            </div>
          )}
          <div className="mb-4 rounded-xl border border-[#e3ddd0] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <Avatar author={profile} />
              <button
                onClick={() => openComposer("post")}
                className="flex-1 rounded-full border border-[#c9c4b8] bg-white px-4 py-3 text-left text-sm font-semibold text-[#55525b] transition hover:bg-[#fbf9f4]"
              >
                Start a post
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1 border-t border-[#f0ece2] pt-3">
              <button onClick={() => openComposer("post")} className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#55525b] hover:bg-[#fbf9f4]">
                <Video className="h-5 w-5 text-[#8fa77a]" /> Video
              </button>
              <button onClick={() => openComposer("post")} className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#55525b] hover:bg-[#fbf9f4]">
                <ImagePlus className="h-5 w-5 text-[#756548]" /> Photo
              </button>
              <button onClick={() => openComposer("post", true)} className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#55525b] hover:bg-[#fbf9f4]">
                <Newspaper className="h-5 w-5 text-[#5c4a63]" /> Write article
              </button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              <button onClick={() => openComposer("project")} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#77747b] hover:bg-[#fbf9f4] hover:text-[#3d2f45]">Share a project</button>
              <button onClick={() => openComposer("gig")} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#77747b] hover:bg-[#fbf9f4] hover:text-[#3d2f45]">Post a gig</button>
              <button onClick={() => openComposer("request")} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#77747b] hover:bg-[#fbf9f4] hover:text-[#3d2f45]">Company request</button>
            </div>
          </div>
          {profile && !mineOnly && <div className="mb-4"><RetentionPanel /></div>}
          <div className="mb-5 flex gap-2 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {filters.map((item) => (
              <button
                key={item.value}
                onClick={() => setFilter(item.value)}
                className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold transition ${
                  filter === item.value ? "bg-primary text-white" : "text-slate-500 hover:bg-primarySoft hover:text-primary"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
              {error}{" "}
              {signedOut && (
                <a href="/auth" className="font-bold underline">
                  Sign in
                </a>
              )}
            </div>
          )}
          {notice && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
              {notice}
            </div>
          )}
          {loading ? (
            <FeedSkeleton />
          ) : visiblePosts.length === 0 ? (
            <EmptyState
              signedOut={signedOut}
              mineOnly={mineOnly}
              filtered={filter !== "all"}
              onCreate={() => openComposer(filter === "all" ? "post" : filter)}
            />
          ) : (
            <div id="posts" className="space-y-5">
              <AnimatePresence initial={false}>
                {visiblePosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    userId={userId}
                    viewerRole={profile?.role || null}
                    isAdmin={Boolean(profile?.is_admin)}
                    onChange={updatePost}
                    onDelete={removePost}
                    onError={setError}
                    onNotice={setNotice}
                  />
                ))}
              </AnimatePresence>
              <p className="py-5 text-center text-xs font-semibold text-slate-400">
                You have reached the beginning.
              </p>
            </div>
          )}
        </section>
        <aside className="min-w-0">
          <div className="space-y-4 lg:sticky lg:top-24">
            <AddToFeed
              suggestions={suggestions}
              signedOut={signedOut}
              onChange={(next) => setSuggestions(next)}
              onError={setError}
              onNotice={setNotice}
            />
            <div className="rounded-xl border border-[#e3ddd0] bg-white p-5 shadow-sm">
              <h2 className="font-display text-base font-bold text-[#3d2f45]">Opportunities</h2>
              <p className="mt-1 text-sm leading-6 text-[#77747b]">Scholarships, internships, jobs and gigs matched to your profile.</p>
              <a href="/opportunities" className="mt-3 inline-block rounded-full bg-[#3d2f45] px-4 py-2 text-sm font-bold text-white">Explore opportunities</a>
              <a href="/explore" className="ml-2 mt-3 inline-block rounded-full border border-[#c9c4b8] px-4 py-2 text-sm font-bold text-[#55525b]">Gigs</a>
            </div>
            <div className="px-2 text-xs leading-5 text-slate-400">
              About · Community guidelines · Privacy · © 2026 talaash.
            </div>
          </div>
        </aside>
      </div>
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white px-2 py-2 shadow-[0_-8px_24px_rgba(15,23,42,.08)] lg:hidden">
        <MobileLink href="/feed" icon={<Home />} label="Home" active />
        <MobileLink href="/network" icon={<Network />} label="Network" />
        <MobileLink href="/opportunities" icon={<Sparkles />} label="Opportunities" />
        <MobileLink href="/messages" icon={<MessageCircle />} label="Messaging" />
        <MobileLink href="/profile" icon={<UserRound />} label="Me" />
      </nav>
      {composerOpen && profile && (
        <PostComposer
          user={profile}
          initialType={composerType}
          article={composerArticle}
          onClose={() => setComposerOpen(false)}
          onCreated={(post) => {
            setPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
            setComposerOpen(false);
            setNotice("Your post is live.");
            setError("");
          }}
        />
      )}
    </main>
  );
}

function HeaderLink({
  href,
  icon,
  label,
  active,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active?: boolean;
}) {
  return (
    <a
      href={href}
      className={`flex min-w-[58px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-bold transition hover:bg-primarySoft hover:text-primary ${
        active ? "text-primary" : "text-slate-500"
      }`}
    >
      {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "h-5 w-5" })}
      <span>{label}</span>
    </a>
  );
}
function MobileLink({
  href,
  icon,
  label,
  active,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active?: boolean;
}) {
  return (
    <a
      href={href}
      className={`flex flex-col items-center gap-1 rounded-lg px-1 py-1 text-[10px] font-bold ${
        active ? "text-primary" : "text-slate-400"
      }`}
    >
      {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "h-5 w-5" })}
      <span>{label}</span>
    </a>
  );
}
function ProfileCard({ profile, signedOut }: { profile: ProfileRow | null; signedOut: boolean }) {
  const headline = profile?.headline
    || (profile?.role === "Client"
      ? [profile.company_type, profile.industry].filter(Boolean).join(" · ") || "Company on Talaash"
      : [profile?.degree?.replace("Other: ", ""), profile?.semester ? `${profile.semester} semester` : null, profile?.institute?.replace("Other: ", "")].filter(Boolean).join(" · ") || profile?.role || "");
  return (
    <div className="overflow-hidden rounded-xl border border-[#e3ddd0] bg-white shadow-sm">
      <div className="relative h-16 bg-gradient-to-r from-[#3d2f45] via-[#5c4a63] to-[#8fa77a]">
        {profile?.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sizedImage(profile.cover_url, 700)} alt="" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
        )}
      </div>
      <div className="px-5 pb-5 text-center lg:text-left">
        <a href="/profile" className="relative z-10 mx-auto -mt-9 flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[#efe9dc] text-2xl font-bold text-[#3d2f45] shadow-sm lg:mx-0">
          {profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(profile.avatar_url, 144)} width={72} height={72} loading="lazy" alt="" className="h-full w-full object-cover" />
          ) : (
            profile?.name?.slice(0, 1) || "?"
          )}
        </a>
        <h2 className="mt-2 font-display text-lg font-bold text-[#29282d]">
          {profile ? <a href="/profile" className="hover:underline">{(profile.role === "Client" && profile.company_name) || profile.name}</a> : signedOut ? "Welcome to Talaash" : "Your profile"}
        </h2>
        {profile && headline && <p className="mt-1 text-xs leading-5 text-[#55525b]">{headline}</p>}
        {profile?.city && <p className="mt-0.5 text-xs text-[#77747b]">{profile.city}</p>}
        {profile?.open_to && profile.open_to.length > 0 && (
          <p className="mt-2 inline-block rounded-full bg-[#eef4e8] px-3 py-1 text-xs font-bold text-[#2f5d3a]">
            {profile.open_to.map((value) => value === "work" ? "Open to work" : value === "internship" ? "Open to internships" : "Open to gigs").join(" · ")}
          </p>
        )}
        {profile && (
          <div className="mt-4 space-y-1.5 border-t border-[#f0ece2] pt-3 text-left text-sm">
            <a href="/profile" className="flex items-center justify-between rounded-lg px-2 py-1 font-semibold text-[#55525b] hover:bg-[#fbf9f4]">Profile viewers <span className="font-bold text-[#4c6b3c]">{(profile.dashboard?.profile_views ?? 0).toLocaleString()}</span></a>
            <a href="/profile" className="flex items-center justify-between rounded-lg px-2 py-1 font-semibold text-[#55525b] hover:bg-[#fbf9f4]">Post impressions <span className="font-bold text-[#4c6b3c]">{(profile.dashboard?.post_impressions ?? 0).toLocaleString()}</span></a>
            <a href="/network" className="flex items-center justify-between rounded-lg px-2 py-1 font-semibold text-[#55525b] hover:bg-[#fbf9f4]">Connections <span className="font-bold text-[#4c6b3c]">{(profile.connections_count ?? 0).toLocaleString()}</span></a>
          </div>
        )}
        {profile?.role === "Client" && (
          <a href="/profile" className="mt-3 block rounded-full bg-[#3d2f45] px-3 py-2 text-center text-xs font-bold text-white transition hover:bg-[#2e2336]">Manage company page</a>
        )}
        {profile && profile.role !== "Client" && (
          <a href="/profile" className="mt-3 block rounded-full border border-[#3d2f45] px-3 py-2 text-center text-xs font-bold text-[#3d2f45] transition hover:bg-[#efe9dc]">View my profile</a>
        )}
        {!profile && (
          <a href="/auth" className="mt-4 block rounded-full bg-[#3d2f45] px-3 py-2 text-center text-xs font-bold text-white transition hover:bg-[#2e2336]">Sign in to interact</a>
        )}
      </div>
    </div>
  );
}

function AddToFeed({
  suggestions, signedOut, onChange, onError, onNotice,
}: {
  suggestions: Person[];
  signedOut: boolean;
  onChange: (next: Person[]) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [busyId, setBusyId] = useState("");
  const shown = suggestions.slice(0, 5);
  async function act(person: Person) {
    if (busyId) return;
    setBusyId(person.id);
    try {
      if (person.role === "Client") {
        if (person.is_following) {
          await apiFetch(`/api/follows?user=${person.id}`, { method: "DELETE" });
          onChange(suggestions.map((row) => row.id === person.id ? { ...row, is_following: false } : row));
          onNotice(`Unfollowed ${person.company_name || person.name}.`);
        } else {
          await apiFetch("/api/follows", { method: "POST", body: JSON.stringify({ user_id: person.id }) });
          onChange(suggestions.map((row) => row.id === person.id ? { ...row, is_following: true } : row));
          onNotice(`Following ${person.company_name || person.name}. Their posts will appear in your Network feed.`);
        }
      } else {
        await apiFetch("/api/connections", { method: "POST", body: JSON.stringify({ receiver_id: person.id }) });
        onChange(suggestions.map((row) => row.id === person.id ? { ...row, connection_status: "pending_sent" } : row));
        onNotice(`Connection request sent to ${person.name}.`);
      }
      onError("");
    } catch (err) {
      onError(errorMessage(err, "That could not be done. Please try again."));
    } finally {
      setBusyId("");
    }
  }
  return (
    <div className="rounded-xl border border-[#e3ddd0] bg-white p-5 shadow-sm">
      <h2 className="font-display text-base font-bold text-[#3d2f45]">Add to your feed</h2>
      {signedOut ? (
        <p className="mt-2 text-sm leading-6 text-[#77747b]">Sign in to follow companies and connect with students.</p>
      ) : shown.length === 0 ? (
        <p className="mt-2 text-sm leading-6 text-[#77747b]">No new suggestions right now. <a href="/network" className="font-bold text-[#4c6b3c] underline">Browse the network</a> to find people and companies.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {shown.map((person) => (
            <div key={person.id} className="flex items-start gap-3">
              <a href={`/u/${person.username || person.id}`} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eff0df] font-bold text-[#756548]">
                {person.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sizedImage(person.avatar_url, 88)} alt="" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                ) : (person.company_name || person.name).slice(0, 1)}
              </a>
              <div className="min-w-0 flex-1">
                <a href={`/u/${person.username || person.id}`} className="block truncate text-sm font-bold hover:underline">{person.company_name || person.name}</a>
                <p className="line-clamp-2 text-xs leading-5 text-[#77747b]">
                  {person.headline || (person.role === "Client"
                    ? [person.industry, person.city].filter(Boolean).join(" · ") || "Company"
                    : [person.degree?.replace("Other: ", ""), person.institute?.replace("Other: ", ""), person.city].filter(Boolean).join(" · ") || person.role)}
                </p>
                {person.role === "Client" && typeof person.follower_count === "number" && (
                  <p className="text-[11px] text-[#9b989e]">{person.follower_count.toLocaleString()} follower{person.follower_count === 1 ? "" : "s"}</p>
                )}
                <button
                  type="button"
                  disabled={busyId === person.id || person.connection_status?.startsWith("pending")}
                  onClick={() => void act(person)}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#c9c4b8] px-3 py-1 text-xs font-bold text-[#55525b] transition hover:bg-[#fbf9f4] disabled:opacity-60"
                >
                  {busyId === person.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {person.role === "Client" ? (person.is_following ? "Following" : "Follow") : person.connection_status?.startsWith("pending") ? "Requested" : "Connect"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <a href="/network" className="mt-4 block text-center text-sm font-bold text-[#4c6b3c] hover:underline">View all recommendations</a>
    </div>
  );
}

function EmptyState({
  signedOut,
  mineOnly,
  filtered,
  onCreate,
}: {
  signedOut: boolean;
  mineOnly: boolean;
  filtered: boolean;
  onCreate: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-sm">
      <FileImage className="mx-auto h-10 w-10 text-slate-300" />
      <h2 className="mt-4 font-display text-xl font-bold">Nothing here yet</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">
        {mineOnly
          ? "You have not posted anything yet. Share your first project, gig or request."
          : filtered
            ? "No posts of this type yet. Be the first to share one."
            : "Be the first person to share a project, offer a service, or ask the community a question."}
      </p>
      {!signedOut ? (
        <button onClick={onCreate} className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">
          Create the first post
        </button>
      ) : (
        <a href="/auth" className="mt-5 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">
          Sign in to post
        </a>
      )}
    </div>
  );
}
function FeedSkeleton() {
  return (
    <div className="space-y-5">
      {[1, 2, 3].map((item) => (
        <div key={item} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex gap-3">
            <div className="h-10 w-10 rounded-full bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3 w-32 rounded bg-slate-200" />
              <div className="h-2 w-20 rounded bg-slate-100" />
            </div>
          </div>
          <div className="mt-6 h-4 w-3/4 rounded bg-slate-200" />
          <div className="mt-3 h-3 w-full rounded bg-slate-100" />
          <div className="mt-8 h-24 rounded-xl bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function PostCard({
  post,
  userId,
  viewerRole,
  isAdmin,
  onChange,
  onDelete,
  onError,
  onNotice,
}: {
  post: Post;
  userId: string | null;
  viewerRole: string | null;
  isAdmin: boolean;
  onChange: (post: Post) => void;
  onDelete: (id: string) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const author = post.author;
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);
  const [showLikers, setShowLikers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [commentBusy, setCommentBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const liked = Boolean(userId && post.likes.includes(userId));

  async function toggleLike() {
    if (!userId) {
      onError("Sign in to like posts.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const payload = await apiFetch<{ likes?: unknown[]; liked?: boolean }>(
        `/api/posts/${post.id}/like`,
        { method: "POST" }
      );
      const likes = Array.isArray(payload.likes)
        ? payload.likes.map((like) => String(like))
        : payload.liked
          ? [...post.likes, userId]
          : post.likes.filter((id) => id !== userId);
      onChange({ ...post, likes });
      onError("");
    } catch (err) {
      onError(`Like failed. ${errorMessage(err, "Please try again.")}`);
    } finally {
      setBusy(false);
    }
  }

  async function addComment(event: FormEvent) {
    event.preventDefault();
    if (!userId) {
      onError("Sign in to comment.");
      return;
    }
    if (!comment.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const payload = await apiFetch<{ comment?: unknown }>(`/api/posts/${post.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: comment.trim() }),
      });
      const created = payload.comment ? normalizeComment(payload.comment) : null;
      onChange({
        ...post,
        comments: created && created.id
          ? [...post.comments, created]
          : post.comments,
      });
      setComment("");
      setShowComments(true);
      onError("");
      if (!created) onNotice("Comment posted. It will appear on refresh.");
    } catch (err) {
      onError(`Comment failed. ${errorMessage(err, "Please try again.")}`);
    } finally {
      setCommentBusy(false);
    }
  }

  async function sharePost() {
    const url =
      post.post_type === "gig"
        ? `${window.location.origin}/explore/${post.id}`
        : `${window.location.origin}/feed#post-${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title || "Talaash post", text: post.body.slice(0, 120), url });
        onNotice("Post shared.");
      } else {
        await navigator.clipboard.writeText(url);
        onNotice("Post link copied.");
      }
      onError("");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return; // share sheet cancelled
      try {
        await navigator.clipboard.writeText(url);
        onNotice("Post link copied.");
      } catch {
        onError(`Could not copy the link. Copy it manually: ${url}`);
      }
    }
  }

  async function toggleSave() {
    if (!userId) {
      onError("Sign in to save posts.");
      return;
    }
    if (saveBusy) return;
    setSaveBusy(true);
    try {
      await toggleSavedApi(post.id, post.saved);
      onChange({ ...post, saved: !post.saved });
      onNotice(post.saved ? "Removed from saved posts." : "Post saved.");
      onError("");
    } catch (err) {
      onError(`Save failed. ${errorMessage(err, "Please try again.")}`);
    } finally {
      setSaveBusy(false);
    }
  }

  async function deletePost() {
    if (!userId || !window.confirm("Delete this post? This cannot be undone.")) return;
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: "DELETE" });
      onDelete(post.id);
      onNotice("Post deleted.");
      onError("");
    } catch (err) {
      onError(`Delete failed. ${errorMessage(err, "Please try again.")}`);
    }
  }

  return (
    <motion.article
      data-post-id={post.id}
      id={`post-${post.id}`}
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${typeStyles[post.post_type]}`}
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          {author?.id ? (
            <a href={`/u/${author.id}`} aria-label={`View ${author.name}'s profile`}>
              <Avatar author={author} />
            </a>
          ) : (
            <Avatar author={author} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-bold">{author?.id ? <a href={`/u/${author.id}`} className="hover:underline">{(author.role === "Client" && author.company_name) || author.name}</a> : author?.name || "Talaash member"}</h2>
              {author?.verified && (
                <span title="Blue tick">
                  <Check className="h-4 w-4 rounded-full bg-blue-600 p-0.5 text-white" />
                </span>
              )}
              <span className="rounded bg-primarySoft px-2 py-1 text-[9px] font-bold uppercase text-primary">
                {author?.role === "Client" ? "Company" : author?.role || "Member"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{timeAgo(post.created_at)}</p>
          </div>
          {userId && (userId === author?.id || isAdmin) && (
            <button
              aria-label="Delete post"
              onClick={() => void deletePost()}
              className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {userId && userId !== author?.id && (
            <button aria-label="Report post" title="Report post" onClick={() => { const reason = window.prompt("Why are you reporting this post?"); if (!reason || reason.trim().length < 5) return; void fetch("/api/safety", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "report", target_type: "post", target_id: post.id, reason }) }).then((r) => window.alert(r.ok ? "Report sent. Talaash will review it." : "Report could not be sent.")); }} className="rounded-lg px-2 py-1 text-xs font-bold text-slate-400 hover:bg-amber-50 hover:text-amber-700">Report</button>
          )}
        </div>
        {post.title && <h3 className="mt-5 font-display text-2xl font-bold">{post.title}</h3>}
        <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-700">{post.body}</p>
        {post.post_type !== "post" && (
          <div className="mt-4 flex items-center justify-between rounded-xl bg-white/80 p-3 text-sm">
            <span className="font-bold text-slate-600">{typeLabels[post.post_type]}</span>
            {post.price !== null && <strong className="text-lg text-primary">${post.price}</strong>}
          </div>
        )}
        {post.match_reason && (
          <p className="mt-3 inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            ★ {post.match_reason}
          </p>
        )}
        {post.skills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {post.skills.map((skill) => (
              <span key={skill} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${post.matched_skills.some((item) => item.toLowerCase() === skill.toLowerCase()) ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                {skill}
              </span>
            ))}
          </div>
        )}
        {post.post_type !== "post" && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <ApplyButton
              postId={post.id}
              applied={post.applied}
              applicationCount={post.application_count}
              isOwner={Boolean(userId && userId === author?.id)}
              viewerRole={viewerRole}
              signedOut={!userId}
              onApplied={() => onChange({ ...post, applied: true, application_count: post.application_count + 1 })}
              onError={onError}
              onNotice={onNotice}
            />
            <span className="text-xs font-semibold text-slate-400">
              {post.application_count} application{post.application_count === 1 ? "" : "s"}
            </span>
          </div>
        )}
      </div>
      {post.media.length > 0 && (
        <div className={`grid gap-1 ${post.media.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {post.media.map((media) =>
            media.type === "video" ? (
              <video key={media.url} src={media.url} controls className="max-h-96 w-full bg-slate-900 object-contain" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <a key={media.url} href={media.url} target="_blank" rel="noreferrer" title="View full photo" className="block bg-[#f6f3ec]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(media.url, 1200)} loading="lazy" alt={media.name || "Post media"} className="max-h-[32rem] w-full object-contain" />
              </a>
            )
          )}
        </div>
      )}
      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs font-semibold text-slate-400">
        <span>
          {post.likes.length} likes · {post.comments.length} comments
          {post.likers && post.likers.length > 0 && (
            <>
              {" "}· Liked by{" "}
              <a href={`/u/${post.likers[0].id}`} className="font-bold hover:underline">
                {post.likers[0].name}
              </a>
              {post.likers.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowLikers(!showLikers)}
                  className="font-bold hover:underline"
                >
                  {" "}and {post.likers.length - 1} more
                </button>
              )}
            </>
          )}
        </span>
      </div>
      {showLikers && post.likers && post.likers.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Liked by</p>
          <div className="flex flex-wrap gap-3">
            {post.likers.map((liker) => (
              <a key={liker.id} href={`/u/${liker.id}`} className="flex items-center gap-2 text-sm font-semibold hover:underline">
                <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                  {liker.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(liker.avatar_url, 64)} width={32} height={32} loading="lazy" alt="" className="h-full w-full object-cover" />
                  ) : (
                    liker.name.slice(0, 1)
                  )}
                </span>
                {liker.name}
              </a>
            ))}
          </div>
        </div>
      )}
      <div className="flex border-t border-slate-100 px-3 py-2">
        <button
          onClick={() => void toggleLike()}
          className={`flex-1 rounded-lg py-2 text-sm font-bold transition hover:bg-primarySoft ${
            liked ? "text-rose-600" : "text-slate-500"
          }`}
        >
          {busy ? (
            <LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />
          ) : (
            <Heart className={`mr-2 inline h-4 w-4 ${liked ? "fill-current" : ""}`} />
          )}
          Like
        </button>
        <button
          onClick={() => setShowComments(!showComments)}
          className="flex-1 rounded-lg py-2 text-sm font-bold text-slate-500 transition hover:bg-primarySoft"
        >
          <MessageCircle className="mr-2 inline h-4 w-4" />
          Comment
        </button>
        <button
          onClick={() => void sharePost()}
          className="flex-1 rounded-lg py-2 text-sm font-bold text-slate-500 transition hover:bg-primarySoft"
        >
          <Share2 className="mr-2 inline h-4 w-4" />
          Share
        </button>
        <button
          onClick={() => void toggleSave()}
          className={`flex-1 rounded-lg py-2 text-sm font-bold transition hover:bg-primarySoft ${
            post.saved ? "text-primary" : "text-slate-500"
          }`}
        >
          {saveBusy ? (
            <LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />
          ) : (
            <Bookmark className={`mr-2 inline h-4 w-4 ${post.saved ? "fill-current" : ""}`} />
          )}
          {post.saved ? "Saved" : "Save"}
        </button>
      </div>
      {showComments && (
        <div className="border-t border-slate-100 p-5">
          {post.comments.length === 0 && (
            <p className="mb-3 text-sm text-slate-400">No comments yet. Start the conversation.</p>
          )}
          {post.comments.map((item) => (
            <div key={item.id} className="mb-3 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
              {item.author?.id ? (
                <a href={`/u/${item.author.id}`} aria-label={`View ${item.author.name}'s profile`} className="shrink-0">
                  <Avatar author={item.author} />
                </a>
              ) : (
                <Avatar author={item.author} />
              )}
              <div className="min-w-0">
                {item.author?.id ? <a href={`/u/${item.author.id}`} className="font-bold hover:underline">{item.author.name}</a> : <strong>{item.author?.name || "Member"}</strong>}
                {item.created_at && (
                  <small className="ml-2 text-xs text-slate-400">{timeAgo(item.created_at)}</small>
                )}
                <p className="mt-1 whitespace-pre-wrap text-slate-600">{item.body}</p>
              </div>
            </div>
          ))}
          {userId ? (
            <form onSubmit={addComment} className="flex gap-2">
              <input
                maxLength={1000}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Write a comment..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-primary"
              />
              <button
                disabled={commentBusy || !comment.trim()}
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white disabled:opacity-50"
              >
                {commentBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </form>
          ) : (
            <a href="/auth" className="block rounded-lg bg-slate-100 p-3 text-center text-sm font-bold text-primary">
              Sign in to interact
            </a>
          )}
        </div>
      )}
    </motion.article>
  );
}
function Avatar({ author }: { author: Author | ProfileRow | null | undefined }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-sm font-bold text-emerald-800">
      {author?.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(author.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" className="h-full w-full object-cover" />
      ) : (
        author?.name?.slice(0, 1) || "?"
      )}
    </div>
  );
}

function PostComposer({
  user,
  initialType,
  article = false,
  onClose,
  onCreated,
}: {
  user: ProfileRow;
  initialType: PostType;
  article?: boolean;
  onClose: () => void;
  onCreated: (post: Post) => void;
}) {
  const [postType, setPostType] = useState<PostType>(initialType);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [price, setPrice] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("talaash-composer-draft");
      if (!raw) return;
      const draft = JSON.parse(raw) as { title?: string; body?: string; price?: string; skillsText?: string; postType?: PostType };
      if (draft.title) setTitle(draft.title.slice(0, 120));
      if (draft.body) setBody(draft.body.slice(0, 3000));
      if (draft.price) setPrice(draft.price);
      if (draft.skillsText) setSkillsText(draft.skillsText.slice(0, 640));
      if (draft.postType) setPostType(draft.postType);
    } catch { /* corrupted draft */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      if (title || body || price || skillsText) localStorage.setItem("talaash-composer-draft", JSON.stringify({ title, body, price, skillsText, postType }));
    } catch { /* storage unavailable */ }
  }, [title, body, price, skillsText, postType]);

  async function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 10) { setError("Add at most 10 photos or videos."); return; }
    for (const file of selected) {
      const invalid = await validateUploadFile(file, "media");
      if (invalid) { setError(invalid); return; }
    }
    setError("");
    setFiles(selected);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError("");
    if (!body.trim() || ((postType !== "post" || article) && !title.trim())) {
      setError(article ? "Add an article title and write your article." : "Add the content and a title for this post type.");
      return;
    }
    if ((postType === "gig" || postType === "request") && price && Number(price) < 0) {
      setError("Price cannot be negative.");
      return;
    }
    setSaving(true);
    setProgress(5);
    try {
      const media: MediaItem[] = [];
      for (const [index, file] of files.entries()) {
        const url = await uploadToCloudinary(file);
        media.push({
          url,
          name: file.name,
          type: file.type.startsWith("video/") ? "video" : "image",
        });
        setProgress(Math.round(((index + 1) / files.length) * 75));
      }
      const payload = await apiFetch<{ post?: unknown }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          post_type: postType,
          title: title.trim() || null,
          body: body.trim(),
          price: price ? Number(price) : null,
          skills: postType === "post" ? [] : skillsText.split(",").map((skill) => skill.trim()).filter(Boolean).slice(0, 15),
          media,
        }),
      });
      setProgress(100);
      const created = payload.post ? normalizePost(payload.post) : null;
      if (created && created.id) {
        // Author may be unpopulated in the create response; fill from session profile.
        if (!created.author.id) {
          created.author = {
            id: user.id,
            name: user.name,
            role: user.role,
            company_name: user.company_name,
            avatar_url: user.avatar_url,
            verified: user.verified,
          };
        }
        localStorage.removeItem("talaash-composer-draft");
        onCreated(created);
      } else {
        setError("Your post was published, but the response was incomplete. Reload the feed to see it.");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Your session has expired. Sign in again to publish.");
      } else {
        setError(errorMessage(err, "Your post could not be published. Please try again."));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label="Create post">
      <motion.form
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={submit}
        className="max-h-[92vh] w-full max-w-xl overflow-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-700">Create</p>
            <h2 className="font-display text-2xl font-bold">{article ? "Write an article" : "Share with the community"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>
        <div className="mt-5 flex gap-2 overflow-auto">
          {(["post", "project", "gig", "request"] as PostType[]).map((type) => (
            <button
              type="button"
              key={type}
              onClick={() => setPostType(type)}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold ${
                postType === type ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {typeLabels[type]}
            </button>
          ))}
        </div>
        {(postType !== "post" || article) && (
          <input
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={article ? "Article title" : `${typeLabels[postType]} title`}
            className="mt-5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600"
          />
        )}
        {(postType === "gig" || postType === "request") && (
          <input
            type="number"
            min="0"
            max="10000000"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder={postType === "gig" ? "Starting price (USD)" : "Budget (USD, optional)"}
            className="mt-3 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600"
          />
        )}
        {postType !== "post" && (
          <div className="mt-3">
            <input
              maxLength={640}
              value={skillsText}
              onChange={(event) => setSkillsText(event.target.value)}
              placeholder="Skills needed / offered, comma separated (e.g. React, Python)"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600"
            />
            <p className="mt-1 text-xs text-slate-400">Students with these skills will see this first in their feed, with the match shown.</p>
          </div>
        )}
        <textarea
          required
          maxLength={3000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={
            postType === "request"
              ? "What help do you need?"
              : postType === "gig"
                ? "Describe your service, what is included, and your delivery time..."
                : "What are you building, learning, or offering?"
          }
          className="mt-4 min-h-36 w-full resize-none rounded-xl border border-slate-200 p-4 text-sm leading-6 outline-none focus:border-emerald-600"
        />
        <p className="mt-1 text-right text-xs text-slate-400">{body.length}/3000</p>
        <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
          <Upload className="h-4 w-4" /> Add photos or videos
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(event) => void chooseFiles(event)} className="hidden" />
        </label>
        {files.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {files.map((file) => (
              <span key={`${file.name}-${file.size}`} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {file.type.startsWith("video/") ? (
                  <Video className="mr-1 inline h-3 w-3" />
                ) : (
                  <ImagePlus className="mr-1 inline h-3 w-3" />
                )}
                {file.name}
              </span>
            ))}
          </div>
        )}
        {saving && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs font-bold text-slate-500">
              <span>{files.length ? "Uploading" : "Publishing"}</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <motion.div animate={{ width: `${progress}%` }} className="h-full bg-emerald-600" />
            </div>
          </div>
        )}
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        <button
          disabled={saving}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
        >
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publish
        </button>
      </motion.form>
    </div>
  );
}
