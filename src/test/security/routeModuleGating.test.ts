import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ProtectedRoute from '@/components/ProtectedRoute';
import { APP_ROUTES, getRouteMeta } from '@/features/routing/route-config';

const mockUseAuth = vi.fn();
const mockUseUserRole = vi.fn();
const mockUseProfile = vi.fn();
const mockUseMaintenanceMode = vi.fn();
const mockUseSystemModules = vi.fn();
const mockUsePermissions = vi.fn();

const mockFrom = vi.fn();
const mockMfaListFactors = vi.fn();
const mockGetAuthenticatorAssuranceLevel = vi.fn();
const mockGetRequiredLegalAcceptanceState = vi.fn();

let currentPath = '/admin';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => mockUseProfile(),
}));

vi.mock('@/hooks/useMaintenanceMode', () => ({
  useMaintenanceMode: () => mockUseMaintenanceMode(),
}));

vi.mock('@/hooks/useSystemModules', () => ({
  useSystemModules: () => mockUseSystemModules(),
}));

vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => mockUsePermissions(),
}));

vi.mock('@/pages/MaintenancePage', () => ({
  default: () => createElement('div', { 'data-testid': 'maintenance-page' }, 'maintenance'),
}));

vi.mock('@/lib/legalDocumentsApi', () => ({
  getRequiredLegalAcceptanceState: (...args: unknown[]) => mockGetRequiredLegalAcceptanceState(...args),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    auth: {
      mfa: {
        listFactors: (...args: unknown[]) => mockMfaListFactors(...args),
        getAuthenticatorAssuranceLevel: (...args: unknown[]) => mockGetAuthenticatorAssuranceLevel(...args),
      },
    },
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useLocation: () => ({ pathname: currentPath }),
    Navigate: ({ to }: { to: string }) =>
      createElement('div', { 'data-testid': 'redirect', 'data-to': to }, `redirect:${to}`),
  };
});

function setupMfaMocks() {
  mockFrom.mockReturnValue({
    select: () => ({
      in: vi.fn().mockResolvedValue({ data: [], error: null }),
    }),
  });
  mockMfaListFactors.mockResolvedValue({ data: { totp: [] }, error: null });
  mockGetAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null });
}

function setDefaultHookMocks() {
  mockUseAuth.mockReturnValue({
    user: { id: 'user-1' },
    loading: false,
    signOut: vi.fn(),
  });
  mockUseUserRole.mockReturnValue({ roles: ['admin'], isAdmin: true, isSuperAdmin: false, loading: false });
  mockUsePermissions.mockReturnValue({ permissions: [], rolePermissions: [], loading: false });
  mockUseProfile.mockReturnValue({
    profile: { account_status: 'active', onboarding_completed: true },
    loading: false,
  });
  mockUseMaintenanceMode.mockReturnValue({
    maintenance: { enabled: false, message: '' },
    loading: false,
  });
  mockUseSystemModules.mockReturnValue({
    modules: [],
    moduleState: {},
    buildDisabledKeys: new Set(),
    loading: false,
    refetch: vi.fn(),
  });
  mockGetRequiredLegalAcceptanceState.mockResolvedValue({
    requiredDocuments: [],
    missingDocuments: [],
  });
}

function renderGuard(requireAdmin = true) {
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(
        ProtectedRoute,
        { requireAdmin, children: createElement('div', { 'data-testid': 'guarded-content' }, 'OK') } as never,
      ),
    ),
  );
}

describe('getRouteMeta parent-walk for moduleKey resolution', () => {
  it('returns child route without moduleKey', () => {
    const meta = getRouteMeta('/admin/settings/ai/providers');
    expect(meta).toBeDefined();
    expect(meta?.path).toBe('/admin/settings/ai/providers');
  });

  it('parent route has moduleKey that child inherits', () => {
    const parentMeta = getRouteMeta('/admin/settings/ai');
    expect(parentMeta?.moduleKey).toBe('ai_admin');
  });

  it('walk up from child path finds parent moduleKey', () => {
    const path = '/admin/settings/ai/providers/new';
    const direct = getRouteMeta(path);
    expect(direct).toBeDefined();

    let foundModuleKey = direct?.moduleKey;
    if (!foundModuleKey) {
      const segments = path.split('/');
      while (segments.length > 1) {
        segments.pop();
        const parentPath = segments.join('/') || '/';
        const parentMeta = getRouteMeta(parentPath);
        if (parentMeta?.moduleKey) {
          foundModuleKey = parentMeta.moduleKey;
          break;
        }
      }
    }
    expect(foundModuleKey).toBe('ai_admin');
  });

  it('walk up from 3-level child path finds parent moduleKey', () => {
    const path = '/admin/settings/ai/providers/uuid/edit';
    const direct = getRouteMeta(path);
    expect(direct).toBeDefined();

    let foundModuleKey = direct?.moduleKey;
    if (!foundModuleKey) {
      const segments = path.split('/');
      while (segments.length > 1) {
        segments.pop();
        const parentPath = segments.join('/') || '/';
        const parentMeta = getRouteMeta(parentPath);
        if (parentMeta?.moduleKey) {
          foundModuleKey = parentMeta.moduleKey;
          break;
        }
      }
    }
    expect(foundModuleKey).toBe('ai_admin');
  });

  it('walk up from route under non-module-key parent returns undefined', () => {
    const path = '/opinie';
    const direct = getRouteMeta(path);
    expect(direct).toBeDefined();

    let foundModuleKey = direct?.moduleKey;
    if (!foundModuleKey) {
      const segments = path.split('/');
      while (segments.length > 1) {
        segments.pop();
        const parentPath = segments.join('/') || '/';
        const parentMeta = getRouteMeta(parentPath);
        if (parentMeta?.moduleKey) {
          foundModuleKey = parentMeta.moduleKey;
          break;
        }
      }
    }
    expect(foundModuleKey).toBeUndefined();
  });
});

