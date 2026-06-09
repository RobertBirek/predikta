import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { notify } from '@/features/shared/helpers/messages';
import { Shield, ShieldCheck, ShieldOff, Loader2, QrCode } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type MfaStatus = 'loading' | 'disabled' | 'enrolling' | 'enabled';

export default function MfaSetupCard() {
  const [status, setStatus] = useState<MfaStatus>('loading');
  const [mfaAllowed, setMfaAllowed] = useState(false);
  const [qrUri, setQrUri] = useState('');
  const [secret, setSecret] = useState('');
  const [factorId, setFactorId] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [sessionNeedsVerification, setSessionNeedsVerification] = useState(false);
  const [showDisableDialog, setShowDisableDialog] = useState(false);
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    // Check if admin has enabled MFA
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'mfa_enabled')
      .maybeSingle()
      .then(({ data }) => {
        const allowed = data?.value === true || data?.value === 'true';
        setMfaAllowed(allowed);
        if (allowed) checkMfaStatus();
        else setStatus('disabled');
      });
  }, []);

  const checkMfaStatus = async () => {
    setStatus('loading');
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) {
      setStatus('disabled');
      return;
    }
    const totpFactor = data.totp.find((f) => f.status === 'verified');
    if (totpFactor) {
      setFactorId(totpFactor.id);
      setStatus('enabled');
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setSessionNeedsVerification(assurance.data?.nextLevel === 'aal2' && assurance.data?.currentLevel !== 'aal2');
    } else {
      setStatus('disabled');
      setSessionNeedsVerification(false);
    }
  };

  const handleEnroll = async () => {
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator' });
    if (error) {
      notify.error('Nie udało się rozpocząć konfiguracji MFA', { description: error.message });
      return;
    }
    setQrUri(data.totp.qr_code);
    setSecret(data.totp.secret);
    setFactorId(data.id);
    setStatus('enrolling');
  };

  const handleVerify = async () => {
    if (verifyCode.length !== 6) {
      notify.error('Kod musi mieć 6 cyfr');
      return;
    }
    setVerifying(true);
    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
    if (challengeError) {
      notify.error('Błąd wyzwania MFA', { description: challengeError.message });
      setVerifying(false);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code: verifyCode,
    });
    setVerifying(false);
    if (verifyError) {
      notify.error('Nieprawidłowy kod', { description: verifyError.message });
      return;
    }
    notify.success(status === 'enrolling' ? 'Uwierzytelnianie dwuskładnikowe włączone' : 'Sesja MFA została zweryfikowana');
    setStatus('enabled');
    setSessionNeedsVerification(false);
    setQrUri('');
    setSecret('');
    setVerifyCode('');
  };

  const handleUnenroll = async () => {
    setDisabling(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setDisabling(false);
    setShowDisableDialog(false);
    if (error) {
      notify.error('Nie udało się wyłączyć MFA', { description: error.message });
      return;
    }
    notify.success('Uwierzytelnianie dwuskładnikowe wyłączone');
    setStatus('disabled');
    setFactorId('');
    setSessionNeedsVerification(false);
  };

  if (status === 'loading') {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!mfaAllowed && status !== 'enabled') {
    return null;
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Uwierzytelnianie dwuskładnikowe (2FA)
          </CardTitle>
          <CardDescription>
            Dodatkowa warstwa zabezpieczeń z wykorzystaniem aplikacji TOTP (np. Google Authenticator)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === 'enabled' && (
            <div className="space-y-4">
              {sessionNeedsVerification && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-3 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <p className="text-sm font-medium">Wymagana weryfikacja tej sesji</p>
                  <p className="text-xs text-muted-foreground">Wpisz aktualny kod TOTP, aby uzyskać dostęp do chronionych obszarów.</p>
                  <div className="flex gap-2">
                    <Input
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      maxLength={6}
                      className="max-w-36 text-center font-mono tracking-widest"
                    />
                    <Button onClick={handleVerify} disabled={verifying || verifyCode.length !== 6}>
                      {verifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Zweryfikuj
                    </Button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-green-600" />
                  <span className="text-sm font-medium">2FA jest włączone</span>
                  <Badge variant="secondary" className="text-xs">TOTP</Badge>
                </div>
                <Button variant="destructive" size="sm" onClick={() => setShowDisableDialog(true)}>
                  <ShieldOff className="mr-2 h-4 w-4" /> Wyłącz 2FA
                </Button>
              </div>
            </div>
          )}

          {status === 'disabled' && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldOff className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">2FA nie jest włączone</span>
              </div>
              <Button onClick={handleEnroll}>
                <QrCode className="mr-2 h-4 w-4" /> Włącz 2FA
              </Button>
            </div>
          )}

          {status === 'enrolling' && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Zeskanuj poniższy kod QR w aplikacji uwierzytelniającej, a następnie wpisz wygenerowany kod:
              </p>
              <div className="flex flex-col items-center gap-4 p-4 rounded-lg border bg-muted/30">
                {qrUri && (
                  <img src={qrUri} alt="Kod QR do 2FA" className="h-48 w-48" />
                )}
                <div className="text-center">
                  <p className="text-xs text-muted-foreground mb-1">Klucz ręczny:</p>
                  <code className="text-xs bg-muted px-2 py-1 rounded select-all break-all">{secret}</code>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="totp-code">Kod weryfikacyjny</Label>
                <div className="flex gap-2">
                  <Input
                    id="totp-code"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    maxLength={6}
                    className="w-32 text-center font-mono text-lg tracking-widest"
                  />
                  <Button onClick={handleVerify} disabled={verifying || verifyCode.length !== 6}>
                    {verifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Weryfikuj
                  </Button>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setStatus('disabled'); setQrUri(''); setSecret(''); }}>
                Anuluj
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={showDisableDialog} onOpenChange={setShowDisableDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Wyłączyć 2FA?</AlertDialogTitle>
            <AlertDialogDescription>
              Spowoduje to usunięcie dwuskładnikowego uwierzytelniania z Twojego konta. Będziesz mógł je ponownie włączyć w dowolnym momencie.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={handleUnenroll} disabled={disabling} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {disabling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Wyłącz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
