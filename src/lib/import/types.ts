import type { CalDate } from '@/lib/dates';
import type { RawPolicyRow, RowError } from '@/lib/xls/parse24broker';

export type DbPolicyLite = {
id: string; serie: string; insurer: string; type: string; clientId: string;
vehicleId: string | null; vin: string | null; plate: string | null;
expiry: CalDate; status: string;
};
export type DbClientLite = { id: string; normalizedName: string; phones: string[] };
export type DbPhoneLite = { e164: string; status: 'valid' | 'suspect'; optedOut: boolean; clientIds: string[] };

export type ExistingSnapshot = {
policies: DbPolicyLite[];
clients: DbClientLite[];
phones: DbPhoneLite[];
suppressedPhones: string[];
agentPhone: string | null;
lastImportStats: { rowCount: number; nullPlatePct: number; nullPhonePct: number } | null;
};

export type ClientRef =
| { kind: 'existing'; clientId: string }
| { kind: 'new'; key: string; fullName: string; normalizedName: string;
    salutationName: string | null; isCompany: boolean;
    phone: { e164: string | null; status: 'valid' | 'suspect' | 'missing'; raw: string } };

export type PlannedPolicy = { row: RawPolicyRow; client: ClientRef; vehicle: { vin: string | null; plate: string | null } | null };
export type PlannedUpdate = { policyId: string; changes: { plate?: string }; rowIndex: number };
export type PlannedExpiryCorrection = { policyId: string; oldExpiry: CalDate; newExpiry: CalDate; rowIndex: number };
export type PlannedRenewal = {
oldPolicyId: string | null;          // null when the superseded policy is itself new in this batch
oldRowIndex: number | null;
newRowIndex: number;
vehicleKey: string | null;           // vin ?? plate; null only in renewalsConfirm
reason: string;
};

export type ImportPlan = {
newPolicies: PlannedPolicy[];
updates: PlannedUpdate[];
renewalsAuto: PlannedRenewal[];
renewalsConfirm: PlannedRenewal[];
expiryCorrections: PlannedExpiryCorrection[];
duplicateSuspects: { rowIndex: number; existingSerie: string }[];
rejects: RowError[];
suppressionSuggestions: { phone: string; clientCount: number; reason: 'frequency' | 'agent-phone' }[];
phoneConflicts: { phone: string; names: string[] }[];
possiblyLapsed: { policyId: string; serie: string; insurer: string }[];
vehicleChanges: { policyId: string; serie: string; insurer: string; oldVin: string | null; newVin: string | null; oldPlate: string | null; newPlate: string | null; rowIndex: number }[];
sanity: { blocked: boolean; reasons: string[] };
coverageWarning: { uncoveredDays: number } | null;
};
