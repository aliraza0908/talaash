// Logic mirror check via tsx-less approach: import compiled logic is TS, so
// assert source contains key English strings and no Roman Urdu.
import { readFileSync } from 'node:fs';
const src = readFileSync('lib/verification-checklist.ts','utf8') + readFileSync('app/verification/page.tsx','utf8');
for (const t of ['Verification checklist','Under review','Needs action','Upload card again','Contact support','Your progress'])
  if (!src.includes(t)) throw new Error('missing '+t);
if (/\b(hai|karein|tasveer|lagayein|jayega|kholein)\b/i.test(src)) throw new Error('Roman Urdu found');
console.log('verification checklist strings ok');
