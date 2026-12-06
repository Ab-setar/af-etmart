import type { Run } from '../db/transaction.ts';

export interface AuditEntry {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}

// Call inside the same transaction as the action being recorded.
export async function recordAudit(run: Run, entry: AuditEntry): Promise<void> {
  await run(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      entry.actorId,
      entry.action,
      entry.targetType,
      entry.targetId,
      JSON.stringify(entry.details ?? {}),
    ],
  );
}
