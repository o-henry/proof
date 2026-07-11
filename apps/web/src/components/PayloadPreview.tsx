export function PayloadPreview({
  title,
  note,
  payload,
}: {
  readonly title: string;
  readonly note: string;
  readonly payload: string;
}) {
  return (
    <details className="payload-preview" open>
      <summary>{title}</summary>
      <p>{note}</p>
      <pre tabIndex={0}>{payload}</pre>
    </details>
  );
}
