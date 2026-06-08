import { FormEvent, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, StatusBadge, toneForTransferStatus } from '@pwip/command-components';
import {
  EmployeeTransferTimelineEntry,
  TransferRequestRecord,
  useTransferIntelligence,
} from './transfer-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './transfer-intelligence-page.css';

/**
 * EmployeeTransferHistoryPage — `/transfer-intelligence/employees`
 * =============================================================================
 * Renders `GET /transfer-intelligence/employees/:employeeId/history` — the
 * spec's "Employee Transfer History: transfer requests, lifecycle
 * transitions, decision history, effective transfer dates, complete employee
 * transfer timeline" — as a small employee-id lookup form plus a
 * TIMELINE-style rendering of the result, the same `pi-timeline`/`ti-timeline`
 * visual language `LifecycleTimelineCard` establishes for `ProjectIntelligence
 * Page`'s lifecycle history (per the spec's own explicit "Build: ...
 * Employee Transfer History View (timeline-style)" instruction).
 *
 * === Why a lookup FORM, not a route param landing on a pre-selected employee ===
 * Unlike `ProjectIntelligencePage` (reached by drilling down from a row in
 * `ProjectStaffingPage`'s table — a project is always "the one I just clicked
 * on"), nothing in this phase's read layer surfaces a list of employees to
 * drill down FROM (`TransferIntelligenceQueryService` composes
 * `TransferRequest`/`TransferStatusTransition` aggregates, not an employee
 * roster — see its header for the "query/aggregation, not façade" shape that
 * deliberately stops short of re-deriving `EmployeeAllocationSummary`-style
 * employee listings `OrganizationQueryService` already owns). A small
 * "look up by employee ID" affordance — mirroring the same "the user already
 * knows which subject they want, just needs to name it" shape a search box
 * provides — is the natural front door here; `:employeeId` remains a normal
 * route param so a direct link (e.g. from an external roster) still works.
 *
 * `transferRequests`/`timeline` flow through from the backend AS RAW
 * `TransferRequest`/`TransferStatusTransition` rows (see `EmployeeTransfer
 * History`'s backend header for why — "decision history" and "effective
 * transfer dates" already live on `TransferRequest`'s own native columns).
 * This page renders BOTH: a compact request list (covering "transfer
 * requests"/"decision history"/"effective transfer dates" at a glance) and
 * the cross-request `timeline` below it as the actual chronological
 * lifecycle narrative ("lifecycle transitions"/"complete... timeline").
 * =============================================================================
 */

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDate(value: string | null): string {
  if (!value) {
    return '—';
  }
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function RequestCard({ request }: { request: TransferRequestRecord }) {
  return (
    <li className="ti-pool">
      <div className="ti-pool__identity">
        <span className="ti-pool__name">{request.requestNumber}</span>
        <span className="ti-pool__code">
          Requested {formatDate(request.requestedAt)} by {request.requestedByUsername}
          {request.decidedAt ? ` · Decided ${formatDate(request.decidedAt)} by ${request.decidedByUsername ?? '—'}` : ''}
          {request.effectiveTransferDate ? ` · Effective ${formatDate(request.effectiveTransferDate)}` : ''}
        </span>
        {request.decisionRemarks && <span className="ti-pool__code">"{request.decisionRemarks}"</span>}
      </div>
      <StatusBadge label={request.status} tone={toneForTransferStatus(request.status)} />
    </li>
  );
}

function TimelineEntry({ entry }: { entry: EmployeeTransferTimelineEntry }) {
  return (
    <li className="ti-timeline__entry">
      <span className="ti-timeline__marker" aria-hidden="true" />
      <div className="ti-timeline__body">
        <div className="ti-timeline__heading">
          <span className="ti-cell-meta">{entry.requestNumber}</span>
          <StatusBadge label={entry.fromStatus} tone={toneForTransferStatus(entry.fromStatus)} />
          <span className="ti-timeline__arrow" aria-hidden="true">
            →
          </span>
          <StatusBadge label={entry.toStatus} tone={toneForTransferStatus(entry.toStatus)} />
        </div>
        <span className="ti-timeline__meta">
          {formatDateTime(entry.transitionedAt)} · {entry.actorUsername}
        </span>
        {entry.reason && <p className="ti-timeline__reason">“{entry.reason}”</p>}
      </div>
    </li>
  );
}

export function EmployeeTransferHistoryPage() {
  const { fetchEmployeeTransferHistory } = useTransferIntelligence();

  const [employeeIdInput, setEmployeeIdInput] = useState('');
  const [submittedEmployeeId, setSubmittedEmployeeId] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!submittedEmployeeId) {
      return Promise.reject(new Error('No employee selected.'));
    }
    return fetchEmployeeTransferHistory(submittedEmployeeId);
  }, [fetchEmployeeTransferHistory, submittedEmployeeId]);

  const { data, isLoading, error } = useQueryResource(load, 'Unable to load this employee’s transfer history right now.');

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = employeeIdInput.trim();
      if (trimmed) {
        setSubmittedEmployeeId(trimmed);
      }
    },
    [employeeIdInput],
  );

  const hasSearched = submittedEmployeeId !== null;

  return (
    <div className="ti-page">
      <Link to="/transfer-intelligence" className="ti-page__back">
        ← Back to Transfer Intelligence
      </Link>

      <header className="ti-page__header">
        <h1 className="ti-page__title">Employee Transfer History</h1>
        <p className="ti-page__subtitle">
          One employee's complete cross-request transfer timeline — every request, every lifecycle transition, every
          decision, in chronological order.
        </p>
      </header>

      <form className="ti-lookup" onSubmit={handleSubmit} aria-label="Look up an employee by id">
        <div className="ti-lookup__row">
          <input
            type="text"
            className="ti-lookup__input"
            placeholder="Employee id…"
            value={employeeIdInput}
            onChange={(event) => setEmployeeIdInput(event.target.value)}
            aria-label="Employee id"
          />
          <button type="submit" className="ti-lookup__button" disabled={employeeIdInput.trim() === ''}>
            View History
          </button>
        </div>
        <p className="ti-lookup__hint">
          Enter the internal id of the employee whose transfer history you want to view (e.g. from their record in the
          Organization directory).
        </p>
      </form>

      {!hasSearched && (
        <EmptyState
          title="No employee selected"
          description="Enter an employee id above to view their complete transfer history."
        />
      )}

      {hasSearched && isLoading && <LoadingState label="Loading employee transfer history…" />}
      {hasSearched && !isLoading && error && <ErrorState message={error} />}

      {hasSearched && !isLoading && !error && data && (
        <>
          <header className="ti-page__header">
            <h2 className="ti-page__title" style={{ fontSize: '1.25rem' }}>
              {data.employee.name}
            </h2>
            <p className="ti-page__subtitle">{data.employee.employeeCode}</p>
          </header>

          <section className="ti-card" aria-label="Transfer requests">
            <header className="ti-card__header">
              <h2 className="ti-card__title">Transfer Requests</h2>
              <span className="ti-card__count">{data.transferRequests.length}</span>
            </header>
            {data.transferRequests.length === 0 ? (
              <EmptyState title="No transfer requests" description="This employee has never been the subject of a transfer request." />
            ) : (
              <ul className="ti-pool-list">
                {data.transferRequests.map((request) => (
                  <RequestCard key={request.id} request={request} />
                ))}
              </ul>
            )}
          </section>

          <section className="ti-card" aria-label="Lifecycle timeline">
            <header className="ti-card__header">
              <h2 className="ti-card__title">Lifecycle Timeline</h2>
              <span className="ti-card__count">{data.timeline.length}</span>
            </header>
            {data.timeline.length === 0 ? (
              <EmptyState title="No transitions yet" description="None of this employee's transfer requests have moved between lifecycle states." />
            ) : (
              <ol className="ti-timeline">
                {data.timeline.map((entry) => (
                  <TimelineEntry key={entry.id} entry={entry} />
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default EmployeeTransferHistoryPage;
