"use client";

import { useCallback, useEffect, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import { Cake, BriefcaseBusiness, Check, LoaderCircle, MessageCircle, PartyPopper, Search, UserPlus, X } from "lucide-react";
import { ApiError, apiFetch, normalizePerson, type Person } from "@/lib/gigs";
import { fetchOwnProfile } from "@/lib/profile";
import AppShell from "@/components/AppShell";

type Connection = {
  id: string;
  status: "pending" | "accepted" | "declined";
  direction: "sent" | "received" | "unknown";
  person: Person;
};
type Tab = "connections" | "received" | "sent" | "discover";
type MainTab = "grow" | "catchup";
type CatchFilter = "all" | "job" | "birthday" | "anniversary";

function normalizeConnection(raw: unknown, myId: string): Connection | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = String(r.id ?? r._id ?? "");
  if (!id) return null;
  const statusRaw = String(r.status ?? "pending");
  const status = (["pending", "accepted", "declined"].includes(statusRaw)
    ? statusRaw
    : "pending") as Connection["status"];

  // Contract-tolerant: {other, direction} | {requester, receiver} |
  // raw Mongoose {requesterId: populated, receiverId: populated}.
  const requesterRaw = r.requester ?? r.requesterId;
  const receiverRaw = r.receiver ?? r.receiverId;
  const requesterId =
    typeof requesterRaw === "string"
      ? requesterRaw
      : String((requesterRaw as Record<string, unknown> | null)?.id ??
          (requesterRaw as Record<string, unknown> | null)?._id ??
          r.requester_id ??
          "");
  const receiverId =
    typeof receiverRaw === "string"
      ? receiverRaw
      : String((receiverRaw as Record<string, unknown> | null)?.id ??
          (receiverRaw as Record<string, unknown> | null)?._id ??
          r.receiver_id ??
          "");

  let direction: Connection["direction"] = "unknown";
  const dirRaw = String(r.direction ?? "");
  if (dirRaw === "sent" || dirRaw === "outgoing") direction = "sent";
  else if (dirRaw === "received" || dirRaw === "incoming") direction = "received";
  else if (requesterId && requesterId === myId) direction = "sent";
  else if (receiverId && receiverId === myId) direction = "received";

  const otherRaw =
    r.other ?? r.person ?? (direction === "sent" ? receiverRaw : requesterRaw);
  const person = normalizePerson(otherRaw);
  if (!person.id) {
    person.id = direction === "sent" ? receiverId : requesterId;
  }
  return { id, status, direction, person };
}

