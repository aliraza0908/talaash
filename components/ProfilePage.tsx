"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { fetchWithTimeout, sizedImage, validateUploadFile } from "@/lib/client";
import { Award, BadgeCheck, BriefcaseBusiness, Camera, ChevronDown, Copy, Download, Eye, FileText, Flag, GraduationCap, Link2, LoaderCircle, MapPin, MessageCircle, MoreHorizontal, Pencil, Plus, Save, Search, ShieldBan, Sparkles, TrendingUp, UserPlus, Users } from "lucide-react";
import { uploadStudentCard, uploadToCloudinary } from "@/lib/cloudinary";
import type { Affiliation, Certification, ProfileRow, StudentInternship, StudentProject } from "@/lib/profile";
import AppShell from "@/components/AppShell";
import { BUSINESS_TYPES, DEGREES, INDUSTRIES, OTHER_PREFIX, SEMESTERS, UNIVERSITIES } from "@/lib/profile-options";
import SuggestButton from "@/components/SuggestButton";
import ProfileRetention from "@/components/ProfileRetention";

type Item = { id: string; post_type: string; title: string | null; body: string; price: number | null; created_at: string; skills?: string[]; application_count?: number };
type ApplicationRow = { id: string; post_id: string; post_title: string | null; post_type: string | null; applicant_id: string; status: string; created_at: string | null; snapshot: Record<string, any> };
type CompanyOption = { id: string; company_name: string; city: string | null };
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
  const [followState, setFollowState] = useState<{ follower_count: number; is_following: boolean; muted?: boolean; followers: { id: string; name: string; role: string; avatar_url: string | null; institute: string | null; company_name: string | null; city: string | null }[] } | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [internships, setInternships] = useState<StudentInternship[]>([]);
  const [affiliations, setAffiliations] = useState<Affiliation[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [applications, setApplications] = useState<{ received: ApplicationRow[]; sent: ApplicationRow[] }>({ received: [], sent: [] });
  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [openTo, setOpenTo] = useState<string[]>([]);
  const [activityTab, setActivityTab] = useState<"posts" | "comments">("posts");
  const [commentActivity, setCommentActivity] = useState<{ id: string; body: string; created_at: string | null; post_id: string; post_title: string; post_author: { id: string; name: string } | null }[]>([]);
  const [menu, setMenu] = useState<"" | "open" | "add" | "more" | "contact">("");
  const [editOpen, setEditOpen] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const isOwn = ownUserId !== null && ownUserId === profileId;

  useEffect(() => {
    async function load() {
      const viewedId = viewedUserId || new URLSearchParams(window.location.search).get("user");
      const meResponse = await fetchWithTimeout("/api/profile");
      if (!meResponse.ok) { setLoading(false); return; }
      const me = (await meResponse.json()).profile as ProfileRow;
      setOwnUserId(me.id);
      let targetId = viewedId || me.id;
      if (!viewedId || viewedId === me.id) {
        targetId = me.id;
        setProfileId(targetId);
        setProfile(me);
      } else {
        // viewedId may be a username (/u/<username>) — resolve to the real id.
        const response = await fetchWithTimeout(`/api/profile?user=${encodeURIComponent(viewedId)}`);
        const payload = await response.json().catch(() => ({}));
        if (response.ok && payload.profile?.id) {
          targetId = String(payload.profile.id);
          setProfileId(targetId);
          setProfile(payload.profile as ProfileRow);
        } else {
          setProfileId(targetId);
          setError(payload.error || "Profile could not be loaded.");
        }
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
      if (postsResponse.ok) setItems((postsPayload.posts || []).map((post: Record<string, unknown>) => ({ id: String(post.id ?? post._id), post_type: String(post.post_type ?? post.postType ?? "post"), title: (post.title as string) || null, body: String(post.body || ""), price: (post.price as number) ?? null, created_at: String(post.created_at ?? post.createdAt ?? ""), skills: Array.isArray(post.skills) ? post.skills as string[] : [], application_count: typeof post.application_count === "number" ? post.application_count : 0 })));
      else setError(postsPayload.error || "Posts could not be loaded.");
      try {
        const activityResponse = await fetchWithTimeout(`/api/posts?comments_by=${targetId}`);
        if (activityResponse.ok) setCommentActivity((await activityResponse.json()).comments || []);
      } catch { /* comments tab stays empty */ }
      if (targetId === me.id) {
        try {
          const appResponse = await fetchWithTimeout("/api/applications");
          if (appResponse.ok) setApplications(await appResponse.json());
        } catch { /* applications section stays empty */ }
        if (me.role === "Student") {
          try {
            const companyResponse = await fetchWithTimeout("/api/companies");
            if (companyResponse.ok) setCompanies((await companyResponse.json()).companies || []);
          } catch { /* affiliation picker stays empty */ }
        }
      }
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

  useEffect(() => {
    if (!profile || !isOwn) return;
    setProjects(profile.projects || []);
    setInternships(profile.internships || []);
    setAffiliations(profile.affiliations || []);
    setCertifications(profile.certifications || []);
    setOpenTo(profile.open_to || []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  useEffect(() => {
    if (!editOpen) return;
    try {
      const raw = localStorage.getItem("talaash-profile-draft");
      if (!raw) return;
      const draft = JSON.parse(raw) as Record<string, string>;
      for (const [key, value] of Object.entries(draft)) {
        const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`#edit-profile [name="${key}"]`);
        if (field && typeof value === "string" && field.value !== value) field.value = value;
      }
    } catch { /* corrupted draft */ }
  }, [editOpen]);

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
      setNotice(payload.is_following ? "Following. New posts from this company will notify you." : "Unfollowed.");
    }
  }

  async function safety(action: "report" | "block") {
    if (!profileId) return;
    if (action === "block" && !window.confirm("Block this person? They will not be able to message or connect with you.")) return;
    let reason = "";
    if (action === "report") { reason = window.prompt("Why are you reporting this profile?") || ""; if (reason.trim().length < 5) return; }
    const response = await fetchWithTimeout("/api/safety", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action === "report" ? { action, target_type: "user", target_id: profileId, reason } : { action, user_id: profileId }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.error || "Could not complete that.");
    else setNotice(action === "report" ? "Report sent. Talaash will review it." : "Blocked. This person cannot message or connect with you.");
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
      cgpa: profile.role === "Student" ? (String(data.get("cgpa") || "").trim() ? Number(data.get("cgpa")) : null) : undefined,
      gender: profile.role === "Student" ? (String(data.get("gender") || "").trim() || null) : undefined,
      province: profile.role === "Student" ? (String(data.get("province") || "").trim() || null) : undefined,
      projects: profile.role === "Student" ? projects.filter((item) => item.title.trim() || item.description.trim() || item.link) : undefined,
      internships: profile.role === "Student" ? internships.filter((item) => item.organization.trim() || item.role.trim() || item.duration.trim()) : undefined,
      affiliations: profile.role === "Student" ? affiliations.map((item) => ({ company_id: item.company_id, role: item.role })) : undefined,
      headline: String(data.get("headline") || "").trim() || null,
      username: String(data.get("username") || "").trim().toLowerCase(),
      services: String(data.get("services") || "").split(",").map((item) => item.trim()).filter(Boolean),
      certifications: certifications.filter((item) => item.name.trim()),
      open_to: openTo,
      phone: String(data.get("phone") || "").trim() || null,
      show_phone: data.get("show_phone") === "on",
      weekly_digest: data.get("weekly_digest") === "on",
    };
    if (typeof patch.cgpa === "number" && (!Number.isFinite(patch.cgpa) || patch.cgpa < 0 || patch.cgpa > 4)) { setError("CGPA must be between 0.00 and 4.00."); return; }
    if (!patch.name) { setError("Your name cannot be empty."); return; }
    setSaving(true); setError(""); setNotice("");
    const response = await fetchWithTimeout("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const payload = await response.json().catch(() => ({}));
    setSaving(false);
    if (!response.ok) setError(`Profile could not be saved: ${payload.error || "unknown error"}`);
    else { localStorage.removeItem("talaash-profile-draft"); const saved = payload.profile as ProfileRow; setProfile({ ...saved, people: profile.people }); setProjects(saved.projects || []); setInternships(saved.internships || []); setAffiliations(saved.affiliations || []); setCertifications(saved.certifications || []); setOpenTo(saved.open_to || []); setNotice("Profile saved."); }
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
      else { setProfile({ ...(payload.profile as ProfileRow), people: profile?.people }); setNotice(profile?.role === "Client" ? "Company logo / photo updated." : "Profile picture updated."); }
    } catch (uploadError) {
      setError(`Profile picture upload failed: ${uploadError instanceof Error ? uploadError.message : "unknown error"}`);
    } finally { setUploading(false); }
  }

  async function uploadCover(file: File) {
    if (!ownUserId) return;
    const invalid = await validateUploadFile(file, "image");
    if (invalid) { setError(invalid); return; }
    setCoverBusy(true); setError(""); setNotice("");
    try {
      const cover = await uploadToCloudinary(file);
      const response = await fetchWithTimeout("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cover_url: cover }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) setError(`Cover uploaded but could not be saved: ${payload.error || "unknown error"}`);
      else { setProfile({ ...(payload.profile as ProfileRow), people: profile?.people, suggestions: profile?.suggestions, interests: profile?.interests, dashboard: profile?.dashboard, connections_count: profile?.connections_count, follower_count: profile?.follower_count, following_count: profile?.following_count }); setNotice("Cover photo updated."); }
    } catch (uploadError) {
      setError(`Cover upload failed: ${uploadError instanceof Error ? uploadError.message : "unknown error"}`);
    } finally { setCoverBusy(false); }
  }

  async function toggleOpenTo(value: string) {
    const next = openTo.includes(value) ? openTo.filter((item) => item !== value) : [...openTo, value];
    setOpenTo(next);
    const response = await fetchWithTimeout("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open_to: next }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { setOpenTo(openTo); setError(payload.error || "Open to could not be saved."); }
    else if (profile) setProfile({ ...profile, open_to: next });
  }

  function publicUrl() {
    const slug = profile?.username || profileId || "";
    return `${window.location.origin}/u/${slug}`;
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(publicUrl()); setNotice("Profile link copied."); }
    catch { setNotice(publicUrl()); }
    setMenu("");
  }

  async function submitCard() {
    if (!profile || !cardFile) { setError("Student card ki tasveer lagayein."); return; }
    const roll = String(profile.roll_number || "").trim();
    if (!roll) { setError("Pehle roll number profile mein likh kar save karein."); return; }
    setCardBusy(true); setError(""); setNotice("");
    try {
      const ref = await uploadStudentCard(cardFile);
      const response = await fetchWithTimeout("/api/student-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_card_upload_id: ref.upload_id, student_card_token: ref.token, roll_number: roll, institute: profile.institute || undefined }) });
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


  const displayName = (profile?.role === "Client" && profile?.company_name) || profile?.name || "Your profile";
  const derivedHeadline = profile?.role === "Client"
    ? [profile.company_type, profile.industry].filter(Boolean).join(" · ") || "Company on Talaash"
    : [profile?.degree?.replace("Other: ", ""), profile?.semester ? `${profile.semester} semester` : null, profile?.institute?.replace("Other: ", "")].filter(Boolean).join(" · ") || profile?.role || "Member";
  const headline = profile?.headline || derivedHeadline;
  const orgRight = profile?.role === "Client"
    ? (profile.industry || profile.company_type)
    : (profile?.affiliations?.[0]?.company_name || profile?.institute?.replace("Other: ", ""));
  const openToLabels: Record<string, string> = { work: "Open to work", internship: "Open to internships", gigs: "Open to gigs" };
  const suggested: { label: string; action: () => void }[] = [];
  if (isOwn && profile) {
    if (!profile.avatar_url) suggested.push({ label: "Add a profile photo so people recognise you", action: () => fileRef.current?.click() });
    if (!profile.cover_url) suggested.push({ label: "Add a cover photo to your profile", action: () => coverRef.current?.click() });
    if (!profile.headline) suggested.push({ label: "Write a headline that says what you do", action: () => setEditOpen(true) });
    if (!profile.username) suggested.push({ label: "Claim your public username for a clean profile link", action: () => setEditOpen(true) });
    if (profile.role === "Student" && !(profile.projects && profile.projects.length)) suggested.push({ label: "Add a project to show your work", action: () => setEditOpen(true) });
    if (!(profile.skills && profile.skills.length)) suggested.push({ label: "Add your skills so companies can find you", action: () => setEditOpen(true) });
    if (!(profile.services && profile.services.length)) suggested.push({ label: "List the services you offer", action: () => setEditOpen(true) });
    if (!(profile.certifications && profile.certifications.length)) suggested.push({ label: "Add a license or certification", action: () => setEditOpen(true) });
    if (!openTo.length) suggested.push({ label: "Turn on Open to so people know you are available", action: () => setMenu("open") });
  }
  const sectionCard = "rounded-xl border border-[#e3ddd0] bg-white p-5 shadow-sm";
  const sectionTitle = "font-display text-lg font-bold text-[#3d2f45]";

  return <AppShell active="Profile"><main className="px-4 py-5 pb-28 text-[#29282d] sm:px-6 lg:pb-10">
  <div className="mx-auto grid max-w-[1128px] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
  <div className="min-w-0 space-y-4">

    {/* Header card: cover, overlapping photo, headline, counts, actions */}
    <section className="overflow-hidden rounded-xl border border-[#e3ddd0] bg-white shadow-sm">
      <div className="relative h-32 bg-gradient-to-r from-[#3d2f45] via-[#5c4a63] to-[#8fa77a] sm:h-44">
        {profile?.cover_url && <img src={sizedImage(profile.cover_url, 1400)} alt="Cover photo" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
        {!profile?.cover_url && <div className="landing-dots absolute inset-0 opacity-60" aria-hidden="true" />}
        {isOwn && <button type="button" aria-label="Change cover photo" disabled={coverBusy} onClick={() => coverRef.current?.click()} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#3d2f45] shadow transition hover:scale-105 disabled:opacity-60">{coverBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}</button>}
        <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCover(file); event.target.value = ""; }} />
      </div>
      <div className="px-5 pb-5 sm:px-6">
        <div className="flex items-start justify-between gap-4">
          <div className="relative -mt-14 shrink-0 sm:-mt-20">
            <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[#efe9dc] text-4xl font-bold text-[#3d2f45] shadow sm:h-36 sm:w-36">
              {profile?.avatar_url ? <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(profile.avatar_url, 288)} width={144} height={144} alt="Profile picture" className="h-full w-full object-cover" /> : profile?.name?.slice(0, 1) || "?"}
            </div>
            {isOwn && <button type="button" aria-label="Change profile picture" disabled={uploading} onClick={() => fileRef.current?.click()} className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#3d2f45] text-white shadow transition hover:scale-105 disabled:opacity-60">{uploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}</button>}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); event.target.value = ""; }} />
          </div>
          {orgRight && <div className="mt-3 hidden max-w-[220px] items-center gap-2 text-right sm:flex">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef4e8] text-[#4c6b3c]">{profile?.role === "Client" ? <BriefcaseBusiness className="h-5 w-5" /> : <GraduationCap className="h-5 w-5" />}</span>
            <span className="text-sm font-semibold leading-5 text-[#3d2f45]">{orgRight}</span>
          </div>}
        </div>
        <h1 className="mt-2 flex flex-wrap items-center gap-2 text-2xl font-bold text-[#29282d] sm:text-[28px]">
          {displayName}
          {(profile?.verification_badge || profile?.verified) && <span title={profile.verification_badge || "Verified"} className="inline-flex items-center gap-1 rounded-full bg-[#eef4e8] px-2.5 py-1 text-xs font-bold text-[#2f5d3a]"><BadgeCheck className="h-4 w-4" />{profile.verification_badge || "Verified"}</span>}
          {profile?.profile_complete && <span className="rounded-full bg-[#efe9dc] px-2.5 py-1 text-xs font-bold text-[#756548]">Profile complete</span>}
        </h1>
        {profile?.role === "Client" && profile.company_name && <p className="mt-0.5 text-sm font-semibold text-[#756548]">Managed by {profile.name}</p>}
        <p className="mt-1 max-w-2xl text-[15px] leading-6 text-[#3c3a40]">{headline}</p>
        {profile?.affiliations && profile.affiliations.length > 0 && <p className="mt-1 text-sm text-[#55525b]">{profile.affiliations.map((item) => <span key={item.company_id} className="mr-3">{item.role} at <a href={`/u/${item.company_id}`} className="font-bold text-[#3d2f45] hover:underline">{item.company_name || "Company"}</a></span>)}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#77747b]">
          {profile?.city && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{profile.city}{profile.province ? `, ${profile.province}` : ""}</span>}
          <button type="button" onClick={() => setMenu(menu === "contact" ? "" : "contact")} className="font-bold text-[#4c6b3c] hover:underline">Contact info</button>
          {profile?.username && <span className="inline-flex items-center gap-1"><Link2 className="h-4 w-4" />talaash.microx.tech/u/{profile.username}</span>}
        </p>
        {menu === "contact" && <div className="mt-3 max-w-md rounded-xl border border-[#e3ddd0] bg-[#fbf9f4] p-4 text-sm">
          <p className="font-bold text-[#3d2f45]">Contact info</p>
          <p className="mt-2 text-[#55525b]">Profile: <button type="button" onClick={() => void copyLink()} className="font-semibold text-[#4c6b3c] hover:underline">/u/{profile?.username || profileId}</button></p>
          {profile?.city && <p className="mt-1 text-[#55525b]">City: {profile.city}</p>}
          {profile?.phone && (isOwn || profile.show_phone)
            ? <p className="mt-1 text-[#55525b]">Phone / WhatsApp: <a href={`tel:${profile.phone}`} className="font-semibold hover:underline">{profile.phone}</a>{isOwn && !profile.show_phone ? " (only you see this)" : ""}</p>
            : <p className="mt-1 text-[#77747b]">Phone number is private{isOwn ? " — turn it on in Edit profile if you want it shown" : ""}.</p>}
          <p className="mt-1 text-[#77747b]">Email is private on Talaash. Message{isOwn ? "s come to your inbox" : " this member"} instead.</p>
          {!isOwn && profileId && <a href={`/messages?to=${profileId}`} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#3d2f45] px-4 py-2 text-sm font-bold text-white"><MessageCircle className="h-4 w-4" />Message</a>}
        </div>}
        <p className="mt-2 text-sm">
          <a href="/network" className="font-bold text-[#4c6b3c] hover:underline">{(profile?.connections_count ?? 0).toLocaleString()} connection{(profile?.connections_count ?? 0) === 1 ? "" : "s"}</a>
          <span className="mx-2 text-[#c9c4b8]">·</span>
          <span className="font-bold text-[#4c6b3c]">{(followState?.follower_count ?? profile?.follower_count ?? 0).toLocaleString()} follower{(followState?.follower_count ?? profile?.follower_count ?? 0) === 1 ? "" : "s"}</span>
          <span className="mx-2 text-[#c9c4b8]">·</span>
          <span className="text-[#77747b]">{(profile?.following_count ?? 0).toLocaleString()} following</span>
        </p>
        {profile?.work_wanted && <p className="mt-2 max-w-2xl text-sm leading-6 text-[#55525b]"><strong>Looking for:</strong> {profile.work_wanted}</p>}
        {profile?.role === "Student" && typeof profile.cgpa === "number" && <p className="mt-2 inline-flex rounded-full bg-[#efe9dc] px-3 py-1 text-xs font-bold text-[#756548]">CGPA {profile.cgpa.toFixed(2)}</p>}

        {/* Action buttons */}
        <div className="relative mt-4 flex flex-wrap items-center gap-2">
          {isOwn ? <>
            <div className="relative">
              <button type="button" onClick={() => setMenu(menu === "open" ? "" : "open")} className="inline-flex items-center gap-1.5 rounded-full bg-[#3d2f45] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#2e2336]">Open to <ChevronDown className="h-4 w-4" /></button>
              {menu === "open" && <div className="absolute left-0 top-11 z-20 w-72 rounded-xl border border-[#e3ddd0] bg-white p-3 shadow-xl">
                <p className="px-1 text-sm font-bold text-[#3d2f45]">Show people you are open to</p>
                {Object.entries(openToLabels).map(([value, label]) => <label key={value} className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm font-semibold hover:bg-[#fbf9f4]">{label}<input type="checkbox" checked={openTo.includes(value)} onChange={() => void toggleOpenTo(value)} className="h-4 w-4 accent-[#4c6b3c]" /></label>)}
                <p className="mt-1 px-1 text-xs text-[#77747b]">Shown on your profile card below. Saved instantly.</p>
              </div>}
            </div>
            <div className="relative">
              <button type="button" onClick={() => setMenu(menu === "add" ? "" : "add")} className="inline-flex items-center gap-1.5 rounded-full border border-[#3d2f45] px-4 py-2 text-sm font-bold text-[#3d2f45] transition hover:bg-[#efe9dc]"><Plus className="h-4 w-4" />Add section</button>
              {menu === "add" && <div className="absolute left-0 top-11 z-20 w-64 rounded-xl border border-[#e3ddd0] bg-white p-2 shadow-xl">
                {[["About & headline", "#about"], ["Services", "#services"], ["Experience", "#experience"], ["Education", "#education"], ["Licenses & certifications", "#certifications"], ["Projects", "#projects"], ["Skills", "#skills"]].map(([label, href]) => <button key={href} type="button" onClick={() => { setMenu(""); setEditOpen(true); window.setTimeout(() => document.querySelector(href)?.scrollIntoView({ behavior: "smooth" }), 80); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-[#fbf9f4]">{label}</button>)}
              </div>}
            </div>
            <button type="button" onClick={() => { setEditOpen(!editOpen); if (!editOpen) window.setTimeout(() => document.querySelector("#edit-profile")?.scrollIntoView({ behavior: "smooth" }), 80); }} className="inline-flex items-center gap-1.5 rounded-full border border-[#c9c4b8] px-4 py-2 text-sm font-bold text-[#55525b] transition hover:bg-[#fbf9f4]"><Sparkles className="h-4 w-4 text-[#756548]" />{editOpen ? "Close editor" : "Enhance / Edit profile"}</button>
          </> : profileId && <>
            <button type="button" onClick={() => void connect()} disabled={connectionStatus !== null} className="inline-flex items-center gap-1.5 rounded-full bg-[#3d2f45] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#2e2336] disabled:opacity-60"><UserPlus className="h-4 w-4" />{connectionStatus || "Connect"}</button>
            <a href={`/messages?to=${profileId}`} className="inline-flex items-center gap-1.5 rounded-full border border-[#3d2f45] px-4 py-2 text-sm font-bold text-[#3d2f45] transition hover:bg-[#efe9dc]"><MessageCircle className="h-4 w-4" />Message</a>
            {profile?.role === "Client" && <button type="button" onClick={() => void toggleFollow()} disabled={followBusy} className={`rounded-full px-4 py-2 text-sm font-bold disabled:opacity-60 ${followState?.is_following ? "bg-[#eef4e8] text-[#2f5d3a]" : "border border-[#c9c4b8] text-[#55525b] hover:bg-[#fbf9f4]"}`}>{followBusy ? "..." : followState?.is_following ? "Following" : "Follow"}</button>}
            {profile?.role === "Client" && followState?.is_following && <button type="button" onClick={async () => { const r = await fetchWithTimeout("/api/follows", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: profileId, muted: !followState.muted }) }); if (r.ok) { const d = await r.json(); setFollowState({ ...followState, muted: d.muted }); setNotice(d.muted ? "Post notifications muted for this company." : "Post notifications on for this company."); } }} className="rounded-full border border-[#c9c4b8] px-4 py-2 text-sm font-bold text-[#55525b]">{followState.muted ? "Unmute posts" : "Mute posts"}</button>}
          </>}
          <div className="relative">
            <button type="button" aria-label="More actions" onClick={() => setMenu(menu === "more" ? "" : "more")} className="flex h-9 w-9 items-center justify-center rounded-full border border-[#c9c4b8] text-[#55525b] transition hover:bg-[#fbf9f4]"><MoreHorizontal className="h-5 w-5" /></button>
            {menu === "more" && <div className="absolute left-0 top-11 z-20 w-64 rounded-xl border border-[#e3ddd0] bg-white p-2 shadow-xl">
              {!isOwn && profileId && <a href={`/messages?to=${profileId}`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#fbf9f4]"><MessageCircle className="h-4 w-4" />Send a message</a>}
              <button type="button" onClick={() => { setMenu(""); window.print(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-[#fbf9f4]"><Download className="h-4 w-4" />Save as PDF (CV)</button>
              <button type="button" onClick={() => void copyLink()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-[#fbf9f4]"><Copy className="h-4 w-4" />Copy profile link</button>
              {!isOwn && <>
                <button type="button" onClick={() => { setMenu(""); void safety("report"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-[#fbf9f4]"><Flag className="h-4 w-4" />Report profile</button>
                <button type="button" onClick={() => { setMenu(""); void safety("block"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50"><ShieldBan className="h-4 w-4" />Block</button>
              </>}
            </div>}
          </div>
        </div>
      </div>
    </section>

    {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
    {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</p>}
    {isOwn && profile?.role === "Client" && profile.company_status === "pending" && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">Your company page is waiting for Talaash approval. You can complete your page now; posting opportunities and gigs opens after approval.</p>}
    {isOwn && profile?.role === "Client" && profile.company_status === "rejected" && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">Your company page was not approved. Complete your page details and contact Talaash.</p>}

    {/* Open to card */}
    {(profile?.open_to && profile.open_to.length > 0) && <section className="rounded-xl border border-[#cfe0c0] bg-[#eef4e8] p-5 shadow-sm">
      <h2 className="font-display text-base font-bold text-[#2f5d3a]">{profile.open_to.map((value) => openToLabels[value] || value).join(" · ")}</h2>
      <p className="mt-1 text-sm text-[#4c6b3c]">{profile.work_wanted || "This member is available for new opportunities on Talaash."}</p>
      {!isOwn && profileId && <a href={`/messages?to=${profileId}`} className="mt-3 inline-block rounded-full bg-[#2f5d3a] px-4 py-2 text-sm font-bold text-white">Message about an opportunity</a>}
      {isOwn && <button type="button" onClick={() => setMenu("open")} className="mt-3 text-sm font-bold text-[#2f5d3a] underline">Edit Open to</button>}
    </section>}

    {/* Suggested for you + Dashboard (private, own profile) */}
    {isOwn && suggested.length > 0 && <section className={sectionCard}>
      <h2 className={sectionTitle}>Suggested for you</h2>
      <p className="mt-1 text-sm text-[#77747b]">Private to you. Stronger profiles get found and hired faster.</p>
      <div className="mt-3 space-y-2">{suggested.slice(0, 4).map((item) => <button key={item.label} type="button" onClick={item.action} className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#fbf9f4] px-4 py-3 text-left text-sm font-semibold text-[#3d2f45] transition hover:bg-[#efe9dc]">{item.label}<Pencil className="h-4 w-4 shrink-0 text-[#756548]" /></button>)}</div>
    </section>}
    {isOwn && profile?.dashboard && <section className={sectionCard}>
      <h2 className={sectionTitle}>Dashboard</h2>
      <p className="mt-1 text-sm text-[#77747b]">Private to you · last 90 days · real tracked counts, one per member per day.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#fbf9f4] p-4"><Eye className="h-5 w-5 text-[#756548]" /><p className="mt-2 text-2xl font-bold text-[#3d2f45]">{profile.dashboard.profile_views.toLocaleString()}</p><p className="text-sm font-semibold text-[#55525b]">Profile views</p><p className="mt-1 text-xs text-[#77747b]">Members who opened your profile.</p></div>
        <div className="rounded-xl bg-[#fbf9f4] p-4"><TrendingUp className="h-5 w-5 text-[#756548]" /><p className="mt-2 text-2xl font-bold text-[#3d2f45]">{profile.dashboard.post_impressions.toLocaleString()}</p><p className="text-sm font-semibold text-[#55525b]">Post impressions</p><p className="mt-1 text-xs text-[#77747b]">Times your posts appeared in feeds.</p></div>
        <div className="rounded-xl bg-[#fbf9f4] p-4"><Search className="h-5 w-5 text-[#756548]" /><p className="mt-2 text-2xl font-bold text-[#3d2f45]">{profile.dashboard.search_appearances.toLocaleString()}</p><p className="text-sm font-semibold text-[#55525b]">Search appearances</p><p className="mt-1 text-xs text-[#77747b]">Times you appeared in search results.</p></div>
      </div>
    </section>}

    {isOwn && profile && profile.role === "Student" && !profile.verification_badge && <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 shadow-sm"><h2 className="font-display text-xl font-bold text-amber-950">Student verification</h2>{profile.student_verification_status === "pending" ? <p className="mt-2 text-sm font-semibold text-amber-900">Verification pending hai. Verification ke baad account active ho jayega.</p> : profile.student_verification_status === "rejected" ? <p className="mt-2 text-sm font-semibold text-red-700">{profile.student_card_rejection_reason || "Student card approve nahi hua. Dobara saaf tasveer lagayein."}</p> : <p className="mt-2 text-sm text-amber-900">Student card ki tasveer lagayein, verification ke baad account active ho jayega.</p>}<div className="mt-4 flex flex-wrap items-center gap-3"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCardFile(event.target.files?.[0] || null)} className="text-sm" /><button type="button" disabled={cardBusy || !cardFile} onClick={() => void submitCard()} className="rounded-xl bg-[#756548] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{cardBusy ? "Submit ho raha hai..." : "Student card submit karein"}</button>{profile.student_card_submitted && <button type="button" disabled={cardBusy} onClick={() => void deleteCard()} className="rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50">Card delete karein</button>}</div>{!profile.roll_number && <p className="mt-3 text-xs font-semibold text-amber-900">Pehle neeche profile mein roll number likh kar save karein, phir card submit karein.</p>}</section>}
    {isOwn && profile && profile.role === "Student" && profile.verification_badge && profile.student_card_submitted && <section className="rounded-xl border border-[#deddd8] bg-white p-5 shadow-sm"><p className="text-sm font-semibold">Student card ki tasveer account par lagi hui hai.</p><button type="button" disabled={cardBusy} onClick={() => void deleteCard()} className="mt-3 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50">Card delete karein</button></section>}
    {isOwn && profile && (() => { const checks = profile.role === "Client" ? [profile.avatar_url, profile.description, profile.city, profile.company_name, profile.company_type, profile.industry] : [profile.avatar_url, profile.bio, profile.city, profile.skills?.length, profile.institute, profile.degree, profile.semester, profile.projects?.length]; const done = checks.filter(Boolean).length; const pct = Math.round((done / checks.length) * 100); return <section className="rounded-xl border border-[#deddd8] bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><strong>Profile completeness</strong><span className="text-sm font-bold text-[#756548]">{pct}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#efeee9]"><div className="h-full rounded-full bg-[#756548]" style={{ width: `${pct}%` }} /></div><p className="mt-2 text-xs text-[#77747b]">{pct === 100 ? "Your profile is complete." : profile.role === "Client" ? "Add your logo, description, city, business type and industry so students can trust and find your company." : "Add your photo, intro, city, skills, institute, degree, semester and a project. Your profile is your CV when you apply."}</p></section>; })()}
    {profile && profileId && <ProfileRetention profileId={profileId} isOwn={isOwn} skills={profile.skills || []} />}
    {isOwn && profile && editOpen && <form id="edit-profile" onSubmit={saveProfile} onChange={(event) => { try { const data = new FormData(event.currentTarget); localStorage.setItem("talaash-profile-draft", JSON.stringify(Object.fromEntries(data.entries()))); } catch { /* ignore */ } }} className="rounded-xl border border-[#deddd8] bg-white p-6 shadow-sm">
      <h2 className="font-display text-xl font-bold">{profile.role === "Client" ? "Edit your company page" : "Edit your profile"}</h2>
      <p className="mt-1 text-sm text-[#77747b]">{profile.role === "Client" ? "This is your company page. Students follow it and see your posts, gigs and projects." : "This is what people see when they find you on Talaash. It is also your CV when you apply."}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Full name<input name="name" required autoComplete="name" maxLength={60} defaultValue={profile.name} className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Headline<input name="headline" maxLength={160} defaultValue={profile.headline || ""} placeholder="e.g. Frontend developer | React, UI design" className={`${inputClass} mt-1`} /><span className="mt-1 block text-xs font-normal text-[#77747b]">Shown under your name everywhere. Leave empty to use your degree/company.</span></label>
        <label className="block text-sm font-semibold">Public username<input name="username" maxLength={30} defaultValue={profile.username || ""} placeholder="e.g. ali-raza" autoComplete="off" className={`${inputClass} mt-1`} /><span className="mt-1 block text-xs font-normal text-[#77747b]">Your public link becomes talaash.microx.tech/u/&lt;username&gt;. Small letters, numbers, hyphens. Must be unique.</span></label>
        {profile.role === "Client" ? <><label className="block text-sm font-semibold">Company / startup name<input name="company_name" required minLength={2} maxLength={80} autoComplete="organization" defaultValue={profile.company_name || ""} placeholder="e.g. Micro X" className={`${inputClass} mt-1`} /></label><label className="block text-sm font-semibold">Business type<select name="company_type" defaultValue={profile.company_type || ""} className={`${inputClass} mt-1`}><option value="">Select business type</option>{BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label><label className="block text-sm font-semibold">Industry<select name="industry" defaultValue={profile.industry || ""} className={`${inputClass} mt-1`}><option value="">Select industry</option>{INDUSTRIES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label></> : <><label className="block text-sm font-semibold">Institute / university<select name="institute" defaultValue={profile.institute?.startsWith(OTHER_PREFIX) ? "__other" : profile.institute || ""} className={`${inputClass} mt-1`}><option value="">Select your institute</option>{UNIVERSITIES.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}<option value="__other">Other (write its name)</option></select><input name="institute_other" maxLength={80} defaultValue={profile.institute?.startsWith(OTHER_PREFIX) ? profile.institute.slice(OTHER_PREFIX.length) : ""} placeholder="Only if you chose Other" className={`${inputClass} mt-2`} />{profile.institute_verified && <span className="mt-1 block text-xs font-semibold text-emerald-700">Institute verified by your email domain</span>}</label>
        <label className="block text-sm font-semibold">Degree / program<select name="degree" defaultValue={profile.degree?.startsWith(OTHER_PREFIX) ? "__other" : profile.degree || ""} className={`${inputClass} mt-1`}><option value="">Select your degree</option>{DEGREES.map((d) => <option key={d} value={d}>{d}</option>)}<option value="__other">Other (write it)</option></select><input name="degree_other" maxLength={60} defaultValue={profile.degree?.startsWith(OTHER_PREFIX) ? profile.degree.slice(OTHER_PREFIX.length) : ""} placeholder="Only if you chose Other" className={`${inputClass} mt-2`} /></label>
<label className="block text-sm font-semibold">Roll number<input name="roll_number" maxLength={30} defaultValue={profile.roll_number || ""} placeholder="FA24-BSE-105" className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Current semester<select name="semester" defaultValue={profile.semester || ""} className={`${inputClass} mt-1`}><option value="">Select semester</option>{SEMESTERS.map((sem) => <option key={sem} value={sem}>{sem} semester</option>)}</select></label>
        <label className="block text-sm font-semibold">CGPA (optional)<input name="cgpa" type="number" min={0} max={4} step={0.01} defaultValue={typeof profile.cgpa === "number" ? profile.cgpa : ""} placeholder="3.50" className={`${inputClass} mt-1`} /><span className="mt-1 block text-xs font-normal text-[#77747b]">Between 0.00 and 4.00. Shown on your profile.</span></label>
        <label className="block text-sm font-semibold">Gender (optional, private)<select name="gender" defaultValue={profile.gender || ""} className={`${inputClass} mt-1`}><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select><span className="mt-1 block text-xs font-normal text-[#77747b]">Only you see this. It helps check opportunity eligibility.</span></label>
        <label className="block text-sm font-semibold">Province<select name="province" defaultValue={profile.province || ""} className={`${inputClass} mt-1`}><option value="">Select province</option>{["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Gilgit-Baltistan", "Azad Kashmir", "Islamabad"].map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        </>}<label className="block text-sm font-semibold">City<input name="city" autoComplete="address-level2" maxLength={80} defaultValue={profile.city || ""} placeholder="Sahiwal" className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Phone / WhatsApp (private)<input name="phone" type="tel" autoComplete="tel" maxLength={20} defaultValue={profile.phone || ""} placeholder="03xx-xxxxxxx" className={`${inputClass} mt-1`} /><span className="mt-1 flex items-center gap-2 text-xs font-normal text-[#77747b]"><input name="show_phone" type="checkbox" defaultChecked={Boolean(profile.show_phone)} /> Show my number on my public profile</span><span className="mt-1 block text-xs font-normal text-[#77747b]">Hidden by default. Nobody sees it unless you tick the box.</span><span className="mt-2 flex items-center gap-2 text-xs font-normal text-[#77747b]"><input name="weekly_digest" type="checkbox" defaultChecked={Boolean(profile.weekly_digest)} /> Email me new matching opportunities every week</span></label>
        <label className="block text-sm font-semibold">Services you offer (comma separated, max 10)<input name="services" maxLength={640} defaultValue={(profile.services || []).join(", ")} placeholder="Logo design, Web development, Tutoring" className={`${inputClass} mt-1`} /></label>
        <label className="block text-sm font-semibold">Skills (comma separated, max 15)<input name="skills" maxLength={640} defaultValue={(profile.skills || []).join(", ")} placeholder="React, Python, UI design" className={`${inputClass} mt-1`} /></label>
      </div>
      <label className="mt-4 block text-sm font-semibold">{profile.role === "Client" ? "Short description" : "Short intro"}<textarea name={profile.role === "Client" ? "description" : "bio"} maxLength={500} defaultValue={(profile.role === "Client" ? profile.description : profile.bio) || ""} placeholder={profile.role === "Client" ? "What does your business do, and what help do you need?" : "A few words about what you make and care about"} className={`${inputClass} mt-1 min-h-24 resize-none`} /><span className="mt-2 flex items-start justify-between gap-3"><SuggestButton payload={{ kind: profile.role === "Client" ? "client" : "student", name: profile.company_name || profile.name, business_type: profile.company_type || "", industry: profile.industry || "", city: profile.city || "", keywords: profile.skills || [] }} onSuggest={(text) => { const field = document.querySelector<HTMLTextAreaElement>(`[name="${profile.role === "Client" ? "description" : "bio"}"]`); if (field) field.value = text; }} className="text-[#756548]" /><span className="text-xs font-normal text-[#77747b]">500 characters max</span></span></label>
      <label className="mt-4 block text-sm font-semibold">What work do you want?<textarea name="work_wanted" maxLength={500} defaultValue={profile.work_wanted || ""} placeholder="The kind of projects you want to take on" className={`${inputClass} mt-1 min-h-20 resize-none`} /><span className="mt-1 block text-right text-xs font-normal text-[#77747b]">500 characters max</span></label>
      {profile.role === "Student" && <>
        <div className="mt-6 border-t border-[#efeee9] pt-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Projects (max 5)</h3><button type="button" disabled={projects.length >= 5} onClick={() => setProjects([...projects, { title: "", description: "", link: null }])} className="rounded-lg bg-[#eff0df] px-3 py-1.5 text-xs font-bold text-[#756548] disabled:opacity-50">Add project</button></div>
          {projects.length === 0 && <p className="mt-2 text-sm text-[#77747b]">No projects yet. Add your best work.</p>}
          {projects.map((item, index) => <div key={index} className="mt-3 rounded-xl border border-[#deddd8] p-4">
            <label className="block text-sm font-semibold">Project title<input maxLength={80} value={item.title} onChange={(event) => setProjects(projects.map((row, i) => i === index ? { ...row, title: event.target.value } : row))} placeholder="e.g. Hostel booking app" className={`${inputClass} mt-1`} /></label>
            <label className="mt-3 block text-sm font-semibold">Description<textarea maxLength={300} value={item.description} onChange={(event) => setProjects(projects.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} placeholder="What did you build, and with what?" className={`${inputClass} mt-1 min-h-20 resize-none`} /></label>
            <label className="mt-3 block text-sm font-semibold">Link (optional)<input maxLength={300} value={item.link || ""} onChange={(event) => setProjects(projects.map((row, i) => i === index ? { ...row, link: event.target.value || null } : row))} placeholder="https://github.com/you/project" className={`${inputClass} mt-1`} /></label>
            <button type="button" onClick={() => setProjects(projects.filter((_, i) => i !== index))} className="mt-3 text-xs font-bold text-red-700">Remove project</button>
          </div>)}
        </div>
        <div className="mt-6 border-t border-[#efeee9] pt-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Internships (max 5)</h3><button type="button" disabled={internships.length >= 5} onClick={() => setInternships([...internships, { organization: "", role: "", duration: "" }])} className="rounded-lg bg-[#eff0df] px-3 py-1.5 text-xs font-bold text-[#756548] disabled:opacity-50">Add internship</button></div>
          {internships.length === 0 && <p className="mt-2 text-sm text-[#77747b]">No internships yet.</p>}
          {internships.map((item, index) => <div key={index} className="mt-3 rounded-xl border border-[#deddd8] p-4">
            <label className="block text-sm font-semibold">Organization<input maxLength={80} value={item.organization} onChange={(event) => setInternships(internships.map((row, i) => i === index ? { ...row, organization: event.target.value } : row))} placeholder="e.g. Micro X" className={`${inputClass} mt-1`} /></label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Role<input maxLength={60} value={item.role} onChange={(event) => setInternships(internships.map((row, i) => i === index ? { ...row, role: event.target.value } : row))} placeholder="e.g. Web intern" className={`${inputClass} mt-1`} /></label>
              <label className="block text-sm font-semibold">Duration<input maxLength={40} value={item.duration} onChange={(event) => setInternships(internships.map((row, i) => i === index ? { ...row, duration: event.target.value } : row))} placeholder="e.g. Jun-Aug 2026" className={`${inputClass} mt-1`} /></label>
            </div>
            <button type="button" onClick={() => setInternships(internships.filter((_, i) => i !== index))} className="mt-3 text-xs font-bold text-red-700">Remove internship</button>
          </div>)}
        </div>
        <div className="mt-6 border-t border-[#efeee9] pt-5">
          <div className="flex items-center justify-between"><h3 className="font-bold">Your companies (max 5)</h3><button type="button" disabled={affiliations.length >= 5 || companies.length === 0} onClick={() => companies[0] && setAffiliations([...affiliations, { company_id: companies[0].id, company_name: companies[0].company_name, company_avatar_url: null, role: "" }])} className="rounded-lg bg-[#eff0df] px-3 py-1.5 text-xs font-bold text-[#756548] disabled:opacity-50">Add company</button></div>
          <p className="mt-1 text-sm text-[#77747b]">Work or intern at a company on Talaash? Add it. You will appear under People on that company page.</p>
          {companies.length === 0 && <p className="mt-2 text-sm text-[#77747b]">No company pages yet. <a href="/companies" className="font-bold text-[#756548] underline">Discover companies</a></p>}
          {affiliations.map((item, index) => <div key={index} className="mt-3 rounded-xl border border-[#deddd8] p-4">
            <label className="block text-sm font-semibold">Company<select value={item.company_id} onChange={(event) => { const company = companies.find((row) => row.id === event.target.value); setAffiliations(affiliations.map((row, i) => i === index ? { ...row, company_id: event.target.value, company_name: company?.company_name || row.company_name } : row)); }} className={`${inputClass} mt-1`}>{!companies.some((row) => row.id === item.company_id) && <option value={item.company_id}>{item.company_name || "Company"}</option>}{companies.map((company) => <option key={company.id} value={company.id}>{company.company_name}{company.city ? ` · ${company.city}` : ""}</option>)}</select></label>
            <label className="mt-3 block text-sm font-semibold">Your role there<input maxLength={60} value={item.role} onChange={(event) => setAffiliations(affiliations.map((row, i) => i === index ? { ...row, role: event.target.value } : row))} placeholder="e.g. Frontend intern" className={`${inputClass} mt-1`} /></label>
            <button type="button" onClick={() => setAffiliations(affiliations.filter((_, i) => i !== index))} className="mt-3 text-xs font-bold text-red-700">Remove company</button>
          </div>)}
        </div>
      </>}

      <div className="mt-6 border-t border-[#efeee9] pt-5" id="certifications-edit">
        <div className="flex items-center justify-between"><h3 className="font-bold">Licenses &amp; certifications (max 10)</h3><button type="button" disabled={certifications.length >= 10} onClick={() => setCertifications([...certifications, { name: "", issuer: null, issued: null, credential_id: null, url: null }])} className="rounded-lg bg-[#eff0df] px-3 py-1.5 text-xs font-bold text-[#756548] disabled:opacity-50">Add certification</button></div>
        {certifications.length === 0 && <p className="mt-2 text-sm text-[#77747b]">No certifications yet. Add courses or licenses you have earned.</p>}
        {certifications.map((item, index) => <div key={index} className="mt-3 rounded-xl border border-[#deddd8] p-4">
          <label className="block text-sm font-semibold">Certification name<input maxLength={120} value={item.name} onChange={(event) => setCertifications(certifications.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} placeholder="e.g. Meta Front-End Developer" className={`${inputClass} mt-1`} /></label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">Issuing organization<input maxLength={120} value={item.issuer || ""} onChange={(event) => setCertifications(certifications.map((row, i) => i === index ? { ...row, issuer: event.target.value || null } : row))} placeholder="e.g. Coursera" className={`${inputClass} mt-1`} /></label>
            <label className="block text-sm font-semibold">Issued<input maxLength={40} value={item.issued || ""} onChange={(event) => setCertifications(certifications.map((row, i) => i === index ? { ...row, issued: event.target.value || null } : row))} placeholder="e.g. Dec 2026" className={`${inputClass} mt-1`} /></label>
            <label className="block text-sm font-semibold">Credential ID (optional)<input maxLength={80} value={item.credential_id || ""} onChange={(event) => setCertifications(certifications.map((row, i) => i === index ? { ...row, credential_id: event.target.value || null } : row))} className={`${inputClass} mt-1`} /></label>
            <label className="block text-sm font-semibold">Credential link (optional)<input maxLength={300} value={item.url || ""} onChange={(event) => setCertifications(certifications.map((row, i) => i === index ? { ...row, url: event.target.value || null } : row))} placeholder="https://..." className={`${inputClass} mt-1`} /></label>
          </div>
          <button type="button" onClick={() => setCertifications(certifications.filter((_, i) => i !== index))} className="mt-3 text-xs font-bold text-red-700">Remove certification</button>
        </div>)}
      </div>
      <button disabled={saving} className="mt-5 flex items-center gap-2 rounded-xl bg-[#756548] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#5f5238] disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save profile</button>
    </form>}

    {/* About */}
    {(profile?.description || profile?.bio) && <section id="about" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>About</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#3c3a40]">{profile.description || profile.bio}</p>
    </section>}

    {/* Services */}
    {profile?.services && profile.services.length > 0 && <section id="services" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>Services</h2>
      <div className="mt-3 flex flex-wrap gap-2">{profile.services.map((service) => <span key={service} className="rounded-full bg-[#eef4e8] px-3.5 py-1.5 text-sm font-semibold text-[#2f5d3a]">{service}</span>)}</div>
      {!isOwn && profileId && <a href={`/messages?to=${profileId}`} className="mt-4 inline-block rounded-full border border-[#3d2f45] px-4 py-2 text-sm font-bold text-[#3d2f45] hover:bg-[#efe9dc]">Request a service</a>}
    </section>}

    {/* Activity */}
    <section id="activity" className={`${sectionCard} scroll-mt-24`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={sectionTitle}>Activity</h2>
        <span className="text-sm text-[#77747b]">{items.length} post{items.length === 1 ? "" : "s"} · {commentActivity.length} comment{commentActivity.length === 1 ? "" : "s"}</span>
      </div>
      <div className="mt-3 flex gap-2">
        {(["posts", "comments"] as const).map((tab) => <button key={tab} type="button" onClick={() => setActivityTab(tab)} className={`rounded-full px-4 py-1.5 text-sm font-bold capitalize transition ${activityTab === tab ? "bg-[#3d2f45] text-white" : "border border-[#c9c4b8] text-[#55525b] hover:bg-[#fbf9f4]"}`}>{tab}</button>)}
      </div>
      {activityTab === "posts" ? <div className="mt-4 space-y-3">
        {items.length === 0 ? <p className="rounded-xl bg-[#fbf9f4] p-6 text-center text-sm text-[#77747b]">{isOwn ? "Your posts, gigs and requests will appear here." : "This profile has not shared any posts yet."} <a href="/feed" className="font-bold text-[#4c6b3c] underline">Open feed</a></p>
        : items.map((item) => <article key={item.id} id={`post-${item.id}`} className="scroll-mt-24 rounded-xl bg-[#fbf9f4] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#756548]">{item.post_type === "gig" ? <BriefcaseBusiness className="h-4 w-4" /> : <FileText className="h-4 w-4" />}{item.post_type}<span className="font-normal normal-case text-[#9b989e]">· {new Date(item.created_at).toLocaleDateString()}</span></div>
          {item.title && <h3 className="mt-2 text-lg font-bold">{item.title}</h3>}
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#55525b]">{item.body}</p>
          {item.skills && item.skills.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{item.skills.map((skill) => <span key={skill} className="rounded-full bg-[#eff0df] px-2.5 py-1 text-xs font-semibold text-[#756548]">{skill}</span>)}</div>}
          {item.price !== null && <strong className="mt-3 block text-[#756548]">${item.price}</strong>}
          {isOwn && item.post_type !== "post" && <a href="#applications" className="mt-3 inline-block rounded-full bg-[#3d2f45] px-3 py-1.5 text-xs font-bold text-white">Applicants ({item.application_count || 0})</a>}
        </article>)}
      </div> : <div className="mt-4 space-y-3">
        {commentActivity.length === 0 ? <p className="rounded-xl bg-[#fbf9f4] p-6 text-center text-sm text-[#77747b]">No comments yet.</p>
        : commentActivity.map((comment) => <article key={comment.id} className="rounded-xl bg-[#fbf9f4] p-4">
          <p className="whitespace-pre-wrap text-sm leading-6 text-[#3c3a40]">{comment.body}</p>
          <p className="mt-2 text-xs text-[#9b989e]">On <a href={`/feed#post-${comment.post_id}`} className="font-bold text-[#4c6b3c] hover:underline">{comment.post_title}</a>{comment.post_author ? <> by {comment.post_author.name}</> : null}{comment.created_at ? ` · ${new Date(comment.created_at).toLocaleDateString()}` : ""}</p>
        </article>)}
      </div>}
    </section>

    {/* Experience */}
    {((profile?.internships && profile.internships.length > 0) || (profile?.affiliations && profile.affiliations.length > 0)) && <section id="experience" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>Experience</h2>
      <div className="mt-3 space-y-4">
        {profile?.affiliations?.map((item) => <div key={item.company_id} className="flex gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#efe9dc] font-bold text-[#756548]">{item.company_avatar_url ? <img src={sizedImage(item.company_avatar_url, 88)} alt="" className="h-full w-full object-cover" /> : (item.company_name || "C").slice(0, 1)}</span>
          <div><p className="font-bold">{item.role}</p><a href={`/u/${item.company_id}`} className="text-sm font-semibold text-[#4c6b3c] hover:underline">{item.company_name || "Company"}</a></div>
        </div>)}
        {profile?.internships?.map((item, index) => <div key={index} className="flex gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#efe9dc] font-bold text-[#756548]">{item.organization.slice(0, 1)}</span>
          <div><p className="font-bold">{item.role}</p><p className="text-sm text-[#55525b]">{item.organization}</p><p className="text-sm text-[#77747b]">{item.duration}</p></div>
        </div>)}
      </div>
    </section>}

    {/* Education */}
    {profile?.role !== "Client" && (profile?.institute || profile?.degree) && <section id="education" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>Education</h2>
      <div className="mt-3 flex gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#eef4e8] text-[#4c6b3c]"><GraduationCap className="h-6 w-6" /></span>
        <div>
          <p className="font-bold">{profile.institute?.replace("Other: ", "") || "Institute"}</p>
          <p className="text-sm text-[#55525b]">{[profile.degree?.replace("Other: ", ""), profile.semester ? `${profile.semester} semester` : null, typeof profile.cgpa === "number" ? `CGPA ${profile.cgpa.toFixed(2)}` : null].filter(Boolean).join(" · ")}</p>
          {profile.institute_verified && <p className="mt-1 text-xs font-bold text-[#2f5d3a]">Institute verified by email domain</p>}
        </div>
      </div>
    </section>}

    {/* Certifications */}
    {profile?.certifications && profile.certifications.length > 0 && <section id="certifications" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>Licenses &amp; certifications</h2>
      <div className="mt-3 space-y-4">{profile.certifications.map((item, index) => <div key={index} className="flex gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#efe9dc] text-[#756548]"><Award className="h-6 w-6" /></span>
        <div>
          <p className="font-bold">{item.name}</p>
          <p className="text-sm text-[#55525b]">{[item.issuer, item.issued ? `Issued ${item.issued}` : null].filter(Boolean).join(" · ")}</p>
          {item.credential_id && <p className="text-sm text-[#77747b]">Credential ID: {item.credential_id}</p>}
          {item.url && <a href={item.url} target="_blank" rel="noreferrer" className="mt-1 inline-block rounded-full border border-[#c9c4b8] px-3 py-1 text-xs font-bold text-[#55525b] hover:bg-[#fbf9f4]">Show credential</a>}
        </div>
      </div>)}</div>
    </section>}

    {/* Projects */}
    {profile?.projects && profile.projects.length > 0 && <section id="projects" className={`${sectionCard} scroll-mt-24`}>
      <h2 className={sectionTitle}>Projects</h2>
      <div className="mt-3 space-y-3">{profile.projects.map((item, index) => <article key={index} className="rounded-xl bg-[#fbf9f4] p-4"><h3 className="font-bold">{item.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#55525b]">{item.description}</p>{item.link && <a href={item.link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-bold text-[#4c6b3c] underline">View project</a>}</article>)}</div>
    </section>}

    {/* Skills + endorsements */}
    {profile && profileId && <div id="skills" className="scroll-mt-24"><ProfileRetention profileId={profileId} isOwn={isOwn} skills={profile.skills || []} /></div>}

    {/* People under a company */}
    {profile?.role === "Client" && profile.people && profile.people.length > 0 && <section className={sectionCard}>
      <h2 className={sectionTitle}>People</h2>
      <p className="mt-1 text-sm text-[#77747b]">Students who added this company to their profile.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{profile.people.map((person) => <a key={person.id} href={`/u/${person.id}`} className="flex items-center gap-3 rounded-xl bg-[#fbf9f4] p-4 hover:underline"><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eff0df] font-bold text-[#756548]">{person.avatar_url ? <img src={sizedImage(person.avatar_url, 88)} width={44} height={44} loading="lazy" alt="" className="h-full w-full object-cover" /> : person.name.slice(0, 1)}</span><span className="min-w-0"><strong className="block truncate">{person.name}</strong><span className="block truncate text-xs text-[#77747b]">{person.affiliation_role}{person.institute ? ` · ${person.institute.replace("Other: ", "")}` : ""}{person.city ? ` · ${person.city}` : ""}</span>{person.skills.length > 0 && <span className="block truncate text-xs text-[#77747b]">{person.skills.slice(0, 3).join(", ")}</span>}</span></a>)}</div>
    </section>}

    {/* Interests */}
    {profile?.interests && profile.interests.length > 0 && <section className={sectionCard}>
      <h2 className={sectionTitle}>Interests</h2>
      <p className="mt-1 text-sm text-[#77747b]">Companies and pages {isOwn ? "you follow" : "this member follows"}.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{profile.interests.map((item) => <a key={item.id} href={`/u/${item.username || item.id}`} className="flex items-center gap-3 rounded-xl bg-[#fbf9f4] p-3 hover:underline"><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#eff0df] font-bold text-[#756548]">{item.avatar_url ? <img src={sizedImage(item.avatar_url, 88)} alt="" className="h-full w-full object-cover" /> : (item.company_name || item.name).slice(0, 1)}</span><span className="min-w-0"><strong className="block truncate text-sm">{item.company_name || item.name}</strong><span className="block truncate text-xs text-[#77747b]">{[item.industry, item.city].filter(Boolean).join(" · ") || "Company"}</span></span></a>)}</div>
    </section>}

    {isOwn && <section id="applications" className="scroll-mt-24 rounded-xl border border-[#deddd8] bg-white p-5 shadow-sm">
      <h2 className="font-display text-xl font-bold">Applications</h2>
      <h3 className="mt-4 font-bold">Applicants to your posts ({applications.received.length})</h3>
      {applications.received.length === 0 ? <p className="mt-2 text-sm text-[#77747b]">No applications yet. When a student applies with their profile, they will appear here.</p> : <div className="mt-3 space-y-3">{applications.received.map((row) => <article key={row.id} className="rounded-xl bg-[#fbfaf7] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><a href={`/u/${row.applicant_id}`} className="font-bold hover:underline">{row.snapshot.name || "Student"}</a><p className="mt-1 text-xs text-[#77747b]">Applied to {row.post_title || row.post_type || "your post"}{row.created_at ? ` · ${new Date(row.created_at).toLocaleDateString()}` : ""}</p></div><div className="flex gap-2"><a href={`/u/${row.applicant_id}`} className="rounded-lg bg-[#eff0df] px-3 py-2 text-xs font-bold text-[#756548]">View profile</a><a href={`/messages?to=${row.applicant_id}`} className="rounded-lg bg-[#756548] px-3 py-2 text-xs font-bold text-white">Message</a></div></div>
        <p className="mt-2 text-sm text-[#55525b]">{[row.snapshot.degree?.replace("Other: ", ""), row.snapshot.semester ? `${row.snapshot.semester} semester` : null, row.snapshot.institute?.replace("Other: ", ""), row.snapshot.city, typeof row.snapshot.cgpa === "number" ? `CGPA ${row.snapshot.cgpa.toFixed(2)}` : null].filter(Boolean).join(" · ")}</p>
        {Array.isArray(row.snapshot.skills) && row.snapshot.skills.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{row.snapshot.skills.map((skill: string) => <span key={skill} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#756548] ring-1 ring-[#deddd8]">{skill}</span>)}</div>}
        {Array.isArray(row.snapshot.projects) && row.snapshot.projects.length > 0 && <p className="mt-2 text-sm text-[#55525b]">Projects: {row.snapshot.projects.map((item: any) => item.title).join(", ")}</p>}
        {Array.isArray(row.snapshot.internships) && row.snapshot.internships.length > 0 && <p className="mt-1 text-sm text-[#55525b]">Internships: {row.snapshot.internships.map((item: any) => `${item.role} at ${item.organization}`).join(", ")}</p>}
        {row.snapshot.work_wanted && <p className="mt-2 text-sm text-[#55525b]">Looking for: {row.snapshot.work_wanted}</p>}
      </article>)}</div>}
      <h3 className="mt-6 font-bold">Your applications ({applications.sent.length})</h3>
      {applications.sent.length === 0 ? <p className="mt-2 text-sm text-[#77747b]">{profile?.role === "Student" ? "You have not applied yet. Find a gig or project and apply with your profile." : "Company pages receive applications here."}</p> : <div className="mt-3 space-y-2">{applications.sent.map((row) => <p key={row.id} className="rounded-xl bg-[#fbfaf7] p-3 text-sm"><strong>{row.post_title || "Post"}</strong> · Applied{row.created_at ? ` on ${new Date(row.created_at).toLocaleDateString()}` : ""} · {row.status}</p>)}</div>}
    </section>}
    {profile?.role === "Client" && followState && followState.followers.length > 0 && <section className="rounded-xl border border-[#deddd8] bg-white p-5 shadow-sm"><h2 className="font-display text-xl font-bold">Followers</h2><div className="mt-3 flex flex-wrap gap-2">{followState.followers.map((follower) => <a key={follower.id} href={`/u/${follower.id}`} className="flex items-center gap-2 rounded-full bg-[#f4f3ec] py-1 pl-1 pr-3 text-xs font-bold hover:underline"><span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-[#eff0df] text-[#756548]">{follower.avatar_url ? <img src={sizedImage(follower.avatar_url, 48)} width={24} height={24} loading="lazy" alt="" className="h-full w-full object-cover" /> : follower.name.slice(0, 1)}</span>{follower.name}<span className="font-normal text-[#8b8890]">{follower.role === "Client" ? "Company" : follower.role}</span></a>)}</div></section>}
  </div>

  {/* Right rail */}
  <aside className="space-y-4 lg:sticky lg:top-24">
    <section className={sectionCard}>
      <h2 className="text-sm font-bold text-[#3d2f45]">Public profile &amp; URL</h2>
      <p className="mt-1 break-all text-sm text-[#55525b]">talaash.microx.tech/u/{profile?.username || profileId}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void copyLink()} className="inline-flex items-center gap-1.5 rounded-full border border-[#c9c4b8] px-3 py-1.5 text-xs font-bold text-[#55525b] hover:bg-[#fbf9f4]"><Copy className="h-3.5 w-3.5" />Copy link</button>
        {isOwn && <button type="button" onClick={() => setEditOpen(true)} className="rounded-full border border-[#c9c4b8] px-3 py-1.5 text-xs font-bold text-[#55525b] hover:bg-[#fbf9f4]">{profile?.username ? "Edit username" : "Claim username"}</button>}
      </div>
    </section>
    {profile?.suggestions && profile.suggestions.length > 0 && <section className={sectionCard}>
      <h2 className="flex items-center gap-2 text-sm font-bold text-[#3d2f45]"><Users className="h-4 w-4 text-[#756548]" />People also viewed</h2>
      <div className="mt-3 space-y-3">{profile.suggestions.map((person) => <div key={person.id} className="flex items-start gap-3">
        <a href={`/u/${person.username || person.id}`} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eff0df] font-bold text-[#756548]">{person.avatar_url ? <img src={sizedImage(person.avatar_url, 88)} alt="" className="h-full w-full object-cover" /> : person.name.slice(0, 1)}</a>
        <div className="min-w-0 flex-1">
          <a href={`/u/${person.username || person.id}`} className="block truncate text-sm font-bold hover:underline">{person.company_name || person.name}</a>
          <p className="line-clamp-2 text-xs leading-5 text-[#77747b]">{person.headline || [person.role === "Client" ? person.industry : person.degree?.replace("Other: ", ""), person.institute?.replace("Other: ", ""), person.city].filter(Boolean).join(" · ") || person.role}</p>
          <p className="text-[11px] font-semibold text-[#9b989e]">{person.reason || "People you may know"}</p>
          <a href={`/u/${person.username || person.id}`} className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#c9c4b8] px-3 py-1 text-xs font-bold text-[#55525b] hover:bg-[#fbf9f4]"><UserPlus className="h-3.5 w-3.5" />View profile</a>
        </div>
      </div>)}</div>
      <a href="/network" className="mt-4 block text-center text-sm font-bold text-[#4c6b3c] hover:underline">Show all in Network</a>
    </section>}
    <p className="px-2 text-xs leading-5 text-[#9b989e]">talaash. · Students and companies, one profile at a time.</p>
  </aside>
  </div>

  {/* Printable CV (Save as PDF) */}
  <div className="cv-print hidden">
    <h1>{displayName}</h1>
    <p>{headline}</p>
    <p>{[profile?.city, profile?.username ? `talaash.microx.tech/u/${profile.username}` : null, profile?.phone && (isOwn || profile.show_phone) ? profile.phone : null].filter(Boolean).join(" · ")}</p>
    {(profile?.description || profile?.bio) && <><h2>About</h2><p>{profile.description || profile.bio}</p></>}
    {profile?.skills && profile.skills.length > 0 && <><h2>Skills</h2><p>{profile.skills.join(", ")}</p></>}
    {profile?.services && profile.services.length > 0 && <><h2>Services</h2><p>{profile.services.join(", ")}</p></>}
    {profile?.internships && profile.internships.length > 0 && <><h2>Experience</h2>{profile.internships.map((item, index) => <p key={index}><strong>{item.role}</strong> — {item.organization} ({item.duration})</p>)}</>}
    {profile?.institute && <><h2>Education</h2><p>{profile.institute.replace("Other: ", "")}{profile.degree ? ` — ${profile.degree.replace("Other: ", "")}` : ""}{profile.semester ? `, ${profile.semester} semester` : ""}</p></>}
    {profile?.certifications && profile.certifications.length > 0 && <><h2>Licenses &amp; certifications</h2>{profile.certifications.map((item, index) => <p key={index}><strong>{item.name}</strong>{item.issuer ? ` — ${item.issuer}` : ""}{item.issued ? ` (${item.issued})` : ""}</p>)}</>}
    {profile?.projects && profile.projects.length > 0 && <><h2>Projects</h2>{profile.projects.map((item, index) => <p key={index}><strong>{item.title}</strong> — {item.description}{item.link ? ` (${item.link})` : ""}</p>)}</>}
  </div>
  </main></AppShell>;
}

function State({ text }: { text: string }) { return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6"><div className="text-center text-sm font-semibold text-slate-500"><LoaderCircle className="mx-auto mb-4 h-6 w-6 animate-spin text-emerald-700" />{text}</div></main>; }
