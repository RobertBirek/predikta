import { useState, useRef, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { useUserRole } from "@/hooks/useUserRole";
import { useTheme } from "@/contexts/ThemeContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Save, Camera, Trash2 } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import AvatarCropDialog from "@/components/AvatarCropDialog";
import { validateImage, type ImageValidationError } from "@/lib/imageValidation";
import MfaSetupCard from "@/components/MfaSetupCard";
import { PasswordStrengthMeter } from "@/components/PasswordStrengthMeter";
import { PasswordInput } from "@/components/PasswordInput";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { passwordWithConfirm } from "@/features/shared/forms/schemas";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";
import ApiKeysPanel from "@/components/ApiKeysPanel";

const optionalText = z.string().optional().or(z.literal(""));
const profileSchema = z.object({
  first_name: optionalText,
  last_name: optionalText,
  phone: optionalText,
  address_line_1: optionalText,
  address_line_2: optionalText,
  city: optionalText,
  postal_code: optionalText,
  country: optionalText,
  company_name: optionalText,
  tax_id: optionalText,
  billing_address: optionalText,
  billing_city: optionalText,
  billing_postal_code: optionalText,
  billing_country: optionalText,
});
type ProfileForm = z.infer<typeof profileSchema>;
type PasswordForm = z.infer<typeof passwordWithConfirm>;

const EMPTY_PROFILE: ProfileForm = {
  first_name: "",
  last_name: "",
  phone: "",
  address_line_1: "",
  address_line_2: "",
  city: "",
  postal_code: "",
  country: "",
  company_name: "",
  tax_id: "",
  billing_address: "",
  billing_city: "",
  billing_postal_code: "",
  billing_country: "",
};

export default function ProfilePage() {
  const { user } = useAuth();
  const { profile, updateProfile, loading: profileLoading } = useProfile();
  const { roles } = useUserRole();
  const { theme, setTheme } = useTheme();

  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  const profileForm = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: EMPTY_PROFILE });
  const passwordForm = useForm<PasswordForm>({
    resolver: zodResolver(passwordWithConfirm),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const newPasswordValue = passwordForm.watch("password");

  useEffect(() => {
    if (profile) {
      profileForm.reset({
        first_name: profile.first_name || "",
        last_name: profile.last_name || "",
        phone: profile.phone || "",
        address_line_1: profile.address_line_1 || "",
        address_line_2: profile.address_line_2 || "",
        city: profile.city || "",
        postal_code: profile.postal_code || "",
        country: profile.country || "",
        company_name: profile.company_name || "",
        tax_id: profile.tax_id || "",
        billing_address: profile.billing_address || "",
        billing_city: profile.billing_city || "",
        billing_postal_code: profile.billing_postal_code || "",
        billing_country: profile.billing_country || "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const handleSave = async (values: ProfileForm) => {
    const { error } = (await updateProfile(values)) || {};
    if (error) notify.error(MSG.SAVE_ERROR, error.message);
    else notify.success(MSG.SAVED, "Profil zaktualizowany");
  };

  const handlePasswordChange = async (values: PasswordForm) => {
    const { error } = await supabase.auth.updateUser({ password: values.password });
    if (error) {
      notify.error(MSG.ACTION_ERROR, error.message);
    } else {
      notify.success(MSG.UPDATED, "Hasło zmienione");
      passwordForm.reset({ password: "", confirmPassword: "" });
    }
  };

  const handleThemeChange = async (value: string) => {
    setTheme(value as "light" | "dark" | "system");
    await updateProfile({ theme_preference: value as "light" | "dark" | "system" });
  };

  const handleLocaleChange = async (value: string) => {
    await updateProfile({ locale: value as "pl" | "en" });
  };

  if (profileLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const result = await validateImage(file, {
      maxSizeMB: 10,
      minWidth: 100,
      minHeight: 100,
      maxWidth: 8000,
      maxHeight: 8000,
      allowedTypes: ["image/jpeg", "image/png", "image/webp"],
    });
    if (!result.valid) {
      notify.error((result as ImageValidationError).error);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setCropImageSrc(reader.result as string);
    reader.readAsDataURL(file);
    if (avatarInputRef.current) avatarInputRef.current.value = "";
  };

  const handleCroppedAvatar = async (blob: Blob) => {
    if (!user) return;
    setAvatarUploading(true);
    const path = `${user.id}/avatar.webp`;

    const { error: uploadError } = await supabase.storage.from("avatars").upload(path, blob, {
      upsert: true,
      cacheControl: "60",
      contentType: "image/webp",
    });
    if (uploadError) {
      notify.error("Błąd uploadu", uploadError.message);
      setAvatarUploading(false);
      return;
    }
    const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
    const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;
    await updateProfile({ avatar_url: avatarUrl });
    setAvatarUploading(false);
    setCropImageSrc(null);
    notify.success(MSG.UPDATED, "Avatar zaktualizowany");
  };

  const handleAvatarRemove = async () => {
    if (!user) return;
    setAvatarUploading(true);
    await updateProfile({ avatar_url: "" });
    setAvatarUploading(false);
    notify.success(MSG.DELETED, "Avatar usunięty");
  };

  const initials = [profile?.first_name?.[0], profile?.last_name?.[0]].filter(Boolean).join("").toUpperCase() || "?";
  const avatarPreviewUrl = getTransformedStorageUrlFromPublicUrl(profile?.avatar_url, {
    width: 160,
    height: 160,
    resize: "cover",
    quality: 85,
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Profil" description="Zarządzaj danymi konta" />

      <Tabs defaultValue="profile">
        <TabsList className="grid grid-cols-2 sm:inline-flex">
          <TabsTrigger value="profile">Profil</TabsTrigger>
          <TabsTrigger value="security">Bezpieczeństwo</TabsTrigger>
          <TabsTrigger value="api">API</TabsTrigger>
          <TabsTrigger value="preferences">Preferencje</TabsTrigger>
        </TabsList>

        {/* ── Tab: Profil ── */}
        <TabsContent value="profile" className="mt-6">
          <Form {...profileForm}>
            <form onSubmit={profileForm.handleSubmit(handleSave)} noValidate className="space-y-6">
              {/* Account data */}
              <Card>
                <CardHeader>
                  <CardTitle>Dane konta</CardTitle>
                  <CardDescription>Podstawowe informacje o Twoim koncie</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Avatar */}
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="relative group">
                      <Avatar className="h-20 w-20 text-lg">
                        <AvatarImage src={avatarPreviewUrl || undefined} alt="Avatar" />
                        <AvatarFallback>{initials}</AvatarFallback>
                      </Avatar>
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={avatarUploading}
                        aria-label="Zmień zdjęcie profilowe"
                        className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring transition-opacity cursor-pointer"
                      >
                        {avatarUploading ? (
                          <Loader2 className="h-5 w-5 animate-spin text-white" />
                        ) : (
                          <Camera className="h-5 w-5 text-white" />
                        )}
                      </button>
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleAvatarSelect}
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-foreground">Zdjęcie profilowe</p>
                      <p className="text-xs text-muted-foreground">JPG, PNG lub WebP. Maks. 2 MB.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={avatarUploading}
                        >
                          <Camera className="mr-1 h-3 w-3" /> Zmień
                        </Button>
                        {profile?.avatar_url && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleAvatarRemove}
                            disabled={avatarUploading}
                          >
                            <Trash2 className="mr-1 h-3 w-3" /> Usuń
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="profile-email">Email</Label>
                    <Input id="profile-email" value={user?.email || ""} disabled />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={profileForm.control}
                      name="first_name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Imię</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="last_name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Nazwisko</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Contact data */}
              <Card>
                <CardHeader>
                  <CardTitle>Dane kontaktowe</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <FormField
                    control={profileForm.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Telefon</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={profileForm.control}
                    name="address_line_1"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Adres, linia 1</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={profileForm.control}
                    name="address_line_2"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Adres, linia 2</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-3 gap-4">
                    <FormField
                      control={profileForm.control}
                      name="city"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Miasto</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="postal_code"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Kod pocztowy</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="country"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Kraj</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Billing data */}
              <Card>
                <CardHeader>
                  <CardTitle>Dane rozliczeniowe</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={profileForm.control}
                      name="company_name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Nazwa firmy</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="tax_id"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>NIP</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={profileForm.control}
                    name="billing_address"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Adres rozliczeniowy</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-3 gap-4">
                    <FormField
                      control={profileForm.control}
                      name="billing_city"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Miasto</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="billing_postal_code"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Kod pocztowy</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={profileForm.control}
                      name="billing_country"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Kraj</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </CardContent>
              </Card>

              <Button type="submit" disabled={profileForm.formState.isSubmitting}>
                {profileForm.formState.isSubmitting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Zapisz dane
              </Button>
            </form>
          </Form>
        </TabsContent>

        {/* ── Tab: Bezpieczeństwo ── */}
        <TabsContent value="security" className="mt-6 space-y-6">
          {/* Account status */}
          <Card>
            <CardHeader>
              <CardTitle>Status konta</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-4 items-center">
              <Badge variant={profile?.account_status === "active" ? "default" : "destructive"}>
                {profile?.account_status === "active"
                  ? "Aktywne"
                  : profile?.account_status === "suspended"
                    ? "Zawieszone"
                    : profile?.account_status === "invited"
                      ? "Zaproszone"
                      : "Nieaktywne"}
              </Badge>
              <div className="flex gap-1 flex-wrap">
                {roles.map((r) => (
                  <Badge key={r} variant="secondary">
                    {r}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Linked auth methods */}
          <Card>
            <CardHeader>
              <CardTitle>Metody logowania</CardTitle>
              <CardDescription>Powiązane sposoby logowania do konta</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm">Email / Hasło</span>
                <Badge>Aktywne</Badge>
              </div>
              {user?.app_metadata?.providers?.includes("google") && (
                <div className="flex items-center justify-between">
                  <span className="text-sm">Google</span>
                  <Badge>Połączony</Badge>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Password change */}
          <Card>
            <CardHeader>
              <CardTitle>Zmiana hasła</CardTitle>
              <CardDescription>Ustaw nowe hasło do konta</CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...passwordForm}>
                <form onSubmit={passwordForm.handleSubmit(handlePasswordChange)} noValidate className="space-y-4">
                  <FormField
                    control={passwordForm.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Nowe hasło</FormLabel>
                        <FormControl>
                          <PasswordInput placeholder="Min. 8 znaków" {...field} />
                        </FormControl>
                        <PasswordStrengthMeter password={newPasswordValue} />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={passwordForm.control}
                    name="confirmPassword"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Potwierdź hasło</FormLabel>
                        <FormControl>
                          <PasswordInput {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button type="submit" disabled={passwordForm.formState.isSubmitting} variant="secondary">
                    {passwordForm.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Zmień hasło
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>

          {/* 2FA */}
          <MfaSetupCard />
        </TabsContent>

        <TabsContent value="api" className="mt-6">
          <ApiKeysPanel />
        </TabsContent>

        {/* ── Tab: Preferencje ── */}
        <TabsContent value="preferences" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Preferencje</CardTitle>
              <CardDescription>Personalizacja interfejsu</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label>Motyw</Label>
                <Select value={theme} onValueChange={handleThemeChange}>
                  <SelectTrigger className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Jasny</SelectItem>
                    <SelectItem value="dark">Ciemny</SelectItem>
                    <SelectItem value="system">Systemowy</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="mt-4 space-y-2">
                <Label>Język interfejsu</Label>
                <Select value={profile?.locale ?? "pl"} onValueChange={handleLocaleChange}>
                  <SelectTrigger className="w-48" aria-label="Język interfejsu">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pl">Polski</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {cropImageSrc && (
        <AvatarCropDialog
          open={!!cropImageSrc}
          imageSrc={cropImageSrc}
          onClose={() => setCropImageSrc(null)}
          onCropComplete={handleCroppedAvatar}
          uploading={avatarUploading}
        />
      )}
    </div>
  );
}
