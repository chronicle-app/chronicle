import { useQuery } from '@tanstack/react-query';
import type { Action, Entity } from '../client/types.ts';
import { plain, titleOf } from '../schema/words.ts';
import {
  ActionRow,
  Calendar,
  MediaRow,
  PersonCard,
  PhotoCard,
  PlaceCard,
  PlaceMap,
  QuoteCard,
  Ranks,
  Stat,
  Tile,
  whereIs,
  type Ground,
} from '../ui/index.ts';
import { useCount, useCql, yourLife } from './data.ts';

/** Cards and maps with the archive's own things in them, to see a theme at work. */

/** Stand-ins, for the made-up archive only: the server doesn't serve pictures or maps yet. */
const PICTURES: Record<string, string> = {
  'Fog over the harbour': '/sample/harbour.jpg',
  'Dinner at the long table': '/sample/dinner.jpg',
  'Maya on the ridge': '/sample/ridge.jpg',
  'The new kitchen': '/sample/kitchen.jpg',
};
const useGround = () =>
  useQuery({
    queryKey: ['ground'],
    queryFn: async (): Promise<Ground> => (await fetch('/sample/streets.json')).json(),
    staleTime: Infinity,
  }).data;

const inRole = (action: Action, role: string) =>
  action.roles.filter(r => r.role === role).map(r => r.entity);
/** Each thing once, by how often it turns up. */
function tally(entities: Entity[]): { entity: Entity; n: number }[] {
  const found = new Map<string, { entity: Entity; n: number }>();
  for (const entity of entities) {
    const had = found.get(entity.id);
    if (had) had.n++;
    else found.set(entity.id, { entity, n: 1 });
  }
  return [...found.values()].sort((a, b) => b.n - a.n);
}
const times = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

/** The last so many days, oldest first. */
function useDays(q: string, many: number) {
  const days = new Map(
    (useCount(q, 'timestamp:day').data ?? []).map(([k, n]) => [k.slice(0, 10), n])
  );
  const last = Array.from(
    { length: many },
    (_, i) =>
      days.get(new Date(Date.now() - (many - i) * 86_400_000).toISOString().slice(0, 10)) ?? 0
  );
  return { days, last, sum: last.reduce((a, b) => a + b, 0) };
}

export function Cards() {
  const all = useDays(yourLife(), 30);
  const listens = useDays('type:ListenAction', 30);
  const kinds = useCount(yourLife(), 'type').data ?? [];
  const photos = useCql('type:PhotographAction', 40).data?.actions ?? [];
  const songs = useCql('type:ListenAction', 300).data?.actions ?? [];
  const messages = useCql('type:MessageAction', 300).data?.actions ?? [];
  const newest = useCql(yourLife(), 5).data?.actions ?? [];

  const pictured = [
    ...new Map(photos.map(p => [titleOf(inRole(p, 'result')[0] ?? p), p])).entries(),
  ];
  const people = tally(
    messages.flatMap(m => inRole(m, 'agent')).filter(e => titleOf(e) !== 'Sam Rivers')
  );
  const quote = messages.find(m => inRole(m, 'agent')[0]?.id === people[0]?.entity.id);
  return (
    <div className="board">
      {pictured.slice(0, 2).map(([title, action]) => (
        <PhotoCard key={title} action={action} src={PICTURES[title]} />
      ))}
      <Stat
        label="Last 30 days"
        value={all.sum}
        series={all.last}
        note={`${Math.round(all.sum / 30)} a day`}
      />
      <Tile title="How busy it's been" wide>
        <Calendar days={all.days} />
      </Tile>
      {quote && <QuoteCard action={quote} />}
      <Tile title="On repeat">
        {tally(songs.flatMap(a => inRole(a, 'object')))
          .slice(0, 4)
          .map(({ entity, n }) => (
            <MediaRow key={entity.id} entity={entity} by={times(n, 'play')} />
          ))}
      </Tile>
      <Tile title="In touch with">
        {people.slice(0, 4).map(({ entity, n }) => (
          <PersonCard key={entity.id} entity={entity} note={times(n, 'message')} />
        ))}
      </Tile>
      <Tile title="What you did most">
        <Ranks
          ranks={kinds
            .toSorted((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([type, n]) => [plain(type), n])}
        />
      </Tile>
      <Tile title="Just now" wide>
        <div>
          {newest.map(action => (
            <ActionRow key={action.id} action={action} />
          ))}
        </div>
      </Tile>
      <Stat label="Songs, last 30 days" value={listens.sum} series={listens.last} />
      {pictured.slice(2, 4).map(([title, action]) => (
        <PhotoCard key={title} action={action} src={PICTURES[title]} />
      ))}
    </div>
  );
}

export function Maps() {
  const ground = useGround();
  const visits = useCql('type:VisitAction', 300).data?.actions ?? [];
  const places = tally(visits.flatMap(v => inRole(v, 'object'))).filter(p => whereIs(p.entity));
  if (!places.length) return <p className="note">Nothing here says where it is.</p>;
  // The last few places, each once, in the order they were gone to.
  const lately = [
    ...new Map(visits.flatMap(v => inRole(v, 'object')).map(e => [e.id, { entity: e }])).values(),
  ]
    .slice(0, 4)
    .toReversed();
  return (
    <>
      <PlaceMap ground={ground} spots={places.map(({ entity, n }) => ({ entity, weight: n }))} />
      <div className="board">
        {places.slice(0, 3).map(({ entity, n }) => (
          <PlaceCard key={entity.id} entity={entity} ground={ground} note={times(n, 'visit')} />
        ))}
      </div>
      <h3 className="subheading">The last four places, in order</h3>
      <PlaceMap ground={ground} spots={lately} route />
    </>
  );
}
