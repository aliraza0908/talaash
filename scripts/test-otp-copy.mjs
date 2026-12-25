// OTP copy/paste checks: email code selectable + in subject, entry paste.
import { readFileSync } from 'node:fs';
const tpl = readFileSync('lib/server/email-templates.ts','utf8');
const input = readFileSync('components/OtpInput.tsx','utf8');
const auth = readFileSync('app/auth/page.tsx','utf8');
const settings = readFileSync('app/settings/page.tsx','utf8');
const checks = [
 ['subject starts with code', tpl.includes('${code} is your Talaash')],
 ['preheader has code', tpl.includes('${code} — your Talaash code')],
 ['selectable code block', tpl.includes('user-select:all')],
 ['copy instruction English', tpl.includes('Long-press (or double-click) the code to copy it')],
 ['no separate digit boxes', !tpl.includes('const digits = code.split')],
 ['paste button clipboard', input.includes('navigator.clipboard.readText') && input.includes('Paste code')],
 ['paste event fills boxes', input.includes('onPaste')],
 ['auto-advance + backspace', input.includes('index + 1') && input.includes('Backspace')],
 ['autofill one-time-code', input.includes('autoComplete={index === 0 ? "one-time-code"')],
 ['extract from sentence', input.includes('extractOtp')],
 ['auth uses OtpInput twice', (auth.match(/<OtpInput/g)||[]).length===2],
 ['settings uses OtpInput', settings.includes('<OtpInput')],
];
let fail=0; for (const [n,ok] of checks){ console.log(ok?'PASS':'FAIL',n); if(!ok)fail++; }
// extract logic sanity
const extract=(t)=>{const d=t.replace(/\D/g,''); if(d.length===6)return d; const m=t.match(/\b(\d{6})\b/); return m?m[1]:d.slice(0,6);};
console.log(extract('Your code is 482913 expires')==='482913'?'PASS extract sentence':'FAIL extract');
console.log(extract('4 8 2 9 1 3')==='482913'?'PASS extract spaced':'FAIL spaced');
process.exit(fail?1:0);
