import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, SummaryCard } from '@pwip/command-components';
import { TransferIntelligenceSummary, useTransferIntelligence } from './transfer-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './transfer-intelligence-page.css';

/**
 * TransferDashboardPage — `/transfer-intelligence`
 * =============================================================================
 * Renders `GET /transfer-intelligence/summary` (the "Transfer Intelligence
 * Summary — org-wide rollup" the spec names first) as this domain's front
 * door — the Transfer-Intelligence analogue of `UtilizationSummaryPage`'s
 * "organization" headline card, and the entry point `<SidebarNav>` links to
 * for the whole "Transfer Intelligence" section.
 *
 * Per the same "noticeably more polished... card-based... `<SummaryCard>`
 * headline metrics" direction `ProjectIntelligencePage`'s header documents
 * (this is an "intelligence platform" page, not a CRUD table), every figure
 * rendered here is exactly what `TransferIntelligenceSummary` computed — see
 * that interface's backend header for the full "why `null`, not `0`, for an
 * empty-decision rate/average" guarantee `formatRate`/`formatDays` below are
 * built to honour (rendered as "—", never a misleading "0%"/"0.0 days").
 * =============================================================================
 */

function formatRate(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

function formatDays(value: number | null): string {
  if (value === null) {
    return '—';
  }
  return `${value.toFixed(1)} ${value === 1 ? 'day' : 'days'}`;
}

function buildSummaryCards(summary: TransferIntelligenceSummary): { label: string; value: string; description?: string }[] {
  return [
    {
      label: 'Total Requests',
      value: summary.totalRequests.toLocaleString(),
      description: `${summary.activeRequests.toLocaleString()} active (DRAFT or SUBMITTED)`,
    },
    {
      label: 'Approval Rate',
      value: formatRate(summary.approvalRate),
      description:
        summary.approvalRate === null
          ? 'No decisions recorded yet'
          : `${summary.approvedRequests.toLocaleString()} approved · ${summary.rejectedRequests.toLocaleString()} rejected`,
    },
    {
      label: 'Rejection Rate',
      value: formatRate(summary.rejectionRate),
      description: summary.rejectionRate === null ? 'No decisions recorded yet' : 'of all decided requests',
    },
    {
      label: 'Average Approval Time',
      value: formatDays(summary.averageApprovalTimeDays),
      description: summary.averageApprovalTimeDays === null ? 'No request approved yet' : 'submission → decision, approved requests only',
    },
    {
      label: 'Cancelled Requests',
      value: summary.cancelledRequests.toLocaleString(),
      description: 'withdrawn before reaching a decision',
    },
  ];
}

export function TransferDashboardPage() {
  const { fetchTransferSummary } = useTransferIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchTransferSummary, 'Unable to load transfer intelligence right now.');

  const summaryCards = useMemo(() => (data ? buildSummaryCards(data) : []), [data]);

  return (
    <div className="ti-page">
      <header className="ti-page__header">
        <h1 className="ti-page__title">Transfer Intelligence</h1>
        <p className="ti-page__subtitle">
          Org-wide rollup of every transfer request — pipeline health, approval/rejection rates, and decision latency,
          composed fresh from `TransferRequest`/`TransferStatusTransition` on every load.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading transfer intelligence…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          {data.totalRequests === 0 ? (
            <EmptyState
              title="No transfer requests yet"
              description="Once transfer requests are created, this dashboard will summarize their pipeline, aging, and decision history."
            />
          ) : (
            <section className="ti-summary-grid" aria-label="Headline metrics">
              {summaryCards.map((card) => (
                <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
              ))}
            </section>
          )}

          <nav className="ti-card-grid" aria-label="Transfer intelligence views">
            <Link to="/transfer-intelligence/pipeline" className="ti-card">
              <h2 className="ti-card__title">Transfer Pipeline</h2>
              <p className="ti-card__note">Counts of every request, grouped by lifecycle status (DRAFT through CANCELLED).</p>
            </Link>
            <Link to="/transfer-intelligence/aging" className="ti-card">
              <h2 className="ti-card__title">Transfer Aging</h2>
              <p className="ti-card__note">Active requests, bucketed by how long they've existed and awaited a decision.</p>
            </Link>
            <Link to="/transfer-intelligence/source-destination" className="ti-card">
              <h2 className="ti-card__title">Source vs. Destination Analytics</h2>
              <p className="ti-card__note">Requests, approvals, rejections, and cancellations, aggregated per employee pool.</p>
            </Link>
            <Link to="/transfer-intelligence/employees" className="ti-card">
              <h2 className="ti-card__title">Employee Transfer History</h2>
              <p className="ti-card__note">One employee's complete cross-request lifecycle timeline and decision history.</p>
            </Link>
          </nav>
        </>
      )}
    </div>
  );
}

export default TransferDashboardPage;
