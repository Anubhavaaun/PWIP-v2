import type { Meta, StoryObj } from '@storybook/react-vite';
import { InsightCard } from './insight-card';

const meta: Meta<typeof InsightCard> = {
  component: InsightCard,
  title: 'Command Components/InsightCard',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof InsightCard>;

export const Positive: Story = {
  args: {
    severity: 'positive',
    title: 'Utilization stabilized within target band',
    description: 'Organization-wide utilization has held between 70–85% for three consecutive reporting periods.',
  },
};

export const Info: Story = {
  args: {
    severity: 'info',
    title: 'Transfer approval times trending down',
    description: 'The average time to approve a transfer request has fallen from 4.2 to 3.1 days over the last quarter.',
  },
};

export const Warning: Story = {
  args: {
    severity: 'warning',
    title: 'Three pools approaching critical pressure',
    description: 'Workforce pressure has climbed from medium to high in three pools over the last two planning cycles.',
    recommendation: 'Review the Workforce Pressure report for these pools and consider proactive transfers from surplus pools.',
  },
};

export const Critical: Story = {
  args: {
    severity: 'critical',
    title: 'Schedule stress concentrated in one SBG',
    description: 'Five of the seven projects currently classified High Risk for schedule stress sit in the same SBG.',
    recommendation: 'Prioritize a milestone review for that SBG before the next planning cycle closes.',
  },
};

export const Stack: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', minWidth: '26rem' }}>
      <InsightCard
        severity="critical"
        title="Schedule stress concentrated in one SBG"
        description="Five of the seven projects currently classified High Risk for schedule stress sit in the same SBG."
        recommendation="Prioritize a milestone review for that SBG before the next planning cycle closes."
      />
      <InsightCard
        severity="warning"
        title="Three pools approaching critical pressure"
        description="Workforce pressure has climbed from medium to high in three pools over the last two planning cycles."
        recommendation="Review the Workforce Pressure report and consider proactive transfers from surplus pools."
      />
      <InsightCard
        severity="positive"
        title="Utilization stabilized within target band"
        description="Organization-wide utilization has held between 70–85% for three consecutive reporting periods."
      />
    </div>
  ),
};
