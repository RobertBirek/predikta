import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import PromptGeneratorForm from './PromptGeneratorForm';

type PromptGeneratorSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export default function PromptGeneratorSheet({ open, onOpenChange }: PromptGeneratorSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Generator promptu Claude Design</SheetTitle>
          <SheetDescription>
            Opisz sekcję, zdefiniuj pola CMS i wygeneruj prompt do wklejenia w Claude Design.
            Otrzymasz gotowy komponent React + TypeScript dopasowany do Twojego brandingu.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6">
          <PromptGeneratorForm />
        </div>
      </SheetContent>
    </Sheet>
  );
}
