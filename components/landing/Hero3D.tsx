"use client";

import dynamic from "next/dynamic";
import { Pause, Play } from "lucide-react";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { StaticScene } from "./HeroScene";

const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false, loading: () => <StaticScene /> });

/* If WebGL is unavailable, fall back to the static ring instead of crashing the page. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <StaticScene /> : this.props.children;
  }
}

export default function Hero3D({
  paused,
  onTogglePaused,
}: {
  paused: boolean;
  onTogglePaused: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [visible, setVisible] = useState(true);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.1 });
    if (container.current) observer.observe(container.current);
    return () => {
      media.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  function move(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setPointer({
      x: ((event.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((event.clientY - rect.top) / rect.height - 0.5) * -2,
    });
  }

  const chip =
    "absolute rounded-xl border border-cream/20 bg-[#241a2e]/70 px-3 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-cream/80 shadow-float backdrop-blur-sm";

  return (
    <div ref={container} onPointerMove={move} className="relative h-[330px] w-full sm:h-[430px] lg:h-[520px]">
      {reducedMotion ? (
        <StaticScene />
      ) : (
        <SceneBoundary>
          <HeroScene paused={paused || !visible} pointer={pointer} />
        </SceneBoundary>
      )}
      <div className={`${chip} left-2 top-1/4 sm:left-4`}>Your skills</div>
      <div className={`${chip} bottom-1/4 right-0 sm:right-4`}>Your people</div>
      <button
        type="button"
        aria-label={paused ? "Play animation" : "Pause animation"}
        aria-pressed={paused}
        onClick={onTogglePaused}
        className="absolute bottom-4 right-1/2 flex h-10 w-10 translate-x-1/2 items-center justify-center rounded-full border border-cream/25 bg-[#241a2e]/80 text-cream shadow-sm backdrop-blur-sm transition hover:scale-105 active:scale-95"
      >
        {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
      </button>
    </div>
  );
}
