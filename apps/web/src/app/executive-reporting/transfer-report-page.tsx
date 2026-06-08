import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  BarComparisonChart,
  BarComparisonEntry,
  DataTable,
  DataTableColumn,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForTransferStatus,
} from '@pwip/command-components';
import {
  TRANSFER_AGING_BUCKETS,
  TransferAgingBucket,
  TransferFlowEntry,
  useExecutiveReporting,
} from './executive-reporting-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-reporting-page.css';

/**
 * TransferReportPage — `/executive-reporting/transfers`
 * =============================================================================
 * Renders `GET /executive-reporting/transfers` — the spec's Transfer Report:
 * Pipeline counts, Approval rate, Rejection rate, Aging summary, and Transfer
 * trends, composed from `TransferIntelligenceQueryService`'s own pipeline,
 * outcome, aging, and source/destination reads (see `TransferReport`'s
 * backend header for exactly which figure is carried verbatim vs. selected).
 *
 * Reads as a bundled sibling of `TransferPipelinePage`/`TransferAgingPage`/
 * `TransferSourceDestinationPage` — the SAME bar-list pipeline census and
 * bucketed aging summary those pages render, here without their per-request
 * rosters (a SUMMARY, not an operational view — see `TransferAgingSummary`'s
 * backend header for the explicit "headline here, full breakdown one click
 * away" framing this restates), plus `TransferTrends`' bounded, ranked,
 * `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT`-capped movement cut (the SAME "no silent
 * caps; carry the unbounded total alongside the bounded list" posture
 * `PlanningOutlookPage` establishes for its own bounded cuts).
 * =============================================================================
 */

const AGING_BUCKET_LABELS: Record<TransferAgingBucket, string> = {
  '0-7': '0–7 days',
  '8-15': '8–15 days',
  '16-30': '16–30 days',
  '30+': '30+ days',
};

function formatGeneratedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function formatRate(value: number | null, verb: string): string {
  if (value === null) {
    return 'No decided requests yet';
  }
  return `${(Math.round(value * 1000) / 10).toLocaleString()}% ${verb}`;
}

