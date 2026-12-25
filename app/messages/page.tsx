"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import { ArrowLeft, Download, FileText, LoaderCircle, MessageCircle, Paperclip, Send, UserRound, X } from "lucide-react";
import { downloadPdfAttachment, uploadAttachmentToCloudinary } from "@/lib/cloudinary";
import { validateUploadFile } from "@/lib/client";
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
type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: "image" | "pdf" | null;
  attachment_size?: number | null;
};

function formatBytes(size?: number | null) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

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
    attachment_url: typeof r.attachment_url === "string" ? r.attachment_url : null,
    attachment_name: typeof r.attachment_name === "string" ? r.attachment_name : null,
    attachment_type: r.attachment_type === "pdf" || r.attachment_type === "image" ? r.attachment_type : null,
    attachment_size: typeof r.attachment_size === "number" ? r.attachment_size : null,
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
  const threadRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const nearBottomRef = useRef(true);
  const firstLoadRef = useRef(true);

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
    firstLoadRef.current = true;
    nearBottomRef.current = true;
  }, [selectedId]);

  useEffect(() => {
    const el = threadRef.current;
    if (!el || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (firstLoadRef.current || nearBottomRef.current || last?.sender_id === userId) {
      el.scrollTo({ top: el.scrollHeight, behavior: firstLoadRef.current ? "auto" : "smooth" });
      firstLoadRef.current = false;
    }
  }, [messages, userId]);

  async function sendMessage(event?: FormEvent | KeyboardEvent) {
    event?.preventDefault();
    if (!userId || (!draft.trim() && !pendingFile) || sending) return;
    if (!selectedId && !target) {
      setError("Choose a person before sending a message.");
      return;
    }
    setSending(true);
    const body = draft.trim();
    try {
      let attachment: { url: string; name: string; type: "image" | "pdf"; size: number } | null = null;
      if (pendingFile) {
        const url = await uploadAttachmentToCloudinary(pendingFile);
        attachment = {
          url,
          name: pendingFile.name.slice(0, 160),
          type: pendingFile.type === "application/pdf" ? "pdf" : "image",
          size: pendingFile.size,
        };
      }
      const payload = await apiFetch<{
        message?: unknown;
        conversation?: { id?: string; _id?: string };
        conversation_id?: string;
      }>("/api/messages", {
        method: "POST",
        body: JSON.stringify(
          selectedId
            ? { conversation_id: selectedId, body, attachment }
            : { receiver_id: target?.id, body, attachment }
        ),
      });
      setDraft("");
      setPendingFile(null);
      if (fileRef.current) fileRef.current.value = "";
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
      <main className="flex h-[calc(100dvh-140px)] flex-col px-3 py-3 pb-[76px] text-[#29282d] sm:px-8 sm:py-5 sm:pb-5">
        <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 gap-5 lg:grid-cols-[280px_1fr]">
          <aside
            className={`min-h-0 overflow-y-auto overscroll-contain rounded-2xl border border-[#deddd8] bg-white shadow-sm ${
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
            className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[#deddd8] bg-white shadow-sm ${
              showThread ? "flex" : "hidden lg:flex"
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
            <div
              ref={threadRef}
              onScroll={(event) => {
                const el = event.currentTarget;
                nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
              }}
              className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5"
            >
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
                      {message.attachment_url && message.attachment_type === "image" && (
                        <a href={message.attachment_url} target="_blank" rel="noreferrer" className="mb-2 block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={sizedImage(message.attachment_url, 640)} alt={message.attachment_name || "Photo"} loading="lazy" className="max-h-64 w-full rounded-xl object-contain" />
                        </a>
                      )}
                      {message.attachment_url && message.attachment_type === "pdf" && (
                        <button
                          type="button"
                          onClick={() => {
                            void downloadPdfAttachment(
                              message.attachment_url as string,
                              message.attachment_name || "document.pdf",
                            ).catch((err) =>
                              setError(err instanceof Error ? err.message : "Download failed."),
                            );
                          }}
                          className={`mb-2 flex items-center gap-3 rounded-xl p-3 ${
                            message.sender_id === userId ? "bg-white/15" : "bg-white"
                          }`}
                        >
                          <FileText className="h-8 w-8 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold">{message.attachment_name || "Document.pdf"}</span>
                            <span className="block text-[11px] opacity-80">PDF{message.attachment_size ? ` · ${formatBytes(message.attachment_size)}` : ""} · Tap to download</span>
                          </span>
                          <Download className="h-4 w-4 shrink-0" />
                        </button>
                      )}
                      {message.body && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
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
            </div>
            {showThread && (
              <form onSubmit={sendMessage} className="border-t border-[#ebe9e2] p-3 sm:p-4">
                {pendingFile && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl bg-[#f0f1e8] px-3 py-2 text-sm">
                    <FileText className="h-4 w-4 shrink-0 text-[#756548]" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{pendingFile.name}</span>
                    <span className="text-xs text-[#8b8890]">{formatBytes(pendingFile.size)}</span>
                    <button
                      type="button"
                      aria-label="Remove attachment"
                      onClick={() => { setPendingFile(null); if (fileRef.current) fileRef.current.value = ""; }}
                      className="rounded-full p-1 hover:bg-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <div className="flex gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  aria-label="Attach a PDF or photo"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const invalid = await validateUploadFile(file, "attachment");
                    if (invalid) { setError(invalid); event.target.value = ""; return; }
                    setError("");
                    setPendingFile(file);
                  }}
                />
                <button
                  type="button"
                  aria-label="Attach PDF or photo"
                  onClick={() => fileRef.current?.click()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#e1e0e5] text-[#756548] hover:bg-[#fafaf5]"
                >
                  <Paperclip className="h-5 w-5" />
                </button>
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
                  disabled={sending || (!draft.trim() && !pendingFile)}
                  aria-label="Send message"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#756548] text-white disabled:opacity-50"
                >
                  {sending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
                </div>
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
