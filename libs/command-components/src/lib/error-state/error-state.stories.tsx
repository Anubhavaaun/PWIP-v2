import type { Meta, StoryObj } from '@storybook/react-vite';
import { ErrorState } from './error-state';

const meta: Meta<typeof ErrorState> = {
  component: ErrorState,
  title: 'Command Components/ErrorState',
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<typeof ErrorState>;

export const MessageOnly: Story = {
  args: { message: 'Unable to load this data right now.' },
};

export const WithRetry: Story = {
  args: {
    message: 'Unable to load pool capacity right now.',
    onRetry: () => alert('Retrying…'),
  },
};
