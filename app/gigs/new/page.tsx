"use client";
/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { inputCls, btnCls, ghostCls } from "@/components/marketplace";
import { apiFetch } from "@/lib/gigs";
import { GIG_CATEGORIES, defaultPackages, pkr } from "@/lib/marketplace";
import { uploadToCloudinary } from "@/lib/cloudinary";

const STEPS = ["Overview", "Pricing", "Description & FAQ", "Requirements", "Gallery", "Publish"];
export default function NewGigPage() {
  const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [title, setTitle] = useState("I will "); const [category, setCategory] = useState<string>(GIG_CATEGORIES[4]);
  const [subcategory, setSubcategory] = useState(""); const [tags, setTags] = useState("");
  const [packages, setPackages] = useState<any[]>(defaultPackages(2000));
  const [extras, setExtras] = useState<any[]>([]);
  const [description, setDescription] = useState(""); const [faqs, setFaqs] = useState<any[]>([{ question: "", answer: "" }]);
  const [requirements, setRequirements] = useState<string[]>(["What exactly do you need?"]);
  const [media, setMedia] = useState<any[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  // Draft autosave: the whole wizard survives a refresh or disconnect.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("talaash-gig-draft");
      if (raw) {
        const d = JSON.parse(raw);
        if (typeof d.title === "string" && d.title.trim() && d.title !== "I will ") { setTitle(d.title); setDraftRestored(true); }
        if (typeof d.category === "string" && d.category) setCategory(d.category);
        if (typeof d.subcategory === "string") setSubcategory(d.subcategory);
        if (typeof d.tags === "string") setTags(d.tags);
        if (Array.isArray(d.packages) && d.packages.length) setPackages(d.packages);
        if (Array.isArray(d.extras)) setExtras(d.extras);
        if (typeof d.description === "string") setDescription(d.description);
        if (Array.isArray(d.faqs) && d.faqs.length) setFaqs(d.faqs);
        if (Array.isArray(d.requirements) && d.requirements.length) setRequirements(d.requirements);
        if (Array.isArray(d.media)) setMedia(d.media.filter((m: any) => m && typeof m.url === "string").slice(0, 6));
        if (typeof d.step === "number") setStep(Math.min(Math.max(d.step, 0), 5));
      }
    } catch { /* corrupted draft: start clean */ }
    setDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftReady) return;
    try {
      localStorage.setItem("talaash-gig-draft", JSON.stringify({ step, title, category, subcategory, tags, packages, extras, description, faqs, requirements, media }));
    } catch { /* storage unavailable */ }
  }, [draftReady, step, title, category, subcategory, tags, packages, extras, description, faqs, requirements, media]);
  const discardDraft = () => {
    try { localStorage.removeItem("talaash-gig-draft"); } catch { /* ignore */ }
    setStep(0); setTitle("I will "); setCategory(GIG_CATEGORIES[4]); setSubcategory(""); setTags("");
    setPackages(defaultPackages(2000)); setExtras([]); setDescription("");
    setFaqs([{ question: "", answer: "" }]); setRequirements(["What exactly do you need?"]);
    setMedia([]); setDraftRestored(false); setError("");
  };
  const setPkg = (i: number, key: string, value: any) => setPackages((xs) => xs.map((p, j) => j === i ? { ...p, [key]: value } : p));
  const valid = [
    title.trim().length >= 10 && category,
    packages.every((p) => p.price_pkr >= 100 && p.delivery_days >= 1 && p.revisions >= 0),
    description.trim().length >= 40, true, true, true,
  ][step];
  const publish = async (draft: boolean) => {
    setBusy(true); setError("");
    try {
      const data = await apiFetch<any>("/api/gigs", { method: "POST", body: JSON.stringify({
        title, category, subcategory, description, packages, extras,
        faqs: faqs.filter((f) => f.question && f.answer), requirements: requirements.filter(Boolean),
        search_tags: tags.split(",").map((t) => t.trim()).filter(Boolean), skills: tags.split(",").map((t) => t.trim()).filter(Boolean),
        media, publish: !draft }) });
      try { localStorage.removeItem("talaash-gig-draft"); } catch { /* ignore */ }
      window.location.href = `/gigs/${data.gig.id}`;
    } catch (e: any) { if (e?.status === 401) window.location.href = "/auth"; else setError(e.message); setBusy(false); }
  };
  const upload = async (files: FileList | null) => {
    if (!files) return; setBusy(true); setError("");
    try { for (const f of Array.from(files).slice(0, 6 - media.length)) {
      const url = await uploadToCloudinary(f); setMedia((m) => [...m, { url, type: "image", name: f.name }]); } }
    catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setBusy(false); }
  };
  return (
    <AppShell active="Gigs">
      <main className="mx-auto max-w-3xl px-3 py-6 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-[#3d2f45]">Create a gig</h1>
        <p className="mt-1 text-sm text-slate-600">Your draft is autosaved on this device as you type.{draftRestored ? " We restored your earlier draft." : ""} <button type="button" onClick={discardDraft} className="font-bold text-[#3d2f45] underline">Discard draft</button></p>
        <ol className="mt-5 flex gap-1 overflow-x-auto">{STEPS.map((s, i) => (
          <li key={s}><button onClick={() => i < step && setStep(i)}
            className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-bold sm:text-sm ${i === step ? "bg-[#3d2f45] text-white" : i < step ? "bg-[#dfe8d4] text-[#3d2f45]" : "bg-white text-slate-500 border border-[#e3ddd0]"}`}>{i + 1}. {s}</button></li>))}</ol>
        <section className="mt-5 rounded-3xl border border-[#e3ddd0] bg-white p-5 sm:p-7">
          {step === 0 && <div className="space-y-4">
            <label className="block text-sm font-bold">Gig title<input className={inputCls + " mt-1"} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="I will design a logo for your business" /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-bold">Category<select className={inputCls + " mt-1"} value={category} onChange={(e) => setCategory(e.target.value)}>{GIG_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="block text-sm font-bold">Subcategory<input className={inputCls + " mt-1"} maxLength={60} value={subcategory} onChange={(e) => setSubcategory(e.target.value)} placeholder="e.g. Logo design" /></label>
            </div>
            <label className="block text-sm font-bold">Search tags & skills (comma separated)<input className={inputCls + " mt-1"} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="logo, branding, illustrator" /></label>
          </div>}
          {step === 1 && <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-3">{packages.map((p, i) => (
              <fieldset key={p.name} className="rounded-2xl border border-[#e3ddd0] p-4"><legend className="px-1 font-display font-bold">{p.name}</legend>
                <label className="mt-1 block text-xs font-bold">Package title<input className={inputCls + " mt-1"} value={p.title} maxLength={80} onChange={(e) => setPkg(i, "title", e.target.value)} /></label>
                <label className="mt-2 block text-xs font-bold">Description<textarea className={inputCls + " mt-1"} rows={2} maxLength={500} value={p.description} onChange={(e) => setPkg(i, "description", e.target.value)} /></label>
                <label className="mt-2 block text-xs font-bold">Price (PKR)<input className={inputCls + " mt-1"} inputMode="numeric" value={p.price_pkr} onChange={(e) => setPkg(i, "price_pkr", Number(e.target.value.replace(/\D/g, "")))} /></label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="block text-xs font-bold">Delivery days<input className={inputCls + " mt-1"} inputMode="numeric" value={p.delivery_days} onChange={(e) => setPkg(i, "delivery_days", Number(e.target.value.replace(/\D/g, "")))} /></label>
                  <label className="block text-xs font-bold">Revisions<input className={inputCls + " mt-1"} inputMode="numeric" value={p.revisions} onChange={(e) => setPkg(i, "revisions", Number(e.target.value.replace(/\D/g, "")))} /></label>
                </div>
                <label className="mt-2 block text-xs font-bold">Included (one per line)<textarea className={inputCls + " mt-1"} rows={3} value={p.features.join("\n")} onChange={(e) => setPkg(i, "features", e.target.value.split("\n").filter(Boolean))} /></label>
              </fieldset>))}</div>
            <div><h3 className="font-bold">Extras (optional)</h3>
              {extras.map((e, i) => <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[1fr_140px_120px_auto]">
                <input className={inputCls} placeholder="Extra title" value={e.title} maxLength={100} onChange={(ev) => setExtras(extras.map((x, j) => j === i ? { ...x, title: ev.target.value } : x))} />
                <input className={inputCls} placeholder="Price PKR" inputMode="numeric" value={e.price_pkr || ""} onChange={(ev) => setExtras(extras.map((x, j) => j === i ? { ...x, price_pkr: Number(ev.target.value.replace(/\D/g, "")) } : x))} />
                <input className={inputCls} placeholder="+ days" inputMode="numeric" value={e.extra_days || ""} onChange={(ev) => setExtras(extras.map((x, j) => j === i ? { ...x, extra_days: Number(ev.target.value.replace(/\D/g, "")) } : x))} />
                <button className={ghostCls} onClick={() => setExtras(extras.filter((_, j) => j !== i))}>Remove</button></div>)}
              {extras.length < 6 && <button className={ghostCls + " mt-2"} onClick={() => setExtras([...extras, { title: "", price_pkr: 0, extra_days: 0 }])}>Add extra</button>}
            </div>
          </div>}
          {step === 2 && <div className="space-y-4">
            <label className="block text-sm font-bold">Description<textarea className={inputCls + " mt-1"} rows={8} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What you offer, your process, what the buyer receives…" /></label>
            <h3 className="font-bold">Frequently asked questions</h3>
            {faqs.map((f, i) => <div key={i} className="space-y-2 rounded-2xl bg-[#fbf9f4] p-3">
              <input className={inputCls} placeholder="Question" maxLength={200} value={f.question} onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} />
              <textarea className={inputCls} placeholder="Answer" rows={2} maxLength={1000} value={f.answer} onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, answer: e.target.value } : x))} /></div>)}
            {faqs.length < 8 && <button className={ghostCls} onClick={() => setFaqs([...faqs, { question: "", answer: "" }])}>Add question</button>}
          </div>}
          {step === 3 && <div className="space-y-3">
            <p className="text-sm text-slate-600">Questions the buyer must answer before you start. Clear requirements mean fewer revisions.</p>
            {requirements.map((r, i) => <div key={i} className="flex gap-2">
              <input className={inputCls} maxLength={200} value={r} onChange={(e) => setRequirements(requirements.map((x, j) => j === i ? e.target.value : x))} />
              <button className={ghostCls} onClick={() => setRequirements(requirements.filter((_, j) => j !== i))}>Remove</button></div>)}
            {requirements.length < 8 && <button className={ghostCls} onClick={() => setRequirements([...requirements, ""])}>Add question</button>}
          </div>}
          {step === 4 && <div>
            <p className="text-sm text-slate-600">Add up to 6 images of your real work (JPG, PNG or WebP). The first image is the cover buyers see.</p>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-4 block text-sm" onChange={(e) => upload(e.target.files)} />
            <div className="mt-4 grid grid-cols-3 gap-2">{media.map((m, i) => (
              <div key={m.url} className="relative"><img src={m.url} alt="" className="aspect-[16/10] w-full rounded-xl object-cover" />
                {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white">Cover</span>}
                <button aria-label="Remove image" className="absolute right-2 top-2 rounded-full bg-white px-2 font-bold" onClick={() => setMedia(media.filter((_, j) => j !== i))}>✕</button></div>))}</div>
          </div>}
          {step === 5 && <div className="space-y-3">
            <h2 className="font-display text-xl font-bold">{title}</h2>
            <p className="text-sm text-slate-600">{category}{subcategory ? ` · ${subcategory}` : ""} · From {pkr(Math.min(...packages.map((p) => p.price_pkr || 0)))}</p>
            <div className="grid gap-3 sm:grid-cols-3">{packages.map((p) => (
              <div key={p.name} className="rounded-2xl bg-[#fbf9f4] p-4 text-sm"><b>{p.name}</b><p className="font-bold">{pkr(p.price_pkr)}</p>
                <p className="text-slate-600">{p.delivery_days} days · {p.revisions} revisions</p></div>))}</div>
            <p className="whitespace-pre-wrap text-sm text-slate-700">{description}</p>
            <p className="rounded-xl bg-[#dfe8d4] p-3 text-sm">Your gig goes live immediately. Buyers pay into Talaash escrow; you are paid after they accept delivery.</p>
          </div>}
          {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          <div className="mt-6 flex flex-wrap justify-between gap-2">
            <button className={ghostCls} disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>Back</button>
            {step < 5 ? <button className={btnCls} disabled={!valid || busy} onClick={() => setStep(step + 1)}>Save & continue</button> :
              <span className="flex gap-2"><button className={ghostCls} disabled={busy} onClick={() => publish(true)}>Save draft</button>
              <button className={btnCls} disabled={busy} onClick={() => publish(false)}>{busy ? "Publishing…" : "Publish gig"}</button></span>}
          </div>
        </section>
      </main>
    </AppShell>
  );
}
