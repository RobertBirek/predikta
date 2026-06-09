import type { BootstrapConnectionInput, BootstrapIssue } from "./types";
import { evaluateSupabaseUrlSafety } from "./url-safety";

const JWT_LIKE_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function isLikelyJwt(value: string): boolean {
  return JWT_LIKE_RE.test(value.trim());
}

export function normalizeSupabaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export function validateConnectionInput(input: Partial<BootstrapConnectionInput>): BootstrapIssue[] {
  const issues: BootstrapIssue[] = [];

  if (!input.supabase_url || !input.supabase_url.trim()) {
    issues.push({
      code: "validation_error",
      message: "Brak pola supabase_url.",
    });
  } else {
    try {
      const parsed = new URL(input.supabase_url);
      const protocolOk = parsed.protocol === "https:" || parsed.protocol === "http:";
      if (!protocolOk) {
        issues.push({
          code: "invalid_supabase_url",
          message: "Supabase URL musi zaczynać się od http:// lub https://.",
        });
      } else {
        const safety = evaluateSupabaseUrlSafety(parsed.toString());
        if (!safety.allowed) {
          issues.push({
            code: "invalid_supabase_url",
            message: "Supabase URL wskazuje na niedozwolony host wewnętrzny lub prywatny.",
          });
        }
      }
    } catch {
      issues.push({
        code: "invalid_supabase_url",
        message: "Supabase URL jest nieprawidłowy.",
      });
    }
  }

  if (!input.anon_key || !input.anon_key.trim()) {
    issues.push({
      code: "validation_error",
      message: "Brak pola anon_key.",
    });
  } else if (!isLikelyJwt(input.anon_key)) {
    issues.push({
      code: "invalid_anon_key",
      message: "Anon key ma nieprawidłowy format.",
    });
  }

  if (!input.service_role_key || !input.service_role_key.trim()) {
    issues.push({
      code: "validation_error",
      message: "Brak pola service_role_key.",
    });
  } else if (!isLikelyJwt(input.service_role_key)) {
    issues.push({
      code: "invalid_service_role_key",
      message: "Service role key ma nieprawidłowy format.",
    });
  }

  return issues;
}

export function maskSecret(value: string | null): string | null {
  if (!value) {
    return null;
  }

  if (value.length <= 10) {
    return "***";
  }

  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}
