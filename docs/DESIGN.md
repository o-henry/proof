# UI design contract

## Product posture

The interface is an evidence ledger, not a security alarm and not a generic card dashboard. It should feel calm, legible, and exact. Time, scope, sample count, provenance, and expiry outrank decoration.

## Information hierarchy

1. Current observation status in cautious natural language.
2. Observed time and valid-until time.
3. Independent sample count, scope, and agreement.
4. User action: recheck, inspect diff, run probe, or report.
5. Raw payload, hashes, and extraction warnings in collapsed details.

Source, network, and witness are consistent lanes within one `EvidenceCard`; they are not three unrelated feature cards. Missing data uses a quiet, explicit state and never invented telemetry.

## Layout

- Desktop web: 232px navigation rail, minmax content column up to 1120px, 32px outer gutter.
- Extension popup: fixed 384px design width with one content axis; no horizontal scrolling.
- Mobile: single column, 16px outer gutter, persistent actions stay in normal document flow.
- Evidence lane: label/time column plus fluid observation column on wide screens; stacked below 720px.
- Lists, not maps, are the primary witness representation.

## Typography

- UI and Korean body: system sans (`Inter` is not remotely loaded).
- Evidence numbers, hashes, and timestamps: system monospace.
- Display: 30/36 desktop, 26/32 mobile; section: 18/26; body: 15/23; label: 12/16.
- English all-caps is reserved for short lane labels and never for explanatory copy.

## Spacing and borders

- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64.
- One outer evidence boundary; lanes use subtle dividers instead of nested cards.
- Radius scale: 8 controls, 12 panels, 16 primary evidence surface.
- Shadow is reserved for the extension overlay and focus elevation; app panels remain flat.

## State treatment

Every interactive control implements default, hover, focus-visible, active, disabled, loading, success, and error states where applicable. Color is never the only state carrier; icon, noun, time, and explanatory text remain present. Focus rings use a 3px high-contrast outline with offset.

Status color is restrained:

- fresh: cool green accent with text label;
- changed: cobalt accent, not danger red;
- warning/conflicting: amber plus explicit wording;
- unknown/expired: neutral slate;
- error: red only for failed actions or invalid input.

## Responsive behavior

- Below 900px the nav becomes a compact top rail.
- Below 720px evidence lanes stack and scope columns become a vertical comparison.
- Touch targets are at least 44px; text remains usable at 200% zoom.
- Reduced-motion mode removes animated transitions. No interaction depends on hover.

## Accessibility contract

- WCAG 2.2 AA contrast target.
- Semantic headings, lists, buttons, forms, `aria-live="polite"` only for completed actions.
- Relative and absolute timestamps are both available.
- Diff additions and removals include literal labels.
- Location denial preserves browsing and search; it only disables report submission with a reason.

## Visual rejects

No decorative blobs, gradients, bokeh, remote stock imagery, nested card grids, fake charts, “verified truth” seals, or unexplained status dots.
