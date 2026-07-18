/**
 * sendSMS.ro DLR status codes (verified 2026-07-18 against
 * https://www.sendsms.ro/api/): 1=Delivered, 2=Undelivered, 4=Queued at
 * network, 8=Sent to network, 16=Failed at network, 32=Failed, 64=Filtered.
 * With report_mask=19 only 1/2/16 arrive, but all codes are mapped
 * defensively.
 */
export type DlrMappedStatus = 'sent' | 'delivered' | 'failed';

export const DLR_STATUS_MAP: Record<number, DlrMappedStatus> = {
1: 'delivered',
2: 'failed',
4: 'sent',
8: 'sent',
16: 'failed',
32: 'failed',
64: 'failed',
};

export function mapDlrStatus(code: number): DlrMappedStatus | null {
return DLR_STATUS_MAP[code] ?? null;
}

/**
 * Contract rank rule (plan skeleton, binding): pending < claimed < sent <
 * delivered, monotonic upgrades only; 'failed' applies only from <= sent.
 * States outside the chain (failed, failed_expired, skipped, cancelled) are
 * never modified by a DLR. This list is the single source of truth — the SQL
 * guard in src/db/repo/messages.ts consumes it too.
 */
export function allowedCurrentStatusesFor(
incoming: DlrMappedStatus,
): ('pending' | 'claimed' | 'sent')[] {
if (incoming === 'sent') {
  return ['pending', 'claimed'];
}
return ['pending', 'claimed', 'sent'];
}

export function canApplyDlr(current: string, incoming: DlrMappedStatus): boolean {
return (allowedCurrentStatusesFor(incoming) as string[]).includes(current);
}
