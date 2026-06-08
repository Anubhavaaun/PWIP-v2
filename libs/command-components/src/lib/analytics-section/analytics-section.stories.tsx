import type { Meta, StoryObj } from '@storybook/react-vite';
import { AnalyticsSection } from './analytics-section';
import { LineTrendChart } from '../line-trend-chart/line-trend-chart';
import { DonutChart } from '../donut-chart/donut-chart';
import { StatusBadge } from '../status-badge/status-badge';

const meta: Meta<typeof AnalyticsSection> = {
  component: AnalyticsSection,
  title: 'Command Components/AnalyticsSection',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof AnalyticsSection>;

export const SingleChart: Story = {
  render: () => (
    <div style={{ width: '32rem' }}>
      <AnalyticsSection title="Utilization trend" description="Organization-wide utilization, last six reporting periods.">
        <LineTrendChart
          series={[{ id: 'utilization', label: 'Organization', tone: 'accent', points: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'].map((x, i) => ({ x, y: [68, 71, 74, 73, 78, 81][i] })) }]}
          valueFormatter={(v) => `${v}%`}
          height={200}
        />
      </AnalyticsSection>
    </div>
  ),
};

export const WithActions: Story = {
  name: 'With trailing actions',
  render: () => (
    <div style={{ width: '32rem' }}>
      <AnalyticsSection
        title="Workforce allocation distribution"
        description="Active employees, by allocation state."
        actions={<StatusBadge label="Updated 2h ago" tone="neutral" />}
      >
        <DonutChart
          data={[
            { id: 'allocated', label: 'Allocated', value: 142, tone: 'positive' },
            { id: 'available', label: 'Available', value: 38, tone: 'info' },
            { id: 'overallocated', label: 'Overallocated', value: 11, tone: 'danger' },
          ]}
          centerLabel="Employees"
        />
      </AnalyticsSection>
    </div>
  ),
};

export const MultiChartGrid: Story = {
  name: 'Multi-chart grid layout',
  render: () => (
    <div style={{ width: '40rem' }}>
      <AnalyticsSection title="Pipeline overview" description="Open transfer requests, by status and by age." multiChart>
        <DonutChart
          data={[
            { id: 'submitted', label: 'Submitted', value: 9, tone: 'info' },
            { id: 'approved', label: 'Approved', value: 14, tone: 'positive' },
            { id: 'rejected', label: 'Rejected', value: 3, tone: 'danger' },
          ]}
          centerLabel="Requests"
        />
        <DonutChart
          data={[
            { id: '0-7', label: '0–7 days', value: 11, tone: 'positive' },
            { id: '8-15', label: '8–15 days', value: 6, tone: 'info' },
            { id: '16-30', label: '16–30 days', value: 4, tone: 'warning' },
            { id: '30+', label: '30+ days', value: 2, tone: 'danger' },
          ]}
          centerLabel="Aging"
        />
      </AnalyticsSection>
    </div>
  ),
};
