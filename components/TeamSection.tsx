"use client";

import { ShieldCheck } from "lucide-react";

// Static team content, managed in code. Names, roles, and photos are
// the real members already shown on the landing page; there is no
// database behind this section. To change the team, edit this list
// (photos live in public/team/) and deploy.

type TeamMember = {
  id: string;
  name: string;
  role: string;
  bio: string;
  photo: string;
};

// Display order matches the previous sorted render: CEO first, then
// co-founders.
const teamMembers: TeamMember[] = [
  { id: "ch-aliraza", name: "Ali Raza", role: "CEO", bio: "", photo: "/team/ch-aliraza.png" },
  { id: "maheen-noor", name: "Maheen Noor", role: "Co-Founder", bio: "", photo: "/team/maheen-noor.png" },
  { id: "amta-hafeez", name: "Amta Hafeez", role: "Co-Founder", bio: "", photo: "/team/amta-hafeez.png" },
];

export default function TeamSection() {
  if (!teamMembers.length) return null;

  return <section className="mx-auto max-w-7xl px-6 py-24 lg:px-10">
    <div className="mb-12 max-w-xl">
      <p className="mb-4 text-xs font-bold uppercase tracking-[.2em] text-moss">The people behind Talash</p>
      <h2 className="font-display text-4xl font-bold sm:text-5xl">Small team.<br /><span className="text-moss">Big belief.</span></h2>
    </div>
    <div className="flex flex-col gap-10 pb-4 lg:flex-row lg:flex-nowrap lg:justify-center lg:gap-6">
      {teamMembers.map((member) => {
        return <article key={member.id} className="group w-full flex-none lg:min-w-0 lg:flex-1">
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl">
          <img
            src={member.photo}
            alt={member.name}
            className="h-full w-full object-cover object-center grayscale transition duration-300 group-hover:-translate-y-1 group-hover:grayscale-0 group-hover:shadow-[0_16px_30px_rgba(61,47,69,.14)]"
          />
          <div className="absolute bottom-4 left-4 rounded-full bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-ink shadow-sm">{member.role}</div>
        </div>
        <div className="mt-4 flex items-start gap-2">
          <div className="flex-1">
            <h3 className="font-display text-xl font-bold">{member.name}</h3>
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink/55">{member.bio}</p>
          </div>
          {isLeadership(member.role) && <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-moss" />}
        </div>
      </article>;
      })}
    </div>
  </section>;
}

function isLeadership(role: string) { return role === "CEO" || role === "Founder" || role === "Co-Founder"; }
