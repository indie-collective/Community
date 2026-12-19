import { expect, userEvent, within } from 'storybook/test';

import PreviousEditionPicker from './PreviousEditionPicker';

export default {
  title: 'Forms/PreviousEditionPicker',
  component: PreviousEditionPicker,
  decorators: [(Story) => <div style={{ maxWidth: 480 }}><Story /></div>],
  parameters: {
    router: {
      routes: [
        { path: 'previous-edition', loader: () => ({ match: null }) },
        { path: 'search-event', loader: () => [{ id: 'e0', name: 'Nantes Game Jam 2025', starts_at: '2025-11-14T17:00:00.000Z' }] },
      ],
    },
  },
};

// An event's earlier edition, found by name.
export const Search = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search for the previous edition' }), 'Nantes');
    await expect(await canvas.findByText(/Nantes Game Jam 2025/)).toBeVisible();
  },
};

// #394: found by the name of the event being added, until it's changed.
export const Found = {
  args: { draft: { name: 'Nantes Game Jam 2026' } },
  parameters: {
    router: {
      routes: [
        {
          path: 'previous-edition',
          loader: () => ({ match: { id: 'e0', name: 'Nantes Game Jam 2025', starts_at: '2025-11-14T17:00:00.000Z', time_zone: 'Europe/Paris' } }),
        },
        { path: 'search-event', loader: () => [] },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/We found Nantes Game Jam 2025/)).toBeVisible();
    await expect(canvasElement.querySelector('[name=previous_edition_id]')).toHaveValue('e0');
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }));
    await expect(canvasElement.querySelector('[name=previous_edition_id]')).toHaveValue('');
  },
};
