"use client";

import {
  BadgeCheck,
  BrainCircuit,
  BriefcaseBusiness,
  CreditCard,
  GraduationCap,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ESCROW_ACCOUNT_TITLE,
  ESCROW_NUMBER_DISPLAY,
} from "@/lib/payment";
import DragWheel, { type WheelCard } from "./DragWheel";
import { CountUp, Reveal } from "./motion";

const wheelCards: WheelCard[] = [
  {
    number: "01",
    title: "Verified badges",
    text: "Let good work and real momentum speak for you.",
    icon: <BadgeCheck className="h-5 w-5" />,
    theme: "cream",
  },
  {
    number: "02",
    title: "Gigs that fit",
    text: "Find paid opportunities built around your actual skills.",
    icon: <BriefcaseBusiness className="h-5 w-5" />,
    theme: "sage",
  },
  {
    number: "03",
    title: "AI description help",
    text: "Draft your intro or company description with AI, then edit it in your own words.",
    icon: <BrainCircuit className="h-5 w-5" />,
    theme: "lavender",
  },
  {
    number: "04",
    title: "JazzCash & Easypaisa escrow",
    text: "Pay into escrow, submit your TID, and an admin verifies it before work starts.",
    icon: <CreditCard className="h-5 w-5" />,
    theme: "plum",
  },
  {
    number: "05",
    title: "Built for students",
    text: "A professional home for Pakistan's students and fresh graduates.",
    icon: <GraduationCap className="h-5 w-5" />,
    theme: "cream",
  },
  {
    number: "06",
    title: "Skill-matched opportunities",
    text: "Scholarships, internships and gigs that match your skills come to you first.",
    icon: <Sparkles className="h-5 w-5" />,
    theme: "sage",
  },
];

type LiveStats = {
  verified_members: number;
  students: number;
  gigs_projects: number;
  skills_listed: number;
};

