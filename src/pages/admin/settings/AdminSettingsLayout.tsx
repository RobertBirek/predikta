import { Outlet } from "react-router-dom";
import { PageHeader } from "@/features/shared/ui/PageHeader";

export default function AdminSettingsLayout() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ustawienia"
        description="Konfiguracja globalna aplikacji"
      />
      <Outlet />
    </div>
  );
}
