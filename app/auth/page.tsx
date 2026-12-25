"use client";

import Link from "next/link";
import { fetchWithTimeout } from "@/lib/client";
import { uploadStudentCard, uploadToCloudinary } from "@/lib/cloudinary";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LoaderCircle, Mail, Plus, UserRound, X } from "lucide-react";
import { Role } from "@/types";
import { signIn } from "next-auth/react";
import { BUSINESS_TYPES, DEGREES, INDUSTRIES, OTHER_PREFIX, SEMESTERS, UNIVERSITIES, universityForEmail } from "@/lib/profile-options";
import SuggestButton from "@/components/SuggestButton";
import { emailError, rollNumberError } from "@/lib/limits";

const roles: { name: Role; label: string; description: string }[] = [
  { name: "Student", label: "Student", description: "Show your profile, projects and skills. Apply with your profile." },
  { name: "Client", label: "Company", description: "Create a company page. Post gigs and projects, find students." }
];
const inputClass = "w-full rounded-[12px] border border-authInput bg-white px-4 py-3.5 text-authPlum placeholder:text-authPlaceholder outline-none ring-authSage/20 transition focus:border-authSage focus:ring-4";
type AuthForm = { name: string; email: string; password: string; confirmPassword: string; institute: string; degree: string; semester: string; cgpa: string; projectTitle: string; projectDescription: string; projectLink: string; internshipOrganization: string; internshipRole: string; internshipDuration: string; city: string; work: string; company: string; companyType: string; industry: string; description: string; intro: string; photo: File | null; verificationMethod: "email" | "card"; rollNumber: string; cardPhoto: File | null };
const emptyForm: AuthForm = { name: "", email: "", password: "", confirmPassword: "", institute: "", degree: "", semester: "", cgpa: "", projectTitle: "", projectDescription: "", projectLink: "", internshipOrganization: "", internshipRole: "", internshipDuration: "", city: "", work: "", company: "", companyType: "", industry: "", description: "", intro: "", photo: null, verificationMethod: "email", rollNumber: "", cardPhoto: null };

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [step, setStep] = useState(1);
  const [role, setRole] = useState<Role>("Student");
  const [form, setForm] = useState<AuthForm>(emptyForm);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [canResend, setCanResend] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const passwordScore = useMemo(() => [form.password.length >= 8, /[A-Z]/.test(form.password), /\d/.test(form.password), /[^A-Za-z0-9]/.test(form.password)].filter(Boolean).length, [form.password]);
  const validStudent = role !== "Student" || form.verificationMethod === "card" || !form.email || /\.(edu\.pk|ac\.pk)$/.test(form.email.split("@")[1] || "");
  const setField = (field: keyof AuthForm, value: string | File | null) => setForm((current) => ({ ...current, [field]: value }));

  // Draft preservation: typed signup details (never passwords) survive
  // a disconnect, refresh or accidental navigation.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("talaash-auth-draft");
      if (!raw) return;
      const draft = JSON.parse(raw) as { form?: Partial<AuthForm>; skills?: string[]; role?: Role; step?: number };
      if (draft.form) setForm((current) => ({ ...current, ...draft.form, password: "", confirmPassword: "", photo: null, cardPhoto: null }));
      if (Array.isArray(draft.skills)) setSkills(draft.skills.slice(0, 15));
      if (draft.role === "Student" || draft.role === "Client") setRole(draft.role);
      if (draft.step && draft.step > 1) setStep(Math.min(draft.step, 3));
    } catch { /* corrupted draft: start clean */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      const { password: _p, confirmPassword: _c, photo: _ph, cardPhoto: _card, ...safe } = form;
      localStorage.setItem("talaash-auth-draft", JSON.stringify({ form: safe, skills, role, step }));
    } catch { /* storage unavailable */ }
  }, [form, skills, role, step]);

  // Referral invite (?ref=CODE from /r/CODE): remember it so signup is
  // attributed even if the visitor browses first and registers later.
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref) localStorage.setItem("talaash-referral-code", ref.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16));
    } catch { /* storage unavailable */ }
  }, []);

  // The /auth/callback route sends users back here with ?error= when an email
  // confirmation (or password reset) link is invalid or has expired.
  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get("error");
    if (!authError) return;
    setMode("login");
    if (authError === "confirmation") { setError("That email link is invalid or has expired. Enter your email and resend a fresh confirmation link."); setCanResend(true); }
    else setError("Something went wrong with that email link. Please try again.");
  }, []);

  function addSkill(event?: FormEvent) { event?.preventDefault(); const skill = skillInput.trim().slice(0, 40); if (skill && !skills.includes(skill) && skills.length < 15) setSkills((current) => [...current, skill].slice(0, 15)); setSkillInput(""); }
  useEffect(() => {
    if (step === 2 && role === "Student" && !form.institute) {
      const match = universityForEmail(form.email);
      if (match) setField("institute", match.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, role]);
  function nextStep() { setError("");
    if (step === 2 && role === "Student" && form.cgpa.trim()) {
      const cgpa = Number(form.cgpa);
      if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 4) { setError("CGPA must be between 0.00 and 4.00."); return; }
    }
    if (step === 2 && role === "Student" && (form.projectTitle.trim() || form.projectDescription.trim()) && (!form.projectTitle.trim() || !form.projectDescription.trim())) { setError("Add both a project title and a short description, or leave the project empty."); return; }
    if (step === 2 && role === "Student" && (form.internshipOrganization.trim() || form.internshipRole.trim() || form.internshipDuration.trim()) && (!form.internshipOrganization.trim() || !form.internshipRole.trim() || !form.internshipDuration.trim())) { setError("Add internship organization, role and duration, or leave it empty."); return; }
    if (step === 2 && role === "Student" && form.verificationMethod === "card") {
      const rollInvalid = rollNumberError(form.rollNumber);
      if (!form.institute || !form.degree || !form.semester) { setError("Choose your institute, degree and semester."); return; }
      if (rollInvalid) { setError(rollInvalid); return; }
      if (!form.cardPhoto) { setError("Please upload a photo of your student card."); return; }
    } const badEmail = form.email ? emailError(form.email) : null; if (step === 1 && badEmail) { setError(badEmail); return; } if (step === 1 && (!form.name.trim() || !form.email || form.password.length < 8 || form.password !== form.confirmPassword || !validStudent)) { setError(form.password !== form.confirmPassword ? "Passwords do not match." : !validStudent ? "Students need a .edu.pk or .ac.pk email." : "Please complete the required fields."); return; } setStep((current) => Math.min(current + 1, 3)); }
  async function submitAuth(event: FormEvent) {
    event.preventDefault(); setError(""); const badEmail = emailError(form.email); if (badEmail) { setError(badEmail); return; } setCanResend(false); setLoading(true);
    try {
      if (mode === "login") {
        const result = await signIn("credentials", { email: form.email, password: form.password, redirect: false });
        if (result?.error) {
          if (/EMAIL_NOT_VERIFIED/i.test(result.error)) { setCanResend(true); setOtpStep(true); setError("Your email is not verified yet. Enter the 6-digit code we sent you, or resend a fresh code."); }
          else setError("Wrong email or password.");
          return;
        }
        const callback = new URLSearchParams(window.location.search).get("callbackUrl"); router.push(callback && callback.startsWith("/") && !callback.startsWith("//") ? callback : "/feed"); router.refresh(); return;
      }
      let studentCardRef: { upload_id: string; token: string } | undefined;
      if (role === "Student" && form.verificationMethod === "card") {
        if (!form.cardPhoto) { setError("Please upload a photo of your student card."); setLoading(false); return; }
        try { studentCardRef = await uploadStudentCard(form.cardPhoto); }
        catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "Your student card could not be uploaded."); setLoading(false); return; }
      }
      let avatarUrl: string | undefined;
      if (form.photo) {
        try { avatarUrl = await uploadToCloudinary(form.photo); }
        catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "Profile photo could not be uploaded."); return; }
      }
      const response = await fetchWithTimeout("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.name, email: form.email, password: form.password, role, institute: role === "Client" ? undefined : form.institute, degree: role === "Client" ? undefined : form.degree, semester: role === "Client" ? undefined : form.semester, city: form.city, skills, bio: form.intro, work_wanted: form.work, company_name: role === "Client" ? form.company : undefined, company_type: role === "Client" ? form.companyType : undefined, industry: role === "Client" ? form.industry : undefined, description: form.description, avatar_url: avatarUrl, cgpa: role === "Student" && form.cgpa.trim() ? Number(form.cgpa) : undefined, projects: role === "Student" && form.projectTitle.trim() ? [{ title: form.projectTitle, description: form.projectDescription, link: form.projectLink || null }] : undefined, internships: role === "Student" && form.internshipOrganization.trim() ? [{ organization: form.internshipOrganization, role: form.internshipRole, duration: form.internshipDuration }] : undefined, verification_method: role === "Student" ? form.verificationMethod : undefined, roll_number: role === "Student" && form.verificationMethod === "card" ? form.rollNumber : undefined, student_card_upload_id: studentCardRef?.upload_id, student_card_token: studentCardRef?.token, referral_code: (() => { try { return localStorage.getItem("talaash-referral-code") || undefined; } catch { return undefined; } })(), device_id: (() => { try { let id = localStorage.getItem("talaash-device-id"); if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("talaash-device-id", id); } return id; } catch { return undefined; } })() }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setError(payload.error || "Account could not be created."); return; }
      setMessage(`We sent a 6-digit verification code to ${form.email}. Enter it below to activate your account.`);
      setCanResend(true); setOtpStep(true);
    } catch { setError("Something went wrong. Please try again."); } finally { setLoading(false); }
  }
  async function verifyOtpCode(event: FormEvent) {
    event.preventDefault(); setError("");
    const code = otpCode.trim();
    if (!/^\d{6}$/.test(code)) { setError("Enter the 6-digit code from your email."); return; }
    setOtpLoading(true);
    const response = await fetchWithTimeout("/api/auth/verify-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.email, code }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { setOtpLoading(false); setError(payload.error || "That code could not be verified."); return; }
    const login = await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    setOtpLoading(false);
    if (login?.error) { setMessage("Email verified. Please log in with your password."); setOtpStep(false); setMode("login"); return; }
    localStorage.removeItem("talaash-auth-draft"); setMessage("Email verified. Welcome to Talaash.");
    const callback = new URLSearchParams(window.location.search).get("callbackUrl"); router.push(callback && callback.startsWith("/") && !callback.startsWith("//") ? callback : "/feed"); router.refresh();
  }
  function switchMode(nextMode: "signup" | "login") { setMode(nextMode); setStep(1); setError(""); setMessage(""); setCanResend(false); setOtpStep(false); setOtpCode(""); setResetStep(0); setResetCode(""); setResetPassword(""); setResetConfirm(""); }
  function startReset() { setError(""); setMessage(""); setResetEmail(form.email); setResetStep(1); }
  async function requestResetCode(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    const email = resetEmail.trim();
    const badResetEmail = emailError(email); if (badResetEmail) { setError(badResetEmail); return; }
    setResetLoading(true);
    try {
      const response = await fetchWithTimeout("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setError(payload.error || "Reset code could not be sent. Please try again."); return; }
      setMessage(payload.message || `If an account exists for ${email}, we sent a 6-digit reset code. Enter it below with your new password.`);
      setResetStep(2);
    } catch { setError("Something went wrong. Please try again."); } finally { setResetLoading(false); }
  }
  async function submitReset(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    const code = resetCode.trim();
    if (!/^\d{6}$/.test(code)) { setError("Enter the 6-digit code from your email."); return; }
    if (resetPassword.length < 8) { setError("New password must be at least 8 characters."); return; }
    if (resetPassword !== resetConfirm) { setError("Passwords do not match."); return; }
    setResetLoading(true);
    try {
      const response = await fetchWithTimeout("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: resetEmail.trim(), code, newPassword: resetPassword }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setError(payload.error || "Password could not be reset. Check the code and try again."); return; }
      setResetStep(0); setResetCode(""); setResetPassword(""); setResetConfirm("");
      setField("email", resetEmail.trim()); setField("password", "");
      setMode("login");
      setMessage("Password reset. Log in with your new password.");
    } catch { setError("Something went wrong. Please try again."); } finally { setResetLoading(false); }
  }
  async function resendConfirmation() {
    if (!form.email) { setError("Enter your email first."); return; }
    setResendLoading(true); setError("");
    const response = await fetchWithTimeout("/api/auth/resend-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.email }) });
    const payload = await response.json().catch(() => ({}));
    setResendLoading(false);
    if (!response.ok) setError(payload.error || "Code could not be resent.");
    else { setMessage("A fresh 6-digit code was sent. Please check your inbox (and spam folder)."); setOtpStep(true); }
  }

  return <main className="grid min-h-screen bg-white [color-scheme:light] lg:grid-cols-[.9fr_1.1fr]">
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="hidden bg-gradient-to-br from-authPlum via-authPlum to-authGreenDark p-12 text-white lg:flex lg:flex-col lg:justify-between"><div><Link href="/" className="font-display text-2xl font-bold">talash<span className="text-sageLight">.</span></Link><div className="mt-32 max-w-md"><p className="mb-5 text-xs font-bold uppercase tracking-[.2em] text-sageLight">A better first step</p><h1 className="font-display text-6xl font-bold leading-[.95] text-white">Your next opportunity starts here.</h1><p className="mt-8 text-lg leading-8 text-white/80">One profile, a whole community of people invested in what you can become.</p></div></div><p className="text-sm text-white/75">Built for Pakistan's students and fresh graduates.</p></motion.div>
    <div className="flex items-center justify-center bg-white px-4 py-8 sm:px-10 sm:py-12"><div className="w-full max-w-xl rounded-2xl border border-authBorder bg-white p-5 shadow-auth sm:p-8 lg:p-10"><Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-authMuted transition hover:text-authPlum lg:hidden"><ArrowLeft className="h-4 w-4" /> Back to Talash</Link>
      <div className="mb-8"><div className="mb-6 flex gap-1 rounded-xl bg-[#efece7] p-1 text-sm font-semibold"><button type="button" onClick={() => switchMode("signup")} className={`flex-1 rounded-lg py-2.5 transition ${mode === "signup" ? "bg-authPlum text-white shadow-sm" : "text-authPlum"}`}>Create account</button><button type="button" onClick={() => switchMode("login")} className={`flex-1 rounded-lg py-2.5 transition ${mode === "login" ? "bg-authPlum text-white shadow-sm" : "text-authPlum"}`}>Log in</button></div><h2 className="font-display text-4xl font-bold text-authPlum">{mode === "signup" ? "Let’s get you in." : "Welcome back."}</h2><p className="mt-3 text-authMuted">{mode === "signup" ? "Build a profile people can remember." : "Use your email and password to continue."}</p></div>
      {mode === "signup" && <div className="mb-8"><div className="mb-2 flex justify-between text-xs font-bold text-authMuted"><span>Step {step} of 3</span><span>{Math.round(step / 3 * 100)}%</span></div><div className="h-2 overflow-hidden rounded-full bg-authTrack"><motion.div className="h-full rounded-full bg-authSage" animate={{ width: `${step / 3 * 100}%` }} /></div></div>}
      {message && <div className="mb-5 rounded-xl border border-authSage/30 bg-authSelected p-4 text-sm font-semibold text-authGreen">{message}</div>}
      {otpStep && <form onSubmit={verifyOtpCode} className="mb-6 rounded-2xl border border-authSage/40 bg-authSelected p-5"><label className="block text-sm font-bold text-authPlum">Verification code<input maxLength={6} value={otpCode} onChange={(event) => setOtpCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={`${inputClass} mt-2 text-center text-2xl font-bold tracking-[.4em]`} /></label><p className="mt-2 text-xs text-authMuted">Enter the 6-digit code sent to {form.email || "your email"}. This proves the email is really yours.</p><button disabled={otpLoading} className="mt-4 flex w-full items-center justify-center rounded-xl bg-authGreen py-3.5 font-semibold text-white transition hover:bg-authGreenDark disabled:opacity-60">{otpLoading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : "Verify code and continue"}</button></form>}
      {mode === "login" && resetStep === 1 && <form onSubmit={requestResetCode} className="mb-6 rounded-2xl border border-authSage/40 bg-authSelected p-5"><p className="mb-3 text-sm font-bold text-authPlum">Reset your password</p><label className="block text-sm font-bold text-authPlum">Email address<input required type="email" autoComplete="email" maxLength={254} value={resetEmail} onChange={(event) => setResetEmail(event.target.value)} placeholder="you@example.com" className={`${inputClass} mt-2`} />{resetEmail && emailError(resetEmail) && <small className="mt-2 block text-red-600">{emailError(resetEmail)}</small>}</label><p className="mt-2 text-xs text-authMuted">We will email you a 6-digit code to set a new password.</p>{error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}<button disabled={resetLoading} className="mt-4 flex w-full items-center justify-center rounded-xl bg-authGreen py-3.5 font-semibold text-white transition hover:bg-authGreenDark disabled:opacity-60">{resetLoading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : "Send reset code"}</button><button type="button" onClick={() => { setResetStep(0); setError(""); }} className="mt-3 w-full py-1 text-sm font-semibold text-authMuted">Back to log in</button></form>}
      {mode === "login" && resetStep === 2 && <form onSubmit={submitReset} className="mb-6 rounded-2xl border border-authSage/40 bg-authSelected p-5"><p className="mb-3 text-sm font-bold text-authPlum">Enter code and new password</p><label className="block text-sm font-bold text-authPlum">Reset code<input maxLength={6} value={resetCode} onChange={(event) => setResetCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={`${inputClass} mt-2 text-center text-2xl font-bold tracking-[.4em]`} /></label><p className="mt-2 text-xs text-authMuted">Enter the 6-digit code sent to {resetEmail || "your email"} (check spam too).</p><label className="mt-4 block text-sm font-bold text-authPlum">New password<input required type="password" autoComplete="new-password" minLength={8} maxLength={72} value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} placeholder="At least 8 characters" className={`${inputClass} mt-2`} /></label><label className="mt-4 block text-sm font-bold text-authPlum">Confirm new password<input required type="password" autoComplete="new-password" minLength={8} maxLength={72} value={resetConfirm} onChange={(event) => setResetConfirm(event.target.value)} placeholder="Repeat new password" className={`${inputClass} mt-2`} /></label>{error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}<button disabled={resetLoading} className="mt-4 flex w-full items-center justify-center rounded-xl bg-authGreen py-3.5 font-semibold text-white transition hover:bg-authGreenDark disabled:opacity-60">{resetLoading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : "Reset password"}</button><button type="button" disabled={resetLoading} onClick={() => setResetStep(1)} className="mt-3 w-full py-1 text-sm font-semibold text-authMuted">Resend code</button><button type="button" onClick={() => { setResetStep(0); setError(""); setMessage(""); }} className="w-full py-1 text-sm font-semibold text-authMuted">Back to log in</button></form>}
      <form onSubmit={submitAuth}><AnimatePresence mode="wait"><motion.div key={`${mode}-${step}`} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: .2 }}>{mode === "login" ? <LoginFields form={form} setField={setField} showPassword={showPassword} setShowPassword={setShowPassword} /> : step === 1 ? <AccountFields form={form} setField={setField} role={role} setRole={setRole} showPassword={showPassword} setShowPassword={setShowPassword} passwordScore={passwordScore} /> : step === 2 ? <DetailsFields role={role} form={form} setField={setField} skills={skills} skillInput={skillInput} setSkillInput={setSkillInput} addSkill={addSkill} setSkills={setSkills} /> : <OptionalFields form={form} setField={setField} role={role} skills={skills} />}</motion.div></AnimatePresence>
        {error && resetStep === 0 && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        {canResend && <button type="button" disabled={resendLoading} onClick={resendConfirmation} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-authSage bg-authSelected py-3 text-sm font-bold text-authGreen transition hover:border-authGreen disabled:cursor-not-allowed disabled:opacity-60">{resendLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Resend verification code</button>}
        {mode === "login" && resetStep === 0 && <button type="button" onClick={startReset} className="mt-4 text-sm font-bold text-authGreen">Forgot password?</button>}
        {mode === "signup" && step < 3 ? <button type="button" onClick={nextStep} className="mt-6 w-full rounded-xl bg-authGreen py-4 font-semibold text-white transition hover:bg-authGreenDark active:scale-[.99]">Continue <ArrowRight className="ml-1 inline h-4 w-4" /></button> : <button disabled={loading} className="mt-6 flex w-full items-center justify-center rounded-xl bg-authGreen py-4 font-semibold text-white transition hover:bg-authGreenDark active:scale-[.99] disabled:cursor-not-allowed disabled:bg-authTrack disabled:text-authMuted">{loading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : mode === "login" ? "Log in" : "Create account"}</button>}
        {mode === "signup" && step === 3 && <button type="button" onClick={() => setStep(3)} className="mt-3 w-full py-2 text-sm font-semibold text-authMuted">Skip for now</button>}
      </form>
    </div></div>
  </main>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="mb-4 block text-sm font-semibold text-[#2d2733]">{label}{children}</label>; }
function AccountFields({ form, setField, role, setRole, showPassword, setShowPassword, passwordScore }: { form: AuthForm; setField: (field: keyof AuthForm, value: string | File | null) => void; role: Role; setRole: (role: Role) => void; showPassword: boolean; setShowPassword: (show: boolean) => void; passwordScore: number }) { return <><div className="mb-5 grid gap-3 sm:grid-cols-2">{roles.map((item) => <button type="button" key={item.name} onClick={() => setRole(item.name)} className={`rounded-xl border p-3 text-left transition hover:-translate-y-0.5 ${role === item.name ? "border-authSage bg-authSelected" : "border-authBorder bg-white hover:border-authSage/70"}`}><span className={`mb-2 flex h-5 w-5 items-center justify-center rounded-full border ${role === item.name ? "border-authGreen bg-authGreen text-white" : "border-authInput bg-white"}`}>{role === item.name && <Check className="h-3 w-3" />}</span><strong className="block text-sm text-authPlum">{item.label}</strong><small className="text-xs text-authMuted">{item.description}</small></button>)}</div>{role === "Student" && <div className="mb-5"><p className="mb-2 text-sm font-semibold text-[#2d2733]">Verification</p><div className="grid gap-3 sm:grid-cols-2">{([["email", "University email", "Create your account with your university email."], ["card", "Student card", "Upload a photo of your student card — it confirms you are a real student and builds trust with companies. Your account will be activated after verification."]] as const).map(([value, label, text]) => <button type="button" key={value} onClick={() => setField("verificationMethod", value)} className={`rounded-xl border p-3 text-left transition ${form.verificationMethod === value ? "border-authSage bg-authSelected" : "border-authBorder bg-white"}`}><strong className="block text-sm text-authPlum">{label}</strong><small className="text-xs text-authMuted">{text}</small></button>)}</div></div>}<Field label="Full name"><input required autoComplete="name" maxLength={60} value={form.name} onChange={(event) => setField("name", event.target.value)} className={inputClass} placeholder="Your full name" /></Field><Field label="Email address"><input required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event) => setField("email", event.target.value)} className={inputClass} placeholder={role === "Student" && form.verificationMethod === "email" ? "you@university.edu.pk" : "you@example.com"} />{form.email && emailError(form.email) ? <small className="mt-2 block text-red-600">{emailError(form.email)}</small> : !validEmail(role, form.email, form.verificationMethod) && <small className="mt-2 block text-red-600">Students need a .edu.pk or .ac.pk email.</small>}</Field><PasswordField label="Password" value={form.password} onChange={(value) => setField("password", value)} visible={showPassword} setVisible={setShowPassword} /><div className="mb-4"><div className="flex gap-1">{[1, 2, 3, 4].map((level) => <div key={level} className={`h-1.5 flex-1 rounded-full ${level <= passwordScore ? "bg-authSage" : "bg-authTrack"}`} />)}</div><p className="mt-1 text-xs text-authMuted">Use 8+ characters, a number, uppercase, and symbol.</p></div><PasswordField label="Confirm password" value={form.confirmPassword} onChange={(value) => setField("confirmPassword", value)} visible={showPassword} setVisible={setShowPassword} /></>; }
function PasswordField({ label, value, onChange, visible, setVisible }: { label: string; value: string; onChange: (value: string) => void; visible: boolean; setVisible: (visible: boolean) => void }) { return <Field label={label}><div className="relative"><input required autoComplete="current-password" minLength={8} maxLength={72} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} className={`${inputClass} pr-12`} placeholder="At least 8 characters" /><button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-authMuted">{visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></div></Field>; }
function LoginFields({ form, setField, showPassword, setShowPassword }: { form: AuthForm; setField: (field: keyof AuthForm, value: string | File | null) => void; showPassword: boolean; setShowPassword: (show: boolean) => void }) { return <><Field label="Email address"><div className="relative"><Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-authMuted" /><input required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event) => setField("email", event.target.value)} className={`${inputClass} pl-11`} placeholder="you@example.com" /></div>{form.email && emailError(form.email) && <small className="mt-2 block text-red-600">{emailError(form.email)}</small>}</Field><PasswordField label="Password" value={form.password} onChange={(value) => setField("password", value)} visible={showPassword} setVisible={setShowPassword} /></>; }
function DetailsFields({ role, form, setField, skills, skillInput, setSkillInput, addSkill, setSkills }: { role: Role; form: AuthForm; setField: (field: keyof AuthForm, value: string | File | null) => void; skills: string[]; skillInput: string; setSkillInput: (value: string) => void; addSkill: (event?: FormEvent) => void; setSkills: (skills: string[]) => void }) {
  const [otherInstitute, setOtherInstitute] = useState(form.institute.startsWith(OTHER_PREFIX) ? form.institute.slice(OTHER_PREFIX.length) : "");
  const [otherDegree, setOtherDegree] = useState(form.degree.startsWith(OTHER_PREFIX) ? form.degree.slice(OTHER_PREFIX.length) : "");
  const emailMatch = role === "Student" ? universityForEmail(form.email) : null;
  if (role === "Client") return <>
    <Field label="Company / startup name"><input required minLength={2} maxLength={80} autoComplete="organization" value={form.company} onChange={(event) => setField("company", event.target.value)} className={inputClass} placeholder="e.g. Micro X" /></Field>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Business type"><select required value={form.companyType} onChange={(event) => setField("companyType", event.target.value)} className={inputClass}><option value="">Select business type</option>{BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
      <Field label="Industry"><select value={form.industry} onChange={(event) => setField("industry", event.target.value)} className={inputClass}><option value="">Select industry</option>{INDUSTRIES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
    </div>
    <Field label="City"><input autoComplete="address-level2" maxLength={80} value={form.city} onChange={(event) => setField("city", event.target.value)} className={inputClass} placeholder="Sahiwal" /></Field>
    <Field label="Short description"><textarea maxLength={500} value={form.description} onChange={(event) => setField("description", event.target.value)} className={`${inputClass} min-h-32 resize-none`} placeholder="What does your business do, and what help do you need?" /><span className="mt-2 flex items-start justify-between gap-3"><SuggestButton payload={{ kind: "client", name: form.company, business_type: form.companyType, industry: form.industry, city: form.city, keywords: form.work }} onSuggest={(text) => setField("description", text)} className="text-authGreen" /><small className="text-xs text-authMuted">{form.description.length}/500</small></span></Field>
  </>;
  return <>
    <Field label="Institute / university">
      <select required value={form.institute.startsWith(OTHER_PREFIX) ? "__other" : form.institute} onChange={(event) => setField("institute", event.target.value === "__other" ? OTHER_PREFIX + otherInstitute : event.target.value)} className={inputClass}>
        <option value="">Select your institute</option>
        {UNIVERSITIES.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}
        <option value="__other">Other (write its name)</option>
      </select>
      {form.institute.startsWith(OTHER_PREFIX) && <input required maxLength={80} value={otherInstitute} onChange={(event) => { setOtherInstitute(event.target.value); setField("institute", OTHER_PREFIX + event.target.value); }} className={`${inputClass} mt-2`} placeholder="Institute name (80 characters max)" />}
      {emailMatch && <small className="mt-2 block text-authGreen">Your email domain matches {emailMatch.name.split(" — ")[0]} — selecting it verifies your institute.</small>}
    </Field>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Degree / program">
        <select required value={form.degree.startsWith(OTHER_PREFIX) ? "__other" : form.degree} onChange={(event) => setField("degree", event.target.value === "__other" ? OTHER_PREFIX + otherDegree : event.target.value)} className={inputClass}>
          <option value="">Select your degree</option>
          {DEGREES.map((d) => <option key={d} value={d}>{d}</option>)}
          <option value="__other">Other (write it)</option>
        </select>
        {form.degree.startsWith(OTHER_PREFIX) && <input required maxLength={60} value={otherDegree} onChange={(event) => { setOtherDegree(event.target.value); setField("degree", OTHER_PREFIX + event.target.value); }} className={`${inputClass} mt-2`} placeholder="Degree name (60 characters max)" />}
      </Field>
      <Field label="Current semester">
        <select value={form.semester} onChange={(event) => setField("semester", event.target.value)} className={inputClass}>
          <option value="">Select semester</option>
          {SEMESTERS.map((sem) => <option key={sem} value={sem}>{sem} semester</option>)}
        </select>
      </Field>
    </div>
    {role === "Student" && form.verificationMethod === "card" && <><Field label="Roll number"><input required maxLength={30} value={form.rollNumber} onChange={(event) => setField("rollNumber", event.target.value.toUpperCase())} className={inputClass} placeholder="FA24-BSE-105" />{form.rollNumber && rollNumberError(form.rollNumber) && <small className="mt-2 block text-red-600">{rollNumberError(form.rollNumber)}</small>}</Field><div className="mb-5 rounded-2xl border border-dashed border-authSage bg-authSelected p-5 text-center"><p className="text-sm font-semibold text-authPlum">Upload a photo of your student card</p><p className="mt-1 text-xs text-authMuted">Your account will be activated after verification.</p><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setField("cardPhoto", event.target.files?.[0] || null)} className="mt-4 block w-full text-xs text-authMuted" />{form.cardPhoto && <p className="mt-2 text-xs font-semibold text-authGreen">{form.cardPhoto.name}</p>}</div></>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="City"><input required autoComplete="address-level2" maxLength={80} value={form.city} onChange={(event) => setField("city", event.target.value)} className={inputClass} placeholder="Lahore" /></Field>
      <Field label="CGPA (optional)"><input type="number" min={0} max={4} step={0.01} value={form.cgpa} onChange={(event) => setField("cgpa", event.target.value)} className={inputClass} placeholder="3.50" />{form.cgpa && (Number(form.cgpa) < 0 || Number(form.cgpa) > 4 || !Number.isFinite(Number(form.cgpa))) && <small className="mt-2 block text-red-600">CGPA must be between 0.00 and 4.00.</small>}</Field>
    </div>
    <div className="mb-5 rounded-2xl border border-authBorder bg-[#fbfaf7] p-4">
      <p className="mb-1 text-sm font-bold text-authPlum">One project (optional)</p>
      <p className="mb-3 text-xs text-authMuted">Your profile works as your CV. You can add up to 5 projects later.</p>
      <Field label="Project title"><input maxLength={80} value={form.projectTitle} onChange={(event) => setField("projectTitle", event.target.value)} className={inputClass} placeholder="e.g. Hostel booking app" /></Field>
      <Field label="Project description"><textarea maxLength={300} value={form.projectDescription} onChange={(event) => setField("projectDescription", event.target.value)} className={`${inputClass} min-h-20 resize-none`} placeholder="What did you build, and with what?" /></Field>
      <Field label="Project link (optional)"><input maxLength={300} value={form.projectLink} onChange={(event) => setField("projectLink", event.target.value)} className={inputClass} placeholder="https://github.com/you/project" /></Field>
    </div>
    <div className="mb-5 rounded-2xl border border-authBorder bg-[#fbfaf7] p-4">
      <p className="mb-1 text-sm font-bold text-authPlum">One internship (optional)</p>
      <p className="mb-3 text-xs text-authMuted">You can add up to 5 internships later.</p>
      <Field label="Organization"><input maxLength={80} value={form.internshipOrganization} onChange={(event) => setField("internshipOrganization", event.target.value)} className={inputClass} placeholder="e.g. Micro X" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role"><input maxLength={60} value={form.internshipRole} onChange={(event) => setField("internshipRole", event.target.value)} className={inputClass} placeholder="e.g. Web intern" /></Field>
        <Field label="Duration"><input maxLength={40} value={form.internshipDuration} onChange={(event) => setField("internshipDuration", event.target.value)} className={inputClass} placeholder="e.g. Jun-Aug 2026" /></Field>
      </div>
    </div>
    <Field label="Skills (max 15)"><div className="flex gap-2"><input maxLength={40} value={skillInput} onChange={(event) => setSkillInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addSkill(); } }} className={inputClass} placeholder="Add a skill" /><button type="button" onClick={() => addSkill()} className="rounded-xl bg-authSelected px-4 text-authGreen"><Plus className="h-5 w-5" /></button></div><div className="mt-2 flex flex-wrap gap-2">{skills.map((skill) => <button type="button" key={skill} onClick={() => setSkills(skills.filter((item) => item !== skill))} className="rounded-full bg-authSelected px-3 py-1 text-xs font-semibold text-authGreen">{skill} <X className="ml-1 inline h-3 w-3" /></button>)}</div></Field>
    <Field label="What work do you want?"><textarea maxLength={500} value={form.work} onChange={(event) => setField("work", event.target.value)} className={`${inputClass} min-h-24 resize-none`} placeholder="The kind of projects you want to take on" /><small className="mt-1 block text-right text-xs text-authMuted">{form.work.length}/500</small></Field>
  </>;
}
function OptionalFields({ form, setField, role, skills }: { form: AuthForm; setField: (field: keyof AuthForm, value: string | File | null) => void; role?: Role; skills?: string[] }) { return <><div className="mb-5 rounded-2xl border border-dashed border-authSage bg-authSelected p-5 text-center"><UserRound className="mx-auto h-8 w-8 text-authSage" /><p className="mt-2 text-sm font-semibold text-authPlum">{role === "Client" ? "Add your company logo / photo" : "Add a profile photo"}</p><p className="mt-1 text-xs text-authMuted">Optional. You can add one later.</p><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setField("photo", event.target.files?.[0] || null)} className="mt-4 block w-full text-xs text-authMuted" /></div><Field label="Short intro"><textarea maxLength={500} value={form.intro} onChange={(event) => setField("intro", event.target.value)} className={`${inputClass} min-h-36 resize-none`} placeholder="A few words about what you make and care about" /><span className="mt-2 flex items-start justify-between gap-3"><SuggestButton payload={{ kind: role === "Client" ? "client" : "student", name: role === "Client" ? form.company : form.name, business_type: form.companyType, industry: form.industry, city: form.city, keywords: skills && skills.length ? skills : form.work }} onSuggest={(text) => setField("intro", text)} className="text-authGreen" /><small className="text-xs text-authMuted">{form.intro.length}/500</small></span></Field></>; }
function validEmail(role: Role, email: string, method?: string) { return role !== "Student" || method === "card" || !email || /\.(edu\.pk|ac\.pk)$/.test(email.split("@")[1] || ""); }
function getAuthError(error: string) { if (/email not confirmed/i.test(error)) return "Your email is not confirmed yet. Please open the confirmation link in your inbox — or resend it with the button below."; if (/invalid login credentials/i.test(error)) return "Wrong password or email."; if (/user not found|email not found/i.test(error)) return "No account was found with this email."; if (/already registered|already exists/i.test(error)) return "An account with this email already exists."; return error; }