function widthPercent(count: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

function flowColumns(direction: 'source' | 'destination'): DataTableColumn<TransferFlowEntry>[] {
  return [
    {
      key: 'pool',
      header: direction === 'source' ? 'Source Pool' : 'Destination Pool',
      render: (row) => (
        <div>
          <div>{row.poolName}</div>
          <div className="er-cell-meta">{row.poolCode}</div>
        </div>
      ),
      sortAccessor: (row) => row.poolName,
    },
    {
      key: 'totalRequests',
      header: 'Total Requests',
      render: (row) => row.totalRequests.toLocaleString(),
      sortAccessor: (row) => row.totalRequests,
      align: 'right',
    },
    {
      key: 'approved',
      header: 'Approved',
      render: (row) => row.approved.toLocaleString(),
      sortAccessor: (row) => row.approved,
      align: 'right',
    },
    {
      key: 'rejected',
      header: 'Rejected',
      render: (row) => row.rejected.toLocaleString(),
      sortAccessor: (row) => row.rejected,
      align: 'right',
    },
    {
      key: 'cancelled',
      header: 'Cancelled',
      render: (row) => row.cancelled.toLocaleString(),
      sortAccessor: (row) => row.cancelled,
      align: 'right',
    },
  ];
}

export function TransferReportPage() {
  const { fetchTransferReport } = useExecutiveReporting();
  const { data: envelope, isLoading, error } = useQueryResource(
    fetchTransferReport,
    'Unable to load the transfer report right now.',
  );

  const report = envelope?.report ?? null;

  const sourceColumns = useMemo<DataTableColumn<TransferFlowEntry>[]>(() => flowColumns('source'), []);
  const destinationColumns = useMemo<DataTableColumn<TransferFlowEntry>[]>(() => flowColumns('destination'), []);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Trend summaries" the spec
   * names verbatim, reshaped from the EXACT same `topSourcePools` cut the
   * "Top Source Pools" table just below already renders and ranks by
   * `totalRequests` (`sortAccessor: (row) => row.totalRequests` in
   * `flowColumns` above) — this report's own `transferTrends` read, plotted
   * one-for-one as bars instead of table rows. No figure is recomputed —
   * `entry.totalRequests` is the same bounded, ranked cut `TransferTrends`
   * already carries (see that type's "no silent caps; carry the unbounded
   * total alongside the bounded list" framing this page's header restates).
   * Toned `accent` uniformly — every entry here already earned its place by
   * ranking; no further severity gradient is invented over a plain volume
   * count (mirrors `BalancingOpportunitiesPage`'s identical "every bar here
   * is, by this report's own membership rule, worth a look" judgment).
   */
  const sourcePoolTrendEntries = useMemo<BarComparisonEntry[]>(() => {
    if (!report) return [];
    return report.transferTrends.topSourcePools.map((entry) => ({
      id: entry.poolId,
      label: entry.poolName,
      value: entry.totalRequests,
      tone: 'accent' as const,
    }));
  }, [report]);

  return (
    <div className="er-page">
      <Link to="/executive-reporting" className="er-page__back">
        ← Back to Executive Reporting
      </Link>

      <header className="er-page__header">
        <h1 className="er-page__title">Transfer Report</h1>
        <p className="er-page__subtitle">
          Pipeline counts, approval/rejection rate, an aging summary, and transfer trends — the transfer engine's
          pipeline, outcome, aging, and movement reads, bundled here as one exportable performance document. See{' '}
          <Link to="/transfer-intelligence/pipeline">Transfer Pipeline</Link>,{' '}
          <Link to="/transfer-intelligence/aging">Transfer Aging</Link>, and{' '}
          <Link to="/transfer-intelligence/source-destination">Source/Destination Analytics</Link> for the full,
          unbounded operational views these compose.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading transfer report…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && envelope && report && (
        <>
          <p className="er-report-meta">
            Report type <code>{envelope.reportType}</code> · generated {formatGeneratedAt(envelope.generatedAt)}
          </p>

          {report.pipelineCounts.total === 0 ? (
            <EmptyState
              title="No transfer requests to analyze"
              description="Once transfer requests exist, this report will summarize the organization's transfer pipeline, outcomes, aging, and movement trends."
            />
          ) : (
            <>
              <section className="er-summary-grid" aria-label="Transfer headline">
                <SummaryCard label="Total Requests" value={report.pipelineCounts.total.toLocaleString()} />
                <SummaryCard label="Approval Rate" value={formatRate(report.approvalRate, 'approved')} />
                <SummaryCard label="Rejection Rate" value={formatRate(report.rejectionRate, 'rejected')} />
              </section>

              <section className="er-card" aria-label="Pipeline counts">
                <h2 className="er-card__title">Pipeline Counts</h2>
                <p className="er-card__note">Every transfer request, grouped by its current status.</p>
                <ul className="er-bar-list">
                  {report.pipelineCounts.counts.map((entry) => {
                    const percent = widthPercent(entry.count, report.pipelineCounts.total);
                    return (
                      <li key={entry.status} className="er-bar">
                        <div className="er-bar__heading">
                          <StatusBadge label={entry.status} tone={toneForTransferStatus(entry.status)} />
                          <span className="er-bar__count">
                            {entry.count.toLocaleString()} {entry.count === 1 ? 'request' : 'requests'} · {percent.toFixed(1)}%
                          </span>
                        </div>
                        <div className="er-bar__track">
                          <div className="er-bar__fill" style={{ width: `${percent}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="er-card" aria-label="Aging summary">
                <h2 className="er-card__title">Aging Summary</h2>
                <p className="er-card__note">
                  Every active (DRAFT or SUBMITTED) transfer request, bucketed by age, as of{' '}
                  {formatDateTime(report.agingSummary.asOf)}. See{' '}
                  <Link to="/transfer-intelligence/aging">Transfer Aging</Link> for the full per-request roster.
                </p>
                <section className="er-summary-grid" aria-label="Aging bucket counts">
                  {TRANSFER_AGING_BUCKETS.map((bucket) => (
                    <SummaryCard
                      key={bucket}
                      label={AGING_BUCKET_LABELS[bucket]}
                      value={report.agingSummary.bucketCounts[bucket].toLocaleString()}
                    />
                  ))}
                </section>
              </section>

              {/* --- Trend summary — Phase 6.0 "Analytics Visualization Layer" --- */}
              <AnalyticsSection
                title="Transfer Trend Summary"
                description="The same ranked source-pool cut the table just below carries — by total request volume, longest bar first."
              >
                <BarComparisonChart
                  data={sourcePoolTrendEntries}
                  layout="horizontal"
                  valueFormatter={(value) => `${value.toLocaleString()} ${value === 1 ? 'request' : 'requests'}`}
                  emptyTitle="No source-pool activity to chart"
                  emptyDescription="Once transfer requests move employees out of a pool, its volume will chart here."
                />
              </AnalyticsSection>

              <section className="er-card" aria-label="Transfer trends — source pools">
                <h2 className="er-card__title">Top Source Pools</h2>
                <p className="er-card__note">
                  The pools transfer activity most concentrates around as a SOURCE — ranked by total request volume,
                  bounded to the top entries this report carries. {report.transferTrends.totalSourcePools.toLocaleString()}{' '}
                  source pool(s) participate organization-wide.
                </p>
                {report.transferTrends.topSourcePools.length === 0 ? (
                  <EmptyState title="No source-pool activity" description="No transfer requests have moved employees out of any pool yet." />
                ) : (
                  <DataTable
                    columns={sourceColumns}
                    rows={report.transferTrends.topSourcePools}
                    getRowKey={(row) => row.poolId}
                    caption="Top source pools by transfer volume"
                    emptyTitle="No source-pool activity"
                  />
                )}
              </section>

              <section className="er-card" aria-label="Transfer trends — destination pools">
                <h2 className="er-card__title">Top Destination Pools</h2>
                <p className="er-card__note">
                  The pools transfer activity most concentrates around as a DESTINATION — ranked by total request
                  volume, bounded to the top entries this report carries.{' '}
                  {report.transferTrends.totalDestinationPools.toLocaleString()} destination pool(s) participate
                  organization-wide.
                </p>
                {report.transferTrends.topDestinationPools.length === 0 ? (
                  <EmptyState title="No destination-pool activity" description="No transfer requests have moved employees into any pool yet." />
                ) : (
                  <DataTable
                    columns={destinationColumns}
                    rows={report.transferTrends.topDestinationPools}
                    getRowKey={(row) => row.poolId}
                    caption="Top destination pools by transfer volume"
                    emptyTitle="No destination-pool activity"
                  />
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default TransferReportPage;
