import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { TransferPoolAggregate, useTransferIntelligence } from './transfer-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './transfer-intelligence-page.css';

/**
 * TransferSourceDestinationPage — `/transfer-intelligence/source-destination`
 * =============================================================================
 * Renders `GET /transfer-intelligence/source-destination` — the spec's
 * "Source vs Destination Analytics: aggregate by pool — requests initiated,
 * approved, rejected, cancelled, for both SourcePool and DestinationPool" —
 * as two side-by-side card sections, one per role, each a vertical list of
 * per-pool aggregates (mirroring `MilestonesCard`'s "vertical sequence of
 * cards, not a CRUD table" shape — these lists are typically short enough
 * that a `<DataTable>` would be overkill, and the (pool, 4 counts) shape
 * reads better as a compact row than a six-column table).
 *
 * Zero-activity pools are deliberately ABSENT from both lists — see
 * `TransferSourceDestinationAnalytics`'s backend header for why an empty list
 * here means "no pool has been a source/destination yet" (an `<EmptyState>`),
 * not "every pool has zero of everything" (which would be a much longer,
 * much less useful, all-zero list over an organization-sized pool vocabulary).
 * =============================================================================
 */

function PoolAggregateList({ title, description, aggregates, emptyTitle, emptyDescription }: {
  title: string;
  description: string;
  aggregates: TransferPoolAggregate[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  return (
    <section className="ti-card" aria-label={title}>
      <header className="ti-card__header">
        <h2 className="ti-card__title">{title}</h2>
        <span className="ti-card__count">{aggregates.length}</span>
      </header>
      <p className="ti-card__note">{description}</p>
      {aggregates.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <ul className="ti-pool-list">
          {aggregates.map((aggregate) => (
            <li key={aggregate.pool.id} className="ti-pool">
              <div className="ti-pool__identity">
                <span className="ti-pool__name">{aggregate.pool.name}</span>
                <span className="ti-pool__code">{aggregate.pool.code}</span>
              </div>
              <div className="ti-pool__counts">
                <span>
                  <strong>{aggregate.totalRequests.toLocaleString()}</strong> total
                </span>
                <span>
                  <strong>{aggregate.approved.toLocaleString()}</strong> approved
                </span>
                <span>
                  <strong>{aggregate.rejected.toLocaleString()}</strong> rejected
                </span>
                <span>
                  <strong>{aggregate.cancelled.toLocaleString()}</strong> cancelled
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TransferSourceDestinationPage() {
  const { fetchTransferSourceDestination } = useTransferIntelligence();
  const { data, isLoading, error } = useQueryResource(
    fetchTransferSourceDestination,
    'Unable to load source/destination analytics right now.',
  );

  return (
    <div className="ti-page">
      <Link to="/transfer-intelligence" className="ti-page__back">
        ← Back to Transfer Intelligence
      </Link>

      <header className="ti-page__header">
        <h1 className="ti-page__title">Source vs. Destination Analytics</h1>
        <p className="ti-page__subtitle">
          Every employee pool's transfer activity, scoped by the role it played in each request — how many requests
          named it as the source pool people are leaving, versus the destination pool people are arriving at, and how
          those requests were decided.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading source/destination analytics…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <div className="ti-card-grid">
          <PoolAggregateList
            title="By Source Pool"
            description="Pools that requests named as the SOURCE — where transferred employees are moving FROM."
            aggregates={data.bySourcePool}
            emptyTitle="No source-pool activity yet"
            emptyDescription="No transfer request has named a source pool yet."
          />
          <PoolAggregateList
            title="By Destination Pool"
            description="Pools that requests named as the DESTINATION — where transferred employees are moving TO."
            aggregates={data.byDestinationPool}
            emptyTitle="No destination-pool activity yet"
            emptyDescription="No transfer request has named a destination pool yet."
          />
        </div>
      )}
    </div>
  );
}

export default TransferSourceDestinationPage;
