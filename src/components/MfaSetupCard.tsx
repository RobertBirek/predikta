import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { readSessionPolicy, type SessionPolicy } from "@/lib/sessionPolicy";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { notify } from "@/features/shared/helpers/messages";
import { Shield, ShieldCheck, ShieldOff, Loader2, QrCode } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type MfaStatus = "loading" | "disabled" | "enrolling" | "enabled" | "error";

export default function MfaSetupCard({ policy, onVerified }: { policy?: SessionPolicy; onVerified?: () => void }) {
  const [status, setStatus] = useState<MfaStatus>("loading");
  const [mfaAllowed, setMfaAllowed] = useState(false);
  const [required, setRequired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [qrUri, setQrUri] = useState("");
  const [secret, setSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [sessionNeedsVerification, setSessionNeedsVerification] = useState(false);
  const [showDisableDialog, setShowDisableDialog] = useState(false);
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    const load = async () => {
      const current = policy ?? (await readSessionPolicy());
      if (!active) return;
      if (current.age_required) throw new Error();
      setRequired(current.required);
      setMfaAllowed(current.enabled);
      if (!current.enabled) return setStatus("disabled");
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      if (error || !Array.isArray(data?.totp)) throw new Error();
      const factor = data.totp.find((f) => f.status === "verified");
      if ((factor && !factor.id) || (!factor && current.verified)) throw new Error();
      setFactorId(factor?.id ?? "");
      setStatus(factor ? "enabled" : "disabled");
      setSessionNeedsVerification(!!factor && !current.verified);
    };
    void load().catch(() => {
      if (active) setStatus("error");
    });
    return () => {
      active = false;
    };
  }, [policy, attempt]);

  const handleEnroll = async () => {
    setStatus("loading");
    setVerificationError("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
      if (error || !data?.id || !data.totp?.secret) throw new Error();
      setQrUri(data.totp.qr_code);
      setSecret(data.totp.secret);
      setFactorId(data.id);
      setStatus("enrolling");
    } catch {
      setStatus("disabled");
      setVerificationError("Nie udało się rozpocząć konfiguracji TOTP. Spróbuj ponownie.");
    }
  };

  const handleVerify = async () => {
    if (verifyCode.length !== 6) {
      notify.error("Kod musi mieć 6 cyfr");
      return;
    }
    setVerifying(true);
    setVerificationError("");
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId });
      if (challenge.error || !challenge.data?.id) throw new Error();
      const { data, error } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.data.id,
        code: verifyCode,
      });
      if (error || !data) {
        setVerificationError("Nie udało się potwierdzić sesji. Sprawdź kod i spróbuj ponownie.");
        return;
      }
      setStatus("loading");
      setQrUri("");
      setSecret("");
      setVerifyCode("");
      if (onVerified) onVerified();
      else setAttempt((n) => n + 1);
    } catch {
      setVerificationError("Nie udało się przeprowadzić weryfikacji TOTP. Spróbuj ponownie.");
    } finally {
      setVerifying(false);
    }
  };

  const handleUnenroll = async () => {
    setDisabling(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setDisabling(false);
    setShowDisableDialog(false);
    if (error) {
      notify.error("Nie udało się wyłączyć MFA", { description: error.message });
      return;
    }
    notify.success("Uwierzytelnianie dwuskładnikowe wyłączone");
    setStatus("disabled");
    setFactorId("");
    setSessionNeedsVerification(false);
  };

  if (status === "error") {
    return (
      <div role="alert">
        Nie udało się sprawdzić konfiguracji MFA.{" "}
        <Button variant="link" onClick={() => setAttempt((n) => n + 1)}>
          Spróbuj ponownie
        </Button>
      </div>
    );
  }
  if (status === "loading") {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!mfaAllowed && status !== "enabled") {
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
          {verificationError && (
            <p role="alert" className="text-sm text-destructive">
              {verificationError}
            </p>
          )}
          {status === "enabled" && (
            <div className="space-y-4">
              {sessionNeedsVerification && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-3 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <p className="text-sm font-medium">Wymagana weryfikacja tej sesji</p>
                  <p className="text-xs text-muted-foreground">
                    Wpisz aktualny kod TOTP, aby uzyskać dostęp do chronionych obszarów.
                  </p>
                  <div className="flex gap-2">
                    <Input
                      aria-label="Kod TOTP"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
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
                  <Badge variant="secondary" className="text-xs">
                    TOTP
                  </Badge>
                </div>
                {!required && !sessionNeedsVerification && (
                  <Button variant="destructive" size="sm" onClick={() => setShowDisableDialog(true)}>
                    <ShieldOff className="mr-2 h-4 w-4" /> Wyłącz 2FA
                  </Button>
                )}
              </div>
            </div>
          )}

          {status === "disabled" && (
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

          {status === "enrolling" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Zeskanuj poniższy kod QR w aplikacji uwierzytelniającej, a następnie wpisz wygenerowany kod:
              </p>
              <div className="flex flex-col items-center gap-4 p-4 rounded-lg border bg-muted/30">
                {qrUri && <img src={qrUri} alt="Kod QR do 2FA" className="h-48 w-48" />}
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
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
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
              <Button
                variant="ghost"
                size="sm"
                disabled={verifying}
                onClick={() => {
                  void supabase.auth.mfa.unenroll({ factorId });
                  setStatus("disabled");
                  setQrUri("");
                  setSecret("");
                  setVerifyCode("");
                  setVerificationError("");
                }}
              >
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
              Spowoduje to usunięcie dwuskładnikowego uwierzytelniania z Twojego konta. Będziesz mógł je ponownie
              włączyć w dowolnym momencie.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleUnenroll}
              disabled={disabling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {disabling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Wyłącz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