export default function NetworkPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [tab, setTab] = useState<Tab>("discover");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [mainTab, setMainTab] = useState<MainTab>("grow");
  const [catchFilter, setCatchFilter] = useState<CatchFilter>("all");
  const [dismissed, setDismissed] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("talaash-pymk-dismissed") || "[]"); } catch { return []; } });
  const [connSearch, setConnSearch] = useState("");
  const [connSort, setConnSort] = useState<"recent" | "name">("recent");

  const load = useCallback(async (myId: string) => {
    const [connectionsResult, discoverResult] = await Promise.allSettled([
      apiFetch<{ connections?: unknown[] }>("/api/connections"),
      apiFetch<{ users?: unknown[]; people?: unknown[] }>("/api/users/discover"),
    ]);
    const errors: string[] = [];
    if (connectionsResult.status === "fulfilled") {
      setConnections(
        (connectionsResult.value.connections || [])
          .map((raw) => normalizeConnection(raw, myId))
          .filter((item): item is Connection => Boolean(item))
      );
    } else {
      errors.push(
        `Connections could not be loaded. ${connectionsResult.reason instanceof Error ? connectionsResult.reason.message : ""}`
      );
    }
    if (discoverResult.status === "fulfilled") {
      const list = discoverResult.value.users || discoverResult.value.people || [];
      setPeople(list.map(normalizePerson).filter((person) => person.id && person.id !== myId));
    } else {
      errors.push(
        `People could not be loaded. ${discoverResult.reason instanceof Error ? discoverResult.reason.message : ""}`
      );
    }
    setError(errors.join(" "));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setQuery(new URLSearchParams(window.location.search).get("q") || "");
    async function init() {
      const result = await fetchOwnProfile();
      if (cancelled) return;
      if (result.signedOut || !result.profile) {
        setSignedOut(result.signedOut);
        if (result.error) setError(result.error);
        setLoading(false);
        return;
      }
      setUserId(result.profile.id);
      await load(result.profile.id);
      if (!cancelled) setLoading(false);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function refresh() {
    if (userId) await load(userId);
  }

  async function connect(person: Person) {
    if (busyId) return;
    setBusyId(person.id);
    try {
      await apiFetch("/api/connections", {
        method: "POST",
        body: JSON.stringify({ receiver_id: person.id }),
      });
      setNotice(`Connection request sent to ${person.name}.`);
      setError("");
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(err instanceof Error ? err.message : "Connection request could not be sent.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleFollow(person: Person) {
    if (busyId) return;
    setBusyId(`follow-${person.id}`);
    try {
      const result = await apiFetch<{ follower_count?: number; is_following?: boolean }>(
        person.is_following ? `/api/follows?user=${person.id}` : "/api/follows",
        person.is_following
          ? { method: "DELETE" }
          : { method: "POST", body: JSON.stringify({ user_id: person.id }) },
      );
      setPeople((current) =>
        current.map((item) =>
          item.id === person.id
            ? { ...item, is_following: Boolean(result.is_following), follower_count: result.follower_count ?? item.follower_count }
            : item,
        ),
      );
      setNotice(result.is_following ? `Following ${person.company_name || person.name}. New posts will notify you.` : `Unfollowed ${person.company_name || person.name}.`);
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(err instanceof Error ? err.message : "Follow could not be updated.");
    } finally {
      setBusyId(null);
    }
  }

  async function updateConnection(id: string, status: "accepted" | "declined") {
    if (busyId) return;
    setBusyId(id);
    try {
      await apiFetch("/api/connections", {
        method: "PATCH",
        body: JSON.stringify({ id, status }),
      });
      setConnections((current) =>
        current.map((connection) =>
          connection.id === id ? { ...connection, status } : connection
        )
      );
      setNotice(status === "accepted" ? "Connection accepted." : "Request declined.");
      setError("");
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(err instanceof Error ? err.message : "That request could not be updated.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeConnection(id: string, label: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      await apiFetch(`/api/connections?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setConnections((current) => current.filter((c) => c.id !== id));
      setNotice(label);
      setError("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That could not be updated.");
    } finally { setBusyId(null); }
  }
  function dismissPerson(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    try { localStorage.setItem("talaash-pymk-dismissed", JSON.stringify(next.slice(-100))); } catch { /* ignore */ }
  }

  const sent = connections.filter((item) => item.direction === "sent" && item.status === "pending");
  const received = connections.filter(
    (item) => item.direction === "received" && item.status === "pending"
  );
  const accepted = connections.filter((item) => item.status === "accepted");
  const connectedIds = new Set(
    connections.filter((item) => item.status !== "declined").map((item) => item.person.id)
  );
  const term = query.trim().toLowerCase();
  const discoverPeople = people.filter(
    (person) =>
      !dismissed.includes(person.id) &&
      (roleFilter === "All" || person.role === roleFilter) &&
      (!term ||
      `${person.name} ${person.role} ${person.company_name || ""} ${person.industry || ""} ${person.institute || ""} ${person.city || ""} ${(person.skills || []).join(" ")}`
        .toLowerCase()
        .includes(term))
  );

  if (!userId && !loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-center font-semibold text-slate-500">
        <p>
          {error || "Sign in to manage your network."}{" "}
          <Link href="/auth" className="font-bold text-emerald-700">
            Sign in
          </Link>
        </p>
      </main>
    );
  }

  const listForTab = tab === "connections" ? accepted : tab === "received" ? received : sent;
  // Catch up: real signals from accepted connections only — role edits,
  // shared birthdays (next 30 days), Talaash join anniversaries.
  const now = new Date();
  type CatchItem = { key: string; kind: Exclude<CatchFilter, "all">; person: Person; text: string; draft: string; when: number };
  const catchItems: CatchItem[] = [];
  for (const conn of accepted) {
    const person = conn.person;
    if (person.role_change_at && Date.now() - new Date(person.role_change_at).getTime() < 60 * 24 * 3600 * 1000) {
      catchItems.push({ key: `job-${person.id}`, kind: "job", person, text: `Started something new: ${person.role_change_label || "updated their role"}`, draft: `Congratulations on the new role, ${person.name.split(" ")[0]}! Wishing you the best.`, when: new Date(person.role_change_at).getTime() });
    }
    if (person.birthday_month && person.birthday_day) {
      const thisYear = new Date(now.getFullYear(), person.birthday_month - 1, person.birthday_day);
      const next = thisYear.getTime() < now.getTime() - 24 * 3600 * 1000 ? new Date(now.getFullYear() + 1, person.birthday_month - 1, person.birthday_day) : thisYear;
      const days = Math.ceil((next.getTime() - now.getTime()) / (24 * 3600 * 1000));
      if (days >= 0 && days <= 30) catchItems.push({ key: `bday-${person.id}`, kind: "birthday", person, text: days === 0 ? "Birthday today" : `Birthday in ${days} day${days === 1 ? "" : "s"} (${next.toLocaleDateString(undefined, { month: "long", day: "numeric" })})`, draft: `Happy birthday, ${person.name.split(" ")[0]}! Have a great year ahead.`, when: -days });
    }
    if (person.joined_at) {
      const joined = new Date(person.joined_at);
      const years = now.getFullYear() - joined.getFullYear();
      const anniv = new Date(now.getFullYear(), joined.getMonth(), joined.getDate());
      const days = Math.ceil((anniv.getTime() - now.getTime()) / (24 * 3600 * 1000));
      if (years >= 1 && days >= -7 && days <= 30) catchItems.push({ key: `anniv-${person.id}`, kind: "anniversary", person, text: `${years} year${years === 1 ? "" : "s"} on Talaash`, draft: `Congratulations on ${years} year${years === 1 ? "" : "s"} on Talaash, ${person.name.split(" ")[0]}!`, when: -Math.abs(days) });
    }
  }
  catchItems.sort((a, b) => b.when - a.when);
  const visibleCatch = catchFilter === "all" ? catchItems : catchItems.filter((item) => item.kind === catchFilter);

  return (
    <AppShell active="My network">
      <main className="mx-auto max-w-5xl px-4 py-5 pb-28 sm:px-8 sm:py-12">
        <div className="mb-6 sm:mb-10">
          <p className="text-xs font-medium uppercase tracking-[.22em] text-[#756548]">
            Your network opens doors
          </p>
          <h1 className="mt-3 max-w-2xl text-3xl font-normal leading-tight tracking-[-.04em] sm:mt-6 sm:text-5xl">
            The right people. New possibilities.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-[#77747b] sm:mt-5 sm:text-lg sm:leading-8">
            Connect with students and companies, one conversation at a time. Follow a company to hear about its new gigs and projects first.
          </p>
          <div className="mt-5 inline-flex sm:mt-8 items-center gap-4 rounded-xl border border-[#deddd8] bg-white px-5 py-4">
            <UserPlus className="h-7 w-7 text-[#756548]" />
            <strong className="text-3xl font-normal">{accepted.length}</strong>
            <span className="text-sm text-[#8e8b91]">connections</span>
            {received.length > 0 && (
              <span className="rounded-full bg-[#756548] px-2 py-0.5 text-[10px] font-bold text-white">
                {received.length} new request{received.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </div>
        <div className="mb-6 flex gap-2" role="tablist" aria-label="Network">
          {([["grow", "Grow"], ["catchup", `Catch up${catchItems.length ? ` (${catchItems.length})` : ""}`]] as [MainTab, string][]).map(([value, label]) => (
            <button key={value} role="tab" aria-selected={mainTab === value} onClick={() => setMainTab(value)} className={`rounded-full px-5 py-2 text-sm font-bold ${mainTab === value ? "bg-[#3d2f45] text-white" : "bg-white text-[#55525b] ring-1 ring-[#deddd8]"}`}>{label}</button>
          ))}
        </div>
        {error && mainTab === "catchup" && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        {mainTab === "catchup" ? (
          <section>
            <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Catch up filters">
              {([["all", "All"], ["job", "Job changes"], ["birthday", "Birthdays"], ["anniversary", "Anniversaries"]] as [CatchFilter, string][]).map(([value, label]) => (
                <button key={value} onClick={() => setCatchFilter(value)} className={`rounded-full px-4 py-2 text-sm font-bold ${catchFilter === value ? "bg-[#756548] text-white" : "bg-white text-[#625f69] ring-1 ring-[#deddd8]"}`}>{label}</button>
              ))}
            </div>
            {loading ? <LoaderCircle className="h-6 w-6 animate-spin text-[#756548]" />
            : visibleCatch.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[#deddd8] bg-white p-10 text-center text-sm leading-6 text-[#77747b]">
                Nothing to catch up on{catchFilter !== "all" ? " in this filter" : ""} yet. Job changes, shared birthdays and Talaash anniversaries from your connections will appear here.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {visibleCatch.map((item) => (
                  <article key={item.key} className="flex items-center gap-3 rounded-2xl border border-[#deddd8] bg-white p-4 shadow-sm">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eef4e8] text-[#4c6b3c]">
                      {item.kind === "birthday" ? <Cake className="h-5 w-5" /> : item.kind === "job" ? <BriefcaseBusiness className="h-5 w-5" /> : <PartyPopper className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/u/${item.person.id}`} className="block truncate font-bold hover:underline">{item.person.company_name || item.person.name}</Link>
                      <p className="text-sm text-[#625f69]">{item.text}</p>
                    </div>
                    <Link href={`/messages?to=${item.person.id}&draft=${encodeURIComponent(item.draft)}`} className="shrink-0 rounded-full bg-[#3d2f45] px-3.5 py-2 text-xs font-bold text-white">Say congrats</Link>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (<>
        <div className="mb-6 flex gap-7 overflow-x-auto border-b border-[#e2e1db] text-sm text-[#77747b]">
          {(
            [
              ["discover", "Discover"],
              ["connections", "My connections"],
              ["received", `Received${received.length ? ` (${received.length})` : ""}`],
              ["sent", "Sent"],
            ] as [Tab, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`border-b-2 px-0 pb-4 ${
                tab === value ? "border-[#756548] text-[#756548]" : "border-transparent"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "discover" && (
          <div className="mb-6 flex flex-wrap gap-3">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={100}
              placeholder="Search by name, skill, institute or city..."
              aria-label="Search people"
              className="min-w-56 flex-1 rounded-xl border border-[#deddd8] bg-white px-4 py-3 text-sm outline-none focus:border-[#756548]"
            />
            <div className="flex gap-2" role="group" aria-label="Filter by role">
              {["All", "Student", "Client"].map((role) => (
                <button
                  key={role}
                  onClick={() => setRoleFilter(role)}
                  className={`rounded-full px-4 py-2 text-sm font-bold ${roleFilter === role ? "bg-[#756548] text-white" : "bg-white text-[#625f69] ring-1 ring-[#deddd8]"}`}
                >
                  {role === "All" ? "Everyone" : role === "Client" ? "Companies" : "Students"}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">
            {error}{" "}
            {signedOut && (
              <Link href="/auth" className="underline">
                Sign in
              </Link>
            )}
          </p>
        )}
        {notice && !error && (
          <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            {notice}
          </p>
        )}
        {tab !== "discover" && (
          <div className="mb-5">
            <h2 className="font-display text-lg font-bold text-[#3d2f45]">{tab === "connections" ? `Manage connections (${accepted.length})` : tab === "received" ? `Invitations received (${received.length})` : `Invitations sent (${sent.length})`}</h2>
            {tab === "connections" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <div className="relative min-w-52 flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8a91]" />
                  <input value={connSearch} onChange={(e) => setConnSearch(e.target.value)} placeholder="Search connections…" aria-label="Search connections" className="h-10 w-full rounded-lg border border-[#deddd8] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#756548]" />
                </div>
                <select value={connSort} onChange={(e) => setConnSort(e.target.value as "recent" | "name")} aria-label="Sort connections" className="h-10 rounded-lg border border-[#deddd8] bg-white px-2 text-sm font-bold text-[#3d2f45] outline-none">
                  <option value="recent">Recently added</option>
                  <option value="name">Name A–Z</option>
                </select>
              </div>
            )}
          </div>
        )}
        {loading ? (
          <LoaderCircle className="h-6 w-6 animate-spin text-[#756548]" />
        ) : tab === "discover" ? (
          discoverPeople.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#deddd8] bg-white p-10 text-center text-sm text-[#77747b]">
              {term
                ? `No people match "${query}".`
                : "No new people to discover yet. Invite your classmates to join Talaash."}
            </p>
          ) : (
            <div>
            <h2 className="mb-3 font-display text-lg font-bold text-[#3d2f45]">People you may know</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {discoverPeople.map((person) => {
                const status = (person.connection_status || "").toLowerCase();
                const known = connections.find((item) => item.person.id === person.id);
                const isAccepted = status.includes("accept") || known?.status === "accepted";
                const isPending =
                  status.includes("pending") ||
                  status.includes("requested") ||
                  status.includes("sent") ||
                  (known?.status === "pending" && known.direction !== "received");
                const isIncoming =
                  status.includes("received") ||
                  status.includes("incoming") ||
                  (known?.status === "pending" && known.direction === "received");
                const connectionId = person.connection_id || known?.id;
                return (
                  <PersonCard key={person.id} person={person}>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                    <button type="button" aria-label={`Dismiss ${person.name}`} title="Dismiss" onClick={() => dismissPerson(person.id)} className="rounded-full p-1 text-[#9b989e] hover:bg-[#fbf9f4] hover:text-[#55525b]"><X className="h-4 w-4" /></button>
                    {person.role === "Client" && (
                      <button
                        disabled={busyId === `follow-${person.id}`}
                        onClick={() => void toggleFollow(person)}
                        className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-60 ${person.is_following ? "bg-[#eff0df] text-[#756548]" : "bg-[#302b36] text-white"}`}
                      >
                        {busyId === `follow-${person.id}` ? "..." : person.is_following ? "Following" : "Follow"}
                      </button>
                    )}
                    {isAccepted ? (
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">
                          Connected
                        </span>
                        <Link
                          href={`/messages?to=${person.id}`}
                          className="flex items-center gap-1 rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white"
                        >
                          <MessageCircle className="h-3 w-3" /> Message
                        </Link>
                      </div>
                    ) : isIncoming && connectionId ? (
                      <div className="flex shrink-0 gap-2">
                        <button
                          disabled={busyId === connectionId}
                          onClick={() => void updateConnection(connectionId, "accepted")}
                          className="rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                        >
                          <Check className="mr-1 inline h-3 w-3" />
                          Accept
                        </button>
                        <button
                          disabled={busyId === connectionId}
                          onClick={() => void updateConnection(connectionId, "declined")}
                          className="rounded-lg bg-[#efeee9] px-3 py-2 text-xs font-bold text-[#625f69] disabled:opacity-60"
                        >
                          <X className="mr-1 inline h-3 w-3" />
                          Decline
                        </button>
                      </div>
                    ) : isPending || connectedIds.has(person.id) ? (
                      <span className="shrink-0 rounded-lg bg-[#efeee9] px-3 py-2 text-xs font-bold text-[#625f69]">
                        Requested
                      </span>
                    ) : (
                      <button
                        disabled={busyId === person.id}
                        onClick={() => void connect(person)}
                        className="shrink-0 rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                      >
                        {busyId === person.id ? "Sending..." : "Connect"}
                      </button>
                    )}
                    </div>
                  </PersonCard>
                );
              })}
            </div>
            </div>
          )
        ) : listForTab.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#deddd8] bg-white p-10 text-center text-sm text-[#77747b]">
            {tab === "connections"
              ? "No connections yet. Use Discover to find people."
              : tab === "received"
                ? "No received requests."
                : "No sent requests."}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {listForTab
              .filter((c) => tab !== "connections" || !connSearch.trim() || `${c.person.name} ${c.person.headline || ""} ${c.person.institute || ""}`.toLowerCase().includes(connSearch.trim().toLowerCase()))
              .sort((a, b) => tab === "connections" && connSort === "name" ? a.person.name.localeCompare(b.person.name) : 0)
              .map((connection) => (
              <PersonCard key={connection.id} person={connection.person}>
                {tab === "received" ? (
                  <div className="flex shrink-0 gap-2">
                    <button
                      disabled={busyId === connection.id}
                      onClick={() => void updateConnection(connection.id, "accepted")}
                      className="rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      <Check className="mr-1 inline h-3 w-3" />
                      Accept
                    </button>
                    <button
                      disabled={busyId === connection.id}
                      onClick={() => void updateConnection(connection.id, "declined")}
                      className="rounded-lg bg-[#efeee9] px-3 py-2 text-xs font-bold text-[#625f69] disabled:opacity-60"
                    >
                      <X className="mr-1 inline h-3 w-3" />
                      Decline
                    </button>
                  </div>
                ) : tab === "connections" ? (
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <Link href={`/messages?to=${connection.person.id}`} className="flex items-center gap-1 rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white">
                      <MessageCircle className="h-3 w-3" /> Message
                    </Link>
                    <button disabled={busyId === connection.id} onClick={() => { if (window.confirm(`Remove ${connection.person.name} from your connections?`)) void removeConnection(connection.id, `${connection.person.name} removed.`); }} className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">Remove</button>
                  </div>
                ) : (
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <span className="rounded-lg bg-[#efeee9] px-3 py-2 text-xs font-bold text-[#625f69]">Pending</span>
                    <button disabled={busyId === connection.id} onClick={() => void removeConnection(connection.id, "Invitation withdrawn.")} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#625f69] ring-1 ring-[#deddd8] hover:bg-[#fbf9f4] disabled:opacity-60">Withdraw</button>
                  </div>
                )}
              </PersonCard>
            ))}
          </div>
        )}
        </>)}
      </main>
    </AppShell>
  );
}

function PersonCard({ person, children }: { person: Person | null | undefined; children: React.ReactNode }) {
  const subtitle = [person?.role === "Client" ? "Company" : person?.role, person?.role === "Client" ? person?.industry : person?.degree?.replace("Other: ", ""), person?.semester ? `${person.semester} semester` : null, person?.institute?.replace("Other: ", ""), person?.city, typeof person?.cgpa === "number" ? `CGPA ${person.cgpa.toFixed(2)}` : null].filter(Boolean).join(" · ");
  return (
    <article className="flex items-center gap-3 rounded-2xl border border-[#deddd8] bg-white p-4 shadow-sm">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#eff0df] font-bold text-[#756548]">
        {person?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(person.avatar_url, 96)} width={48} height={48} loading="lazy" alt="" className="h-full w-full object-cover" />
        ) : (
          person?.name?.slice(0, 1) || <UserPlus className="h-4 w-4" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-bold">
          {person?.id ? (
            <Link href={`/u/${person.id}`} className="hover:underline">
              {(person.role === "Client" && person.company_name) || person.name || "Talaash member"}
            </Link>
          ) : (
            person?.name || "Talaash member"
          )}
          {person?.verified ? " ✓" : ""}
        </h2>
        <p className="truncate text-xs text-[#8b8890]">{subtitle || "Community member"}</p>
        {person?.role === "Client" && (
          <p className="mt-1 text-xs font-semibold text-[#756548]">
            {(person.follower_count || 0).toLocaleString()} follower{(person.follower_count || 0) === 1 ? "" : "s"}
          </p>
        )}
        {person?.skills && person.skills.length > 0 && (
          <p className="mt-1 truncate text-xs text-[#8b8890]">{person.skills.slice(0, 3).join(", ")}</p>
        )}
      </div>
      {children}
    </article>
  );
}
