// Stand-in for src/lib/storage.ts inside the demo-video stage page: records come from
// web/src/data/subjects.json (injected as globalThis.__OC_SUBJECTS), never from the network.
import type { Subject } from '../../src/lib/types';

type Records = Record<string, Subject>;
const records = (): Records => (globalThis as unknown as { __OC_SUBJECTS?: Records }).__OC_SUBJECTS ?? {};

export function getCachedSubjectDetail(slug: string): Subject | null {
  return records()[slug] ?? null;
}

export async function fetchSubjectDetail(slug: string): Promise<{ subject: Subject | null; offline: boolean }> {
  return { subject: records()[slug] ?? null, offline: false };
}

export function prefetchSubjectDetail(): void {}
