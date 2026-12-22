/** What the server sends. The server and the app share this file, so they can't disagree. */

export interface Ref {
  id: string;
  type: string;
  name?: string;
}
export interface Entity extends Ref {
  /** Its current values, but for the ones that are other entities. */
  values: Record<string, unknown>;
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
export interface Relation {
  property: string;
  /** `out`: this has it. `in`: the other one says it of this. */
  direction: 'out' | 'in';
  entity: Ref;
}

export interface Page {
  target: 'actions' | 'entities';
  actions: Action[];
  entities: Entity[];
  next?: string;
}
export type Groups = [key: string, count: number][];
export type Thing =
  | { kind: 'action'; action: Action }
  | { kind: 'entity'; entity: Entity; relations: Relation[]; actions: Action[] };
export interface Status {
  store: string;
  actions: number;
}
