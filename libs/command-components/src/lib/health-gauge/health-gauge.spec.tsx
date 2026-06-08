import { render, screen } from '@testing-library/react';
import { HealthGauge } from './health-gauge';

/**
 * HealthGauge.spec
 * =============================================================================
 * Coverage for the spec's closed four-tier vocabulary ("Healthy, Watch, Risk,
 * Critical") and its two named "use for" registers (a precise score —
 * "Schedule stress" — and a classification with no continuous reading —
 * "Workforce pressure"/"Executive health scores"). No `installChartTestEnvironment`
 * here: this is the family's documented non-Recharts exception (see the
 * component header — "renders its own inline SVG"), so there is no
 * `<ResponsiveContainer>` to shim; a plain `<svg viewBox>` measures itself.
 *
 * The "data transformation" surface worth testing here is angle placement —
 * `levelMidpointAngle`/`scoreAngle` are the one place a wrong calculation
 * would silently point the needle at the wrong band, so this spec asserts
 * the needle's rendered endpoint moves monotonically with `score`, and that
 * the active band's legend entry — the textual fallback for anyone who can't
 * read the needle's angle — always names the SAME tier `level` declares.
 * =============================================================================
 */
function needleEndpoint(container: HTMLElement): { x: number; y: number } {
  const needle = container.querySelector('.command-health-gauge__needle') as SVGLineElement | null;
  expect(needle).toBeTruthy();
  return { x: Number(needle?.getAttribute('x2')), y: Number(needle?.getAttribute('y2')) };
}

describe('HealthGauge', () => {
  it('renders the dial, the active-level legend entry, and the readout label', () => {
    const { container } = render(<HealthGauge level="watch" score={64} description="Workforce pressure trending toward Medium" />);

    expect(container.querySelector('svg[role="img"]')).toBeTruthy();
    expect(container.querySelector('.command-health-gauge__label')?.textContent).toBe('Watch');
    expect(screen.getByText('64 of 100')).toBeTruthy();
    expect(screen.getByText('Workforce pressure trending toward Medium')).toBeTruthy();

    const activeLegendItem = container.querySelector('.command-health-gauge__legend-item--active');
    expect(activeLegendItem?.textContent?.trim()).toBe('Watch');
  });

  it('honors a custom domain label without changing the underlying level the legend highlights', () => {
    const { container } = render(<HealthGauge level="risk" label="High Pressure" />);

    expect(screen.getByText('High Pressure')).toBeTruthy();
    const activeLegendItem = container.querySelector('.command-health-gauge__legend-item--active');
    // The legend always names the closed-vocabulary word for the active tier — `label` overrides the readout, not the legend's own classification key.
    expect(activeLegendItem?.textContent?.trim()).toBe('At Risk');
  });

  it('positions the needle further toward the critical extreme as the score falls', () => {
    const { container: healthy } = render(<HealthGauge level="healthy" score={95} />);
    const { container: critical } = render(<HealthGauge level="critical" score={5} />);

    const healthyEnd = needleEndpoint(healthy);
    const criticalEnd = needleEndpoint(critical);

    // A higher score points further left (toward 180°); a lower score, further right (toward 0°) — the needle's x position must move accordingly.
    expect(healthyEnd.x).toBeLessThan(criticalEnd.x);
  });

  it('rests the needle at the active level’s segment midpoint when no precise score is supplied', () => {
    const { container: withScore } = render(<HealthGauge level="watch" score={50} />);
    const { container: withoutScore } = render(<HealthGauge level="watch" />);

    // `score=50` sits at the dial's exact center (90°); `watch`'s own segment midpoint (index 1 of 4) is NOT the center — the two renders must therefore differ.
    expect(needleEndpoint(withScore)).not.toEqual(needleEndpoint(withoutScore));
  });

  it('renders all four tiers in the legend regardless of which is active', () => {
    const { container } = render(<HealthGauge level="critical" />);
    const legendLabels = Array.from(container.querySelectorAll('.command-health-gauge__legend-item')).map((item) => item.textContent?.trim());
    expect(legendLabels).toEqual(['Healthy', 'Watch', 'At Risk', 'Critical']);
  });
});
