import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { DataTable } from "@/features/shared/table/DataTable";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { fetchSubscribers, toggleSubscriber } from "@/features/newsletter/api";
import { notify } from "@/features/shared/helpers/messages";
import { Switch } from "@/components/ui/switch";

export default function NewsletterPage() {
  const [subs, setSubs] = useState<Awaited<ReturnType<typeof fetchSubscribers>>>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = () => {
    setLoading(true);
    setFailed(false);
    fetchSubscribers()
      .then(setSubs)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (id: string, active: boolean) => {
    try {
      await toggleSubscriber(id, active);
      notify.success(active ? "Subskrypcja aktywowana" : "Subskrypcja dezaktywowana");
      load();
    } catch {
      notify.error("Nie udało się zmienić statusu subskrypcji.");
    }
  };

  if (loading) return <LoadingState title="Ładowanie subskrybentów" />;
  if (failed)
    return (
      <p role="alert">
        Nie udało się pobrać subskrypcji. <button onClick={load}>Spróbuj ponownie</button>
      </p>
    );

  return (
    <div>
      <PageHeader title="Newsletter" description="Lista subskrybentów" />
      <DataTable
        rows={subs}
        columns={[
          { id: "email", header: "Email", cell: (r) => r.email },
          {
            id: "status",
            header: "Status",
            cell: (r) =>
              r.is_active && !r.is_confirmed ? (
                "Oczekuje na potwierdzenie"
              ) : (
                <StatusBadge status={r.is_active ? "active" : "inactive"} variant="account" />
              ),
          },
          { id: "date", header: "Data zapisu", cell: (r) => new Date(r.created_at).toLocaleDateString("pl-PL") },
          {
            id: "toggle",
            header: "Aktywny",
            cell: (r) =>
              r.is_confirmed ? (
                <Switch
                  aria-label={`Aktywność subskrypcji ${r.email}`}
                  checked={r.is_active}
                  onCheckedChange={(v) => handleToggle(r.id, v)}
                />
              ) : null,
          },
        ]}
        searchPlaceholder="Szukaj adresu..."
        searchableText={(r) => r.email}
        emptyTitle="Brak subskrybentów"
      />
    </div>
  );
}
