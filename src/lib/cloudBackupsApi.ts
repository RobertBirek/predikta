import { supabase } from "@/integrations/supabase/client";

export type CloudBackupItem = {
  id: string;
  name: string;
  created_at: string;
  size_bytes: number | null;
  app_version: string;
  db_schema_version: string;
  compatibility: "compatible" | "incompatible";
  is_default_template: boolean;
};

export async function listCloudBackups(): Promise<CloudBackupItem[]> {
  const { data, error } = await supabase.storage.from("backups").list("", {
    sortBy: { column: "created_at", order: "desc" },
  });

  if (error) {
    throw new Error(`Nie udało się pobrać listy backupów: ${error.message}`);
  }

  return (data ?? [])
    .filter((f) => f.name.endsWith(".json"))
    .map((f) => ({
      id: f.name,
      name: f.name,
      created_at: f.created_at ?? new Date().toISOString(),
      size_bytes: f.metadata?.size ?? null,
      app_version: "—",
      db_schema_version: "—",
      compatibility: "compatible" as const,
      is_default_template: false,
    }));
}

export async function createCloudBackup(): Promise<{ label: string }> {
  const { data, error } = await supabase.functions.invoke("db-management", {
    body: { action: "export-data" },
  });

  if (error) {
    throw new Error(error.message ?? "Nie udało się utworzyć backupu.");
  }

  return { label: data?.backup_key ?? "backup" };
}

export async function deleteCloudBackup(fileName: string): Promise<void> {
  const { error } = await supabase.storage.from("backups").remove([fileName]);

  if (error) {
    throw new Error(`Nie udało się usunąć backupu: ${error.message}`);
  }
}

export async function downloadCloudBackup(fileName: string): Promise<{ blob: Blob; fileName: string }> {
  const { data, error } = await supabase.storage.from("backups").download(fileName);

  if (error) {
    throw new Error(`Nie udało się pobrać backupu: ${error.message}`);
  }

  return { blob: data, fileName };
}

export async function restoreCloudBackup(fileName: string): Promise<void> {
  const { data: fileData, error: dlError } = await supabase.storage.from("backups").download(fileName);

  if (dlError || !fileData) {
    throw new Error(`Nie udało się pobrać danych backupu: ${dlError?.message ?? "Brak danych"}`);
  }

  const text = await fileData.text();
  const backupData = JSON.parse(text);

  const { error } = await supabase.functions.invoke("db-management", {
    body: { action: "import-data", backup_data: backupData },
  });

  if (error) {
    throw new Error(error.message ?? "Nie udało się przywrócić backupu.");
  }
}
