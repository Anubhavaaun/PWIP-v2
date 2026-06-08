import { Link } from 'react-router-dom';
import { StatusBadge } from '@pwip/command-components';
import './executive-reporting-page.css';

/**
 * ExecutiveReportsDashboardPage — `/executive-reporting`
 * =============================================================================
 * The Phase 5.2 "Executive Reporting & Export Center" front door — a pure
 * navigation surface, the SAME "front door card, then click through for
 * depth" shape `ExecutiveDashboardPage`/`ResourcePlanningDashboardPage`
 * establish for THEIR own multi-view phases, with one deliberate difference:
 * there is no organization-wide headline `<SummaryCard>` row here, because
 * there is no single organization-wide figure this whole PHASE shares — each
 * of the four reports below covers a genuinely different audience question
 * (organization-wide health, workforce, transfers, portfolio), and forcing
 * one shared headline row would either duplicate the Executive Summary
 * Report's own cards (redundant) or invent a cross-report figure no engine
 * computes (re-derivation — exactly what this whole phase exists to avoid).
 * The Executive Summary Report IS that headline view; this dashboard simply
 * routes to it as the first, most prominent card.
 *
 * Every card link below routes straight to `GET /executive-reporting/*` —
 * each rendered, self-sufficient report view, never a partial preview this
 * dashboard would need to keep in sync.
 * =============================================================================
 */

export function ExecutiveReportsDashboardPage() {
  return (
    <div className="er-page">
      <header className="er-page__header">
        <h1 className="er-page__title">Executive Reporting &amp; Export Center</h1>
        <p className="er-page__subtitle">
          Reusable management reports — a read-only layer that converts Executive Intelligence's already-computed
          outputs into four named documents an executive can read, share, or export as one self-contained record.
          Every figure here is selected, never re-derived, from a sibling engine's own already-computed response (see
          each report's own view for the full breakdown behind its figures). Each report arrives wrapped in one
          shared envelope carrying its <code>reportType</code> and <code>generatedAt</code> timestamp — "exporting to
          JSON" is simply persisting that same response body; the contract is already shaped for PDF/Excel
          generation to be added later without changing it.
        </p>
      </header>

      <nav className="er-card-grid" aria-label="Executive reporting views">
        <Link to="/executive-reporting/executive-summary" className="er-card">
          <h2 className="er-card__title">Executive Summary Report</h2>
          <p className="er-card__note">
            The front-door management bundle: organization overview, portfolio health, workforce health, transfer
            performance, and critical alerts — one organization-wide headline per section, in one exportable
            document.
          </p>
        </Link>
        <Link to="/executive-reporting/workforce" className="er-card">
          <h2 className="er-card__title">Workforce Report</h2>
          <p className="er-card__note">
            Resource gap summary, workforce pressure distribution, planning-focus risks, and balancing
            opportunities — the planning engine's own four reads, bundled as one workforce management document.
          </p>
        </Link>
        <Link to="/executive-reporting/transfers" className="er-card">
          <h2 className="er-card__title">Transfer Report</h2>
          <p className="er-card__note">
            Pipeline counts, approval/rejection rate, an aging summary, and transfer trends — the transfer engine's
            pipeline, outcome, aging, and movement reads, bundled as one performance document.
          </p>
        </Link>
        <Link to="/executive-reporting/portfolio" className="er-card">
          <h2 className="er-card__title">Portfolio Report</h2>
          <p className="er-card__note">
            Project counts, schedule-stress distribution, resource-pressure context, and executive alerts — a
            portfolio-altitude census paired with the SAME cross-domain alert feed the front door surfaces, carried
            through verbatim — <StatusBadge label="Critical" tone="danger" /> first.
          </p>
        </Link>
      </nav>
    </div>
  );
}

export default ExecutiveReportsDashboardPage;
