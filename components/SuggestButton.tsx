"use client";

import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { fetchWithTimeout } from "@/lib/client";

/** Fills a description/intro field. Gemini when configured on the
 *  server, otherwise an honest template — the note says which. */
export default function SuggestButton({
  payload,
  onSuggest,
  className,
}: {
  payload: Record<string, unknown>;
  onSuggest: (text: string) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function suggest() {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const response = await fetchWithTimeout("/api/ai/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as {
        suggestion?: string;
        source?: string;
        note?: string;
        error?: string;
      } | null;
      if (!response.ok || !data?.suggestion) {
        setNote(data?.error || "Suggestion failed. Please write it yourself.");
        return;
      }
      onSuggest(data.suggestion.slice(0, 500));
      setNote(
        data.source === "gemini"
          ? "AI suggestion added — edit it to make it yours."
          : data.note || "Template suggestion added — edit it to make it yours.",
      );
    } catch {
      setNote("Suggestion failed. Check your connection or write it yourself.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={className}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void suggest()}
        className="inline-flex items-center gap-1.5 rounded-full border border-current px-3 py-1.5 text-xs font-bold opacity-80 transition hover:opacity-100 disabled:opacity-50"
      >
        {busy ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Sparkles className="h-3.5 w-3.5" />
        )}
        {busy ? "Writing..." : "Suggest with AI"}
      </button>
      {note && <small className="mt-1 block text-xs opacity-70">{note}</small>}
    </span>
  );
}
