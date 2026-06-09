import { EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { ExportActions } from '../layout/export-actions';
import { UtilizationAggregate, useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './organization-page.css';
import './utilization-summary-page.css';

/**
 * UtilizationSummaryPage — `/organization/utilization`
 * =============================================================================
 * Renders `GET /organization-query/utilization` (Phase 1.3 Query 5) — the one
 * Organization Query response that *isn't* a flat array — as the spec's
 * "Organization, SBG, ZIC, Pool rollups": four roll-up levels, each a list of
 * `UtilizationAggregate` rows sharing one shape (see the type's header in
 * `organization-query.types.ts` — "one shape, four levels, by construction").
 *
 * Rendered as four stacked roll-up sections rather than one `<DataTable>`,
 * deliberately: a `<DataTable>` earns its keep when rows are numerous,
 * comparable, and benefit from sort/filter (pools, projects, employees — the
 * other four pages). A roll-up's value is the *hierarchy* — "the
 * organization is at X%, made up of these SBGs, each made up of these
 * ZICs..." — which a flat sortable table would actively obscure. Each
 * section is its own small `<dl>`-style metric grid instead, letting the
 * level structure stay visible top to bottom.
 * =============================================================================
 */

function AggregateCard({ aggregate }: { aggregate: UtilizationAggregate }) {
  return (
    <div className="utilization-summary__card">
      <div className="utilization-summary__card-heading">
        <span className="utilization-summary__card-name">{aggregate.name}</span>
        {aggregate.code && <span className="organization-page__cell-meta">{aggregate.code}</span>}
      </div>
      <dl className="utilization-summary__metrics">
        <div className="utilization-summary__metric">
          <dt>Employees</dt>
          <dd>{aggregate.employeeCount}</dd>
        </div>
        <div className="utilization-summary__metric">
          <dt>Allocated</dt>
          <dd>{aggregate.allocatedCount}</dd>
        </div>
        <div className="utilization-summary__metric">
          <dt>Available</dt>
          <dd>{aggregate.availableCount}</dd>
        </div>
        <div className="utilization-summary__metric utilization-summary__metric--highlight">
          <dt>Utilization</dt>
          <dd>{aggregate.utilizationPercent.toFixed(2)}%</dd>
        </div>
      </dl>
    </div>
  );
}

function RollupSection({ title, aggregates, emptyDescription }: { title: string; aggregates: UtilizationAggregate[]; emptyDescription: string }) {
  return (
    <section className="utilization-summary__section" aria-label={title}>
      <h2 className="utilization-summary__section-title">{title}</h2>
      {aggregates.length === 0 ? (
        <EmptyState title={`No ${title.toLowerCase()} found`} description={emptyDescription} />
      ) : (
        <div className="utilization-summary__cards">
          {aggregates.map((aggregate) => (
            <AggregateCard key={`${aggregate.level}:${aggregate.id ?? aggregate.name}`} aggregate={aggregate} />
          ))}
        </div>
      )}
    </section>
  );
}

export function UtilizationSummaryPage() {
  const { fetchUtilizationSummary } = useOrganizationQuery();
  const { data, isLoading, error } = useQueryResource(
    fetchUtilizationSummary,
    'Unable to load the utilization summary right now.',
  );

  return (
    <div className="organization-page">
      <header className="organization-page__header">
        <div className="organization-page__header-row">
          <div>
            <h1 className="organization-page__title">Utilization Summary</h1>
            <p className="organization-page__subtitle">
              Organization-wide utilization, broken down by SBG, ZIC, and employee pool.
            </p>
          </div>
          <ExportActions label="Utilization Summary" />
        </div>
      </header>

      <div className="organization-page__body">
        {isLoading && <LoadingState label="Loading utilization summary…" />}
        {!isLoading && error && <ErrorState message={error} />}
        {!isLoading && !error && !data && (
          <EmptyState title="No utilization data available" description="There is no utilization summary to display yet." />
        )}
        {!isLoading && !error && data && (
          <div className="utilization-summary">
            <RollupSection title="Organization" aggregates={[data.organization]} emptyDescription="No organization-level data." />
            <RollupSection title="SBGs" aggregates={data.sbgs} emptyDescription="There are no SBGs to summarize yet." />
            <RollupSection title="ZICs" aggregates={data.zics} emptyDescription="There are no ZICs to summarize yet." />
            <RollupSection
              title="Employee Pools"
              aggregates={data.employeePools}
              emptyDescription="There are no employee pools to summarize yet."
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default UtilizationSummaryPage;
