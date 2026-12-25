"use client";

import { ArrowUpRight, Compass, HandCoins, UserRound } from "lucide-react";
import { Reveal } from "./motion";

const steps = [
  {
    number: "01",
    icon: UserRound,
    title: "Build your profile",
    text: "Show the skills, projects and point of view that make your work yours.",
    header: "from-lavender/60 to-lavender/25",
  },
  {
    number: "02",
    icon: Compass,
    title: "Get discovered",
    text: "Find people looking for exactly your curiosity, craft and perspective.",
    header: "from-sageLight/70 to-sageLight/30",
  },
  {
    number: "03",
    icon: HandCoins,
    title: "Earn your next win",
    text: "Turn your growing confidence into meaningful gigs and paid work.",
    header: "from-[#e9e2f0] to-lavender/35",
  },
];

export default function HowItWorks() {
  return (
    <section id="how" className="relative z-10 -mt-12 rounded-t-[2.5rem] bg-cream shadow-[0_-18px_44px_rgba(36,26,46,0.14)]">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-10 lg:py-28">
        <Reveal>
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">Your next chapter</p>
            <h2 className="mt-4 font-display text-4xl font-bold leading-[1.05] tracking-[-.04em] text-plum sm:text-5xl">
              A little more <em className="font-serif font-normal italic text-lavenderDeep">possible</em>, every day.
            </h2>
          </div>
        </Reveal>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {steps.map(({ number, icon: Icon, title, text, header }, index) => (
            <Reveal key={number} delay={index * 0.12}>
              <article className="group relative h-full overflow-hidden rounded-[1.75rem] bg-white shadow-soft ring-1 ring-plum/[0.06] transition duration-300 hover:-translate-y-1.5 hover:shadow-float">
                <div className={`relative h-28 overflow-hidden bg-gradient-to-br ${header}`}>
                  <span aria-hidden="true" className="absolute -right-1 -top-6 font-serif text-[7rem] italic leading-none text-plum/10">
                    {number}
                  </span>
                  <span className="absolute bottom-4 left-6 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-plum shadow-sm ring-1 ring-plum/[0.06]">
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
                <div className="p-6 sm:p-7">
                  <p className="font-mono text-xs font-bold tracking-[0.25em] text-lavenderDeep">{number}</p>
                  <h3 className="mt-3 font-display text-2xl font-bold text-plum">{title}</h3>
                  <p className="mt-3 max-w-xs text-sm leading-6 text-plum/60">{text}</p>
                  <ArrowUpRight className="mt-7 h-5 w-5 text-plum/35 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-sage" />
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
