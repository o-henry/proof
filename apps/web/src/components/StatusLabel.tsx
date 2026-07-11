export type StatusTone = 'fresh' | 'changed' | 'warning' | 'unknown' | 'error';

export function StatusLabel({
  label,
  tone,
}: {
  readonly label: string;
  readonly tone: StatusTone;
}) {
  return <span className={`status-label status-label--${tone}`}>{label}</span>;
}
