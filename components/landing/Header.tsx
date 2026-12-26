"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

const links = [
  { label: "Home", href: "#home" },
  { label: "How it works", href: "#how" },
  { label: "Gigs", href: "/gigs" },
  { label: "Our Team", href: "#team" },
  { label: "About", href: "#about" },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const dark = !scrolled && !open;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${
        dark ? "border-b border-transparent bg-transparent" : "border-b border-plum/10 bg-cream/90 shadow-[0_10px_40px_rgba(36,26,46,0.08)] backdrop-blur-md"
      }`}
    >
      <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-10">
        <Link href="/" className={`font-display text-[27px] font-bold tracking-[-.04em] transition-colors ${dark ? "text-cream" : "text-plum"}`}>
          talaash<span className="text-sageLight">.</span>
        </Link>
        <nav className={`hidden items-center gap-8 text-sm font-medium lg:flex ${dark ? "text-cream/70" : "text-plum/65"}`}>
          {links.map((link) => (
            <a key={link.label} href={link.href} className={`group relative py-1 transition ${dark ? "hover:text-cream" : "hover:text-plum"}`}>
              {link.label}
              <span aria-hidden="true" className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-sageLight transition-transform duration-300 group-hover:scale-x-100" />
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/auth"
            className={`group relative overflow-hidden rounded-full border px-5 py-2.5 text-sm font-semibold transition active:scale-95 ${
              dark ? "border-cream/30 text-cream" : "border-plum/20 text-plum"
            }`}
          >
            <span aria-hidden="true" className={`absolute inset-0 translate-y-full rounded-full transition-transform duration-300 group-hover:translate-y-0 ${dark ? "bg-cream/15" : "bg-white"}`} />
            <span className="relative">
              Sign in <span aria-hidden="true" className="inline-block transition-transform duration-300 group-hover:translate-x-0.5">→</span>
            </span>
          </Link>
          <Link
            href="/auth"
            className={`group relative overflow-hidden rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm transition active:scale-95 ${
              dark ? "bg-cream text-plum" : "bg-plum text-cream"
            }`}
          >
            <span aria-hidden="true" className="absolute inset-0 translate-y-full rounded-full bg-sageLight transition-transform duration-300 group-hover:translate-y-0" />
            <span className="relative transition-colors duration-300 group-hover:text-plum">Join free</span>
          </Link>
        </div>
        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen(!open)}
          className={`flex h-10 w-10 items-center justify-center rounded-full border transition lg:hidden ${
            dark ? "border-cream/30 text-cream" : "border-plum/15 text-plum"
          }`}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-plum/10 bg-cream lg:hidden"
          >
            <div className="space-y-1 px-5 py-4 sm:px-8">
              {links.map((link) => (
                <a key={link.label} href={link.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 text-base font-semibold text-plum/75 hover:bg-white">
                  {link.label}
                </a>
              ))}
              <Link href="/auth" onClick={() => setOpen(false)} className="mt-3 block rounded-xl bg-plum px-4 py-3 text-center font-semibold text-white">
                Join free
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
