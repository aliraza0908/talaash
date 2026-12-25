"use client";

// 6-box one-time-code entry: typing auto-advances, backspace goes back,
// pasting the full code (or a whole sentence containing it) fills all
// boxes, "Paste code" reads the clipboard, and the first box carries
// autoComplete="one-time-code" so phones can autofill from email/SMS.
import { ClipboardPaste } from "lucide-react";
import { useRef, useState } from "react";

export function extractOtp(text: string): string {
  const digits = (text || "").replace(/\D/g, "");
  if (digits.length === 6) return digits;
  const match = (text || "").match(/\b(\d{6})\b/);
  return match ? match[1] : digits.slice(0, 6);
}

export default function OtpInput({
  value, onChange, id, autoFocus = true, onComplete,
}: {
  value: string;
  onChange: (code: string) => void;
  id?: string;
  autoFocus?: boolean;
  onComplete?: (code: string) => void;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [pasteError, setPasteError] = useState("");
  const digits = value.padEnd(6, " ").slice(0, 6).split("");

  function setCode(code: string, focusIndex?: number) {
    const clean = code.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    const next = focusIndex ?? Math.min(clean.length, 5);
    refs.current[next]?.focus();
    refs.current[next]?.select();
    if (clean.length === 6) onComplete?.(clean);
  }

  function handleChange(index: number, raw: string) {
    const incoming = raw.replace(/\D/g, "");
    if (!incoming) {
      const arr = digits.slice(); arr[index] = " ";
      onChange(arr.join("").replace(/ /g, ""));
      return;
    }
    if (incoming.length > 1) { setCode(extractOtp(raw)); return; }
    const arr = digits.slice(); arr[index] = incoming;
    setCode(arr.join("").replace(/ /g, ""), Math.min(index + 1, 5));
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && digits[index] === " " && index > 0) {
      event.preventDefault();
      const arr = digits.slice(); arr[index - 1] = " ";
      onChange(arr.join("").replace(/ /g, ""));
      refs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) refs.current[index + 1]?.focus();
  }

  async function pasteFromClipboard() {
    setPasteError("");
    try {
      const text = await navigator.clipboard.readText();
      const code = extractOtp(text);
      if (code.length === 6) setCode(code, 5);
      else setPasteError("No 6-digit code found in the clipboard. Copy the code from your email first.");
    } catch {
      setPasteError("Clipboard access was blocked. Long-press a box and tap Paste instead.");
      refs.current[0]?.focus();
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2" role="group" aria-label="6-digit verification code">
        {digits.map((digit, index) => (
          <input
            key={index}
            id={index === 0 ? id : undefined}
            ref={(el) => { refs.current[index] = el; }}
            value={digit === " " ? "" : digit}
            onChange={(event) => handleChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={(event) => { event.preventDefault(); setCode(extractOtp(event.clipboardData.getData("text"))); }}
            onFocus={(event) => event.target.select()}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            autoFocus={autoFocus && index === 0}
            aria-label={`Digit ${index + 1} of 6`}
            placeholder="–"
            className="h-14 w-full min-w-0 rounded-xl border border-authInput bg-white text-center text-2xl font-bold text-authPlum outline-none ring-authSage/20 transition placeholder:text-authPlaceholder focus:border-authSage focus:ring-4"
          />
        ))}
      </div>
      <button type="button" onClick={() => void pasteFromClipboard()}
        className="mt-3 inline-flex items-center gap-2 rounded-xl border border-authSage bg-white px-4 py-2.5 text-sm font-bold text-authGreen transition hover:border-authGreen">
        <ClipboardPaste className="h-4 w-4" /> Paste code
      </button>
      <p className="mt-2 text-xs text-authMuted">Copy the code from your email, then tap Paste code — or paste it into any box.</p>
      {pasteError && <p className="mt-2 text-xs font-semibold text-red-600">{pasteError}</p>}
    </div>
  );
}
