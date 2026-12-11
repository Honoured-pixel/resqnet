import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CitizenHomePage } from './CitizenHomePage';

function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<CitizenHomePage />} />
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route path="/sos/new" element={<div>SOS Form Screen</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CitizenHomePage', () => {
  it('renders emergency SOS button, categories, location card, and official services disclaimer', () => {
    renderHome();

    expect(
      screen.getByRole('button', { name: /Activate Emergency SOS Assistance/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Medical Emergency/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Food & Water/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Rescue & Evacuation/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Emergency Shelter/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/supplement official emergency services/i),
    ).toBeInTheDocument();
  });

  it('updates selected emergency category and routes to sign-in when unauthenticated SOS is tapped', () => {
    renderHome();

    fireEvent.click(screen.getByRole('button', { name: /Medical Emergency/i }));
    expect(screen.getByText(/Selected category:/i).textContent).toContain(
      'Medical Emergency',
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Activate Emergency SOS Assistance/i }),
    );
    expect(screen.getByText('Login Screen')).toBeInTheDocument();
  });
});
