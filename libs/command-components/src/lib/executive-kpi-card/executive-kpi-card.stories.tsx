import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExecutiveKpiCard } from './executive-kpi-card';

const meta: Meta<typeof ExecutiveKpiCard> = {
  component: ExecutiveKpiCard,
  title: 'Command Components/ExecutiveKpiCard',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof ExecutiveKpiCard>;

export const Basic: Story = {
  args: { label: 'Total Employees', primaryValue: 248 },
};

export const WithSecondaryAndTrend: Story = {
  args: {
    label: 'Organization Utilization',
    primaryValue: '76.4%',
    secondaryValue: 'of 248 employees',
    trend: { direction: 'up', label: '+3.1 pts vs. last period' },
    description: 'Across 6 SBGs · 12 ZICs · 24 pools',
  },
};

export const WithStatusTone: Story = {
  args: {
    label: 'Resource Gap',
    primaryValue: 'Critical Shortage',
    secondaryValue: '4 pools',
    tone: 'danger',
    toneLabel: 'Critical',
    trend: { direction: 'up', label: '+2 vs. last period', invert: true },
    description: 'Organization-wide verdict, composed from the Resource Gap engine',
  },
};

export const Row: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.875rem', flexWrap: 'wrap' }}>
      <ExecutiveKpiCard label="Total Employees" primaryValue={248} secondaryValue="across 24 pools" icon="👥" />
      <ExecutiveKpiCard
        label="Organization Utilization"
        primaryValue="76.4%"
        trend={{ direction: 'up', label: '+3.1 pts' }}
        tone="positive"
        toneLabel="Healthy"
      />
      <ExecutiveKpiCard
        label="Open Alerts"
        primaryValue={7}
        secondaryValue="3 critical"
        trend={{ direction: 'down', label: '−2 vs. last week', invert: false }}
        tone="warning"
        toneLabel="Watch"
      />
      <ExecutiveKpiCard
        label="Resource Gap"
        primaryValue="Critical Shortage"
        secondaryValue="4 pools"
        tone="danger"
        toneLabel="Critical"
      />
    </div>
  ),
};
