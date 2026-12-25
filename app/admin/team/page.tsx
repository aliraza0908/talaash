import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldAlert, Users } from "lucide-react";
import { auth } from "@/auth";

export const metadata: Metadata = { title: "Team members" };

// The homepage team section is static content managed in code
// (components/TeamSection.tsx) with photos in public/team/. There is
// no team_members table in MongoDB, so this page honestly explains
// that instead of offering CRUD that would save nowhere.
export default async function TeamAdminPage() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;

  if (!session?.user || role?.toLowerCase() !== "admin") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper p-6">
        <div className="max-w-sm text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-sun" />
          <h1 className="mt-5 font-display text-2xl font-bold">
            This page is only available to Talaash admins.
          </h1>
          <Link href="/auth" className="mt-5 inline-block text-sm font-bold text-moss">
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-paper">
      <header className="border-b border-ink/10 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm font-semibold text-ink/55"
          >
            <ArrowLeft className="h-4 w-4" /> Back to admin
          </Link>
          <span className="font-display text-xl font-bold">
            Team admin<span className="text-sun">.</span>
          </span>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-moss">
          Content management
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold">Meet our team</h1>
        <section className="mt-8 rounded-2xl border border-ink/10 bg-white p-6">
          <div className="flex items-start gap-3">
            <Users className="mt-1 h-5 w-5 shrink-0 text-moss" />
            <div>
              <h2 className="font-display text-lg font-bold">
                The team section is managed in code
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink/55">
                Homepage team members are static content in{" "}
                <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs font-semibold text-ink">
                  components/TeamSection.tsx
                </code>
                , with photos in{" "}
                <code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs font-semibold text-ink">
                  public/team/
                </code>
                . There is no database table behind it, so names, roles, and
                photos are changed by editing that component and deploying —
                there is nothing to add or edit from this page.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/#team"
                  className="rounded-full bg-moss px-4 py-2 text-sm font-semibold text-white hover:bg-ink"
                >
                  View the team section
                </Link>
                <Link
                  href="/admin"
                  className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink/70 hover:bg-ink/5"
                >
                  Back to admin dashboard
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
