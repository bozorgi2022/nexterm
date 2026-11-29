import { Component, type ErrorInfo, type ReactNode } from "react";
import ReactDOM from "react-dom/client";

// Core Persian fonts
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "shabnam-font/dist/font-face.css";
import "sahel-font/dist/font-face.css";
import "samim-font/dist/font-face.css";

// Core English & Monospace fonts
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/600.css";
import "@fontsource/cascadia-code/400.css";
import "@fontsource/cascadia-code/600.css";
import "@fontsource/source-code-pro/400.css";
import "@fontsource/source-code-pro/600.css";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "@fontsource/inconsolata/400.css";
import "@fontsource/inconsolata/700.css";
import "@fontsource/ubuntu-mono/400.css";
import "@fontsource/ubuntu-mono/700.css";

import "@xterm/xterm/css/xterm.css";
import "./index.css";
import App from "./App";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error, errorInfo: null };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Critical React Error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-navy-950 p-6 text-slate-100" dir="ltr">
          <div className="max-w-xl w-full rounded-xl border border-red-500/50 bg-navy-900 p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-red-400">Application Error</h2>
            <p className="mt-2 text-sm text-slate-300 font-mono break-all bg-navy-950 p-2 rounded border border-navy-800">
              {this.state.error?.toString()}
            </p>
            {this.state.errorInfo?.componentStack && (
              <pre className="mt-3 max-h-48 overflow-auto rounded bg-navy-950 p-2.5 text-[11px] font-mono text-slate-400 border border-navy-800">
                {this.state.errorInfo.componentStack}
              </pre>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded bg-navy-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-navy-700"
                onClick={() => {
                  try {
                    localStorage.clear();
                  } catch {}
                  window.location.reload();
                }}
              >
                Clear Cache & Reload
              </button>
              <button
                type="button"
                className="rounded bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 shadow-md"
                onClick={() => window.location.reload()}
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Global error handlers
if (typeof window !== "undefined") {
  window.addEventListener("error", (e) => {
    console.error("Window Error:", e.message, e.filename, e.lineno, e.error);
  });
  window.addEventListener("unhandledrejection", (e) => {
    console.error("Unhandled Rejection:", e.reason);
  });
}

// No React.StrictMode: its double-mounted effects would open every SSH connection twice in dev.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
