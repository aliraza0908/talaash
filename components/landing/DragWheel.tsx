"use client";

import { ArrowLeft, ArrowRight, MoveHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export type WheelCard = {
  number: string;
  title: string;
  text: string;
  icon: React.ReactNode;
  theme: "cream" | "sage" | "lavender" | "plum";
};

const THEMES: Record<WheelCard["theme"], { card: string; numeral: string; title: string; text: string; chip: string }> = {
  cream: {
    card: "bg-white text-plum shadow-[0_24px_50px_rgba(61,47,69,0.14)] ring-1 ring-plum/[0.07]",
    numeral: "text-plum/10",
    title: "text-plum",
    text: "text-plum/60",
    chip: "bg-plum text-cream",
  },
  sage: {
    card: "bg-gradient-to-br from-[#eef2e4] to-sageLight/70 text-plum shadow-[0_24px_50px_rgba(61,47,69,0.14)] ring-1 ring-plum/[0.06]",
    numeral: "text-plum/10",
    title: "text-plum",
    text: "text-plum/70",
    chip: "bg-plum text-cream",
  },
  lavender: {
    card: "bg-gradient-to-br from-[#f1ecf7] to-lavender/70 text-plum shadow-[0_24px_50px_rgba(61,47,69,0.14)] ring-1 ring-plum/[0.06]",
    numeral: "text-plum/10",
    title: "text-plum",
    text: "text-plum/70",
    chip: "bg-plum text-cream",
  },
  plum: {
    card: "bg-gradient-to-br from-[#efe9f4] to-[#ddd0ea] text-plum shadow-[0_24px_50px_rgba(61,47,69,0.16)] ring-1 ring-plum/[0.08]",
    numeral: "text-plum/10",
    title: "text-plum",
    text: "text-plum/65",
    chip: "bg-plum text-cream",
  },
};

function wrapOffset(raw: number, n: number) {
  let o = raw % n;
  if (o > n / 2) o -= n;
  if (o < -n / 2) o += n;
  return o;
}

export default function DragWheel({ cards }: { cards: WheelCard[] }) {
  const n = cards.length;
  const stageRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1100);
  const [pos, setPos] = useState(0); // fractional wheel position, in cards
  const drag = useRef<{ active: boolean; startX: number; startPos: number; lastX: number; lastT: number; velocity: number }>({
    active: false,
    startX: 0,
    startPos: 0,
    lastX: 0,
    lastT: 0,
    velocity: 0,
  });
  const rafRef = useRef(0);
  const posRef = useRef(0);
  posRef.current = pos;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const animateTo = useCallback((target: number, velocity = 0) => {
    cancelAnimationFrame(rafRef.current);
    let current = posRef.current;
    let v = velocity;
    const step = () => {
      const spring = (target - current) * 0.085;
      v = (v + spring) * 0.82;
      current += v;
      if (Math.abs(target - current) < 0.001 && Math.abs(v) < 0.001) {
        setPos(target);
        return;
      }
      setPos(current);
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const go = useCallback(
    (dir: number) => {
      const target = Math.round(posRef.current) + dir;
      animateTo(target);
    },
    [animateTo]
  );

  const pxPerCard = Math.max(150, Math.min(300, width * 0.26));

  const onPointerDown = (e: React.PointerEvent) => {
    cancelAnimationFrame(rafRef.current);
    drag.current = { active: true, startX: e.clientX, startPos: posRef.current, lastX: e.clientX, lastT: performance.now(), velocity: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return;
    const now = performance.now();
    const dt = Math.max(1, now - drag.current.lastT);
    drag.current.velocity = ((drag.current.lastX - e.clientX) / pxPerCard / dt) * 16;
    drag.current.lastX = e.clientX;
    drag.current.lastT = now;
    setPos(drag.current.startPos + (drag.current.startX - e.clientX) / pxPerCard);
  };
  const endDrag = () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    const projected = posRef.current + drag.current.velocity * 6;
    animateTo(Math.round(projected), drag.current.velocity);
  };

  const cardW = width < 640 ? 248 : 308;
  const radius = Math.max(430, width * 0.62);
  const angleStep = (cardW + 42) / radius; // radians between cards along the arc
  const activeIndex = ((Math.round(pos) % n) + n) % n;

  return (
    <div>
      <div
        ref={stageRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Why Talaash — drag to explore"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative h-[440px] cursor-grab touch-pan-y select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-sage/70 active:cursor-grabbing sm:h-[540px]"
        style={{ perspective: "1200px" }}
      >
        {cards.map((card, i) => {
          const offset = wrapOffset(i - pos, n);
          const theta = offset * angleStep;
          const x = Math.sin(theta) * radius;
          const y = (1 - Math.cos(theta)) * radius * 0.5;
          const rotate = ((theta * 180) / Math.PI) * 0.74;
          const abs = Math.abs(offset);
          const scale = Math.max(0.78, 1 - abs * 0.07);
          const opacity = abs > 2.6 ? 0 : Math.max(0.35, 1 - abs * 0.24);
          const theme = THEMES[card.theme];
          return (
            <article
              key={card.number}
              aria-hidden={abs > 0.5}
              className={`absolute left-1/2 top-6 overflow-hidden rounded-[1.75rem] p-7 sm:p-8 ${theme.card}`}
              style={{
                width: cardW,
                height: width < 640 ? 350 : 390,
                transform: `translateX(calc(-50% + ${x}px)) translateY(${y}px) rotate(${rotate}deg) scale(${scale})`,
                opacity,
                zIndex: 20 - Math.round(abs * 4),
                pointerEvents: abs > 0.5 ? "none" : "auto",
                willChange: "transform",
              }}
            >
              <span aria-hidden="true" className={`pointer-events-none absolute -right-2 -top-7 font-serif text-[9rem] italic leading-none ${theme.numeral}`}>
                {card.number}
              </span>
              <span className={`relative inline-flex h-11 w-11 items-center justify-center rounded-full ${theme.chip}`}>{card.icon}</span>
              <p className="relative mt-16 font-mono text-xs font-bold tracking-[0.25em] opacity-60">{card.number}</p>
              <h3 className={`relative mt-3 font-display text-[1.7rem] font-bold leading-tight tracking-[-0.02em] ${theme.title}`}>{card.title}</h3>
              <p className={`relative mt-3 max-w-[15rem] text-sm leading-6 ${theme.text}`}>{card.text}</p>
            </article>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-4 px-1">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-plum/55">
          <MoveHorizontal className="h-4 w-4 text-sage" />
          Drag to explore — a look at how Talaash works
        </p>
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {cards.map((card, i) => (
              <span key={card.number} className={`h-1.5 rounded-full transition-all duration-300 ${i === activeIndex ? "w-6 bg-sage" : "w-1.5 bg-plum/20"}`} />
            ))}
          </div>
          <button
            type="button"
            aria-label="Previous card"
            onClick={() => go(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-plum/20 bg-white/70 text-plum transition hover:border-sage hover:bg-white active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next card"
            onClick={() => go(1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-plum/20 bg-white/70 text-plum transition hover:border-sage hover:bg-white active:scale-95"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
