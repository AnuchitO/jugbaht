/** A minimal in-memory version of the server described in docs/sync.md. */
import { problem, replay, type Op } from '../src/domain/ops';
import type { SyncRequest, SyncResponse } from '../src/store/sync';

export function fakeServer(pageSize = 1000) {
  const log: Op[] = [];
  return {
    log,
    async sync({ cursor, ops }: SyncRequest): Promise<SyncResponse> {
      const rejected: SyncResponse['rejected'] = [];
      for (const op of ops) {
        if (log.some((o) => o.id === op.id)) continue;
        const reason = problem(replay(log), op.tripId, op);
        if (reason) rejected.push({ id: op.id, reason });
        else log.push({ ...op, seq: log.length + 1 });
      }
      const later = log.filter((o) => o.seq! > cursor);
      // Accepted ops always go back to their sender, even beyond the page.
      const page = later.filter((o, i) => i < pageSize || ops.some((s) => s.id === o.id));
      const last = later.slice(0, pageSize).at(-1)?.seq ?? cursor;
      return { ops: structuredClone(page), cursor: last, rejected, more: later.length > pageSize };
    },
  };
}
