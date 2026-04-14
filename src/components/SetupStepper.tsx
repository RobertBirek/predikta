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
    <nav className={cn("flex items-start", className)} aria-label="Postęp konfiguracji">
      {steps.map((step, idx) => {
        const isCompleted = idx < currentStep;
        const isCurrent = idx === currentStep;

        return (
          <div key={step.id} className="flex items-start flex-1 min-w-0">
            {/* Step circle + label column */}
            <div className="flex flex-col items-center gap-1.5 min-w-0 w-full relative">
              {/* Connector line — rendered behind the circle */}
              {idx < steps.length - 1 && (
                <div
                  className={cn(
                    "absolute top-3.5 left-1/2 w-full h-px",
                    isCompleted ? "bg-primary" : "bg-border"
                  )}
                />
              )}

              {/* Circle */}
              <div
                className={cn(
                  "relative z-10 flex items-center justify-center h-7 w-7 rounded-full text-xs font-semibold shrink-0 transition-colors",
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

              {/* Label below circle */}
              <span
                className={cn(
                  "text-[11px] leading-tight text-center hidden sm:block",
                  isCurrent ? "font-semibold text-foreground" : "text-muted-foreground"
                )}
              >
                {step.label}
              </span>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
