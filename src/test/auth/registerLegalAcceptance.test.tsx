import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RegisterPage from '@/pages/RegisterPage';

const mockSignUp = vi.fn();
const mockGetPublishedLegalDocuments = vi.fn();
const mockAcceptLegalDocuments = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      signUp: (...args: unknown[]) => mockSignUp(...args),
    },
  },
}));

vi.mock('@/hooks/useBrandingLogo', () => ({
  useBrandingLogo: () => ({ horizontalLogo: null, squareLogo: null, appName: 'Test' }),
}));

vi.mock('@/features/shared/helpers/messages', () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/lib/legalDocumentsApi', () => ({
  getPublishedLegalDocuments: (...args: unknown[]) => mockGetPublishedLegalDocuments(...args),
  acceptLegalDocuments: (...args: unknown[]) => mockAcceptLegalDocuments(...args),
  legalDocumentPath: (key: string) => {
    if (key === 'terms') return '/terms';
    if (key === 'security_policy') return '/security-policy';
    return '/privacy-policy';
  },
  legalDocumentLabel: (key: string) => {
    if (key === 'terms') return 'Regulamin';
    if (key === 'security_policy') return 'Polityka bezpieczeństwa';
    return 'Polityka prywatności / RODO';
  },
}));

function renderRegisterPage() {
  return render(createElement(
    MemoryRouter,
    { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    createElement(RegisterPage),
  ));
}

function fillRegisterForm() {
  fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Jan' } });
  fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'Kowalski' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'jan@example.com' } });
  fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'Password1!' } });
}

describe('RegisterPage legal acceptance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPublishedLegalDocuments.mockResolvedValue([
      {
        id: 'terms-1',
        document_key: 'terms',
        title: 'Regulamin',
        version: '1.0.0',
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
      {
        id: 'policy-1',
        document_key: 'security_policy',
        title: 'Polityka bezpieczeństwa',
        version: '1.0.0',
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
      {
        id: 'privacy-1',
        document_key: 'privacy_policy',
        title: 'Polityka prywatności / RODO',
        version: '1.0.0',
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
    ]);
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: null });
  });

  it('blokuje rejestrację bez akceptacji dokumentów', async () => {
    renderRegisterPage();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /zarejestruj się/i })).not.toBeDisabled();
    });
    fillRegisterForm();

    fireEvent.click(screen.getByRole('button', { name: /zarejestruj się/i }));

    await waitFor(() => {
      expect(screen.getByText('Akceptacja wymaganych dokumentów jest obowiązkowa')).toBeInTheDocument();
    });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('wysyła rejestrację z zaakceptowanymi wersjami dokumentów', async () => {
    renderRegisterPage();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /zarejestruj się/i })).not.toBeDisabled();
    });
    expect(screen.getAllByRole('link', { name: /regulamin/i })[0]).toHaveAttribute('href', '/terms');
    expect(screen.getAllByRole('link', { name: /polityka bezpieczeństwa/i })[0]).toHaveAttribute('href', '/security-policy');
    expect(screen.getAllByRole('link', { name: /rodo/i })[0]).toHaveAttribute('href', '/privacy-policy');
    fillRegisterForm();
    fireEvent.click(screen.getByRole('checkbox'));

    fireEvent.click(screen.getByRole('button', { name: /zarejestruj się/i }));

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalled();
    });

    expect(mockSignUp.mock.calls[0][0]).toMatchObject({
      email: 'jan@example.com',
      options: {
        data: {
          accepted_legal_documents: [
            { document_key: 'terms', version: '1.0.0' },
            { document_key: 'security_policy', version: '1.0.0' },
            { document_key: 'privacy_policy', version: '1.0.0' },
          ],
        },
      },
    });
  });
});
