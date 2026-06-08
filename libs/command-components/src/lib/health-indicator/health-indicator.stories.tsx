import type { Meta, StoryObj } from '@storybook/react-vite';
import { HealthIndicator } from './health-indicator';

const meta: Meta<typeof HealthIndicator> = {
  component: HealthIndicator,
  title: 'Command Components/HealthIndicator',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof HealthIndicator>;

export const Healthy: Story = {
  args: { level: 'healthy', description: '9 of 12 pools within target band' },
};

export const Watch: Story = {
  args: { level: 'watch', description: '2 pools trending toward shortage' },
};

export const Risk: Story = {
  args: { level: 'risk', description: '3 pools in shortage organization-wide' },
};

export const Critical: Story = {
  args: { level: 'critical', description: '4 pools in critical shortage — needs attention now' },
};

export const CustomLabel: Story = {
  name: 'Custom domain-specific label',
  args: { level: 'risk', label: 'High Pressure', description: 'Demand exceeds supply by more than 15%' },
};

export const Stack: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', minWidth: '20rem' }}>
      <HealthIndicator level="healthy" description="9 of 12 pools within target band" />
      <HealthIndicator level="watch" description="2 pools trending toward shortage" />
      <HealthIndicator level="risk" description="3 pools in shortage organization-wide" />
      <HealthIndicator level="critical" description="4 pools in critical shortage — needs attention now" />
    </div>
  ),
};
