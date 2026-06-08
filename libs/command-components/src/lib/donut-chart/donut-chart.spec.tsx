import { render, screen } from '@testing-library/react';
import { DonutChart } from './donut-chart';
import { CHART_TONE_COLORS, chartPaletteColor } from '../charts/chart-color-tokens';
import { installChartTestEnvironment } from '../charts/chart-test-utils';

/**
 * DonutChart.spec
 * =============================================================================
 * Coverage for the spec's named use cases ("Project status distribution,
 * Transfer status distribution, Workforce allocation distribution") — a
 * rendering test asserting the legend's computed `value` AND `share` figures
 * (the "Percentage breakdowns" requirement made literal — see this
 * component's header), an empty-state test covering BOTH the "no slices" and
 * the "every slice is zero" shapes (the latter being the one a naive ring
 * renderer gets wrong), and a tone-resolution test mirroring
 * `BarComparisonChart.spec`'s identical "domain tone wins, palette is the
 * fallback" assertion for THIS chart's slice fills.
 * =============================================================================
 */
beforeAll(() => {
  installChartTestEnvironment();
});

function sliceFillsOf(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.recharts-pie-sector path')).map((path) => path.getAttribute('fill') ?? '');
}

describe('DonutChart', () => {
  it('renders a legend row per slice with its value and computed percentage share', () => {
    render(
      <DonutChart
        data={[
          { id: 'active', label: 'Active', value: 18, tone: 'positive' },
          { id: 'on-hold', label: 'On Hold', value: 6, tone: 'warning' },
        ]}
      />,
    );

    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('18')).toBeTruthy();
    expect(screen.getByText('75%')).toBeTruthy(); // 18 / 24
    expect(screen.getByText('On Hold')).toBeTruthy();
    expect(screen.getByText('25%')).toBeTruthy(); // 6 / 24
  });

  it('renders the formatted total in the centered overlay by default', () => {
    render(
      <DonutChart
        data={[{ id: 'a', label: 'A', value: 10 }, { id: 'b', label: 'B', value: 15 }]}
        valueFormatter={(v) => `${v} pools`}
        centerLabel="Pools"
      />,
    );

    expect(screen.getByText('25 pools')).toBeTruthy();
    expect(screen.getByText('Pools')).toBeTruthy();
  });

  it('colors each slice by its domain tone when one is supplied, falling back to the stable palette otherwise', () => {
    const { container, rerender } = render(
      <DonutChart data={[{ id: 'balanced', label: 'Balanced', value: 9, tone: 'positive' }, { id: 'critical', label: 'Critical', value: 1, tone: 'danger' }]} />,
    );
    expect(sliceFillsOf(container)).toEqual([CHART_TONE_COLORS.positive, CHART_TONE_COLORS.danger]);

    rerender(<DonutChart data={[{ id: 'a', label: 'A', value: 5 }, { id: 'b', label: 'B', value: 5 }]} />);
    expect(sliceFillsOf(container)).toEqual([chartPaletteColor(0), chartPaletteColor(1)]);
  });

  it('renders an empty state when there are no slices', () => {
    render(<DonutChart data={[]} emptyTitle="No breakdown yet" />);
    expect(screen.getByText('No breakdown yet')).toBeTruthy();
  });

  it('renders an empty state when every slice is present but zero — never a meaningless full ring', () => {
    render(
      <DonutChart
        data={[{ id: 'approved', label: 'Approved', value: 0 }, { id: 'rejected', label: 'Rejected', value: 0 }]}
        emptyTitle="Nothing to break down yet"
      />,
    );
    expect(screen.getByText('Nothing to break down yet')).toBeTruthy();
    expect(screen.queryByText('Approved')).toBeNull();
  });
});
