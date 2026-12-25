"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, BadgeCheck, GraduationCap, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
const Hero3D = dynamic(() => import("./Hero3D"), { ssr: false, loading: () => <div aria-hidden="true" className="min-h-[320px]" /> });
import Ribbon from "./Ribbon";
import { MaskedLine, ParticleField, ScrollBadge, StarSpecks, TypewriterPill } from "./motion";

const trust = [
  { icon: BadgeCheck, label: "Verified identities" },
  { icon: GraduationCap, label: "Built for students" },
  { icon: Sparkles, label: "Skill-matched opportunities" },
];

export default function Hero() {
  const [paused, setPaused] = useState(false);
  const phrases = useMemo(
    () => ["Find a gig…", "Hire a student…", "Build your profile…", "Get discovered…"],
    []
  );

  return (
    <section id="home" className="relative overflow-hidden bg-[#241a2e] text-cream">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -right-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgba(165,139,191,0.42),rgba(61,47,69,0)_68%)]" />
        <div className="absolute -left-48 top-1/3 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(circle,rgba(143,167,122,0.30),rgba(36,26,46,0)_68%)]" />
        <div className="absolute bottom-0 left-1/2 h-72 w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(181,199,163,0.20),rgba(36,26,46,0)_70%)]" />
      </div>
      <StarSpecks count={80} />

      <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-4 px-5 pb-52 pt-28 sm:px-8 sm:pb-60 lg:grid-cols-[.95fr_1.05fr] lg:px-10 lg:pb-64 lg:pt-36">
        <div className="relative z-10">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <TypewriterPill phrases={phrases} paused={paused} />
          </motion.div>

          <h1 className="mt-7 max-w-[640px] font-display text-[3.4rem] font-bold leading-[0.98] tracking-[-0.045em] text-cream sm:text-7xl lg:text-[5.6rem]">
            <MaskedLine delay={0.1}>Scholarships,</MaskedLine>
            <MaskedLine delay={0.2}>internships &amp;</MaskedLine>
            <MaskedLine delay={0.3}>
              <em className="font-serif font-normal italic tracking-[-0.02em] text-lavender">first jobs.</em>
            </MaskedLine>
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.7 }}
            className="mt-7 max-w-lg text-base leading-7 text-cream/65 sm:text-lg"
          >
            For Pakistani students and fresh graduates: verified opportunities in one place, apply with your profile. Companies hire verified student talent here.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.62, duration: 0.7 }}
            className="mt-9 flex flex-wrap gap-3"
          >
            <Link
              href="/auth"
              className="group relative inline-flex items-center overflow-hidden rounded-full bg-cream px-6 py-3.5 text-sm font-bold text-plum shadow-[0_16px_40px_rgba(0,0,0,0.35)] transition active:scale-95"
            >
              <span aria-hidden="true" className="absolute inset-0 translate-y-full rounded-full bg-sageLight transition-transform duration-300 ease-out group-hover:translate-y-0" />
              <span className="relative">Join as Student</span>
              <ArrowUpRight className="relative ml-1.5 h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/auth"
              className="group relative inline-flex items-center overflow-hidden rounded-full border border-cream/30 px-6 py-3.5 text-sm font-bold text-cream transition active:scale-95"
            >
              <span aria-hidden="true" className="absolute inset-0 translate-y-full rounded-full bg-lavenderDeep transition-transform duration-300 ease-out group-hover:translate-y-0" />
              <span className="relative">Join as Company</span>
              <ArrowUpRight className="relative ml-1.5 h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.7 }}
            className="mt-12 flex flex-wrap gap-x-6 gap-y-3 border-t border-cream/15 pt-5"
          >
            {trust.map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-xs font-semibold text-cream/60">
                <Icon className="h-4 w-4 text-sageLight" />
                {label}
              </div>
            ))}
          </motion.div>
        </div>

        <div className="relative">
          <ParticleField paused={paused} className="absolute inset-0 h-full w-full" />
          <Hero3D paused={paused} onTogglePaused={() => setPaused((p) => !p)} />
        </div>
      </div>

      <ScrollBadge paused={paused} className="absolute bottom-52 right-8 z-20 hidden lg:flex" />

      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0">
        <Ribbon paused={paused} height={288} />
      </div>
    </section>
  );
}
