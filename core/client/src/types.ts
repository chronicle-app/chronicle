/** What the server sends. The server and the app share this file, so they can't disagree. */

export interface Ref {
  id: string;
  type: string;
  name?: string;
}
export interface Entity extends Ref {
  /** Its current values, but for the ones that are other entities. */
  values: Record<string, unknown>;
  /** The names of the ones that are, by property: a song's `artist`. */
  links?: Record<string, string[]>;
}
export interface Role {
  /** `agent`, `object`, `result`… */
  role: string;
  entity: Entity;
}
export interface Action {
  id: string;
  type: string;
  source: string;
  /** ISO, in UTC. */
  start: string;
  end?: string;
  /** Known only to the day or the month. */
  vague?: true;
  roles: Role[];
}
/** One property, and everything of one type on the other end of it. */
export interface Relation {
  property: string;
  /** `out`: this has it. `in`: the others say it of this. */
  direction: 'out' | 'in';
  /** How many there are, which can be more than came. */
  total: number;
  /** The newest of them. */
  entities: Ref[];
}
/** Everything of one kind that was done with an entity. */
export interface Tally {
  /** The kind of action. */
  type: string;
  role: string;
  total: number;
  /** ISO, in UTC. */
  first: string;
  last: string;
}

export interface Page {
  target: 'actions' | 'entities';
  actions: Action[];
  entities: Entity[];
  next?: string;
}
/**
 * Keys are as the property has them. By `timestamp:hour` they're ISO, in UTC, but what's
 * known only to the day or the month has the date alone, which is the same date anywhere.
 */
export type Groups = [key: string, count: number][];
export type Thing =
  | { kind: 'action'; action: Action }
  | { kind: 'entity'; entity: Entity; relations: Relation[]; history: Tally[]; actions: Action[] };
export interface Status {
  store: string;
  actions: number;
}
