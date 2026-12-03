import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || "Unexpected rendering error" };
  }

  componentDidCatch(error: Error) {
    console.error("TradePulse UI boundary caught:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="tp-card mx-auto my-10 max-w-xl p-6 text-center">
          <h2 className="font-display text-lg font-bold text-[var(--bear)]">View Error</h2>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">{this.state.message}</p>
          <button
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              window.location.href = "/stocks";
            }}
            className="mt-4 cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: "var(--accent)" }}
          >
            Back to Stocks
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
