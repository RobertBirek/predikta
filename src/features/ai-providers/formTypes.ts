import type { AiProvider, AiProviderType, BudgetOverflowMode, SyncSchedule } from './types';

export type FormState = {
  name: string;
  provider_type: AiProviderType;
  description: string;
  is_enabled: boolean;
  base_url: string;
  api_key_new: string;
  rotate_secret: boolean;
  organization_id: string;
  project_id: string;
  workspace_id: string;
  region: string;
  deployment_name: string;
  extra_headers: string;
  sync_models: boolean;
  sync_pricing: boolean;
  sync_limits: boolean;
  sync_schedule: SyncSchedule;
  default_currency: string;
  budget_monthly: string;
  budget_monthly_pln: string;
  budget_warning_threshold: 70 | 85 | 95;
  budget_overflow_mode: BudgetOverflowMode;
};

export const EMPTY_FORM: FormState = {
  name: '',
  provider_type: 'openai_native',
  description: '',
  is_enabled: true,
  base_url: '',
  api_key_new: '',
  rotate_secret: true,
  organization_id: '',
  project_id: '',
  workspace_id: '',
  region: '',
  deployment_name: '',
  extra_headers: '',
  sync_models: true,
  sync_pricing: true,
  sync_limits: false,
  sync_schedule: 'manual',
  default_currency: 'USD',
  budget_monthly: '',
  budget_monthly_pln: '',
  budget_warning_threshold: 85,
  budget_overflow_mode: 'warn',
};

export const FIELD_TAB: Record<string, string> = {
  name: 'basic',
  base_url: 'connection',
  region: 'connection',
  deployment_name: 'connection',
  extra_headers: 'connection',
  budget_monthly: 'budget',
};

export function providerToForm(p: AiProvider): FormState {
  return {
    name: p.name,
    provider_type: p.provider_type,
    description: p.description,
    is_enabled: p.is_enabled,
    base_url: p.base_url,
    api_key_new: '',
    rotate_secret: false,
    organization_id: p.organization_id ?? '',
    project_id: p.project_id ?? '',
    workspace_id: p.workspace_id ?? '',
    region: p.region ?? '',
    deployment_name: p.deployment_name ?? '',
    extra_headers: p.extra_headers ? JSON.stringify(p.extra_headers, null, 2) : '',
    sync_models: p.sync_models,
    sync_pricing: p.sync_pricing,
    sync_limits: p.sync_limits,
    sync_schedule: p.sync_schedule,
    default_currency: p.default_currency,
    budget_monthly: String(p.budget_monthly ?? ''),
    budget_monthly_pln: String(p.budget_monthly_pln ?? ''),
    budget_warning_threshold: p.budget_warning_threshold,
    budget_overflow_mode: p.budget_overflow_mode,
  };
}
