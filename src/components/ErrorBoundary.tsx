import React from "react";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";

type ErrorBoundaryProps = {
  children: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  isChunkLoadError: boolean;
};

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return [
    "Failed to fetch dynamically imported module",
    "Importing a module script failed",
    "error loading dynamically imported module",
    "ChunkLoadError",
    "Loading chunk",
  ].some((pattern) => message.toLowerCase().includes(pattern.toLowerCase()));
}

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    isChunkLoadError: false,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkLoadError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error("ErrorBoundary caught error", error, errorInfo);
    }
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.state.isChunkLoadError) {
        return (
          <ErrorState
            title="Dostępna jest nowa wersja aplikacji"
            description="Nie udało się załadować części interfejsu. Najczęściej dzieje się tak po wdrożeniu nowej wersji. Odśwież aplikację, aby pobrać aktualne pliki."
            action={<Button onClick={this.handleReload}>Odśwież aplikację</Button>}
          />
        );
      }

      return (
        <ErrorState
          title="Wystąpił nieoczekiwany błąd"
          description="Spróbuj odświeżyć stronę. Jeśli problem się powtarza, skontaktuj się z administratorem."
          action={<Button onClick={this.handleReload}>Odśwież stronę</Button>}
        />
      );
    }

    return this.props.children;
  }
}
