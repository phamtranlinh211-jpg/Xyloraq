import { AlertTriangle, CircleHelp, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";

export type PageStateKind = "loading" | "error" | "unavailable" | "empty";

interface PageStateNoticeProps {
  kind: PageStateKind;
  title: string;
  description: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export default function PageStateNotice({ kind, title, description, onRetry, retryLabel = "Try again" }: PageStateNoticeProps) {
  const Icon = kind === "loading" ? LoaderCircle : kind === "error" ? AlertTriangle : kind === "empty" ? CircleHelp : ShieldCheck;
  return (
    <section className={`page-state-notice page-state-${kind}`} role={kind === "error" ? "alert" : "status"} aria-live={kind === "error" ? "assertive" : "polite"} aria-atomic="true">
      <span className="page-state-icon"><Icon size={19} className={kind === "loading" ? "spin" : ""} aria-hidden="true" /></span>
      <div className="page-state-copy"><strong>{title}</strong><p>{description}</p></div>
      {onRetry && <button type="button" className="secondary-button page-state-retry" onClick={onRetry}><RefreshCw size={13} aria-hidden="true" /> {retryLabel}</button>}
    </section>
  );
}