describe('APP_ROUTES moduleKey coverage', () => {
  const aiChildPaths = [
    '/admin/settings/ai/providers',
    '/admin/settings/ai/providers/new',
    '/admin/settings/ai/providers/:providerId',
    '/admin/settings/ai/providers/:providerId/edit',
  ];

  for (const childPath of aiChildPaths) {
    it(`AI child route ${childPath} has moduleKey: ai_admin`, () => {
      const route = APP_ROUTES.find((r) => r.path === childPath);
      expect(route).toBeDefined();
      expect(route?.moduleKey).toBe('ai_admin');
    });
  }
});

describe('ProtectedRoute — disabled module child route gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMfaMocks();
    setDefaultHookMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('RMG-01: redirects when ai_admin module is disabled and user visits /admin/settings/ai/providers', async () => {
    currentPath = '/admin/settings/ai/providers';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/admin');
    });
    expect(screen.queryByTestId('guarded-content')).toBeNull();
  });

  it('RMG-02: allows access when ai_admin module is enabled', async () => {
    currentPath = '/admin/settings/ai/providers';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: true },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    mockUseUserRole.mockReturnValue({ roles: ['admin'], isAdmin: true, isSuperAdmin: true, loading: false });
    renderGuard(true);
    await waitFor(() => {
      expect(screen.getByTestId('guarded-content')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('RMG-03: redirects to /admin for disabled parent module when visiting add form', async () => {
    currentPath = '/admin/settings/ai/providers/new';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/admin');
    });
  });

  it('RMG-04: redirects to /admin for disabled parent module when visiting provider detail', async () => {
    currentPath = '/admin/settings/ai/providers/abc-123';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/admin');
    });
  });

  it('RMG-05: redirects to /admin for disabled parent module when visiting provider edit', async () => {
    currentPath = '/admin/settings/ai/providers/abc-123/edit';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/admin');
    });
  });

  it('RMG-06: no redirect for route without moduleKey in tree', async () => {
    currentPath = '/admin/profile';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { unknown_key: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    mockUseUserRole.mockReturnValue({ roles: ['admin'], isAdmin: true, isSuperAdmin: true, loading: false });
    renderGuard(true);
    await waitFor(() => {
      expect(screen.getByTestId('guarded-content')).toBeInTheDocument();
    });
  });

  it('RMG-07: redirects to /admin when payments_admin module disabled and visiting /admin/settings/payments', async () => {
    currentPath = '/admin/settings/payments';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { payments_admin: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    renderGuard(true);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/admin');
    });
  });

  it('RMG-08: redirects to /dashboard for disabled user-side module', async () => {
    currentPath = '/payments';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { payments: false },
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    mockUseUserRole.mockReturnValue({ roles: ['user'], isAdmin: false, isSuperAdmin: false, loading: false });
    renderGuard(false);
    await waitFor(() => {
      const redirect = screen.getByTestId('redirect');
      expect(redirect.getAttribute('data-to')).toBe('/dashboard');
    });
  });

  it('RMG-09: moduleState absent (default on) allows access', async () => {
    currentPath = '/admin/settings/ai';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: {},
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
    mockUseUserRole.mockReturnValue({ roles: ['admin'], isAdmin: true, isSuperAdmin: true, loading: false });
    renderGuard(true);
    await waitFor(() => {
      expect(screen.getByTestId('guarded-content')).toBeInTheDocument();
    });
  });

  it('RMG-10: modulesLoading=true shows loading spinner, does not execute gating', async () => {
    currentPath = '/admin/settings/ai/providers';
    mockUseSystemModules.mockReturnValue({
      modules: [],
      moduleState: { ai_admin: false },
      buildDisabledKeys: new Set(),
      loading: true,
      refetch: vi.fn(),
    });
    const { container } = renderGuard(true);
    await waitFor(() => {
      expect(container.querySelector('.animate-spin')).toBeTruthy();
    });
    expect(screen.queryByTestId('guarded-content')).toBeNull();
  });
});
