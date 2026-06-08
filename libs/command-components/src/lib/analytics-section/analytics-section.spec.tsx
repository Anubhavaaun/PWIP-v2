import { render, screen } from '@testing-library/react';
import { AnalyticsSection } from './analytics-section';

/**
 * AnalyticsSection.spec
 * =============================================================================
 * The "reusable layout wrapper" the spec names verbatim carries no chart
 * logic of its own — its whole contract is "render the heading rhythm, the
 * optional actions slot, and lay `children` out as either a single column or
 * a responsive grid." This spec asserts exactly that contract: title/
 * description/actions render in the right slots, `children` always renders,
 * and `multiChart` selects the documented layout class — nothing more,
 * because there is nothing more this component is responsible for.
 * =============================================================================
 */
describe('AnalyticsSection', () => {
  it('renders its title, description, actions, and children', () => {
    render(
      <AnalyticsSection title="Utilization trend" description="Organization-wide, last six periods." actions={<span>Updated 2h ago</span>}>
        <p>Chart goes here</p>
      </AnalyticsSection>,
    );

    expect(screen.getByRole('heading', { name: 'Utilization trend' })).toBeTruthy();
    expect(screen.getByText('Organization-wide, last six periods.')).toBeTruthy();
    expect(screen.getByText('Updated 2h ago')).toBeTruthy();
    expect(screen.getByText('Chart goes here')).toBeTruthy();
  });

  it('omits the description and actions slots when not supplied', () => {
    const { container } = render(
      <AnalyticsSection title="Pipeline distribution">
        <p>Chart</p>
      </AnalyticsSection>,
    );

    expect(container.querySelector('.command-analytics-section__description')).toBeNull();
    expect(container.querySelector('.command-analytics-section__actions')).toBeNull();
  });

  it('lays children out in a single body by default, and a responsive grid when multiChart is set', () => {
    const { container: single } = render(
      <AnalyticsSection title="Single">
        <p>Chart A</p>
      </AnalyticsSection>,
    );
    expect(single.querySelector('.command-analytics-section__body')).toBeTruthy();
    expect(single.querySelector('.command-analytics-section__grid')).toBeNull();

    const { container: multi } = render(
      <AnalyticsSection title="Multi" multiChart>
        <p>Chart A</p>
        <p>Chart B</p>
      </AnalyticsSection>,
    );
    expect(multi.querySelector('.command-analytics-section__grid')).toBeTruthy();
    expect(multi.querySelector('.command-analytics-section__body')).toBeNull();
  });
});
