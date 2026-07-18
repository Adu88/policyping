'use client';
import { smsSegments } from '@/lib/sms-encoding';
import { transliterateForSms } from '@/lib/sms-encoding';

export function SegmentCounter({ text }: { text: string }) {
const seg = smsSegments(transliterateForSms(text));
const warn = seg.segments > 1;
return (
  <p className={`text-xs ${warn ? 'text-red-600' : 'text-gray-500'}`}>
    {seg.chars} caractere · {seg.segments} SMS ({seg.encoding === 'gsm7' ? 'GSM-7' : 'UCS-2'})
    {warn && ' — mesajul va costa mai mult; scurtați textul'}
  </p>
);
}
