"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import { ArrowLeft, LoaderCircle, MessageCircle, Send, UserRound } from "lucide-react";
import { ApiError, apiFetch, normalizePerson, timeAgo, type Person } from "@/lib/gigs";
import { fetchOwnProfile, normalizeProfile } from "@/lib/profile";
import AppShell from "@/components/AppShell";

type Conversation = {
  id: string;
  other: Person;
  last_message: string;
  unread: number;
  updated_at: string;
};
type Message = { id: string; sender_id: string; body: string; created_at: string };

function normalizeConversation(raw: unknown): Conversation | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = String(r.id ?? r._id ?? "");
  if (!id) return null;
  const last = r.last_message ?? r.lastMessage;
  return {
    id,
    other: normalizePerson(r.other ?? r.person ?? r.participant),
    last_message:
      typeof last === "string"
        ? last
        : String((last as Record<string, unknown> | null)?.body ?? ""),
    unread: typeof r.unread === "number" ? r.unread : Number(r.unread || 0),
    updated_at: String(r.updated_at ?? r.updatedAt ?? ""),
  };
}

function normalizeMessage(raw: unknown): Message | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = String(r.id ?? r._id ?? "");
  if (!id) return null;
  const sender = r.sender_id ?? r.senderId;
  return {
    id,
    sender_id:
      typeof sender === "string"
        ? sender
        : String((sender as Record<string, unknown> | null)?.id ??
            (sender as Record<string, unknown> | null)?._id ??
            ""),
    body: String(r.body ?? ""),
    created_at: String(r.created_at ?? r.createdAt ?? ""),
  };
}

