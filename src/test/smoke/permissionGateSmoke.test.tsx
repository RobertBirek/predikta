import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { PermissionGate } from "@/features/shared/auth/PermissionGate";

/**
 * Phase 3 smoke tests — pokrycie PermissionGate:
 * - loading state (nic nie renderuje)
 * - gating po requireAdmin
 * - gating po anyRole (super_admin, admin, user)
 * - fallback gdy brak uprawnień
 * - kompozycja requireAdmin + anyRole (AND)
 */

type AppRole = "super_admin" | "admin" | "user";

const mockUseUserRole = vi.fn<
  [],
  { roles: AppRole[]; isAdmin: boolean; loading: boolean }
>();

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => mockUseUserRole(),
}));

function setRole(opts: { roles?: AppRole[]; isAdmin?: boolean; loading?: boolean }) {
  mockUseUserRole.mockReturnValue({
    roles: opts.roles ?? [],
    isAdmin: opts.isAdmin ?? false,
    loading: opts.loading ?? false,
  });
}

describe("Phase 3 smoke: PermissionGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("P3-PG-01: loading=true → nic nie renderuje (ani content, ani fallback)", () => {
    setRole({ loading: true });
    const { container } = render(
      <PermissionGate fallback={<div data-testid="fallback">FB</div>}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(container.textContent).toBe("");
    expect(screen.queryByTestId("content")).toBeNull();
    expect(screen.queryByTestId("fallback")).toBeNull();
  });

  it("P3-PG-02: requireAdmin=true + isAdmin=true → renderuje content", () => {
    setRole({ roles: ["admin"], isAdmin: true });
    render(
      <PermissionGate requireAdmin>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("content")).toBeInTheDocument();
  });

  it("P3-PG-03: requireAdmin=true + isAdmin=false → renderuje fallback", () => {
    setRole({ roles: ["user"], isAdmin: false });
    render(
      <PermissionGate requireAdmin fallback={<div data-testid="fallback">FB</div>}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
    expect(screen.queryByTestId("content")).toBeNull();
  });

  it("P3-PG-04: requireAdmin=true + brak fallback → renderuje pusty wynik", () => {
    setRole({ roles: ["user"], isAdmin: false });
    const { container } = render(
      <PermissionGate requireAdmin>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(container.textContent).toBe("");
    expect(screen.queryByTestId("content")).toBeNull();
  });

  it("P3-PG-05: anyRole spełnione (user ma jedną z dozwolonych ról)", () => {
    setRole({ roles: ["admin"], isAdmin: true });
    render(
      <PermissionGate anyRole={["admin", "super_admin"]}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("content")).toBeInTheDocument();
  });

  it("P3-PG-06: anyRole niespełnione → fallback", () => {
    setRole({ roles: ["user"], isAdmin: false });
    render(
      <PermissionGate anyRole={["admin", "super_admin"]} fallback={<div data-testid="fallback">FB</div>}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
    expect(screen.queryByTestId("content")).toBeNull();
  });

  it("P3-PG-07: super_admin spełnia anyRole=['super_admin']", () => {
    setRole({ roles: ["super_admin"], isAdmin: true });
    render(
      <PermissionGate anyRole={["super_admin"]}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("content")).toBeInTheDocument();
  });

  it("P3-PG-08: requireAdmin AND anyRole — admin bez wymaganej roli odpada", () => {
    // isAdmin=true, ale anyRole wymaga super_admin którego nie ma
    setRole({ roles: ["admin"], isAdmin: true });
    render(
      <PermissionGate requireAdmin anyRole={["super_admin"]} fallback={<div data-testid="fallback">FB</div>}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
    expect(screen.queryByTestId("content")).toBeNull();
  });

  it("P3-PG-09: brak guardów (ani requireAdmin, ani anyRole) → zawsze content", () => {
    setRole({ roles: [], isAdmin: false });
    render(
      <PermissionGate>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("content")).toBeInTheDocument();
  });

  it("P3-PG-10: pusty user (brak ról) + requireAdmin → fallback", () => {
    setRole({ roles: [], isAdmin: false });
    render(
      <PermissionGate requireAdmin fallback={<div data-testid="fallback">FB</div>}>
        <div data-testid="content">OK</div>
      </PermissionGate>,
    );
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
  });
});
