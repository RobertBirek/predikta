import { useState, useRef } from "react";

import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { validateImage } from "@/lib/imageValidation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import AvatarCropDialog from "@/components/AvatarCropDialog";
import { notify } from "@/features/shared/helpers/messages";
import { Loader2, Camera, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";

const STEPS = ["Dane osobowe", "Awatar", "Gotowe"];

export default function OnboardingPage() {
  const { user } = useAuth();
  const { profile, updateProfile, refetch } = useProfile();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    first_name: profile?.first_name || "",
    last_name: profile?.last_name || "",
    phone: profile?.phone || "",
    company_name: profile?.company_name || "",
  });
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const progress = ((step + 1) / STEPS.length) * 100;

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = await validateImage(file, { maxSizeMB: 2 });
    if (!validation.valid) {
      notify.error("error" in validation ? validation.error : "Nieprawidłowy obraz");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCropImageSrc(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleCroppedAvatar = async (blob: Blob) => {
    if (!user) return;
    setUploading(true);
    const filePath = `${user.id}/avatar.webp`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(filePath, blob, { upsert: true, contentType: "image/webp" });
    if (error) {
      notify.error("Błąd przesyłania avatara");
      setUploading(false);
      return;
    }
    const {
      data: { publicUrl },
    } = supabase.storage.from("avatars").getPublicUrl(filePath);
    const url = `${publicUrl}?t=${Date.now()}`;
    await updateProfile({ avatar_url: url });
    setAvatarUrl(url);
    setCropImageSrc(null);
    setUploading(false);
    notify.success("Awatar zapisany");
  };

  const handleFinish = async () => {
    setSaving(true);
    const result = await updateProfile({
      ...form,
      onboarding_completed: true,
    });
    if (result?.error) {
      notify.error("Błąd zapisu");
      setSaving(false);
      return;
    }
    await refetch();
    notify.success("Witaj w aplikacji!");
    // Force full reload so ProtectedRoute picks up updated onboarding_completed
    window.location.href = "/dashboard";
  };

  const initials = `${form.first_name?.[0] || ""}${form.last_name?.[0] || ""}`.toUpperCase() || "?";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Witaj! Skonfiguruj swoje konto</CardTitle>
          <CardDescription>
            Krok {step + 1} z {STEPS.length}: {STEPS[step]}
          </CardDescription>
          <Progress aria-label="Postęp konfiguracji profilu" value={progress} className="mt-3 h-2" />
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="first_name">Imię</Label>
                  <Input
                    id="first_name"
                    value={form.first_name}
                    onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                    placeholder="Jan"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="last_name">Nazwisko</Label>
                  <Input
                    id="last_name"
                    value={form.last_name}
                    onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                    placeholder="Kowalski"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Telefon</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+48 123 456 789"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company">Firma (opcjonalnie)</Label>
                <Input
                  id="company"
                  value={form.company_name}
                  onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col items-center gap-4">
              <Avatar className="h-28 w-28 border-4 border-muted">
                {avatarUrl ? (
                  <AvatarImage src={avatarUrl} />
                ) : (
                  <AvatarFallback className="text-3xl">{initials}</AvatarFallback>
                )}
              </Avatar>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarSelect}
              />
              <Button variant="outline" onClick={() => avatarInputRef.current?.click()} disabled={uploading}>
                <Camera className="mr-2 h-4 w-4" />
                {avatarUrl ? "Zmień awatar" : "Dodaj awatar"}
              </Button>
              <p className="text-sm text-muted-foreground">Możesz pominąć ten krok i dodać awatar później.</p>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col items-center gap-4 py-4">
              <CheckCircle2 className="h-16 w-16 text-primary" />
              <h3 className="text-lg font-semibold">Wszystko gotowe!</h3>
              <p className="text-sm text-muted-foreground text-center">
                Twoje konto jest skonfigurowane. Możesz teraz korzystać z aplikacji.
              </p>
            </div>
          )}

          <div className="flex justify-between pt-2">
            {step > 0 ? (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Wstecz
              </Button>
            ) : (
              <div />
            )}

            {step < STEPS.length - 1 ? (
              <Button
                onClick={() => {
                  if (step === 0) {
                    updateProfile(form);
                  }
                  setStep((s) => s + 1);
                }}
              >
                Dalej <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={handleFinish} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Rozpocznij <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {cropImageSrc && (
        <AvatarCropDialog
          open={!!cropImageSrc}
          imageSrc={cropImageSrc}
          onClose={() => setCropImageSrc(null)}
          onCropComplete={handleCroppedAvatar}
          uploading={uploading}
        />
      )}
    </div>
  );
}
