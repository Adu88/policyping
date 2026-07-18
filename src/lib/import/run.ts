import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { importRuns, organizations } from '@/db/schema';
import { parse24BrokerXls } from '@/lib/xls/parse24broker';
import { todayInBucharest, diffDays } from '@/lib/dates';
import { normalizePhone } from '@/lib/normalize';
import { loadExistingSnapshot } from './snapshot';
import { planImport } from './diff';
import { applyImportPlan, ImportBlockedError } from './apply';

export type ImportRunReport = {
importRunId: string; status: 'done' | 'failed';
report: { noi: number; actualizate: number; reinnoiri: number; deConfirmat: number; respinse: number;
  sugestiiExcludere: number; politeScurte: number; avertismentAcoperire: string | null; blocat: string[] | null };
};

export async function runImport(
orgId: string, db: Db,
opts: { storagePath: string; filename: string; uploadedBy: string; fetchFile: (p: string) => Promise<ArrayBuffer> },
): Promise<ImportRunReport> {
let runId: string;
try {
  const [run] = await db.insert(importRuns).values({
    orgId, filename: opts.filename, uploadedBy: opts.uploadedBy, status: 'running',
  }).returning({ id: importRuns.id });
  runId = run.id;
} catch (e: unknown) {
  // drizzle wraps PostgresError — the constraint name lives in e.cause.message
  const msg = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e);
  if (msg.includes('import_runs_org_running_uq')) throw new Error('un import rulează deja pentru această agenție');
  throw e;
}

const fail = async (rejects: unknown[], extra: Record<string, unknown> = {}) => {
  await db.update(importRuns).set({ status: 'failed', rejects, report: extra }).where(eq(importRuns.id, runId));
};

try {
  const buf = await opts.fetchFile(opts.storagePath);
  const parsed = parse24BrokerXls(buf);
  if (!parsed.ok) {
    await fail([{ reason: 'antet neconform', ...parsed.headerDiff }]);
    return { importRunId: runId, status: 'failed', report: emptyReport({ blocat: ['antet neconform'] }) };
  }

  const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
  const offsets: number[] = (org.settings as { offsets: number[] }).offsets;
  const today = todayInBucharest();
  const existing = await loadExistingSnapshot(orgId, db);
  const plan = planImport(parsed.rows, existing, today, Math.max(...offsets));

  let applied;
  try {
    applied = await applyImportPlan(orgId, db, plan, runId, offsets, today);
  } catch (e) {
    if (e instanceof ImportBlockedError) {
      await fail([], { blocat: e.reasons });
      return { importRunId: runId, status: 'failed', report: emptyReport({ blocat: e.reasons }) };
    }
    throw e;
  }

  const n = parsed.rows.length;
  // "Short policy" = validity so short the largest offset covers most of it —
// max(offsets) + ~25 days ≈ the spec's ≤1-month bucket for default [7,1] offsets.
const SHORT_POLICY_MARGIN_DAYS = 25;
const politeScurte = parsed.rows.filter(r => diffDays(r.start, r.end) <= Math.max(...offsets) + SHORT_POLICY_MARGIN_DAYS).length;
  const counts = {
    rowCount: n,
    nullPlatePct: n === 0 ? 0 : (parsed.rows.filter(r => r.plate == null).length / n) * 100,
    nullPhonePct: n === 0 ? 0 : (parsed.rows.filter(r => !normalizePhone(r.phoneRaw).e164).length / n) * 100,
  };
  const report = {
    noi: applied.created, actualizate: applied.updated, reinnoiri: applied.renewed,
    deConfirmat: plan.renewalsConfirm.length,
    respinse: plan.rejects.length + parsed.errors.length,
    sugestiiExcludere: plan.suppressionSuggestions.length,
    politeScurte,
    avertismentAcoperire: plan.coverageWarning
      ? `fișierul nu acoperă următoarele ${plan.coverageWarning.uncoveredDays} zile`
      : null,
    blocat: null,
  };
  await db.update(importRuns).set({
    status: 'done', counts, report,
    rejects: [...plan.rejects, ...parsed.errors],
  }).where(eq(importRuns.id, runId));
  return { importRunId: runId, status: 'done', report };
} catch (e) {
  await fail([{ reason: `eroare neașteptată: ${String(e)}` }]);
  throw e;
}
}

function emptyReport(over: Partial<ImportRunReport['report']>): ImportRunReport['report'] {
return { noi: 0, actualizate: 0, reinnoiri: 0, deConfirmat: 0, respinse: 0,
  sugestiiExcludere: 0, politeScurte: 0, avertismentAcoperire: null, blocat: null, ...over };
}
