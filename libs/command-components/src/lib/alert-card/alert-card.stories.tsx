import type { Meta, StoryObj } from '@storybook/react-vite';
import { AlertCard } from './alert-card';

const meta: Meta<typeof AlertCard> = {
  component: AlertCard,
  title: 'Command Components/AlertCard',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof AlertCard>;

export const Info: Story = {
  args: {
    severity: 'info',
    title: 'Scheduled maintenance this weekend',
    description: 'Reporting exports will be briefly unavailable Saturday 02:00–02:30 UTC.',
  },
};

export const Warning: Story = {
  args: {
    severity: 'warning',
    title: 'High workforce pressure',
    description: 'Demand exceeds supply by more than 15% in this pool — worth active planning attention now.',
    meta: 'Cloud Engineering Pool (CEP-04)',
  },
};

export const Critical: Story = {
  args: {
    severity: 'critical',
    title: 'Critical resource shortage',
    description: 'This pool is staffed below 75% of current demand — the most severe gap this engine classifies.',
    meta: 'Data Platform Pool (DPP-01)',
  },
};

export const Feed: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: '24rem' }}>
      <AlertCard
        severity="critical"
        title="Critical resource shortage"
        description="This pool is staffed below 75% of current demand."
        meta="Data Platform Pool (DPP-01)"
      />
      <AlertCard
        severity="warning"
        title="High workforce pressure"
        description="Demand exceeds supply by more than 15% in this pool."
        meta="Cloud Engineering Pool (CEP-04)"
      />
      <AlertCard
        severity="info"
        title="Planning horizon updated"
        description="The 90-day planning-focus window now includes two newly-approved projects."
      />
    </div>
  ),
};
