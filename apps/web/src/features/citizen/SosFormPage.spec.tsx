import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOfflineSosStore } from '@/stores/offline-sos.store';
import { SosFormPage } from './SosFormPage';

vi.mock('@/components/map/LocationPinPicker', () => ({
  LocationPinPicker: () => <div data-testid="mock-location-picker">Map Pin Picker</div>,
}));

describe('SosFormPage', () => {
  beforeEach(() => {
    useOfflineSosStore.setState({ drafts: [] });
  });

  it('navigates all 3 SOS steps and saves a local offline draft distinctly from server confirmation', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/sos/new?category=MEDICAL']}>
          <SosFormPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Incident Description/i), {
      target: { value: 'Severe chest trauma and flooding blocking street entrance.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Next: Location/i }));
    expect(screen.getByTestId('mock-location-picker')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Next: Urgency & Submit/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Offline Draft/i }));

    expect(
      screen.getByText(/Saved Locally Only — Pending Server Confirmation/i),
    ).toBeInTheDocument();
    expect(useOfflineSosStore.getState().drafts).toHaveLength(1);
    expect(useOfflineSosStore.getState().drafts[0]?.syncStatus).toBe('DRAFT');
  });
});
