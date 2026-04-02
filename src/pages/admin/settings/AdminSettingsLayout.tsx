import { Outlet } from "react-router-dom";

export default function AdminSettingsLayout() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Ustawienia</h1>
        <p className="text-muted-foreground mt-1">Konfiguracja globalna aplikacji</p>
      </div>
      <Outlet />
    </div>
  );
}