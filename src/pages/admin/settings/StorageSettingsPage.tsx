import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/features/shared/table/DataTable";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { useHasPermission } from "@/hooks/useHasPermission";
import { notify, MSG } from "@/features/shared/helpers/messages";
import {
  HardDrive,
  Folder,
  FileText,
  Upload,
  Trash2,
  Download,
  ChevronRight,
  RefreshCw,
  Lock,
  Globe,
} from "lucide-react";

type BucketInfo = {
  id: string;
  name: string;
  public: boolean;
  created_at?: string;
};

type StorageEntry = {
  name: string;
  id: string;
  folder: boolean;
  updated_at: string | null;
  metadata: { size?: number; mimetype?: string } | null;
};

function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null) return "—";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function StorageSettingsPage() {
  const { allowed: canManage } = useHasPermission("storage.manage");

  const [buckets, setBuckets] = useState<BucketInfo[]>([]);
  const [bucketsLoading, setBucketsLoading] = useState(true);
  const [activeBucket, setActiveBucket] = useState<BucketInfo | null>(null);
  const [prefix, setPrefix] = useState<string>("");
  const [entries, setEntries] = useState<StorageEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchBuckets = useCallback(async () => {
    setBucketsLoading(true);
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      notify.error(MSG.LOAD_ERROR, error.message);
      setBuckets([]);
    } else {
      setBuckets((data ?? []) as BucketInfo[]);
    }
    setBucketsLoading(false);
  }, []);

  const fetchEntries = useCallback(async (bucket: string, path: string) => {
    setEntriesLoading(true);
    const { data, error } = await supabase.storage.from(bucket).list(path, {
      sortBy: { column: "name", order: "asc" },
      limit: 1000,
    });
    if (error) {
      notify.error(MSG.LOAD_ERROR, error.message);
      setEntries([]);
    } else {
      setEntries(
        (data ?? []).map((e) => ({
          name: e.name,
          id: e.id ?? e.name,
          folder: e.id === null,
          updated_at: e.updated_at ?? null,
          metadata: e.metadata,
        })),
      );
    }
    setEntriesLoading(false);
  }, []);

  useEffect(() => {
    void fetchBuckets();
  }, [fetchBuckets]);

  useEffect(() => {
    if (activeBucket) void fetchEntries(activeBucket.name, prefix);
  }, [activeBucket, prefix, fetchEntries]);

  const openBucket = (bucket: BucketInfo) => {
    setActiveBucket(bucket);
    setPrefix("");
  };

  const isFolder = (e: StorageEntry) => e.folder;
  const fullPath = (name: string) => (prefix ? `${prefix}/${name}` : name);

  const breadcrumbSegments = useMemo(() => (prefix ? prefix.split("/") : []), [prefix]);

  const navigateToSegment = (index: number) => {
    setPrefix(breadcrumbSegments.slice(0, index + 1).join("/"));
  };

  const openEntry = (e: StorageEntry) => {
    if (isFolder(e)) {
      setPrefix(fullPath(e.name));
    } else {
      void previewEntry(e);
    }
  };

  const previewEntry = async (e: StorageEntry) => {
    if (!activeBucket) return;
    const path = fullPath(e.name);
    if (activeBucket.public) {
      const { data } = supabase.storage.from(activeBucket.name).getPublicUrl(path);
      window.open(data.publicUrl, "_blank", "noopener");
      return;
    }
    const { data, error } = await supabase.storage.from(activeBucket.name).createSignedUrl(path, 60);
    if (error || !data) {
      notify.error(MSG.ACTION_ERROR, error?.message);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const handleUpload = async (file: File) => {
    if (!activeBucket) return;
    setUploading(true);
    const path = fullPath(file.name);
    const { error } = await supabase.storage.from(activeBucket.name).upload(path, file, {
      upsert: true,
      contentType: file.type || undefined,
    });
    setUploading(false);
    if (error) {
      notify.error(MSG.ACTION_ERROR, error.message);
      return;
    }
    notify.success(MSG.CREATED, `Wgrano: ${file.name}`);
    void fetchEntries(activeBucket.name, prefix);
  };

  const handleDelete = async (path: string) => {
    if (!activeBucket) return;
    const { error } = await supabase.storage.from(activeBucket.name).remove([path]);
    if (error) {
      notify.error(MSG.ACTION_ERROR, error.message);
      return;
    }
    notify.success(MSG.DELETED, "Plik usunięty");
    void fetchEntries(activeBucket.name, prefix);
  };

  // Widok listy bucketów
  if (!activeBucket) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="h-5 w-5" /> Storage / Pliki
            </CardTitle>
            <CardDescription>Przeglądarka bucketów i obiektów Supabase Storage.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void fetchBuckets()} disabled={bucketsLoading}>
            <RefreshCw className="mr-2 h-4 w-4" /> Odśwież
          </Button>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={buckets}
            loading={bucketsLoading}
            searchPlaceholder="Szukaj bucketów..."
            searchableText={(b) => b.name}
            emptyTitle="Brak bucketów"
            emptyDescription="W tym projekcie Storage nie ma jeszcze żadnych bucketów."
            columns={[
              {
                id: "name",
                header: "Bucket",
                sortable: true,
                accessor: (b) => b.name,
                className: "font-medium",
                cell: (b) => (
                  <button className="flex items-center gap-2 hover:underline" onClick={() => openBucket(b)}>
                    <Folder className="h-4 w-4 text-muted-foreground" /> {b.name}
                  </button>
                ),
              },
              {
                id: "visibility",
                header: "Widoczność",
                cell: (b) =>
                  b.public ? (
                    <Badge variant="secondary" className="gap-1">
                      <Globe className="h-3 w-3" /> Publiczny
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1">
                      <Lock className="h-3 w-3" /> Prywatny
                    </Badge>
                  ),
              },
            ]}
            rowActions={(b) => (
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => openBucket(b)}>
                  Otwórz <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            )}
          />
        </CardContent>
      </Card>
    );
  }

  // Widok zawartości bucketu
  const deleteName = confirmDeletePath?.split("/").pop();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="h-5 w-5" /> {activeBucket.name}
            </CardTitle>
            <CardDescription>
              {activeBucket.public ? "Bucket publiczny" : "Bucket prywatny"} · zawartość i upload plików.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setActiveBucket(null);
                setPrefix("");
              }}
            >
              Buckety
            </Button>
            {canManage && (
              <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                <Upload className="mr-2 h-4 w-4" /> {uploading ? "Wgrywanie…" : "Wgraj plik"}
              </Button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(ev) => {
                const file = ev.target.files?.[0];
                if (file) void handleUpload(file);
                ev.target.value = "";
              }}
            />
          </div>
        </div>
        {/* Ścieżka nawigacji wewnątrz bucketu */}
        <div className="flex flex-wrap items-center gap-1 pt-2 text-sm text-muted-foreground">
          <button className="hover:underline" onClick={() => setPrefix("")}>
            {activeBucket.name}
          </button>
          {breadcrumbSegments.map((seg, idx) => (
            <span key={idx} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3" />
              <button className="hover:underline" onClick={() => navigateToSegment(idx)}>
                {seg}
              </button>
            </span>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {entries.length === 0 && !entriesLoading ? (
          <EmptyState
            icon={<Folder className="h-8 w-8" />}
            title="Pusty folder"
            description={canManage ? "Wgraj pierwszy plik, aby zobaczyć go tutaj." : "Brak obiektów w tej lokalizacji."}
          />
        ) : (
          <DataTable
            rows={entries}
            loading={entriesLoading}
            searchPlaceholder="Szukaj plików..."
            searchableText={(e) => e.name}
            emptyTitle="Brak plików"
            columns={[
              {
                id: "name",
                header: "Nazwa",
                sortable: true,
                accessor: (e) => e.name,
                className: "font-medium",
                cell: (e) => (
                  <button className="flex items-center gap-2 text-left hover:underline" onClick={() => openEntry(e)}>
                    {isFolder(e) ? (
                      <Folder className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="truncate">{e.name}</span>
                  </button>
                ),
              },
              {
                id: "size",
                header: "Rozmiar",
                cell: (e) => (
                  <span className="text-sm text-muted-foreground">
                    {isFolder(e) ? "—" : formatBytes(e.metadata?.size)}
                  </span>
                ),
              },
              {
                id: "type",
                header: "Typ",
                cell: (e) => (
                  <span className="text-xs text-muted-foreground">
                    {isFolder(e) ? "folder" : (e.metadata?.mimetype ?? "—")}
                  </span>
                ),
              },
            ]}
            rowActions={(e) =>
              isFolder(e) ? null : (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" onClick={() => void previewEntry(e)} title="Podgląd / pobierz">
                    <Download className="h-4 w-4" />
                  </Button>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setConfirmDeletePath(fullPath(e.name))}
                      title="Usuń"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              )
            }
          />
        )}
      </CardContent>

      <ConfirmDialog
        open={!!confirmDeletePath}
        onOpenChange={(open) => {
          if (!open) setConfirmDeletePath(null);
        }}
        title="Usunąć plik?"
        description={`Plik "${deleteName}" zostanie trwale usunięty z bucketu. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń plik"
        onConfirm={async () => {
          if (confirmDeletePath) await handleDelete(confirmDeletePath);
          setConfirmDeletePath(null);
        }}
      />
    </Card>
  );
}
