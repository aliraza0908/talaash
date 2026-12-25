"use client";

import { motion, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

/* Staggered scroll reveal wrapper */
export function Reveal({
  children,
  delay = 0,
  className,
  y = 28,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  y?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-70px" }}
      transition={{ duration: 0.75, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/* One masked headline line: rises from behind an overflow-hidden mask */
export function MaskedLine({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <span className={`block overflow-hidden pb-[0.08em] -mb-[0.08em] ${className ?? ""}`}>
      <motion.span
        className="block will-change-transform"
        initial={reduce ? { opacity: 0 } : { y: "112%", filter: "blur(8px)" }}
        animate={{ y: "0%", filter: "blur(0px)", opacity: 1 }}
        transition={{ duration: 0.95, delay, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/* Typewriter pill that cycles phrases */
export function TypewriterPill({ phrases, paused }: { phrases: string[]; paused?: boolean }) {
  const reduce = useReducedMotion();
  const [text, setText] = useState(phrases[0]);

  useEffect(() => {
    if (reduce || paused) {
      setText(phrases[0]);
      return;
    }
    let phrase = 0;
    let char = phrases[0].length;
    let deleting = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = phrases[phrase];
      if (deleting) {
        char -= 1;
        setText(current.slice(0, char));
        if (char <= 0) {
          deleting = false;
          phrase = (phrase + 1) % phrases.length;
          timer = setTimeout(tick, 350);
          return;
        }
        timer = setTimeout(tick, 34);
      } else {
        char += 1;
        setText(phrases[phrase].slice(0, char));
        if (char >= phrases[phrase].length) {
          deleting = true;
          timer = setTimeout(tick, 2100);
          return;
        }
        timer = setTimeout(tick, 62);
      }
    };
    timer = setTimeout(tick, 2200);
    return () => clearTimeout(timer);
  }, [phrases, paused, reduce]);

  return (
    <span className="inline-flex min-h-[34px] min-w-[230px] items-center gap-2.5 rounded-full border border-cream/20 bg-cream/[0.06] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-cream/85 backdrop-blur-sm">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sageLight" />
      <span aria-live="off">
        {text}
        <span className="typewriter-caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-sageLight" aria-hidden="true" />
      </span>
    </span>
  );
}

/* Subtle particle constellation canvas */
export function ParticleField({ paused, className }: { paused?: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    type P = { x: number; y: number; vx: number; vy: number; r: number; hue: number };
    let points: P[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(64, Math.max(26, Math.floor((w * h) / 16000)));
      points = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.6 + 0.7,
        hue: i % 3,
      }));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const colors = ["181,199,163", "201,189,224", "246,243,238"];
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        for (let j = i + 1; j < points.length; j++) {
          const q = points[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 110 * 110) {
            ctx.strokeStyle = `rgba(201,189,224,${0.16 * (1 - d2 / 12100)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }
      for (const p of points) {
        ctx.fillStyle = `rgba(${colors[p.hue]},0.75)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reduce || paused) {
      draw();
      return () => ro.disconnect();
    }
    const step = () => {
      for (const p of points) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        p.x = Math.min(Math.max(p.x, 0), w);
        p.y = Math.min(Math.max(p.y, 0), h);
      }
      draw();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [paused, reduce]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}

/* Rotating circular scroll badge */
export function ScrollBadge({ paused, className }: { paused?: boolean; className?: string }) {
  return (
    <a
      href="#how"
      aria-label="Scroll to explore"
      className={`group flex h-24 w-24 items-center justify-center rounded-full border border-cream/20 bg-plum/40 text-cream/80 backdrop-blur-sm transition hover:border-sageLight/60 hover:text-cream ${className ?? "relative"}`}
    >
      <svg viewBox="0 0 100 100" className={`absolute inset-0 h-full w-full ${paused ? "" : "scroll-badge-spin"}`} aria-hidden="true">
        <defs>
          <path id="badge-circle" d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0" />
        </defs>
        <text className="fill-current text-[10.5px] font-bold uppercase" style={{ letterSpacing: "0.32em" }}>
          <textPath href="#badge-circle">Scroll to explore · Talaash ·</textPath>
        </text>
      </svg>
      <span className="text-lg transition-transform duration-300 group-hover:translate-y-0.5" aria-hidden="true">↓</span>
    </a>
  );
}

/* Count-up stat, keeps the exact final value text */
export function CountUp({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  const match = value.match(/^([\d,]+)(.*)$/);
  const target = match ? parseInt(match[1].replace(/,/g, ""), 10) : 0;
  const suffix = match ? match[2] : "";
  const [shown, setShown] = useState(reduce ? target : 0);

  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setShown(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 1500;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, target, reduce]);

  return (
    <span ref={ref} className={className}>
      {shown.toLocaleString("en-US")}
      {suffix}
    </span>
  );
}

/* Deterministic star specks for dark sections */
export function StarSpecks({ count = 70, className }: { count?: number; className?: string }) {
  const stars = Array.from({ length: count }, (_, i) => {
    const x = ((i * 137.5) % 100).toFixed(2);
    const y = ((i * 89.3 + 13) % 100).toFixed(2);
    const s = i % 5 === 0 ? 2.2 : i % 3 === 0 ? 1.5 : 1;
    const o = 0.25 + ((i * 7) % 10) / 16;
    return { x, y, s, o };
  });
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${className ?? ""}`}>
      {stars.map((star, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-cream"
          style={{ left: `${star.x}%`, top: `${star.y}%`, width: star.s, height: star.s, opacity: star.o }}
        />
      ))}
    </div>
  );
}
