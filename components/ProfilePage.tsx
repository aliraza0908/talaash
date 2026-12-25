"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { fetchWithTimeout, sizedImage, validateUploadFile } from "@/lib/client";
import { BriefcaseBusiness, Camera, FileText, LoaderCircle, MessageCircle, Save, UserPlus } from "lucide-react";
import { uploadStudentCard, uploadToCloudinary } from "@/lib/cloudinary";
import type { ProfileRow } from "@/lib/profile";
import AppShell from "@/components/AppShell";
import { BUSINESS_TYPES, DEGREES, INDUSTRIES, OTHER_PREFIX, SEMESTERS, UNIVERSITIES } from "@/lib/profile-options";
import SuggestButton from "@/components/SuggestButton";

type Item = { id: string; post_type: string; title: string | null; body: string; price: number | null; created_at: string };
const inputClass = "w-full rounded-xl border border-[#deddd8] bg-white px-4 py-3 text-sm text-[#29282d] outline-none transition focus:border-[#756548]";

export default function ProfilePage({ viewedUserId }: { viewedUserId?: string } = {}) {
  const [items, setItems] = useState<Item[]>([]);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [cardFile, setCardFile] = useState<File | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [followState, setFollowState] = useState<{ follower_count: number; is_following: boolean; followers: { id: string; name: string; role: string; avatar_url: string | null; institute: string | null; company_name: string | null; city: string | null }[] } | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isOwn = ownUserId !== null && ownUserId === profileId;

  useEffect(() => {
    async function load() {
      const viewedId = viewedUserId || new URLSearchParams(window.location.search).get("user");
      const meResponse = await fetchWithTimeout("/api/profile");
      if (!meResponse.ok) { setLoading(false); return; }
      const me = (await meResponse.json()).profile as ProfileRow;
      setOwnUserId(me.id);
      const targetId = viewedId || me.id;
      setProfileId(targetId);
      if (targetId === me.id) setProfile(me);
      else {
        const response = await fetchWithTimeout(`/api/profile?user=${targetId}`);
        const payload = await response.json().catch(() => ({}));
        if (response.ok) setProfile(payload.profile as ProfileRow);
        else setError(payload.error || "Profile could not be loaded.");
      }
      if (targetId !== me.id) {
        try {
          const connResponse = await fetchWithTimeout("/api/connections");
          const connPayload = await connResponse.json().catch(() => ({}));
          const rows = Array.isArray(connPayload.connections) ? connPayload.connections : [];
          const mine = rows.find((row: Record<string, any>) => {
            const other = row.other || row.person || {};
            const otherId = String(other.id || other._id || row.other_id || "");
            const reqId = String(row.requester?.id || row.requesterId?._id || row.requesterId || "");
            const recId = String(row.receiver?.id || row.receiverId?._id || row.receiverId || "");
            return otherId === targetId || reqId === targetId || recId === targetId;
          });
          if (mine?.status === "accepted") setConnectionStatus("Connected");
          else if (mine?.status === "pending") setConnectionStatus("Requested");
        } catch { /* connect button still works */ }
      }
      const postsResponse = await fetchWithTimeout(`/api/posts?author=${targetId}`);
      const postsPayload = await postsResponse.json().catch(() => ({}));
      if (postsResponse.ok) setItems((postsPayload.posts || []).map((post: Record<string, unknown>) => ({ id: String(post.id ?? post._id), post_type: String(post.post_type ?? post.postType ?? "post"), title: (post.title as string) || null, body: String(post.body || ""), price: (post.price as number) ?? null, created_at: String(post.created_at ?? post.createdAt ?? "") })));
      else setError(postsPayload.error || "Posts could not be loaded.");
      try {
        const followResponse = await fetchWithTimeout(`/api/follows?user=${targetId}`);
        if (followResponse.ok) setFollowState(await followResponse.json());
      } catch { /* follower count is extra, page still works */ }
      setLoading(false);
    }
    void load();
  }, []);

  useEffect(() => {
    if (!profile || !isOwn) return;
    try {
      const raw = localStorage.getItem("talaash-profile-draft");
      if (!raw) return;
      const draft = JSON.parse(raw) as Record<string, string>;
      for (const [key, value] of Object.entries(draft)) {
        const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${key}"]`);
        if (field && typeof value === "string" && field.value !== value) field.value = value;
      }
      if (Object.keys(draft).length) setNotice("Unsaved changes restored from this device.");
    } catch { /* corrupted draft */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  if (loading) return <State text="Loading your profile..." />;
  if (!ownUserId) return <State text="Sign in to see your profile." />;

  async function connect() {
    if (!ownUserId || !profileId || ownUserId === profileId) return;
    const response = await fetchWithTimeout("/api/connections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ receiver_id: profileId }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.error || "Connection request failed.");
    else setConnectionStatus("Requested");
  }

  async function toggleFollow() {
    if (!profileId || followBusy) return;
    setFollowBusy(true); setError("");
    const following = Boolean(followState?.is_following);
    const response = await fetchWithTimeout(
      following ? `/api/follows?user=${profileId}` : "/api/follows",
      following
        ? { method: "DELETE" }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: profileId }) },
    );
    const payload = await response.json().catch(() => ({}));
    setFollowBusy(false);
    if (!response.ok) setError(payload.error || "Follow could not be updated.");
    else {
      setFollowState(payload);
      setNotice(payload.is_following ? "Following. New posts from this client will notify you." : "Unfollowed.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ownUserId || !profile) return;
    const data = new FormData(event.currentTarget);
    const instituteChoice = String(data.get("institute") || "").trim();
    const degreeChoice = String(data.get("degree") || "").trim();
    const patch = {
      name: String(data.get("name") || "").trim(),
      institute: (instituteChoice === "__other" ? OTHER_PREFIX + String(data.get("institute_other") || "").trim() : instituteChoice) || null,
      degree: (degreeChoice === "__other" ? OTHER_PREFIX + String(data.get("degree_other") || "").trim() : degreeChoice) || null,
      semester: String(data.get("semester") || "").trim() || null,
      city: String(data.get("city") || "").trim() || null,
      skills: String(data.get("skills") || "").split(",").map((skill) => skill.trim()).filter(Boolean),
      bio: String(data.get("bio") || "").trim() || null,
      work_wanted: String(data.get("work_wanted") || "").trim() || null,
      roll_number: String(data.get("roll_number") || "").trim() || undefined,
      company_name: String(data.get("company_name") || "").trim() || null,
      company_type: String(data.get("company_type") || "").trim() || null,
      industry: String(data.get("industry") || "").trim() || null,
      description: String(data.get("description") || "").trim() || null,
    };
    if (!patch.name) { setError("Your name cannot be empty."); return; }
    setSaving(true); setError(""); setNotice("");
    const response = await fetchWithTimeout("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const payload = await response.json().catch(() => ({}));
    setSaving(false);
    if (!response.ok) setError(`Profile could not be saved: ${payload.error || "unknown error"}`);
    else { localStorage.removeItem("talaash-profile-draft"); setProfile(payload.profile as ProfileRow); setNotice("Profile saved."); }
  }

  async function uploadAvatar(file: File) {
    if (!ownUserId) return;
    const invalid = await validateUploadFile(file, "image");
    if (invalid) { setError(invalid); return; }
    setUploading(true); setError(""); setNotice("");
    try {
      const photo = await uploadToCloudinary(file);
      const response = await fetchWithTimeout("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatar_url: photo }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) setError(`Picture uploaded but could not be saved to your profile: ${payload.error || "unknown error"}`);
      else { setProfile(payload.profile as ProfileRow); setNotice("Profile picture updated."); }
    } catch (uploadError) {
      setError(`Profile picture upload failed: ${uploadError instanceof Error ? uploadError.message : "unknown error"}`);
    } finally { setUploading(false); }
  }

  async function submitCard() {
    if (!profile || !cardFile) { setError("Student card ki tasveer lagayein."); return; }
    const roll = String(profile.roll_number || "").trim();
    if (!roll) { setError("Pehle roll number profile mein likh kar save karein."); return; }
    setCardBusy(true); setError(""); setNotice("");
    try {
      const url = await uploadStudentCard(cardFile);
      const response = await fetchWithTimeout("/api/student-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_card_url: url, roll_number: roll, institute: profile.institute || undefined }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) setError(payload.error || "Student card submit nahi ho saka.");
      else { setProfile({ ...profile, student_verification_method: "card", student_verification_status: "pending", student_card_submitted: true, student_card_rejection_reason: null }); setCardFile(null); setNotice("Student card submit ho gaya hai. Verification ke baad account active ho jayega."); }
    } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "Student card upload nahi ho saka."); }
    finally { setCardBusy(false); }
  }
  async function deleteCard() {
    if (!profile || !window.confirm("Student card ki tasveer delete kar dein?")) return;
    setCardBusy(true); setError(""); setNotice("");
    const response = await fetchWithTimeout("/api/student-verification", { method: "DELETE" });
    const payload = await response.json().catch(() => ({}));
    setCardBusy(false);
    if (!response.ok) setError(payload.error || "Card delete nahi ho saka.");
    else { setProfile({ ...profile, student_card_submitted: false, student_verification_status: payload.student_verification_status || profile.student_verification_status }); setNotice(payload.message || "Card delete ho gaya hai."); }
  }

  return <AppShell active="Profile"><main className="min-h-screen px-5 py-10 pb-28 text-[#29282d] sm:px-8"><div className="mx-auto max-w-3xl">
    <section className="rounded-2xl bg-[#302b36] p-7 text-white shadow-sm"><div className="flex items-start justify-between gap-4"><div className="flex items-center gap-5">
      <div className="relative shrink-0">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-[#4b4054] text-3xl font-bold text-[#d6cba3]">{profile?.avatar_url ? <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(profile.avatar_url, 192)} width={96} height={96} loading="lazy" alt="Profile picture" className="h-full w-full object-cover" /> : profile?.name?.slice(0, 1) || "?"}</div>
        {isOwn && <button type="button" aria-label="Change profile picture" disabled={uploading} onClick={() => fileRef.current?.click()} className="absolute -bottom-2 -right-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#d6cba3] text-[#302b36] shadow transition hover:scale-105 disabled:opacity-60">{uploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}</button>}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); event.target.value = ""; }} />
      </div>
      <div><h1 className="text-4xl font-normal">{(profile?.role === "Client" && profile?.company_name) || profile?.name || "Your profile"}</h1>{profile?.role === "Client" && profile?.company_name && <p className="mt-1 text-sm font-semibold text-[#d6cba3]">{profile.name}</p>}<p className="mt-2 text-sm text-[#c5bfca]">{profile?.role || "Member"}{profile?.role === "Client" ? `${profile.company_name ? ` · ${profile.company_name}` : ""}${profile.company_type ? ` · ${profile.company_type}` : ""}${profile.industry ? ` · ${profile.industry}` : ""}` : `${profile?.degree ? ` · ${profile.degree.replace("Other: ", "")}` : ""}${profile?.semester ? ` · ${profile.semester} semester` : ""}${profile?.institute ? ` · ${profile.institute.replace("Other: ", "")}` : ""}`}{profile?.city ? ` · ${profile.city}` : ""}</p>{profile?.verification_badge && <p className="mt-2 inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ {profile.verification_badge}</p>}{profile?.role === "Client" && followState && <p className="mt-2 text-sm font-bold text-white">{followState.follower_count.toLocaleString()} follower{followState.follower_count === 1 ? "" : "s"}</p>}{profile?.work_wanted && <p className="mt-2 max-w-md text-sm leading-6 text-[#e6e0ea]">Looking for: {profile.work_wanted}</p>}{(profile?.description || profile?.bio) && <p className="mt-3 max-w-md text-sm leading-6 text-[#e6e0ea]">{profile.description || profile.bio}</p>}{profile?.skills && profile.skills.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{profile.skills.map((skill) => <span key={skill} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">{skill}</span>)}</div>}</div>
    </div>{!isOwn && profileId && <div className="flex shrink-0 flex-wrap gap-2">{profile?.role === "Client" && <button onClick={() => void toggleFollow()} disabled={followBusy} className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-60 ${followState?.is_following ? "bg-white/20 text-white" : "bg-white text-[#302b36]"}`}>{followBusy ? "..." : followState?.is_following ? "Following" : "Follow"}</button>}<button onClick={() => void connect()} disabled={connectionStatus !== null} className="rounded-lg bg-[#d6cba3] px-3 py-2 text-xs font-bold text-[#302b36] disabled:opacity-60"><UserPlus className="mr-1 inline h-3.5 w-3.5" />{connectionStatus || "Connect"}</button><a href={`/messages?to=${profileId}`} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white"><MessageCircle className="mr-1 inline h-3.5 w-3.5" />Message</a></div>}</div></section>

    {error && <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
    {notice && <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</p>}

    {isOwn && profile && profile.role === "Student" && !profile.verification_badge && <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm"><h2 className="font-display text-xl font-bold text-amber-950">Student verification</h2>{profile.student_verification_status === "pending" ? <p className="mt-2 text-sm font-semibold text-amber-900">Verification pending hai. Verification ke baad account active ho jayega.</p> : profile.student_verification_status === "rejected" ? <p className="mt-2 text-sm font-semibold text-red-700">{profile.student_card_rejection_reason || "Student card approve nahi hua. Dobara saaf tasveer lagayein."}</p> : <p className="mt-2 text-sm text-amber-900">Student card ki tasveer lagayein, verification ke baad account active ho jayega.</p>}<div className="mt-4 flex flex-wrap items-center gap-3"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCardFile(event.target.files?.[0] || null)} className="text-sm" /><button type="button" disabled={cardBusy || !cardFile} onClick={() => void submitCard()} className="rounded-xl bg-[#756548] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{cardBusy ? "Submit ho raha hai..." : "Student card submit karein"}</button>{profile.student_card_submitted && <button type="button" disabled={cardBusy} onClick={() => void deleteCard()} className="rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50">Card delete karein</button>}</div>{!profile.roll_number && <p className="mt-3 text-xs font-semibold text-amber-900">Pehle neeche profile mein roll number likh kar save karein, phir card submit karein.</p>}</section>}
    {isOwn && profile && profile.role === "Student" && profile.verification_badge && profile.student_card_submitted && <section className="mt-6 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm"><p className="text-sm font-semibold">Student card ki tasveer account par lagi hui hai.</p><button type="button" disabled={cardBusy} onClick={() => void deleteCard()} className="mt-3 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50">Card delete karein</button></section>}
    {isOwn && profile && (() => { const checks = [profile.avatar_url, profile.bio || profile.description, profile.city, profile.skills?.length, profile.role === "Client" ? profile.company_name : profile.institute, profile.role === "Client" ? profile.company_type : profile.degree]; const done = checks.filter(Boolean).length; const pct = Math.round((done / checks.length) * 100); return <section className="mt-6 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><strong>Profile completeness</strong><span className="text-sm font-bold text-[#756548]">{pct}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#efeee9]"><div className="h-full rounded-full bg-[#756548]" style={{ width: `${pct}%` }} /></div><p className="mt-2 text-xs text-[#77747b]">{pct === 100 ? "Your profile is complete." : "Add your photo, intro, city, skills and institute/company details so people can trust and find you."}</p></section>; })()}
    {isOwn && profile && <form onSubmit={saveProfile} onChange={(event) => { try { const data = new FormData(event.currentTarget); localStorage.setItem("talaash-profile-draft", JSON.stringify(Object.fromEntries(data.entries()))); } catch { /* ignore */ } }} className="mt-6 rounded-2xl border border-[#deddd8] bg-white p-6 shadow-sm">
      <h2 className="font-display text-xl font-bold">Edit your profile</h2>
      <p className="mt-1 text-sm text-[#77747b]">This is what people see when they find you on Talaash.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Full name<input name="name" required autoComplete="name" maxLength={60} defaultValue={profile.name} className={`${inputClass} mt-1`} /></label>
        {profile.role === "Client" ? <><label className="block text-sm font-semibold">Company / startup name<input name="company_name" required minLength={2} maxLength={80} autoComplete="organization" defaultValue={profile.company_name || ""} placeholder="e.g. Micro X" className={`${inputClass} mt-1`} /></label><label className="block text-sm font-semibold">Business type<select name="company_type" defaultValue={profile.company_type || ""} className={`${inputClass} mt-1`}><option value="">Select business type</option>{BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label><label className="block text-sm font-semibold">Industry<select name="industry" defaultValue={profile.industry || ""} className={`${inputClass} mt-1`}><option value="">Select industry</option>{INDUSTRIES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label></> : <><label className="block text-sm font-semibold">Institute / university<select name="institute" defaultValue={profile.institute?.startsWith(OTHER_PREFIX) ? "__other" : profile.institute || ""} className={`${inputClass} mt-1`}><option value="">Select your institute</option>{UNIVERSITIES.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}<option value="__other">Other (write its name)</option></select><input name="institute_other" maxLength={80} defaultValue={profile.institute?.startsWith(OTHER_PREFIX) ? profile.institute.slice(OTHER_PREFIX.length) : ""} placeholder="Only if you chose Other" className={`${inputClass} mt-2`} />{profile.institute_verified && <span className="mt-1 block text-xs font-semibold text-emerald-700">Institute verified by your email domain</span>}</label>
        <label className="block text-sm font-semibold">Degree / program<select name="degree" defaultValue={profile.degree?.startsWith(OTHER_PREFIX) ? "__other" : profile.degree || ""} className={`${inputClass} mt-1`}><option value="">Select your degree</option>{DEGREES.map((d) => <option key={d} value={d}>{d}</option>)}<option value="__other">Other (write it)</option></select><input name="degree_other" maxLength={60} defaultValue={profile.degree?.startsWith(OTHER_PREFIX) ? profile.degree.slice(OTHER_PREFIX.length) : ""} placeholder="Only if you chose Other" className={`${inputClass} mt-2`} /></label>
<label className="block text-sm font-semibold">Roll number<input name="roll_number" maxLength={30} defaultValue={profile.roll_number || ""} placeholder="FA24-BSE-105" className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Current semester<select name="semester" defaultValue={profile.semester || ""} className={`${inputClass} mt-1`}><option value="">Select semester</option>{SEMESTERS.map((sem) => <option key={sem} value={sem}>{sem} semester</option>)}</select></label>
        </>}<label className="block text-sm font-semibold">City<input name="city" autoComplete="address-level2" maxLength={80} defaultValue={profile.city || ""} placeholder="Sahiwal" className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Skills (comma separated, max 15)<input name="skills" maxLength={640} defaultValue={(profile.skills || []).join(", ")} placeholder="React, Python, UI design" className={`${inputClass} mt-1`} /></label>
      </div>
      <label className="mt-4 block text-sm font-semibold">{profile.role === "Client" ? "Short description" : "Short intro"}<textarea name={profile.role === "Client" ? "description" : "bio"} maxLength={500} defaultValue={(profile.role === "Client" ? profile.description : profile.bio) || ""} placeholder={profile.role === "Client" ? "What does your business do, and what help do you need?" : "A few words about what you make and care about"} className={`${inputClass} mt-1 min-h-24 resize-none`} /><span className="mt-2 flex items-start justify-between gap-3"><SuggestButton payload={{ kind: profile.role === "Client" ? "client" : "student", name: profile.company_name || profile.name, business_type: profile.company_type || "", industry: profile.industry || "", city: profile.city || "", keywords: profile.skills || [] }} onSuggest={(text) => { const field = document.querySelector<HTMLTextAreaElement>(`[name="${profile.role === "Client" ? "description" : "bio"}"]`); if (field) field.value = text; }} className="text-[#756548]" /><span className="text-xs font-normal text-[#77747b]">500 characters max</span></span></label>
      <label className="mt-4 block text-sm font-semibold">What work do you want?<textarea name="work_wanted" maxLength={500} defaultValue={profile.work_wanted || ""} placeholder="The kind of projects you want to take on" className={`${inputClass} mt-1 min-h-20 resize-none`} /><span className="mt-1 block text-right text-xs font-normal text-[#77747b]">500 characters max</span></label>
      <button disabled={saving} className="mt-5 flex items-center gap-2 rounded-xl bg-[#756548] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#5f5238] disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save profile</button>
    </form>}

    {profile?.role === "Client" && followState && followState.followers.length > 0 && <section className="mt-6 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm"><h2 className="font-display text-xl font-bold">Followers</h2><div className="mt-3 flex flex-wrap gap-2">{followState.followers.map((follower) => <a key={follower.id} href={`/u/${follower.id}`} className="flex items-center gap-2 rounded-full bg-[#f4f3ec] py-1 pl-1 pr-3 text-xs font-bold hover:underline"><span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-[#eff0df] text-[#756548]">{follower.avatar_url ? <img src={sizedImage(follower.avatar_url, 48)} width={24} height={24} loading="lazy" alt="" className="h-full w-full object-cover" /> : follower.name.slice(0, 1)}</span>{follower.name}<span className="font-normal text-[#8b8890]">{follower.role}</span></a>)}</div></section>}
    <h2 className="mt-8 font-display text-xl font-bold">{isOwn ? "Your posts, gigs and requests" : profile?.role === "Client" ? "Posts, gigs and projects" : "Shared work"}</h2>
    <div className="mt-4 space-y-3">{items.length === 0 ? <div className="rounded-2xl border border-[#deddd8] bg-white p-10 text-center"><p className="text-xl">{isOwn ? "Your work will appear here." : "This profile has no shared work yet."}</p><a href="/feed" className="mt-4 inline-block rounded-lg bg-[#756548] px-4 py-2 text-sm font-bold text-white">Back to feed</a></div> : items.map((item) => <article key={item.id} id={`post-${item.id}`} className="scroll-mt-24 rounded-2xl border border-[#deddd8] bg-white p-5 shadow-sm"><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#756548]">{item.post_type === "gig" ? <BriefcaseBusiness className="h-4 w-4" /> : <FileText className="h-4 w-4" />}{item.post_type}</div>{item.title && <h3 className="mt-3 text-xl font-bold">{item.title}</h3>}<p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#77747b]">{item.body}</p>{item.price !== null && <strong className="mt-4 block text-[#756548]">${item.price}</strong>}<p className="mt-4 text-xs text-[#9b989e]">{new Date(item.created_at).toLocaleDateString()}</p></article>)}</div>
  </div></main></AppShell>;
}
function State({ text }: { text: string }) { return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6"><div className="text-center text-sm font-semibold text-slate-500"><LoaderCircle className="mx-auto mb-4 h-6 w-6 animate-spin text-emerald-700" />{text}</div></main>; }
