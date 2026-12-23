import { CLASS_PARENTS } from '@chronicle.app/schema/hierarchy';

export const CLASSES: Record<string, string[]> = CLASS_PARENTS;

/** A class, then what it's a kind of, closest first. */
export function lineage(type: string): string[] {
  const out: string[] = [];
  let level = [type];
  while (level.length > 0) {
    out.push(...level.filter(t => !out.includes(t)));
    level = level.flatMap(t => CLASSES[t] ?? []);
  }
  return out;
}

export const isAction = (type: string) => lineage(type).includes('Action');
