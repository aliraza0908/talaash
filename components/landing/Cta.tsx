"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Ribbon from "./Ribbon";
import { Reveal, StarSpecks } from "./motion";

export default function Cta() {
  return (
    <section className="relative z-10 bg-cream px-5 pb-24 pt-4 sm:px-8 lg:px-10 lg:pb-32">
      <Reveal>
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] bg-[#241a2e] px-6 pb-56 pt-16 text-center text-cream shadow-[0_40px_90px_rgba(36,26,46,0.35)] sm:px-12 lg:pb-64 lg:pt-24">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -right-32 -top-40 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgba(165,139,191,0.40),rgba(36,26,46,0)_68%)]" />
            <div className="absolute -left-32 top-1/3 h-[22rem] w-[22rem] rounded-full bg-[radial-gradient(circle,rgba(143,167,122,0.30),rgba(36,26,46,0)_68%)]" />
          </div>
          <StarSpecks count={60} />
          <div className="relative z-10">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sageLight">Your room is waiting</p>
            <h2 className="mx-auto mt-5 max-w-2xl font-display text-4xl font-bold leading-[1.02] tracking-[-.04em] sm:text-6xl">
              Start with what you know. <em className="font-serif font-normal italic text-lavender">Grow from there.</em>
            </h2>
            <Link
              href="/auth"
              className="group relative mt-9 inline-flex items-center overflow-hidden rounded-full bg-cream px-6 py-3.5 text-sm font-bold text-plum shadow-[0_16px_40px_rgba(0,0,0,0.35)] transition active:scale-95"
            >
              <span aria-hidden="true" className="absolute inset-0 translate-y-full rounded-full bg-sageLight transition-transform duration-300 ease-out group-hover:translate-y-0" />
              <span className="relative">Join Talash free</span>
              <ArrowUpRight className="relative ml-1.5 h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0">
            <Ribbon height={210} />
          </div>
        </div>
      </Reveal>
    </section>
  );
}
