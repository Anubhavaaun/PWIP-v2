import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  BarComparisonChart,
  BarComparisonEntry,
  ChartTone,
  DataTable,
  DataTableColumn,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForTransferStatus,
} from '@pwip/command-components';
import { TRANSFER_AGING_BUCKETS, TransferAgingBucket, TransferAgingEntry, useTransferIntelligence } from './transfer-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './transfer-intelligence-page.css';

/**
 * TransferAgingPage — `/transfer-intelligence/aging`
 * =============================================================================
 * Renders `GET /transfer-intelligence/aging` — the spec's "Transfer Aging
 * Analysis: for active requests — days since creation, days since
 * submission, aging bucket" — as a bucket-count overview (mirroring
 * `TransferPipelinePage`'s bar-list shape, generalized from statuses to
 * `TRANSFER_AGING_BUCKETS`) PLUS the sortable/filterable `<DataTable>` of
 * every active request the spec's "aging table" phrase names directly —
 * exactly the "`<DataTable>` does the sorting/filtering; this page's only job
 * is to shape rows into columns" division of labour `PoolCapacityPage`'s
 * header documents.
 *
 * `daysSinceSubmission` renders as "—" for `null` — the genuine "this request
 * has never been SUBMITTED" fact `TransferAgingEntry`'s backend header
 * documents, never a misleading `0`. The `asOf` instant is surfaced in the
 * page subtitle so a reviewer always knows exactly when these "days since…"
 * figures were measured from (see `TransferAgingAnalysis.asOf`'s header).
 * =============================================================================
 */

const BUCKET_LABELS: Record<TransferAgingBucket, string> = {
  '0-7': '0–7 days',
  '8-15': '8–15 days',
  '16-30': '16–30 days',
  '30+': '30+ days',
};

/**
 * The aging-bucket equivalent of every `toneFor*` helper this domain already
 * draws on (`toneForTransferStatus` above) — a closed, four-value vocabulary
 * (`TRANSFER_AGING_BUCKETS`, fixed by the backend's own bucket boundaries) to
 * tone mapping, narrating the SAME "the longer a request sits, the more it's
 * worth a second glance" gradient `<SummaryCard>`'s bucket-count grid already
 * presents in reading order: `positive → info → warning → danger`. No new
 * threshold is invented here — the four buckets themselves ARE the engine's
 * own classification; this only assigns the established severity register to
 * each one's chart color.
 */
const AGING_BUCKET_TONES: Record<TransferAgingBucket, ChartTone> = {
  '0-7': 'positive',
  '8-15': 'info',
  '16-30': 'warning',
  '30+': 'danger',
};

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDays(value: number): string {
  return `${value} ${value === 1 ? 'day' : 'days'}`;
}

function widthPercent(count: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

export function TransferAgingPage() {
  const { fetchTransferAging } = useTransferIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchTransferAging, 'Unable to load transfer aging analysis right now.');

  const columns = useMemo<DataTableColumn<TransferAgingEntry>[]>(
    () => [
      {
        key: 'request',
        header: 'Request',
        render: (row) => (
          <div>
            <div>{row.requestNumber}</div>
            <div className="ti-cell-meta">{row.employee.name} · {row.employee.employeeCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.requestNumber,
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => <StatusBadge label={row.status} tone={toneForTransferStatus(row.status)} />,
        sortAccessor: (row) => row.status,
        align: 'center',
      },
      {
        key: 'createdAt',
        header: 'Created',
        render: (row) => formatDate(row.createdAt),
        sortAccessor: (row) => row.createdAt,
      },
      {
        key: 'daysSinceCreation',
        header: 'Days Since Creation',
        render: (row) => formatDays(row.daysSinceCreation),
        sortAccessor: (row) => row.daysSinceCreation,
        align: 'right',
      },
      {
        key: 'daysSinceSubmission',
        header: 'Days Since Submission',
        render: (row) => (row.daysSinceSubmission === null ? '—' : formatDays(row.daysSinceSubmission)),
        sortAccessor: (row) => row.daysSinceSubmission ?? -1,
        align: 'right',
      },
      {
        key: 'bucket',
        header: 'Aging Bucket',
        render: (row) => <span className="ti-cell-meta">{BUCKET_LABELS[row.agingBucket]}</span>,
        sortAccessor: (row) => TRANSFER_AGING_BUCKETS.indexOf(row.agingBucket),
        align: 'center',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Aging distribution" the spec
   * names verbatim, reshaped from the SAME zero-filled `bucketCounts` record
   * the `<SummaryCard>` grid above already headlines (`TRANSFER_AGING_BUCKETS`
   * iterated in the SAME fixed reading order, so the chart's bars line up
   * one-to-one with the cards above them), toned by `AGING_BUCKET_TONES`'s
   * "the older, the more worrying" gradient. No figure is recomputed —
   * `data.bucketCounts[bucket]` is plotted verbatim.
   */
  const agingDistributionEntries = useMemo<BarComparisonEntry[]>(() => {
    if (!data) return [];
    return TRANSFER_AGING_BUCKETS.map((bucket) => ({
      id: bucket,
      label: BUCKET_LABELS[bucket],
      value: data.bucketCounts[bucket],
      tone: AGING_BUCKET_TONES[bucket],
    }));
  }, [data]);

  return (
    <div className="ti-page">
      <Link to="/transfer-intelligence" className="ti-page__back">
        ← Back to Transfer Intelligence
      </Link>

      <header className="ti-page__header">
        <h1 className="ti-page__title">Transfer Aging</h1>
        <p className="ti-page__subtitle">
          Every active (DRAFT or SUBMITTED) transfer request, aged as of the moment this analysis ran
          {data ? ` — ${formatDateTime(data.asOf)}` : ''}. Use this to spot requests that have sat too long without
          moving.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading transfer aging analysis…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.requests.length === 0 && (
        <EmptyState
          title="No active transfer requests"
          description="There are currently no DRAFT or SUBMITTED transfer requests to age."
        />
      )}

      {!isLoading && !error && data && data.requests.length > 0 && (
        <>
          <section className="ti-summary-grid" aria-label="Aging bucket counts">
            {TRANSFER_AGING_BUCKETS.map((bucket) => (
              <SummaryCard
                key={bucket}
                label={BUCKET_LABELS[bucket]}
                value={data.bucketCounts[bucket].toLocaleString()}
                description={`${widthPercent(data.bucketCounts[bucket], data.requests.length).toFixed(1)}% of active requests`}
              />
            ))}
          </section>

          {/* --- Aging distribution — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Aging Distribution"
            description="The same bucket counts the cards above headline, ranked from freshest to most overdue — colored on the same 'the longer it sits, the more it's worth a second glance' gradient."
          >
            <BarComparisonChart
              data={agingDistributionEntries}
              layout="vertical"
              valueFormatter={(value) => `${value.toLocaleString()} ${value === 1 ? 'request' : 'requests'}`}
              emptyTitle="No active requests to chart"
              emptyDescription="Once active requests exist, their age distribution will chart here."
            />
          </AnalyticsSection>

          <DataTable<TransferAgingEntry>
            caption="Active transfer requests by age"
            columns={columns}
            rows={data.requests}
            getRowKey={(row) => row.transferRequestId}
            filterAccessor={(row) => `${row.requestNumber} ${row.employee.name} ${row.employee.employeeCode} ${row.status}`}
            filterPlaceholder="Filter by request number, employee, or status…"
            initialSortKey="daysSinceCreation"
            initialSortDirection="desc"
            emptyTitle="No active requests match"
            emptyDescription="Try a different filter."
          />
        </>
      )}
    </div>
  );
}

export default TransferAgingPage;
