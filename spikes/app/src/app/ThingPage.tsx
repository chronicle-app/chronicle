import { useParams } from 'react-router';
import { ActionDetails, Days, EntityHead, Relations, Values } from '../ui/index.ts';
import { Asked } from './Asked.tsx';
import { useThing } from './data.ts';

/** One action or entity, at its own address. */
export function ThingPage() {
  const { id = '' } = useParams();
  return (
    <div className="page">
      <Asked query={useThing(id)}>
        {thing =>
          thing.kind === 'action' ? (
            <ActionDetails action={thing.action} />
          ) : (
            <>
              <EntityHead entity={thing.entity} />
              <Values entity={thing.entity} />
              <Relations relations={thing.relations} />
              {thing.actions.length > 0 && <Days actions={thing.actions} />}
            </>
          )
        }
      </Asked>
    </div>
  );
}
