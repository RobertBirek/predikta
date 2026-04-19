import React from "react";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";

type ErrorBoundaryProps = {
  children: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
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
      return (
        <ErrorState
          title="Wystapil nieoczekiwany blad"
          description="Sprobuj odswiezyc strone. Jesli problem sie powtarza, skontaktuj sie z administratorem."
          action={<Button onClick={this.handleReload}>Odswiez strone</Button>}
        />
      );
    }

    return this.props.children;
  }
}
