import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { LandingSectionRow } from '@/features/landing/types';

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}));

const { mockUpsert, mockFrom, notifySuccess, notifyError } = vi.hoisted(() => {
  const upsert = vi.fn(async () => ({ data: null, error: null }));
  const from = vi.fn((table: string) => {
    if (table === 'ad_settings') {
      return {
        select: vi.fn(() => ({
          limit: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
      };
    }

    return {
      upsert,
    };
  });

  return {
    mockUpsert: upsert,
    mockFrom: from,
    notifySuccess: vi.fn(),
    notifyError: vi.fn(),
  };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(() => ({ data: { session: null } })),
    },
    from: mockFrom,
  },
}));

vi.mock('@/features/section-analytics/api', () => ({
  trackSectionEvent: vi.fn(async () => undefined),
}));

vi.mock('@/features/shared/helpers/messages', () => ({
  notify: {
    success: notifySuccess,
    error: notifyError,
  },
}));

import { renderSection } from '@/features/landing/utils/dynamicComponent';
import SectionRenderer from '@/features/landing/components/SectionRenderer';
import SectionCard from '@/features/landing/components/SectionCard';
import ExportImportPage from '@/pages/admin/ExportImportPage';

function buildSection(overrides: Partial<LandingSectionRow> = {}): LandingSectionRow {
  return {
    id: 'section-1',
    page: 'home',
    section_type: 'hero',
    sort_order: 0,
    is_published: true,
    content: { headline: 'Built-in headline' },
    component_code: null,
    component_fields: null,
    custom_css: null,
    auth_visibility: 'all',
    publish_at: null,
    translations: {},
    animation: '',
    animation_delay: 0,
    password_hash: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockClear();
  mockUpsert.mockClear();
  (window as typeof window & { __landingCodeExecuted?: boolean }).__landingCodeExecuted = false;
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    writable: true,
    value: class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  });
});

describe('landing security hardening', () => {
  it('renders the built-in registry section instead of executing component_code', () => {
    const section = buildSection({
      component_code: 'window.__landingCodeExecuted = true; return React.createElement("div", null, "Injected section");',
    });

    render(renderSection(section)!);

    expect(screen.getByText('Built-in headline')).toBeInTheDocument();
    expect(screen.queryByText('Injected section')).not.toBeInTheDocument();
    expect((window as typeof window & { __landingCodeExecuted?: boolean }).__landingCodeExecuted).toBe(false);
  });

  it('does not execute or render custom-code sections without a built-in registry component', () => {
    const section = buildSection({
      section_type: 'custom_code',
      component_code: 'window.__landingCodeExecuted = true; return React.createElement("div", null, "Injected section");',
    });

    const rendered = renderSection(section);

    expect(rendered).toBeNull();

    expect((window as typeof window & { __landingCodeExecuted?: boolean }).__landingCodeExecuted).toBe(false);
  });

  it('does not render password-protected sections publicly or show client-side unlock UI', () => {
    render(
      <SectionRenderer
        sections={[buildSection({ password_hash: 'server-only-secret' })]}
      />,
    );

    expect(screen.queryByText('Built-in headline')).not.toBeInTheDocument();
    expect(screen.queryByText('Ta sekcja jest chroniona')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Odblokuj' })).not.toBeInTheDocument();
  });

  it('does not expose custom-code button in section card', () => {
    render(
      <SectionCard
        section={buildSection()}
        onEdit={() => {}}
        onDelete={() => {}}
        onTogglePublish={() => {}}
        onCustomComponent={() => {}}
        onClone={() => {}}
      />,
    );

    expect(screen.queryByTitle('Kod niestandardowy')).not.toBeInTheDocument();
  });

  it('strips component_code and password_hash from imported landing sections', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <ExportImportPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText('Wklej JSON z eksportu...'), {
      target: {
        value: JSON.stringify({
          landing_sections: [
            {
              id: 'section-1',
              page: 'home',
              section_type: 'hero',
              sort_order: 1,
              is_published: true,
              content: { headline: 'Imported headline' },
              component_code: 'malicious()',
              password_hash: 'secret',
            },
          ],
          landing_menu: [],
          seo_settings: [],
          analytics_settings: null,
          cookie_consent_settings: null,
        }),
      },
    });

    await user.click(screen.getByRole('button', { name: 'Importuj' }));

    expect(mockFrom).toHaveBeenCalledWith('landing_sections');
    const importedSections = (mockUpsert.mock.calls[0] as unknown as [Array<Record<string, unknown>>] | undefined)?.[0];

    expect(importedSections).toEqual([
      expect.objectContaining({
        id: 'section-1',
        section_type: 'hero',
        content: { headline: 'Imported headline' },
      }),
    ]);
    expect(importedSections?.[0]).not.toHaveProperty('component_code');
    expect(importedSections?.[0]).not.toHaveProperty('password_hash');
  });
});
