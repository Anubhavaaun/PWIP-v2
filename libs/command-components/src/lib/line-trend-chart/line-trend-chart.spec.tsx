import { render, screen } from '@testing-library/react';
import { LineTrendChart } from './line-trend-chart';
import { installChartTestEnvironment } from '../charts/chart-test-utils';

/**
 * LineTrendChart.spec
 * =============================================================================
 * Phase 6.0 "Add component rendering tests, empty-state tests, data
 * transformation tests" — applied here to the spec's own named use cases
 * ("Transfers over time, Workforce trends, Utilization trends"): a rendering
 * smoke test per multi-series shape, an empty-state assertion (the SAME
 * "nothing to show is a normal, expected state" posture `<EmptyState>`'s own
 * spec-equivalent would assert), and a row-merge transformation test that
 * exercises `mergeSeriesIntoRows` indirectly through its one observable
 * effect — the legend renders one entry per series, in the SAME order, with
 * a stable color per entry (see `chart-color-tokens.spec.ts` for that
 * resolution rule's own direct coverage).
 * =============================================================================
 */
beforeAll(() => {
  installChartTestEnvironment();
});

describe('LineTrendChart', () => {
  it('renders a single-series trend with its axis figure', () => {
    const { container } = render(
      <LineTrendChart
        series={[{ id: 'utilization', label: 'Organization', points: [{ x: 'Q1', y: 70 }, { x: 'Q2', y: 74 }] }]}
      />,
    );

    expect(container.querySelector('svg')).toBeTruthy();
    // A single series renders no legend — the figure alone identifies it.
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('renders one legend entry per series, in series order, for multi-series data', () => {
    render(
      <LineTrendChart
        series={[
          { id: 'approved', label: 'Approved', points: [{ x: 'Q1', y: 12 }] },
          { id: 'rejected', label: 'Rejected', points: [{ x: 'Q1', y: 4 }] },
          { id: 'pending', label: 'Pending', points: [{ x: 'Q1', y: 6 }] },
        ]}
      />,
    );

    const legendItems = screen.getAllByRole('listitem');
    expect(legendItems.map((item) => item.textContent?.trim())).toEqual(['Approved', 'Rejected', 'Pending']);
  });

  it('renders an empty state when every series has zero points', () => {
    render(
      <LineTrendChart
        series={[{ id: 'utilization', label: 'Organization', points: [] }]}
        emptyTitle="No trend data yet"
        emptyDescription="Nothing to plot for this period."
      />,
    );

    expect(screen.getByText('No trend data yet')).toBeTruthy();
    expect(screen.getByText('Nothing to plot for this period.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('treats a mix of empty and populated series as having data — renders the figure, not the empty state', () => {
    render(
      <LineTrendChart
        series={[
          { id: 'empty-series', label: 'Empty Series', points: [] },
          { id: 'populated', label: 'Populated', points: [{ x: 'Q1', y: 10 }] },
        ]}
      />,
    );

    expect(screen.queryByText(/No trend data/i)).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
