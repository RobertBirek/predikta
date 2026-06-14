import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { notify } from '@/features/shared/helpers/messages';
import { Loader2, Upload, X } from "lucide-react";
import { validateImage, type ImageValidationError } from "@/lib/imageValidation";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";
import type { LogoField } from "@/hooks/useBrandingSettings";
import { LOGO_PREVIEW_TRANSFORMS } from "@/hooks/useBrandingSettings";

export default function LogoUploadField({
  field,
  label,
  hint,
  value,
  onUploaded,
  onClear,
  onUrlChange,
}: {
  field: LogoField;
  label: string;
  hint: string;
  value: string;
  onUploaded: (url: string) => void;
  onClear: () => void;
  onUrlChange: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const previewUrl = getTransformedStorageUrlFromPublicUrl(value, LOGO_PREVIEW_TRANSFORMS[field]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isFavicon = field === "favicon_url";
    const result = await validateImage(file, {
      maxSizeMB: isFavicon ? 1 : 5,
      minWidth: isFavicon ? 16 : 50,
      minHeight: isFavicon ? 16 : 50,
      maxWidth: 8000,
      maxHeight: 8000,
    });
    if (!result.valid) {
      notify.error((result as ImageValidationError).error);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setUploading(true);
    const ext = file.name.split(".").pop() || "png";
    const path = `${field}-${Date.now()}.${ext}`;

    const { error } = await supabase.storage.from("branding").upload(path, file, {
      upsert: true,
      cacheControl: "3600",
    });

    if (error) {
      notify.error(`Błąd uploadu: ${error.message}`);
      setUploading(false);
      return;
    }

    const { data: urlData } = supabase.storage.from("branding").getPublicUrl(path);
    onUploaded(urlData.publicUrl);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <p className="text-xs text-muted-foreground">{hint}</p>

      {value && (
        <div className="relative inline-block rounded-md border border-border bg-muted/30 p-2">
          <img
            src={previewUrl ?? value}
            alt={label}
            className="max-h-20 max-w-[200px] object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
          <button
            type="button"
            onClick={onClear}
            className="absolute -right-2 -top-2 rounded-full bg-destructive p-0.5 text-destructive-foreground hover:bg-destructive/80"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://... lub prześlij plik"
          className="flex-1"
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleUpload}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}
