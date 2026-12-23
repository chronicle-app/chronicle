import { useParams } from 'react-router';
import { ActionDetails, Days, EntityDetails, EntityHead } from '@chronicle.app/ui';
import { Asked } from './Asked.js';
import { useThing } from './data.js';

/** One action or entity, at its own address. */
export function ThingPage() {
  const { id = '' } = useParams();
  return (
    <div className="page" data-wide>
      <Asked query={useThing(id)}>
        {thing =>
          thing.kind === 'action' ? (
            <ActionDetails action={thing.action} />
          ) : (
            <>
              <EntityHead entity={thing.entity} />
              <EntityDetails {...thing} />
              {thing.actions.length > 0 && <Days actions={thing.actions} />}
            </>
          )
        }
      </Asked>
    </div>
  );
}
