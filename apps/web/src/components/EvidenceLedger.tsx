import type { ReactNode } from 'react';

export function EvidenceLedger({ children }: { readonly children: ReactNode }) {
  return <section className="evidence-ledger">{children}</section>;
}

export function EvidenceLane({
  eyebrow,
  title,
  status,
  description,
  facts,
  action,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly status: ReactNode;
  readonly description: string;
  readonly facts?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <article className="evidence-lane">
      <div className="evidence-lane__label">
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
      </div>
      <div className="evidence-lane__body">
        <div className="evidence-lane__status">{status}</div>
        <p>{description}</p>
        {facts === undefined ? null : <dl className="fact-row">{facts}</dl>}
        {action === undefined ? null : <div className="lane-action">{action}</div>}
      </div>
    </article>
  );
}

export function Fact({ label, value }: { readonly label: string; readonly value: ReactNode }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
