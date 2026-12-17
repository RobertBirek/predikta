import type { ReactNode } from "react";
import { useBranding } from "@/contexts/BrandingContext";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaMark } from "@/components/brand/PrediktaLogo";
import { Card } from "@/components/ui/card";

const DOT_PATTERN = `url("data:image/svg+xml,%3Csvg width='40' height='40' viewBox='0 0 40 40' xmlns='http://www.w3.org/2000/svg'%3E%3Ccircle cx='20' cy='20' r='1.5' fill='%23000000' fill-opacity='0.08' /%3E%3C/svg%3E")`;

export default function AuthCardLayout({ children }: { children: ReactNode }) {
  const branding = useBranding();
  const { appName, horizontalLogo, squareLogo } = useBrandingLogo();
  const showDefaultMark = !horizontalLogo && !squareLogo;

  return (
    <div
      className="flex min-h-screen items-center justify-center p-4 sm:p-6 lg:p-8"
      style={{
        background: `linear-gradient(135deg, var(--background), color-mix(in srgb, var(--background) 92%, var(--primary) 8%)), ${DOT_PATTERN}`,
      }}
    >
      <div className="flex w-full max-w-4xl items-stretch gap-0 overflow-hidden rounded-2xl shadow-xl sm:shadow-2xl">
        <div className="hidden w-2/5 flex-col justify-center bg-primary/5 p-8 lg:flex">
          <div className="mx-auto space-y-4 text-center">
            {showDefaultMark && <PrediktaMark size={56} className="mx-auto" alt={null} />}
            {appName && <h1 className="text-3xl font-bold tracking-tight text-foreground">{appName}</h1>}
            {branding.appDescription && (
              <p className="text-sm leading-relaxed text-muted-foreground">{branding.appDescription}</p>
            )}
            <div
              className="mx-auto h-32 w-32 opacity-20"
              style={{
                background: DOT_PATTERN,
                backgroundSize: "32px 32px",
                borderRadius: "50%",
              }}
            />
          </div>
        </div>
        <Card className="flex-1 rounded-none border-0 p-6 shadow-none sm:p-8 md:p-10">
          <div className="mx-auto max-w-sm animate-auth-fade-in">{children}</div>
        </Card>
      </div>
      <style>{`
        @keyframes auth-fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-auth-fade-in {
          animation: auth-fade-in 0.45s ease-out;
        }
      `}</style>
    </div>
  );
}
