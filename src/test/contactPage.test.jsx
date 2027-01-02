import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AgencyContext } from '../context/AgencyContext';
import ContactPage from '../pages/public/ContactPage';

function renderContact(agencyValue) {
  return render(
    <MemoryRouter>
      <AgencyContext.Provider value={agencyValue}>
        <ContactPage />
      </AgencyContext.Provider>
    </MemoryRouter>
  );
}

describe('ContactPage', () => {
  it('shows agency name, tappable phone and email, and address when filled', () => {
    renderContact({
      settings: {
        agencyName: 'City Travels',
        phone: '+91 9876543210',
        email: 'support@citytravels.example',
        address: '12 Station Road, Hyderabad',
      },
      loading: false,
      error: null,
      retry: () => {},
    });

    expect(screen.getByText('City Travels')).toBeInTheDocument();
    const phoneLink = screen.getByRole('link', { name: /\+91 9876543210/ });
    expect(phoneLink).toHaveAttribute('href', 'tel:+919876543210');

    const emailLink = screen.getByRole('link', {
      name: /support@citytravels\.example/,
    });
    expect(emailLink).toHaveAttribute('href', 'mailto:support@citytravels.example');
    expect(screen.getByText('12 Station Road, Hyderabad')).toBeInTheDocument();
  });

  it('shows "No information available" when phone, email, and address are all empty', () => {
    renderContact({
      settings: {
        agencyName: 'City Travels',
        phone: '',
        email: '',
        address: '',
      },
      loading: false,
      error: null,
      retry: () => {},
    });

    expect(screen.getByText('No information available')).toBeInTheDocument();
    expect(screen.queryByText('City Travels')).not.toBeInTheDocument();
  });
});
