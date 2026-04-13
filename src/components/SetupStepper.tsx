import { cn } from "@/lib/utils";
import { CheckCircle2 } from "lucide-react";

export type StepDef = {
  id: string;
  label: string;
};

type SetupStepperProps = {
  steps: StepDef[];
  currentStep: number;
  className?: string;
};

export function SetupStepper({ steps, currentStep, className }: SetupStepperProps) {
  return (
    <nav className={cn("flex items-center gap-1", className)} aria-label="Postęp konfiguracji">
      {steps.map((step, idx) => {
        const isCompleted = idx < currentStep;
        const isCurrent = idx === currentStep;

        return (
          <div key={step.id} className="flex items-center gap-1 flex-1 min-w-0">
            {/* Step indicator */}
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={cn(
                  "flex items-center justify-center h-7 w-7 rounded-full text-xs font-semibold shrink-0 transition-colors",
                  isCompleted && "bg-primary text-primary-foreground",
                  isCurrent && "bg-primary text-primary-foreground ring-2 ring-primary/30",
                  !isCompleted && !isCurrent && "bg-muted text-muted-foreground"
                )}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  idx + 1
                )}
              </div>
              <span
                className={cn(
                  "text-xs truncate hidden sm:inline",
                  isCurrent ? "font-semibold text-foreground" : "text-muted-foreground"
                )}
              >
                {step.label}
              </span>
            </div>

            {/* Connector line */}
            {idx < steps.length - 1 && (
              <div
                className={cn(
                  "flex-1 h-px min-w-3",
                  isCompleted ? "bg-primary" : "bg-border"
                )}
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
