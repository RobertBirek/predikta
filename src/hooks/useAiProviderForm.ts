import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { notify } from "@/features/shared/helpers/messages";
import { isSafeOutboundHttpUrl } from "@/lib/urlValidation";
import { useHasPermission } from "@/hooks/useHasPermission";
import {
  getAiProvider,
  createAiProvider,
  updateAiProvider,
  rotateAiProviderSecret,
  testAiProviderConnection,
  syncAiProviderModels,
  adaptSafeToProvider,
} from "@/lib/aiProvidersApi";
import { CURRENCY_OPTIONS, PROVIDER_TYPE_HELP } from "@/features/ai-providers/constants";
import type { AiProvider } from "@/features/ai-providers/types";
import { EMPTY_FORM, FIELD_TAB, providerToForm } from "@/features/ai-providers/formTypes";
import type { FormState } from "@/features/ai-providers/formTypes";

export function useAiProviderForm() {
  const { providerId } = useParams<{ providerId: string }>();
  const navigate = useNavigate();
  const isEdit = !!providerId;

  const [loading, setLoading] = useState(isEdit);
  const [original, setOriginal] = useState<AiProvider | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("basic");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmBaseUrl, setConfirmBaseUrl] = useState<{ from: string; to: string } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingModels, setSyncingModels] = useState(false);
  const { allowed: canManageProvider, loading: managePermissionLoading } = useHasPermission("ai.providers.manage");
  const { allowed: canTest } = useHasPermission("ai.providers.test");
  const { allowed: canSync } = useHasPermission("ai.providers.sync");
  const baselineRef = useRef<FormState>(EMPTY_FORM);

  const isDirty = JSON.stringify(form) !== JSON.stringify(baselineRef.current);

  useEffect(() => {
    if (!isEdit || !providerId) return;
    let cancelled = false;
    (async () => {
      try {
        const { provider, models } = await getAiProvider(providerId);
        if (cancelled) return;
        const adapted = adaptSafeToProvider(provider, models.length);
        setOriginal(adapted);
        const initial = providerToForm(adapted);
        baselineRef.current = initial;
        setForm(initial);
      } catch {
        if (cancelled) return;
        notify.error("Nie znaleziono providera");
        navigate("/admin/settings/ai");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, providerId, navigate]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const isAzure = form.provider_type === "azure_openai";

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = "Nazwa wewnętrzna jest wymagana";
    if(!form.base_url.trim()&&["azure_openai","local_runtime","custom","openai_compatible"].includes(form.provider_type))next.base_url="Podaj adres HTTPS dostawcy.";
    if (form.base_url.trim()) {
      if (!isSafeOutboundHttpUrl(form.base_url)||!form.base_url.startsWith("https://"))
        next.base_url = "Base URL musi być publicznym adresem HTTPS, bez hostów lokalnych/prywatnych";
    }
    if (isAzure && !form.deployment_name.trim())
      next.deployment_name = "Dla Azure OpenAI wymagana jest nazwa deploymentu";
    if (isAzure && !form.region.trim()) next.region = "Dla Azure OpenAI wymagany jest region";
    if (form.extra_headers.trim()) {
      try {
        const parsed = JSON.parse(form.extra_headers);
        if (typeof parsed !== "object" || Array.isArray(parsed) || parsed === null) {
          next.extra_headers = "Nagłówki muszą być obiektem JSON";
        }
      } catch {
        next.extra_headers = "Nieprawidłowy JSON";
      }
    }
    if (form.budget_monthly && Number(form.budget_monthly) < 0) next.budget_monthly = "Budżet nie może być ujemny";
    setErrors(next);
    return next;
  };

  const buildConfig = () => {
    const cfg: Record<string, unknown> = {
      sync_models: form.sync_models,
      sync_pricing: form.sync_pricing,
      sync_limits: form.sync_limits,
      sync_schedule: form.sync_schedule,
      budget_monthly: Number(form.budget_monthly) || 0,
      budget_monthly_pln: Number(form.budget_monthly_pln) || 0,
      budget_warning_threshold: form.budget_warning_threshold,
      budget_overflow_mode: form.budget_overflow_mode,
    };
    if (form.extra_headers.trim()) {
      try {
        cfg.extra_headers = JSON.parse(form.extra_headers);
      } catch {
        /* validated above */
      }
    }
    return cfg;
  };

  const doSave = async () => {
    setPendingSave(true);
    try {
      const config = buildConfig();
      if (isEdit && providerId) {
        await updateAiProvider(providerId, {
          name: form.name,
          description: form.description,
          base_url: form.base_url || null,
          is_enabled: form.is_enabled,
          organization_id: form.organization_id || null,
          project_id: form.project_id || null,
          workspace_id: form.workspace_id || null,
          region: form.region || null,
          azure_deployment_name: form.deployment_name || null,
          default_currency: form.default_currency,
          config,
        });
        if (form.rotate_secret && form.api_key_new) {
          try {
            await rotateAiProviderSecret(providerId, form.api_key_new);
            notify.success("Zapisano zmiany providera.");
          } catch (rotateErr: unknown) {
            const rotateMsg = rotateErr instanceof Error ? rotateErr.message : "nieznany błąd";
            notify.error("Dane providera zapisane, ale rotacja klucza API nie powiodła się", rotateMsg);
            navigate("/admin/settings/ai");
            return;
          }
        } else {
          notify.success("Zapisano zmiany providera.");
        }
      } else {
        const created=await createAiProvider({
          name: form.name,
          description: form.description,
          provider_type: form.provider_type,
          base_url: form.base_url || null,
          api_key: form.api_key_new || undefined,
          is_enabled: form.is_enabled,
          billing_mode: "metered",
          organization_id: form.organization_id || null,
          project_id: form.project_id || null,
          workspace_id: form.workspace_id || null,
          region: form.region || null,
          azure_deployment_name: form.deployment_name || null,
          default_currency: form.default_currency,
          config,
        });
        notify.success("Dodano dostawcę.");
        if(form.is_enabled&&form.provider_type!=="custom"&&form.sync_models&&canSync){
          try{
            if(canTest&&!(await testAiProviderConnection(created.id)).success)throw Error();
            const result=await syncAiProviderModels(created.id);
            if(result.success===false)throw Error();
            notify.success("Pobrano modele. Przypisz je w zakładce Modele AI.");
          }catch{notify.error("Dostawca zapisany. Sprawdź połączenie i ponów synchronizację w jego ustawieniach.");}
        }
      }
      navigate("/admin/settings/ai");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Nieznany błąd";
      notify.error("Błąd zapisu", msg);
    } finally {
      setPendingSave(false);
    }
  };

  const handleSave = () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      const firstTab = FIELD_TAB[Object.keys(errs)[0]];
      if (firstTab) setActiveTab(firstTab);
      notify.error("Popraw zaznaczone pola formularza.");
      return;
    }
    if (isEdit && original && form.base_url !== original.base_url && form.base_url.trim()) {
      setConfirmBaseUrl({ from: original.base_url, to: form.base_url });
      return;
    }
    doSave();
  };

  const handleBack = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    navigate(-1);
  };

  const handleTest = () => {
    if (!isEdit || !providerId) {
      notify.info("Zapisz providera przed testem połączenia.");
      return;
    }
    setTestingConn(true);
    testAiProviderConnection(providerId)
      .then((res) => {
        if (res.success) notify.success(`Połączenie działa. Opóźnienie: ${res.latency_ms ?? "—"} ms.`);
        else notify.error(`Test nieudany: ${res.error_message ?? res.status}.`);
      })
      .catch((e: Error) => notify.error("Błąd testu", e.message))
      .finally(() => setTestingConn(false));
  };

  const handleSync = () => {
    if (!isEdit || !providerId) {
      notify.info("Zapisz providera przed synchronizacją.");
      return;
    }
    setSyncingModels(true);
    syncAiProviderModels(providerId)
      .then((res) => {
        const r = res as { models_added?: number; models_updated?: number };
        notify.success(
          `Synchronizacja ukończona. Nowe: ${r.models_added ?? 0}, zaktualizowane: ${r.models_updated ?? 0}.`,
        );
      })
      .catch((e: Error) => notify.error("Błąd synchronizacji", e.message))
      .finally(() => setSyncingModels(false));
  };

  const helpText = PROVIDER_TYPE_HELP[form.provider_type];
  const currencyOptions = Array.from(new Set([...CURRENCY_OPTIONS, form.default_currency].filter(Boolean)));
  const errorCountByTab = Object.keys(errors).reduce<Record<string, number>>((acc, key) => {
    const tab = FIELD_TAB[key];
    if (tab) acc[tab] = (acc[tab] ?? 0) + 1;
    return acc;
  }, {});

  return {
    providerId,
    navigate,
    isEdit,
    loading,
    original,
    form,
    advancedOpen,
    activeTab,
    errors,
    confirmBaseUrl,
    confirmDiscard,
    pendingSave,
    testingConn,
    syncingModels,
    canManageProvider,
    managePermissionLoading,
    canTest,
    canSync,
    isDirty,
    isAzure,
    helpText,
    currencyOptions,
    errorCountByTab,
    set,
    setAdvancedOpen,
    setActiveTab,
    setConfirmBaseUrl,
    setConfirmDiscard,
    handleSave,
    handleBack,
    handleTest,
    handleSync,
    doSave,
  };
}
