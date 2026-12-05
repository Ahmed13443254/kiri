// Last line of defence for the renderer.
//
// Without this, any throw inside a screen unmounts the whole React tree and the
// user gets a blank window with no way back — the app looks hung. A boundary per
// app is enough here: screens are cheap to remount, and the store survives.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "../lib/i18n";

interface Props {
  children: ReactNode;
}

interface State {
  error?: Error;
  info?: ErrorInfo;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // No telemetry by design. The console is the only sink, and it stays local.
    console.error("kiri renderer crashed", error, info.componentStack);
    this.setState({ info });
  }

  reset = (): void => {
    this.setState({ error: undefined, info: undefined });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="k-crash" role="alert">
        <div className="k-crash__box">
          <h1>{t("حدث خطأ غير متوقع في الواجهة")}</h1>
          <p className="k-note">
            {t("أُوقفت الشاشة الحالية لحماية جلستك. يمكنك إعادة المحاولة؛ بيانات الجلسات على القرص لم تتأثر.")}
          </p>
          <pre className="k-crash__detail" dir="ltr">{error.message}</pre>
          <button type="button" className="k-btn k-btn--primary k-btn--md" onClick={this.reset}>
            {t("إعادة المحاولة")}
          </button>
          <button
            type="button"
            className="k-btn k-btn--secondary k-btn--md"
            onClick={() => window.location.reload()}
          >
            {t("إعادة تحميل الواجهة")}
          </button>
        </div>
      </div>
    );
  }
}
