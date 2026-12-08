import { Component, type ErrorInfo, type ReactNode } from "react";
import { RefreshCw, Sun } from "lucide-react";
import i18n from "@/locales";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Prevents a rendering error in one page from leaving a blank window.
 * The user can reload without losing local data (everything is on disk).
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[sunscreen] render error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-5 bg-background px-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-200 to-brand-500 text-ink-900 shadow-glow">
          <Sun className="h-7 w-7" strokeWidth={2.1} />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            {i18n.t("errors.generic", {
              message: i18n.t("errors.SYSTEM_API_ERROR"),
            })}
          </h1>
          <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
            {this.state.error.message}
          </p>
        </div>
        <Button onClick={() => window.location.reload()}>
          <RefreshCw className="h-4 w-4" />
          {i18n.t("common.retry")}
        </Button>
      </div>
    );
  }
}
