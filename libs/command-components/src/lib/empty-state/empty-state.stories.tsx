import type { Meta, StoryObj } from '@storybook/react-vite';
import { EmptyState } from './empty-state';

const meta: Meta<typeof EmptyState> = {
  component: EmptyState,
  title: 'Command Components/EmptyState',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof EmptyState>;

export const TitleOnly: Story = {
  args: { title: 'No employees found' },
};

export const WithDescription: Story = {
  args: {
    title: 'No active allocations',
    description: 'This project has no employees currently assigned to it.',
  },
};

export const WithAction: Story = {
  args: {
    title: 'No results match your filters',
    description: 'Try adjusting or clearing the current filters to see more results.',
    action: <button type="button">Clear filters</button>,
  },
};
