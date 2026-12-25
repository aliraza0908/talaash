import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f7f2] p-6 text-[#29282d]">
      <div className="max-w-md text-center">
        <p className="text-sm font-bold uppercase tracking-[.2em] text-[#756548]">404</p>
        <h1 className="mt-3 font-display text-4xl font-bold">This page does not exist</h1>
        <p className="mt-3 text-sm leading-6 text-[#77747b]">
          The link may be old or mistyped. Your account and work are safe.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className="rounded-xl bg-[#302b36] px-5 py-3 text-sm font-bold text-white">Go to homepage</Link>
          <Link href="/feed" className="rounded-xl border border-[#deddd8] bg-white px-5 py-3 text-sm font-bold">Open your feed</Link>
          <Link href="/explore" className="rounded-xl border border-[#deddd8] bg-white px-5 py-3 text-sm font-bold">Explore gigs</Link>
        </div>
      </div>
    </main>
  );
}
