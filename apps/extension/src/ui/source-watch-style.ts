export const SOURCE_WATCH_STYLE = `
  :host { all: initial; display: block; color: #17212b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  button { font: inherit; }
  .np-shell { width: min(100%, 680px); margin: 10px 0 18px; }
  .np-toggle { display: inline-flex; min-height: 36px; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid #c4cbc5; border-radius: 8px; color: #28333d; background: #fff; cursor: pointer; font-size: 12px; line-height: 18px; }
  .np-toggle:hover { border-color: #727d75; }
  .np-toggle:active { background: #f0f2ee; }
  .np-toggle:focus-visible, .np-action:focus-visible { outline: 3px solid #315cca; outline-offset: 3px; }
  .np-mark { display: grid; width: 20px; height: 20px; place-items: center; border: 1px solid #17212b; border-radius: 6px; font-size: 8px; font-weight: 800; letter-spacing: .04em; }
  .np-panel { margin-top: 8px; overflow: hidden; border: 1px solid #cfd5cf; border-radius: 12px; background: #fff; box-shadow: 0 12px 32px rgba(23, 33, 43, .10); }
  .np-panel[hidden] { display: none; }
  .np-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 16px; border-bottom: 1px solid #e0e4df; }
  .np-kicker { margin: 0 0 3px; color: #68736b; font-size: 10px; font-weight: 750; letter-spacing: .06em; }
  h2 { margin: 0; font-size: 15px; line-height: 22px; }
  .np-state { padding: 3px 8px; border-radius: 999px; color: #56616b; background: #edf0ec; font-size: 11px; font-weight: 650; white-space: nowrap; }
  .np-state[data-tone="changed"] { color: #244eb1; background: #edf2ff; }
  .np-state[data-tone="warning"] { color: #765100; background: #fff6d9; }
  .np-state[data-tone="fresh"] { color: #285d4b; background: #eaf5ef; }
  .np-body { display: grid; gap: 14px; padding: 16px; }
  .np-copy { margin: 0; color: #56616b; font-size: 12px; line-height: 19px; }
  .np-source-list, .np-check-list { display: grid; gap: 0; margin: 0; padding: 0; border-top: 1px solid #e0e4df; list-style: none; }
  .np-source, .np-check { display: grid; gap: 3px; padding: 10px 0; border-bottom: 1px solid #e0e4df; }
  .np-source strong, .np-check strong { overflow: hidden; font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
  .np-meta { color: #68736b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; line-height: 16px; }
  .np-result { color: #285d4b; font-size: 11px; font-weight: 700; }
  .np-result[data-tone="changed"] { color: #244eb1; }
  .np-result[data-tone="warning"] { color: #765100; }
  .np-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .np-action { min-height: 44px; padding: 9px 13px; border: 1px solid #17212b; border-radius: 8px; color: #fff; background: #17212b; cursor: pointer; font-size: 12px; font-weight: 700; }
  .np-action:hover { background: #2d3944; }
  .np-action:active { transform: translateY(1px); }
  .np-action:disabled { border-color: #b7beb8; color: #727a74; background: #e8ebe7; cursor: wait; transform: none; }
  .np-error { margin: 0; color: #a0332e; font-size: 11px; line-height: 17px; }
  @media (max-width: 560px) { .np-heading { align-items: flex-start; flex-direction: column; } .np-action { width: 100%; } }
  @media (prefers-reduced-motion: reduce) { .np-action:active { transform: none; } }
`;
