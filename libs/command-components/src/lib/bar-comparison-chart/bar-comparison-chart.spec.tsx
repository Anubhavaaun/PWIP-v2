import { render, screen } from '@testing-library/react';
import { BarComparisonChart } from './bar-comparison-chart';
import { CHART_TONE_COLORS, chartPaletteColor } from '../charts/chart-color-tokens';
import { installChartTestEnvironment } from '../charts/chart-test-utils';

/**
 * BarComparisonChart.spec
 * =============================================================================
 * Coverage for the spec's named use cases ("Pool comparisons, Resource gap
 * comparisons, Project comparisons") — a rendering test per `layout` (the
 * one structural choice the spec calls out by name), an empty-state
 * assertion, and a data-transformation test asserting the "domain tone wins,
 * stable palette is the fallback" per-bar color resolution this wrapper
 * applies via `resolveChartColor` (see `chart-color-tokens.spec.ts` for that
 * helper's own direct unit coverage — this test exercises it through the
 * ONE place it is observable from outside: each bar's rendered fill).
 * =============================================================================
 */
beforeAll(() => {
  installChartTestEnvironment();
});

function fillsOf(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.recharts-bar-rectangle path')).map((path) => path.getAttribute('fill') ?? '');
}

describe('BarComparisonChart', () => {
  it('renders a vertical comparison figure', () => {
    const { container } = render(
      <BarComparisonChart data={[{ id: 'alpha', label: 'Pool Alpha', value: 86 }, { id: 'bravo', label: 'Pool Bravo', value: 64 }]} layout="vertical" />,
    );

    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(2);
  });

  it('renders a horizontal comparison figure for the same data', () => {
    const { container } = render(
      <BarComparisonChart data={[{ id: 'alpha', label: 'Pool Alpha', value: 86 }, { id: 'bravo', label: 'Pool Bravo', value: 64 }]} layout="horizontal" />,
    );

    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(2);
  });

  it('colors each bar by its domain tone when one is supplied', () => {
    const { container } = render(
      <BarComparisonChart
        data={[
          { id: 'balanced', label: 'Balanced', value: 12, tone: 'positive' },
          { id: 'critical', label: 'Critical', value: 3, tone: 'danger' },
        ]}
      />,
    );

    expect(fillsOf(container)).toEqual([CHART_TONE_COLORS.positive, CHART_TONE_COLORS.danger]);
  });

  it('falls back to the stable cycling palette, by position, when entries carry no tone', () => {
    const { container } = render(
      <BarComparisonChart
        data={[
          { id: 'p1', label: 'Project Atlas', value: 1_200_000 },
          { id: 'p2', label: 'Project Borealis', value: 860_000 },
        ]}
      />,
    );

    expect(fillsOf(container)).toEqual([chartPaletteColor(0), chartPaletteColor(1)]);
  });

  it('renders an empty state when there is nothing to compare', () => {
    render(<BarComparisonChart data={[]} emptyTitle="No comparison data yet" />);

    expect(screen.getByText('No comparison data yet')).toBeTruthy();
  });
});
