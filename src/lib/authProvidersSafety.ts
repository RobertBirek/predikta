export type ProviderToggleCandidate = {
  id: string;
  is_enabled: boolean;
};

export type ProviderToggleValidationResult = {
  allowed: boolean;
  code?: 'critical_safety_rule_blocked';
  message?: string;
};

export function validateProviderToggleSafety(
  providers: ProviderToggleCandidate[],
  providerId: string,
  nextEnabled: boolean,
): ProviderToggleValidationResult {
  const target = providers.find((provider) => provider.id === providerId);
  if (!target) {
    return { allowed: true };
  }

  // The only critical case is disabling the last enabled provider.
  if (target.is_enabled && !nextEnabled) {
    const enabledCount = providers.filter((provider) => provider.is_enabled).length;
    if (enabledCount <= 1) {
      return {
        allowed: false,
        code: 'critical_safety_rule_blocked',
        message: 'Nie mozna wylaczyc ostatniej metody logowania.',
      };
    }
  }

  return { allowed: true };
}
