import { useState, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';
import { Loader2, Save, Camera, Trash2 } from 'lucide-react';
import AvatarCropDialog from '@/components/AvatarCropDialog';
import { validateImage, type ImageValidationError } from '@/lib/imageValidation';
import MfaSetupCard from '@/components/MfaSetupCard';
import { PasswordStrengthMeter } from '@/components/PasswordStrengthMeter';
import { PasswordInput } from '@/components/PasswordInput';

export default function ProfilePage() {
  const { user } = useAuth();
  const { profile, updateProfile, loading: profileLoading } = useProfile();
  const { roles } = useUserRole();
  const { theme, setTheme } = useTheme();

  const [saving, setSaving] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    address: '',
    city: '',
    postal_code: '',
    country: '',
    company_name: '',
    tax_id: '',
    billing_address: '',
    billing_city: '',
    billing_postal_code: '',
    billing_country: '',
  });

  const [passwordForm, setPasswordForm] = useState({ newPassword: '', confirmPassword: '' });
  const [initialized, setInitialized] = useState(false);

  // Initialize form from profile
  if (profile && !initialized) {
    setForm({
      first_name: profile.first_name || '',
      last_name: profile.last_name || '',
      phone: profile.phone || '',
      address: profile.address || '',
      city: profile.city || '',
      postal_code: profile.postal_code || '',
      country: profile.country || '',
      company_name: profile.company_name || '',
      tax_id: profile.tax_id || '',
      billing_address: profile.billing_address || '',
      billing_city: profile.billing_city || '',
      billing_postal_code: profile.billing_postal_code || '',
      billing_country: profile.billing_country || '',
    });
    setInitialized(true);
  }

  const handleSave = async () => {
    setSaving(true);
    const { error } = await updateProfile(form) || {};
    setSaving(false);
    if (error) {
      toast.error('Błąd zapisu', { description: error.message });
    } else {
      toast.success('Profil zaktualizowany');
    }
  };

  const handlePasswordChange = async () => {
    if (passwordForm.newPassword.length < 6) {
      toast.error('Hasło musi mieć co najmniej 6 znaków');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('Hasła nie są identyczne');
      return;
    }
    setPasswordLoading(true);
    const { error } = await supabase.auth.updateUser({ password: passwordForm.newPassword });
    setPasswordLoading(false);
    if (error) {
      toast.error('Błąd', { description: error.message });
    } else {
      toast.success('Hasło zmienione');
      setPasswordForm({ newPassword: '', confirmPassword: '' });
    }
  };

  const handleThemeChange = async (value: string) => {
    setTheme(value as 'light' | 'dark' | 'system');
    await updateProfile({ theme_preference: value as 'light' | 'dark' | 'system' });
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
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (!result.valid) {
      toast.error((result as ImageValidationError).error);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setCropImageSrc(reader.result as string);
    reader.readAsDataURL(file);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const handleCroppedAvatar = async (blob: Blob) => {
    if (!user) return;
    setAvatarUploading(true);
    const path = `${user.id}/avatar.webp`;

    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, blob, {
      upsert: true,
      cacheControl: '60',
      contentType: 'image/webp',
    });
    if (uploadError) {
      toast.error(`Błąd uploadu: ${uploadError.message}`);
      setAvatarUploading(false);
      return;
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;
    await updateProfile({ avatar_url: avatarUrl });
    setAvatarUploading(false);
    setCropImageSrc(null);
    toast.success('Avatar zaktualizowany');
  };

  const handleAvatarRemove = async () => {
    if (!user) return;
    setAvatarUploading(true);
    await updateProfile({ avatar_url: '' });
    setAvatarUploading(false);
    toast.success('Avatar usunięty');
  };

  const updateField = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  const initials = [profile?.first_name?.[0], profile?.last_name?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Profil</h1>
        <p className="text-muted-foreground mt-1">Zarządzaj danymi konta</p>
      </div>

      {/* Account data */}
      <Card>
        <CardHeader>
          <CardTitle>Dane konta</CardTitle>
          <CardDescription>Podstawowe informacje o Twoim koncie</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Avatar */}
          <div className="flex items-center gap-4">
            <div className="relative group">
              <Avatar className="h-20 w-20 text-lg">
                <AvatarImage src={profile?.avatar_url || undefined} alt="Avatar" />
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarUploading}
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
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
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => avatarInputRef.current?.click()} disabled={avatarUploading}>
                  <Camera className="mr-1 h-3 w-3" />
                  Zmień
                </Button>
                {profile?.avatar_url && (
                  <Button type="button" variant="ghost" size="sm" onClick={handleAvatarRemove} disabled={avatarUploading}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Usuń
                  </Button>
                )}
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-2">
            <Label>Email</Label>
            <Input value={user?.email || ''} disabled />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Imię</Label>
              <Input value={form.first_name} onChange={(e) => updateField('first_name', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Nazwisko</Label>
              <Input value={form.last_name} onChange={(e) => updateField('last_name', e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Contact data */}
      <Card>
        <CardHeader>
          <CardTitle>Dane kontaktowe</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Telefon</Label>
            <Input value={form.phone} onChange={(e) => updateField('phone', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Adres</Label>
            <Input value={form.address} onChange={(e) => updateField('address', e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Miasto</Label>
              <Input value={form.city} onChange={(e) => updateField('city', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Kod pocztowy</Label>
              <Input value={form.postal_code} onChange={(e) => updateField('postal_code', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Kraj</Label>
              <Input value={form.country} onChange={(e) => updateField('country', e.target.value)} />
            </div>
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
            <div className="space-y-2">
              <Label>Nazwa firmy</Label>
              <Input value={form.company_name} onChange={(e) => updateField('company_name', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>NIP</Label>
              <Input value={form.tax_id} onChange={(e) => updateField('tax_id', e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Adres rozliczeniowy</Label>
            <Input value={form.billing_address} onChange={(e) => updateField('billing_address', e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Miasto</Label>
              <Input value={form.billing_city} onChange={(e) => updateField('billing_city', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Kod pocztowy</Label>
              <Input value={form.billing_postal_code} onChange={(e) => updateField('billing_postal_code', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Kraj</Label>
              <Input value={form.billing_country} onChange={(e) => updateField('billing_country', e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account status */}
      <Card>
        <CardHeader>
          <CardTitle>Status konta</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-4 items-center">
          <Badge variant={profile?.account_status === 'active' ? 'default' : 'destructive'}>
            {profile?.account_status === 'active' ? 'Aktywne' : profile?.account_status === 'inactive' ? 'Nieaktywne' : 'Zawieszone'}
          </Badge>
          <div className="flex gap-1 flex-wrap">
            {roles.map((r) => (
              <Badge key={r} variant="secondary">{r}</Badge>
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
          {user?.app_metadata?.providers?.includes('google') && (
            <div className="flex items-center justify-between">
              <span className="text-sm">Google</span>
              <Badge>Połączony</Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Save button */}
      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz dane
      </Button>

      <Separator />

      {/* Security */}
      <Card>
        <CardHeader>
          <CardTitle>Bezpieczeństwo</CardTitle>
          <CardDescription>Zmiana hasła</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Nowe hasło</Label>
            <PasswordInput value={passwordForm.newPassword} onChange={(e) => setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))} placeholder="Min. 6 znaków" />
            <PasswordStrengthMeter password={passwordForm.newPassword} />
          </div>
          <div className="space-y-2">
            <Label>Potwierdź hasło</Label>
            <PasswordInput value={passwordForm.confirmPassword} onChange={(e) => setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))} />
          </div>
          <Button onClick={handlePasswordChange} disabled={passwordLoading} variant="secondary">
            {passwordLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Zmień hasło
          </Button>
        </CardContent>
      </Card>

      {/* 2FA */}
      <MfaSetupCard />

      <Separator />

      {/* Preferences */}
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
        </CardContent>
      </Card>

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
