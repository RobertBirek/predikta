import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const AGE_GATE_KEY = "predikta.age_gate.draws";

export function useAgeGate() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(AGE_GATE_KEY) !== "true";
    } catch {
      return true;
    }
  });

  const confirm = () => {
    try {
      localStorage.setItem(AGE_GATE_KEY, "true");
    } catch {}
    setOpen(false);
  };

  return { open, confirm };
}

export default function AgeGate({ open, onConfirm }: { open: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Weryfikacja wieku
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-3">
            <p>Materiały dotyczące analizy gier liczbowych są przeznaczone wyłącznie dla osób pełnoletnich (18+).</p>
            <p>
              Predikta to narzędzie analityczno-edukacyjne. Nie jest operatorem hazardu, nie sprzedaje kuponów, nie
              przyjmuje stawek i nie gwarantuje wygranych.
            </p>
            <p className="text-xs text-muted-foreground">
              Hazard związany z grami liczbowymi może uzależniać. Udział w grach hazardowych jest obciążony ryzykiem
              przegranej. Predikta zachęca do odpowiedzialnego korzystania z narzędzi analitycznych.
            </p>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onConfirm} className="w-full">
            Mam ukończone 18 lat i akceptuję regulamin
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
