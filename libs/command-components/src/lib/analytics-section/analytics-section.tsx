import { ReactNode } from 'react';
import './analytics-section.css';

export interface AnalyticsSectionProps {
  /** A short, scannable name for what this section visualizes — e.g. "Utilization trend", "Pool capacity comparison". Mirrors `<InsightCard>`'s `title` register: a noun phrase naming the thing, not an instruction. */
  title: string;
  /** Optional one-line explanation of what the visualization shows or how to read it — e.g. "Organization-wide utilization, last six reporting periods." Same "never assert without explaining" register every `*-page.tsx` header documents for its own section copy. */
  description?: string;
  /** Optional header-row affordances — e.g. a legend, a period toggle, a "View full report" link. Rendered flush right, the same slot `<SummaryCard>`'s headline row reserves for a trailing `<TrendBadge>`. */
  actions?: ReactNode;
  /** The chart (or charts) this section hosts — typically one `<LineTrendChart>`/`<BarComparisonChart>`/`<DonutChart>`/`<HealthGauge>`/`<HeatmapGrid>`, or a small composed group of them. */
  children: ReactNode;
  /** When `true`, lays `children` out as a responsive multi-column grid (`command-analytics-section__grid`) instead of a single stacked column — for sections that host more than one chart side by side, mirroring `pi-card-grid`/`rg-section-grid`'s identical "two-up, collapses to one column" shape. */
  multiChart?: boolean;
}

/**
 * <AnalyticsSection>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" design-system addition — the
 * reusable layout wrapper the spec names verbatim ("AnalyticsSection —
 * Reusable layout wrapper for charts"), and the ONE shape every chart this
 * phase adds renders inside, on every touched surface (Dashboard Home,
 * Project/Transfer Intelligence, Resource Gap/Planning, Executive
 * Intelligence/Reporting alike).
 *
 * Generalizes the identical `*-card` shell `pi-card`/`ti-card`/`rg-card`/
 * `rp-card`/`er-card` each restate per phase (header rationale: "the shared
 * card shell every section renders inside") into ONE shared primitive — not
 * because those phases were wrong to restate it (their own headers explain
 * why "one phase, one prefix" intentionally duplicates small surfaces), but
 * because THIS phase's defining property is that the SAME chart shape lands
 * on top of SIX different prefixes at once; restating the shell six more
 * times would be the literal "scatter chart-library usage throughout pages"
 * anti-pattern the spec calls out, one layer up from the chart components
 * themselves.
 *
 * Renders a title + optional description + optional trailing actions in its
 * header (the SAME `__title`/`__note` register every sibling card uses), then
 * a body that holds whatever chart(s) the caller composes inside it — this
 * component knows nothing about Recharts, series, or domains; it is purely
 * the card shell and heading rhythm, exactly the "reusable layout wrapper"
 * the spec asks for and nothing more.
 * =============================================================================
 */
export function AnalyticsSection({ title, description, actions, children, multiChart = false }: AnalyticsSectionProps) {
  return (
    <section className="command-analytics-section">
      <header className="command-analytics-section__header">
        <div className="command-analytics-section__heading">
          <h3 className="command-analytics-section__title">{title}</h3>
          {description && <p className="command-analytics-section__description">{description}</p>}
        </div>
        {actions && <div className="command-analytics-section__actions">{actions}</div>}
      </header>
      <div className={multiChart ? 'command-analytics-section__grid' : 'command-analytics-section__body'}>{children}</div>
    </section>
  );
}

export default AnalyticsSection;