export default function MessagesPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [target, setTarget] = useState<Person | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const refreshConversations = useCallback(async (quiet = false) => {
    try {
      const payload = await apiFetch<{ conversations?: unknown[] }>("/api/messages");
      const next = (payload.conversations || [])
        .map(normalizeConversation)
        .filter((item): item is Conversation => Boolean(item))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      setConversations(next);
      if (!quiet) setError("");
      return next;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      else if (!quiet) {
        setError(
          `Conversations could not be loaded. ${err instanceof Error ? err.message : "Please try again."}`
        );
      }
      return [] as Conversation[];
    }
  }, []);

  const loadThread = useCallback(async (conversationId: string, quiet = false) => {
    if (!quiet) setThreadLoading(true);
    try {
      const payload = await apiFetch<{
        conversation?: { id?: string; other?: unknown };
        messages?: unknown[];
      }>(`/api/messages/${conversationId}`);
      if (selectedRef.current !== conversationId) return;
      setMessages(
        (payload.messages || [])
          .map(normalizeMessage)
          .filter((item): item is Message => Boolean(item))
      );
      if (payload.conversation?.other) {
        const other = normalizePerson(payload.conversation.other);
        if (other.id) {
          setConversations((current) =>
            current.map((item) =>
              item.id === conversationId ? { ...item, other, unread: 0 } : item
            )
          );
        }
      }
      if (!quiet) setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      else if (!quiet) {
        setError(
          `Messages could not be loaded. ${err instanceof Error ? err.message : "Please try again."}`
        );
      }
    } finally {
      if (!quiet) setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const toId = params.get("to") || params.get("user");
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
      const list = await refreshConversations();
      if (cancelled) return;
      if (toId && toId !== result.profile.id) {
        const existing = list.find((item) => item.other.id === toId);
        if (existing) {
          setSelectedId(existing.id);
          setTarget(existing.other);
        } else {
          // New conversation composer. Resolve the person's name if possible;
          // sending works with just the id even if this lookup fails.
          setTarget({ id: toId, name: "Talaash member", role: "Member", avatar_url: null });
          try {
            const payload = await apiFetch<{ profile?: unknown }>(
              `/api/profile?user=${encodeURIComponent(toId)}`
            );
            const person = normalizeProfile(payload.profile);
            if (person && !cancelled) {
              setTarget({
                id: person.id || toId,
                name: person.name,
                role: person.role,
                avatar_url: person.avatar_url,
                verified: person.verified,
              });
            }
          } catch {
            // Name lookup is best-effort; the composer below still works.
          }
        }
      } else if (list[0]) {
        setSelectedId(list[0].id);
      }
      if (!cancelled) setLoading(false);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [refreshConversations]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    void loadThread(selectedId);
  }, [selectedId, loadThread]);

  // Poll conversation list + open thread every 5 seconds.
  useEffect(() => {
    if (!userId) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refreshConversations(true);
      if (selectedRef.current) void loadThread(selectedRef.current, true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [userId, refreshConversations, loadThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, selectedId]);

  async function sendMessage(event?: FormEvent | KeyboardEvent) {
    event?.preventDefault();
    if (!userId || !draft.trim() || sending) return;
    if (!selectedId && !target) {
      setError("Choose a person before sending a message.");
      return;
    }
    setSending(true);
    const body = draft.trim();
    try {
      const payload = await apiFetch<{
        message?: unknown;
        conversation?: { id?: string; _id?: string };
        conversation_id?: string;
      }>("/api/messages", {
        method: "POST",
        body: JSON.stringify(
          selectedId ? { conversation_id: selectedId, body } : { receiver_id: target?.id, body }
        ),
      });
      setDraft("");
      setError("");
      const created = payload.message ? normalizeMessage(payload.message) : null;
      const newConversationId =
        payload.conversation_id || payload.conversation?.id || payload.conversation?._id || null;
      const list = await refreshConversations(true);
      if (!selectedId) {
        const match =
          list.find((item) => item.id === newConversationId) ||
          list.find((item) => item.other.id === target?.id);
        if (match) {
          setSelectedId(match.id);
          setTarget(match.other);
        } else if (created) {
          setMessages((current) => [...current, created]);
        }
      } else if (created) {
        setMessages((current) =>
          current.some((item) => item.id === created.id) ? current : [...current, created]
        );
        void loadThread(selectedId, true);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(
        `Message could not be sent. ${err instanceof Error ? err.message : "Please try again."}`
      );
    } finally {
      setSending(false);
    }
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(event);
    }
  }

  const selectedConversation = conversations.find((item) => item.id === selectedId);
  const selected = selectedConversation?.other || target;
  const showThread = Boolean(selectedId || target);

  if (!userId && !loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-center font-semibold text-slate-500">
        <p>
          {error || "Sign in to use messages."}{" "}
          <Link href="/auth" className="font-bold text-emerald-700">
            Sign in
          </Link>
        </p>
      </main>
    );
  }

  return (
    <AppShell active="Messages">
      <main className="min-h-screen px-5 py-10 pb-28 text-[#29282d] sm:px-8">
        <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[280px_1fr]">
          <aside
            className={`overflow-hidden rounded-2xl border border-[#deddd8] bg-white shadow-sm ${
              showThread ? "hidden lg:block" : "block"
            }`}
          >
            <div className="border-b border-[#ebe9e2] p-5">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#756548]">
                Good work starts with a conversation
              </p>
              <h1 className="mt-2 text-2xl font-normal">Messages</h1>
            </div>
            {loading ? (
              <LoaderCircle className="m-6 h-5 w-5 animate-spin text-[#756548]" />
            ) : conversations.length === 0 ? (
              <p className="p-6 text-sm text-[#77747b]">
                No conversations yet. Find someone in your{" "}
                <Link href="/network" className="font-bold text-[#756548]">
                  network
                </Link>{" "}
                and say hello.
              </p>
            ) : (
              conversations.map((conversation) => (
                <button
                  key={conversation.id}
                  onClick={() => {
                    setSelectedId(conversation.id);
                    setTarget(conversation.other);
                    setConversations((current) =>
                      current.map((item) =>
                        item.id === conversation.id ? { ...item, unread: 0 } : item
                      )
                    );
                  }}
                  className={`flex w-full items-center gap-3 border-b border-[#ebe9e2] p-4 text-left ${
                    selectedId === conversation.id ? "bg-[#f0f1e8]" : "hover:bg-[#fafaf5]"
                  }`}
                >
                  <Avatar person={conversation.other} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {conversation.other.name || "Member"}
                    </span>
                    {conversation.last_message && (
                      <span className="block truncate text-xs text-[#8b8890]">
                        {conversation.last_message}
                      </span>
                    )}
                  </span>
                  {conversation.unread > 0 && (
                    <span className="rounded-full bg-[#756548] px-2 py-0.5 text-[10px] font-bold text-white">
                      {conversation.unread}
                    </span>
                  )}
                </button>
              ))
            )}
          </aside>
          <section
            className={`flex min-h-[620px] flex-col overflow-hidden rounded-2xl border border-[#deddd8] bg-white shadow-sm ${
              showThread ? "block" : "hidden lg:flex"
            }`}
          >
            <div className="flex items-center gap-3 border-b border-[#ebe9e2] p-5">
              <button
                aria-label="Back to conversations"
                className="lg:hidden"
                onClick={() => {
                  setSelectedId(null);
                  setTarget(null);
                }}
              >
                <ArrowLeft className="h-5 w-5 text-[#756548]" />
              </button>
              <Avatar person={selected} />
              <div>
                <h2 className="font-bold">{selected?.id ? <Link href={`/u/${selected.id}`} className="hover:underline">{selected.name}</Link> : selected?.name || "Select a conversation"}</h2>
                <p className="text-xs text-[#8b8890]">
                  {selected && !selectedId
                    ? "New conversation"
                    : selected?.role
                      ? `${selected.role} · Private conversation`
                      : "Private conversation"}
                </p>
              </div>
            </div>
            {error && (
              <p className="m-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">
                {error}{" "}
                {signedOut && (
                  <Link href="/auth" className="underline">
                    Sign in
                  </Link>
                )}
              </p>
            )}
            <div className="flex-1 space-y-3 overflow-auto p-5">
              {threadLoading ? (
                <p className="flex items-center gap-2 text-sm text-[#77747b]">
                  <LoaderCircle className="h-4 w-4 animate-spin" /> Loading messages...
                </p>
              ) : !showThread ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <MessageCircle className="h-10 w-10 text-[#deddd8]" />
                  <p className="mt-3 text-sm text-[#77747b]">
                    Select a conversation, or start one from your network.
                  </p>
                  <Link
                    href="/network"
                    className="mt-4 rounded-lg bg-[#756548] px-4 py-2 text-sm font-bold text-white"
                  >
                    Open network
                  </Link>
                </div>
              ) : messages.length === 0 ? (
                <p className="text-center text-sm text-[#77747b]">
                  No messages yet. Say hello to {selected?.name || "them"}.
                </p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex ${message.sender_id === userId ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                        message.sender_id === userId
                          ? "rounded-br-sm bg-[#756548] text-white"
                          : "rounded-bl-sm bg-[#f0f0eb] text-[#625f69]"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{message.body}</p>
                      {message.created_at && (
                        <small
                          className={`mt-1 block text-[10px] ${
                            message.sender_id === userId ? "text-white/70" : "text-[#a09da6]"
                          }`}
                        >
                          {timeAgo(message.created_at)}
                        </small>
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>
            {showThread && (
              <form onSubmit={sendMessage} className="flex gap-2 border-t border-[#ebe9e2] p-4">
                <input
                  autoFocus
                  maxLength={2000}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={keyDown}
                  placeholder="Write a message..."
                  className="min-w-0 flex-1 rounded-xl border border-[#e1e0e5] px-4 py-3 text-sm outline-none focus:border-[#756548]"
                />
                <button
                  disabled={sending || !draft.trim()}
                  aria-label="Send message"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#756548] text-white disabled:opacity-50"
                >
                  {sending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </AppShell>
  );
}

function Avatar({ person }: { person: Person | null | undefined }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-sm font-bold text-emerald-800">
      {person?.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(person.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" className="h-full w-full object-cover" />
      ) : (
        person?.name?.slice(0, 1) || <UserRound className="h-4 w-4" />
      )}
    </div>
  );
}
