"use client";

// Shared LinkedIn action-map primitives (25 Dec 2026): bottom sheet / modal,
// hide-on-scroll bars, recent searches, see-more text. Talaash plum/sage.

import { ReactNode, useEffect, useState } from "react";
import { Clock, Search, X } from "lucide-react";

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#29242f]/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl ${wide ? "max-w-2xl" : "max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#3d2f45]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-[#77747b] hover:bg-[#fbf9f4]"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Mobile bars: hide scrolling down, show scrolling up (LinkedIn behaviour). */
export function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > 140 && y - last > 8) setHidden(true);
        else if (last - y > 8 || y < 80) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return hidden;
}

const RECENT_KEY = "talaash-recent-searches";
export function loadRecentSearches(): string[] {
  try { const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(raw) ? raw.filter((x) => typeof x === "string").slice(0, 8) : []; }
  catch { return []; }
}
export function saveRecentSearch(term: string) {
  const clean = term.trim().slice(0, 100);
  if (!clean) return;
  try {
    const next = [clean, ...loadRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}
export function clearRecentSearches() {
  try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
}

export function RecentSearches({ onPick }: { onPick: (term: string) => void }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(loadRecentSearches()); }, []);
  if (!recent.length) return null;
  return (
    <div className="p-2">
      <div className="flex items-center justify-between px-2 py-1">
        <p className="text-xs font-bold uppercase tracking-wide text-[#9b989e]">Recent searches</p>
        <button type="button" onClick={() => { clearRecentSearches(); setRecent([]); }} className="text-xs font-bold text-[#4c6b3c] hover:underline">Clear</button>
      </div>
      {recent.map((term) => (
        <button key={term} type="button" onClick={() => onPick(term)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-semibold text-[#3c3a40] hover:bg-[#fbf9f4]">
          <Clock className="h-4 w-4 text-[#9b989e]" />{term}
        </button>
      ))}
    </div>
  );
}

export function SeeMore({ text, limit = 220, className = "" }: { text: string; limit?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  if (text.length <= limit) return <p className={`whitespace-pre-wrap ${className}`}>{text}</p>;
  return (
    <p className={`whitespace-pre-wrap ${className}`}>
      {open ? text : `${text.slice(0, limit).trimEnd()}… `}
      <button type="button" onClick={() => setOpen(!open)} className="font-bold text-[#4c6b3c] hover:underline">{open ? "see less" : "see more"}</button>
    </p>
  );
}

export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8a91]" />
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={100} aria-label={label} placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-[#e3ddd0] bg-[#fbf9f4] pl-9 pr-3 text-sm outline-none focus:border-[#8fa77a] focus:bg-white" />
    </div>
  );
}

export function presenceLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (Number.isNaN(mins) || mins < 0) return null;
  if (mins < 5) return "Active now";
  if (mins < 60) return `Active ${mins}m ago`;
  if (mins < 60 * 24) return `Active ${Math.floor(mins / 60)}h ago`;
  if (mins < 60 * 24 * 7) return `Active ${Math.floor(mins / (60 * 24))}d ago`;
  return null;
}
export function isActiveNow(iso?: string | null): boolean {
  return Boolean(iso && Date.now() - new Date(iso).getTime() < 5 * 60000);
}
