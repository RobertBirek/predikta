import { useEffect, useState } from "react";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { DataTable } from "@/features/shared/table/DataTable";
import { StatusBadge } from "@/features/shared/ui/StatusBadge";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { fetchSubscribers, toggleSubscriber } from "@/features/newsletter/api";
import { notify } from "@/features/shared/helpers/messages";
import { Switch } from "@/components/ui/switch";

export default function NewsletterPage() {
  const [subs, setSubs] = useState<{ id: string; email: string; is_active: boolean; created_at: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetchSubscribers()
      .then(setSubs)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (id: string, active: boolean) => {
    await toggleSubscriber(id, active);
    notify.success(active ? "Subskrypcja aktywowana" : "Subskrypcja dezaktywowana");
    load();
  };

  if (loading) return <LoadingState title="Ładowanie subskrybentów" />;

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
            cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} variant="account" />,
          },
          { id: "date", header: "Data zapisu", cell: (r) => new Date(r.created_at).toLocaleDateString("pl-PL") },
          {
            id: "toggle",
            header: "Aktywny",
            cell: (r) => <Switch checked={r.is_active} onCheckedChange={(v) => handleToggle(r.id, v)} />,
          },
        ]}
        searchPlaceholder="Szukaj adresu..."
        searchableText={(r) => r.email}
        emptyTitle="Brak subskrybentów"
      />
    </div>
  );
}
