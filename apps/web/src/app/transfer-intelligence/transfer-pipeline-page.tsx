import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  DonutChart,
  DonutChartSlice,
  ErrorState,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForTransferStatus,
} from '@pwip/command-components';
import { TransferPipelineStatusCount, useTransferIntelligence } from './transfer-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './transfer-intelligence-page.css';

/**
 * TransferPipelinePage — `/transfer-intelligence/pipeline`
 * =============================================================================
 * Renders `GET /transfer-intelligence/pipeline` — the spec's "Transfer
 * Pipeline: counts grouped by DRAFT/SUBMITTED/APPROVED/REJECTED/CANCELLED" —
 * as a labelled, proportionally-filled bar list: the same "status breakdown
 * at a glance" shape a kanban-style pipeline view needs, built from a single
 * zero-filled `counts` array (see `TransferPipelineSummary`'s backend header
 * — every status renders, even the ones with `0` requests, so the bar list
 * never has to special-case "this status currently has nothing in it").
 *
 * `<StatusBadge tone={toneForTransferStatus(...)}>` labels each bar with the
 * SAME lifecycle-narrative tones (`neutral → info → positive`/`danger`/
 * `warning`) the Employee History timeline uses below — one vocabulary, the
 * same fact always reading the same way wherever it appears (the exact
 * "consistent tone vocabulary" guarantee `<StatusBadge>`'s own header
 * documents `toneFor*` helpers exist to provide).
 * =============================================================================
 */

function widthPercent(count: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

function PipelineBar({ entry, total }: { entry: TransferPipelineStatusCount; total: number }) {
  const percent = widthPercent(entry.count, total);
  return (
    <li className="ti-bar">
      <div className="ti-bar__heading">
        <StatusBadge label={entry.status} tone={toneForTransferStatus(entry.status)} />
        <span className="ti-bar__count">
          {entry.count.toLocaleString()} {entry.count === 1 ? 'request' : 'requests'} · {percent.toFixed(1)}%
        </span>
      </div>
      <div className="ti-bar__track" aria-hidden="true">
        <span className="ti-bar__fill" style={{ width: `${percent}%` }} />
      </div>
    </li>
  );
}

export function TransferPipelinePage() {
  const { fetchTransferPipeline } = useTransferIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchTransferPipeline, 'Unable to load the transfer pipeline right now.');

  const activeCount = useMemo(() => {
    if (!data) {
      return 0;
    }
    return data.counts
      .filter((entry) => entry.status === 'DRAFT' || entry.status === 'SUBMITTED')
      .reduce((sum, entry) => sum + entry.count, 0);
  }, [data]);

  const decidedCount = useMemo(() => {
    if (!data) {
      return 0;
    }
    return data.counts
      .filter((entry) => entry.status === 'APPROVED' || entry.status === 'REJECTED')
      .reduce((sum, entry) => sum + entry.count, 0);
  }, [data]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — the SAME zero-filled `counts`
   * array `<PipelineBar>` renders as proportional bars above, reshaped one-
   * for-one into `<DonutChart>` slices: one slice per status, toned via the
   * SAME `toneForTransferStatus` lookup the bar list's `<StatusBadge>`s use,
   * so the ring's colors read as the identical lifecycle-narrative vocabulary
   * a reviewer has already learned from the bars beside it. No figure is
   * recomputed — `entry.count` is plotted verbatim.
   */
  const pipelineDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!data) return [];
    return data.counts.map((entry) => ({
      id: entry.status,
      label: entry.status,
      value: entry.count,
      tone: toneForTransferStatus(entry.status),
    }));
  }, [data]);

  return (
    <div className="ti-page">
      <Link to="/transfer-intelligence" className="ti-page__back">
        ← Back to Transfer Intelligence
      </Link>

      <header className="ti-page__header">
        <h1 className="ti-page__title">Transfer Pipeline</h1>
        <p className="ti-page__subtitle">
          Every transfer request, grouped by its current lifecycle status — the at-a-glance "what's moving, what's
          decided, what's done" view of the whole pipeline.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading the transfer pipeline…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          <section className="ti-summary-grid" aria-label="Pipeline headline metrics">
            <SummaryCard label="Total Requests" value={data.total.toLocaleString()} description="across every status" />
            <SummaryCard label="Active" value={activeCount.toLocaleString()} description="DRAFT or SUBMITTED — still in motion" />
            <SummaryCard label="Decided" value={decidedCount.toLocaleString()} description="APPROVED or REJECTED" />
          </section>

          <div className="ti-card-grid">
            <section className="ti-card" aria-label="Status breakdown">
              <header className="ti-card__header">
                <h2 className="ti-card__title">Status Breakdown</h2>
                <span className="ti-card__count">{data.counts.length} statuses</span>
              </header>
              <ul className="ti-bar-list">
                {data.counts.map((entry) => (
                  <PipelineBar key={entry.status} entry={entry} total={data.total} />
                ))}
              </ul>
            </section>

            {/* --- Pipeline distribution — Phase 6.0 "Analytics Visualization Layer" --- */}
            <AnalyticsSection
              title="Pipeline Distribution"
              description="The same status breakdown beside it, as a share of the whole pipeline — colored by the identical lifecycle tones its bars and badges already use."
            >
              <DonutChart
                data={pipelineDistributionSlices}
                centerLabel="Requests"
                emptyTitle="No transfer requests to chart"
                emptyDescription="Once transfer requests exist, their status mix will chart here."
              />
            </AnalyticsSection>
          </div>
        </>
      )}
    </div>
  );
}

export default TransferPipelinePage;
