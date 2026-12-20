import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsField } from "@/features/shared/forms/SettingsField";
import { BUDGET_OVERFLOW_LABELS, BUDGET_THRESHOLDS } from "@/features/ai-providers/constants";
import type { BudgetOverflowMode } from "@/features/ai-providers/types";
import type { FormState } from "@/features/ai-providers/formTypes";

type BudgetTabProps = {
  form: FormState;
  errors: Record<string, string>;
  currencyOptions: string[];
  onSet: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
};

export function BudgetTab({ form, errors, currencyOptions, onSet }: BudgetTabProps) {
  return (
    <SettingsSection title="Budżet" description="Limity miesięczne i zachowanie po przekroczeniu.">
      <div className="grid gap-3 sm:grid-cols-3">
        <SettingsField id="prv-currency" label="Waluta bazowa">
          <Select value={form.default_currency} onValueChange={(v) => onSet("default_currency", v)}>
            <SelectTrigger id="prv-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencyOptions.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsField>
        <SettingsField id="prv-budget" label="Budżet miesięczny" error={errors.budget_monthly}>
          <Input
            id="prv-budget"
            type="number"
            min={0}
            step="0.01"
            value={form.budget_monthly}
            onChange={(e) => onSet("budget_monthly", e.target.value)}
          />
        </SettingsField>
        <SettingsField
          id="prv-budget-pln"
          label="Budżet miesięczny w PLN"
          error={errors.budget_monthly_pln}
          hint="Dodatnia kwota w PLN ma pierwszeństwo przed limitem w walucie bazowej."
        >
          <Input
            id="prv-budget-pln"
            type="number"
            min={0}
            step="0.01"
            value={form.budget_monthly_pln}
            onChange={(e) => onSet("budget_monthly_pln", e.target.value)}
          />
        </SettingsField>
      </div>

      <div>
        <Label className="mb-2 block text-sm font-medium">Próg ostrzeżenia</Label>
        <RadioGroup
          value={String(form.budget_warning_threshold)}
          onValueChange={(v) => onSet("budget_warning_threshold", Number(v) as 70 | 85 | 95)}
          className="flex gap-4"
        >
          {BUDGET_THRESHOLDS.map((t) => (
            <label key={t} className="flex cursor-pointer items-center gap-2 text-sm">
              <RadioGroupItem value={String(t)} id={`thr-${t}`} />
              {t}%
            </label>
          ))}
        </RadioGroup>
      </div>

      <div>
        <Label className="mb-2 block text-sm font-medium">Tryb po przekroczeniu</Label>
        <RadioGroup
          value={form.budget_overflow_mode}
          onValueChange={(v) => onSet("budget_overflow_mode", v as BudgetOverflowMode)}
          className="space-y-2"
        >
          {(Object.entries(BUDGET_OVERFLOW_LABELS) as [BudgetOverflowMode, string][]).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm">
              <RadioGroupItem value={key} id={`ovf-${key}`} className="mt-0.5" />
              <span>{label}</span>
            </label>
          ))}
        </RadioGroup>
        <p className="mt-2 text-xs text-muted-foreground">
          Blokada zostanie wykorzystana przez przyszłe moduły AI. Na tym etapie wpływa tylko na konfigurację providera.
        </p>
      </div>
    </SettingsSection>
  );
}
