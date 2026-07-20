'use client';
import { smsSegments } from '@/lib/sms-encoding';
import { transliterateForSms } from '@/lib/sms-encoding';
import { cn } from '@/lib/utils';

export function SegmentCounter({ text }: { text: string }) {
  const seg = smsSegments(transliterateForSms(text));
  const warn = seg.segments > 1;
  return (
    <p className={cn('text-xs', warn ? 'text-destructive' : 'text-muted-foreground')}>
      {seg.chars} caractere · {seg.segments} SMS ({seg.encoding === 'gsm7' ? 'GSM-7' : 'UCS-2'})
      {warn && ' — mesajul va costa mai mult; scurtați textul'}
    </p>
  );
}