export default function Features() {
  // Real counters from /api/stats. Until they load — or if the database
  // is unreachable — the stats row stays hidden. No invented numbers.
  const [stats, setStats] = useState<LiveStats | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/stats")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!cancelled && payload && typeof payload.verified_members === "number") {
          setStats(payload as LiveStats);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {/* Why Talaash — draggable arc wheel, light and friendly (mix) */}
      <section id="about" className="relative z-10 overflow-hidden border-t border-plum/[0.07] bg-gradient-to-b from-cream via-[#f3f1e6] to-[#eef2e4] text-plum">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-40 -top-40 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgba(201,189,224,0.45),rgba(246,243,238,0)_68%)]" />
          <div className="absolute -right-40 bottom-0 h-[24rem] w-[24rem] rounded-full bg-[radial-gradient(circle,rgba(181,199,163,0.45),rgba(246,243,238,0)_68%)]" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-20 sm:px-8 lg:px-10 lg:pt-28">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">Made for momentum</p>
                <h2 className="mt-4 font-display text-4xl font-bold leading-[1.05] tracking-[-.04em] sm:text-5xl">
                  Not another job board. <em className="font-serif font-normal italic text-lavenderDeep">A better first step.</em>
                </h2>
              </div>
              <p className="max-w-xs text-sm leading-6 text-plum/60">
                Six reasons students and clients start here. Drag the wheel and take a look around.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.15} className="mt-10">
            <DragWheel cards={wheelCards} />
          </Reveal>
        </div>
      </section>

      {/* Stats + audience on soft cream (mix) */}
      <section className="relative z-10 border-t border-plum/[0.07] bg-cream">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
          {stats && (
            <>
              <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">
                Live on Talaash today
              </p>
              <div className="mt-6 grid gap-8 sm:grid-cols-3">
                <Stat
                  value={String(stats.verified_members)}
                  label={
                    stats.verified_members === 1
                      ? "verified member so far — the room is just opening"
                      : "verified members so far"
                  }
                  delay={0}
                />
                <Stat
                  value={String(stats.gigs_projects)}
                  label="gigs, projects and requests posted"
                  delay={0.1}
                />
                <Stat
                  value={String(stats.skills_listed)}
                  label="different skills listed by members"
                  delay={0.2}
                />
              </div>
              <p className="mt-4 text-sm text-plum/50">
                These numbers come straight from Talaash and update as
                members join, post gigs and add skills. No inflated counts.
              </p>
            </>
          )}

          <Reveal className="mt-14">
            <div className="overflow-hidden rounded-[1.75rem] bg-plum p-7 text-cream shadow-soft sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[.2em] text-sageLight">
                Payments on Talaash
              </p>
              <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
                JazzCash &amp; Easypaisa escrow
              </h2>
              <div className="mt-6 grid gap-5 text-sm leading-6 text-cream/80 sm:grid-cols-3">
                <p>
                  <strong className="block text-cream">1. Pay into escrow</strong>
                  Send the agreed amount by JazzCash or Easypaisa to{" "}
                  {ESCROW_NUMBER_DISPLAY} ({ESCROW_ACCOUNT_TITLE}).
                </p>
                <p>
                  <strong className="block text-cream">2. Submit your TID</strong>
                  On the gig page, enter the amount, your number and the
                  Transaction ID from your receipt.
                </p>
                <p>
                  <strong className="block text-cream">3. Admin verifies</strong>
                  Talaash checks the payment and holds it in escrow. It is
                  released to the seller after delivery, or refunded if the
                  work does not happen.
                </p>
              </div>
              <p className="mt-5 text-sm text-cream/60">
                This is manual escrow with admin verification — the same
                system as the Talaash app. Card checkout is not available yet.
              </p>
            </div>
          </Reveal>

          <div className="mt-14 grid gap-5 sm:grid-cols-2">
            <Reveal>
              <Link
                href="/auth"
                className="group relative block h-full overflow-hidden rounded-[1.75rem] bg-white p-7 shadow-soft ring-1 ring-plum/[0.07] transition duration-300 hover:-translate-y-1 hover:shadow-float sm:p-8"
              >
                <span aria-hidden="true" className="pointer-events-none absolute -right-2 -top-8 font-serif text-[8rem] italic leading-none text-plum/[0.06]">01</span>
                <span className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-sageLight/40"><Users className="h-6 w-6 text-plum/70" /></span>
                <h2 className="relative mt-12 font-display text-2xl font-bold text-plum">For students</h2>
                <p className="relative mt-2 max-w-sm text-sm leading-6 text-plum/65">
                  Put your work in the room before you feel completely ready.
                </p>
                <span className="relative mt-6 inline-block text-sm font-bold text-plum">
                  Build your profile <span aria-hidden="true" className="inline-block transition-transform duration-300 group-hover:translate-x-1.5">→</span>
                </span>
              </Link>
            </Reveal>
            <Reveal delay={0.12}>
              <Link
                href="/auth"
                className="group relative block h-full overflow-hidden rounded-[1.75rem] bg-white p-7 shadow-soft ring-1 ring-plum/[0.07] transition duration-300 hover:-translate-y-1 hover:shadow-float sm:p-8"
              >
                <span aria-hidden="true" className="pointer-events-none absolute -right-2 -top-8 font-serif text-[8rem] italic leading-none text-plum/[0.06]">02</span>
                <span className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-lavender/40"><Sparkles className="h-6 w-6 text-plum/70" /></span>
                <h2 className="relative mt-12 font-display text-2xl font-bold text-plum">For clients</h2>
                <p className="relative mt-2 max-w-sm text-sm leading-6 text-plum/65">
                  Meet the next person who can make your brief clearer, sharper and real.
                </p>
                <span className="relative mt-6 inline-block text-sm font-bold text-plum">
                  Find talent <span aria-hidden="true" className="inline-block transition-transform duration-300 group-hover:translate-x-1.5">→</span>
                </span>
              </Link>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}

function Stat({ value, label, delay }: { value: string; label: string; delay: number }) {
  return (
    <Reveal delay={delay}>
      <div className="border-t-2 border-plum/15 pt-5">
        <strong className="font-display text-4xl font-bold tracking-[-0.03em] text-plum sm:text-5xl">
          <CountUp value={value} />
        </strong>
        <p className="mt-2 text-sm text-plum/55">{label}</p>
      </div>
    </Reveal>
  );
}
