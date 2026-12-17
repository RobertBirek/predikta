import { AlertTriangle } from "lucide-react";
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

export default function AgeGate({ open, onConfirm }: { open: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg p-5">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Weryfikacja wieku
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>Materiały dotyczące analizy gier liczbowych są przeznaczone wyłącznie dla osób pełnoletnich (18+).</p>
              <p>
                Predikta to narzędzie analityczno-edukacyjne. Nie jest operatorem hazardu, nie sprzedaje kuponów, nie
                przyjmuje stawek i nie gwarantuje wygranych.
              </p>
              <p className="text-xs text-muted-foreground">
                Hazard związany z grami liczbowymi może uzależniać. Udział w grach hazardowych jest obciążony ryzykiem
                przegranej. Predikta zachęca do odpowiedzialnego korzystania z narzędzi analitycznych.
              </p>
              <p>
                <a className="font-medium text-primary underline underline-offset-4" href="/terms">
                  Przeczytaj regulamin
                </a>
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:flex-col-reverse sm:space-x-0">
          <AlertDialogCancel asChild className="w-full sm:mt-2">
            <a href="/dashboard">Wróć do panelu</a>
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className="h-auto min-h-11 w-full whitespace-normal">
            Mam ukończone 18 lat i akceptuję regulamin
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
