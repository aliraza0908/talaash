import Link from "next/link";
import { Instagram, Linkedin, Twitter } from "lucide-react";

export default function Footer() {
  return (
    <footer className="relative z-10 border-t border-plum/[0.08] bg-[#f1ede3] px-5 pb-10 pt-14 text-plum sm:px-8 lg:px-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/" className="font-display text-3xl font-bold tracking-[-.04em]">
            talaash<span className="text-sage">.</span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-6 text-plum/60">
            A professional home for Pakistan&apos;s students and fresh graduates.
          </p>
        </div>
        <div className="flex flex-wrap gap-5 text-sm font-semibold text-plum/65">
          <a href="#how" className="transition hover:text-plum">How it works</a>
          <a href="/feed" className="transition hover:text-plum">Gigs</a>
          <a href="#team" className="transition hover:text-plum">Our Team</a>
          <a href="/auth" className="transition hover:text-plum">Join free</a>
        </div>
        <div className="flex gap-3 text-plum/60">
          <a href="#" aria-label="Instagram" className="flex h-10 w-10 items-center justify-center rounded-full border border-plum/15 bg-white/60 transition hover:border-sage/70 hover:text-plum">
            <Instagram className="h-4 w-4" />
          </a>
          <a href="#" aria-label="LinkedIn" className="flex h-10 w-10 items-center justify-center rounded-full border border-plum/15 bg-white/60 transition hover:border-sage/70 hover:text-plum">
            <Linkedin className="h-4 w-4" />
          </a>
          <a href="#" aria-label="Twitter" className="flex h-10 w-10 items-center justify-center rounded-full border border-plum/15 bg-white/60 transition hover:border-sage/70 hover:text-plum">
            <Twitter className="h-4 w-4" />
          </a>
        </div>
      </div>
      <div className="mx-auto mt-10 max-w-7xl border-t border-plum/10 pt-5 text-xs text-plum/45">
        © 2026 Talaash. Made for people building what comes next.
      </div>
    </footer>
  );
}
