import type { Meta, StoryObj } from '@storybook/react-vite';
import { HealthGauge } from './health-gauge';

const meta: Meta<typeof HealthGauge> = {
  component: HealthGauge,
  title: 'Command Components/HealthGauge',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof HealthGauge>;

export const Healthy: Story = {
  args: { level: 'healthy', score: 88, description: 'Schedule stress score: 88 of 100' },
};

export const Watch: Story = {
  args: { level: 'watch', score: 64, description: 'Workforce pressure trending toward Medium' },
};

export const Risk: Story = {
  args: { level: 'risk', score: 38, description: '3 of 12 pools running a capacity shortfall' },
};

export const Critical: Story = {
  args: { level: 'critical', score: 12, description: 'Organization health score: 12 of 100 — needs attention now' },
};

export const WithoutScore: Story = {
  name: 'Classification only — no precise score',
  args: { level: 'risk', label: 'High Pressure', description: 'Demand exceeds supply by more than 15% organization-wide' },
};

export const Stack: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', maxWidth: '48rem' }}>
      <div style={{ width: '14rem' }}>
        <HealthGauge level="healthy" score={88} description="Schedule stress" />
      </div>
      <div style={{ width: '14rem' }}>
        <HealthGauge level="watch" score={64} description="Workforce pressure" />
      </div>
      <div style={{ width: '14rem' }}>
        <HealthGauge level="critical" score={12} description="Executive health score" />
      </div>
    </div>
  ),
};
