import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isAdult } from "@/lib/adult";
import { requestAuthApi } from "@/lib/authApi";

export default function ConfirmRegistrationAge({ token, onConfirmed }: { token: string; onConfirmed: () => void }) {
  const [birthDate, setBirthDate] = useState("");
  const [ageConfirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="space-y-4 rounded-lg border bg-card p-6"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ageConfirmed || !isAdult(birthDate)) {
          setError("Z aplikacji mogą korzystać wyłącznie osoby, które ukończyły 18 lat.");
          return;
        }
        setSaving(true);
        setError("");
        try {
          const result = await requestAuthApi<{ ok: boolean }>("confirm-age", { birthDate, ageConfirmed }, token);
          if (result.ok !== true) throw new Error();
          setBirthDate("");
          onConfirmed();
        } catch {
          setError("Nie udało się potwierdzić wieku. Sprawdź datę i spróbuj ponownie.");
        } finally {
          setSaving(false);
        }
      }}
    >
      <h1 className="text-xl font-semibold">Potwierdzenie pełnoletności</h1>
      <p className="text-sm text-muted-foreground">
        Datę wykorzystamy tylko do sprawdzenia wieku. Zapiszemy fakt i czas złożenia oświadczenia.
      </p>
      <Label htmlFor="registration-birth-date">Data urodzenia</Label>
      <Input
        id="registration-birth-date"
        type="date"
        required
        value={birthDate}
        onChange={(e) => setBirthDate(e.target.value)}
      />
      <Label className="flex items-center gap-2">
        <input type="checkbox" required checked={ageConfirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Oświadczam, że mam ukończone 18 lat
      </Label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={saving || !ageConfirmed || !birthDate}>Potwierdź</Button>
    </form>
  );
}
