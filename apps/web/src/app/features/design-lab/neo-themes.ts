/** Neumorphic experiments applied to the live app DOM inside the design lab. */
function neomorphicTheme(name: string, tokens: string, details: string): string {
  const scope = `html[data-design="${name}"]`;
  return `
${scope}, ${scope}[data-theme] {
  color-scheme: light;
  --icon-filter: none;
  --field-bg: var(--surface);
  --caret-fill: var(--accent-soft);
  --caret-ink: var(--accent);
  --result-surface: var(--accent-soft);
  --result-label: var(--accent-text);
  --result-value: var(--accent);
  --language-check: var(--accent);
  --progress-started: #966916;
  --rarity-common: #455867;
  --rarity-uncommon: #237246;
  --rarity-rare: #2859a7;
  --rarity-epic: #754297;
  --rarity-legendary: #a4471b;
  --press-scale: .98;
  --rail-shadow: 6px 0 18px var(--neo-shade), inset -1px 0 0 var(--neo-light);
  --card-shadow: var(--neo-raised);
  --overlay-shadow: 18px 24px 64px var(--neo-shade), -5px -5px 22px var(--neo-light);
  ${tokens}
}
${scope} body { background: var(--page); color: var(--ink); }
${scope} .rail {
  background: var(--page);
  border-right: 1px solid var(--neo-edge);
  box-shadow: var(--rail-shadow);
}
${scope} .rail-actions { transform: none; }
${scope} .rail-button {
  border: 1px solid var(--neo-edge);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--neo-control-radius);
  box-shadow: var(--neo-small-raised);
  transition: box-shadow 160ms ease, background 160ms ease, color 160ms ease;
}
${scope} .rail-button.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  border-color: color-mix(in srgb, var(--accent) 25%, var(--neo-edge));
  box-shadow: var(--neo-inset);
}
${scope} .rail-button:not(.active):not(:disabled):hover {
  background: var(--button-hover);
  color: var(--accent);
  box-shadow: var(--neo-inset);
}
${scope} .language-badge {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--surface);
}
${scope} .home-content { width: min(900px, 100%); }
${scope} app-home-heading h1 {
  font-size: clamp(36px, 4.4vw, 64px);
  line-height: 1.16;
  letter-spacing: -.05em;
  font-weight: 550;
}
${scope} .home-content > p {
  max-width: 580px;
  margin-block: 18px 38px;
  font-size: clamp(14px, 1.2vw, 17px);
  line-height: 1.75;
}
${scope} .home-actions { gap: 28px; }
${scope} .home-action {
  min-height: 210px;
  padding: 32px;
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-panel-radius);
  background: var(--surface);
  box-shadow: var(--neo-raised);
  color: var(--ink);
  font-weight: 550;
  font-size: clamp(24px, 2.4vw, 33px);
  line-height: 1.25;
  transition: box-shadow 180ms ease, transform 180ms ease;
}
${scope} .home-action:hover {
  background: var(--surface);
  box-shadow: var(--neo-small-raised);
  transform: translateY(-3px);
}
${scope} .home-action:active { box-shadow: var(--neo-inset); transform: none; }
${scope} .home-action-arrow {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 46px;
  height: 46px;
  border-radius: var(--neo-control-radius);
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: var(--neo-small-raised);
  font-size: 26px;
  font-weight: 400;
}
${scope} .home-pattern { width: 250px; height: 200px; color: var(--accent); }
${scope} .privacy-link { margin-top: 32px; color: var(--muted); }
${scope} .interface-languages summary { font-size: 12px; }
${scope} .interface-languages nav {
  border-radius: 18px;
  border-color: var(--neo-edge);
  background: var(--surface);
  box-shadow: var(--overlay-shadow);
}
${scope} :is(app-typing-page, app-timed-test-page) .workspace {
  max-width: 1300px;
  margin-inline: auto;
  row-gap: 22px;
}
${scope} :is(app-typing-page, app-timed-test-page) .toolbar {
  padding: 10px 12px;
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  border: 1px solid var(--neo-edge);
  box-shadow: var(--neo-small-raised);
  gap: 12px;
}
${scope} .text-actions { gap: 8px; }
${scope} :is(.text-button, app-caret-toggle button, .option-button) {
  min-height: 34px;
  padding: 7px 10px;
  border-radius: var(--neo-control-radius);
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--neo-edge);
  box-shadow: var(--neo-small-raised);
}
${scope} .text-button:hover,
${scope} .option-button:hover { color: var(--accent); }
${scope} .option-button[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 32%, var(--neo-edge));
  box-shadow: var(--neo-inset);
}
${scope} :is(app-typing-text, app-timed-typing-text) .card {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-panel-radius);
  background: var(--surface);
  box-shadow: var(--neo-raised);
}
${scope} :is(app-typing-text, app-timed-typing-text) .card:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 5px;
}
${scope} .metrics {
  gap: 18px;
  padding-top: 8px;
  color: var(--ink);
}
${scope} .time { color: var(--accent); font-size: var(--font-size-24); font-weight: 600; }
${scope} .time.ending { color: var(--error); }
${scope} .speed > [data-testid='speed'] { font-weight: 600; }
${scope} .session-actions { gap: 12px; margin-left: 0; }
${scope} .session-button {
  width: 38px;
  height: 38px;
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-small-raised);
}
${scope} .session-button:not(:disabled):active { box-shadow: var(--neo-inset); }
${scope} .count, ${scope} .footnote { color: var(--muted); }
${scope} app-progress-bar {
  height: 8px;
  background: var(--switch-track);
  box-shadow: var(--neo-inset);
}
${scope} app-progress-bar span { background: var(--accent); }
${scope} .pause-status:not(.layout-warning) {
  background: var(--surface);
  border-color: var(--border);
  border-radius: 10px;
  box-shadow: var(--neo-small-raised);
}
${scope} app-keyboard {
  --keyboard-chassis-fill: var(--surface);
  --keyboard-chassis-stroke: var(--border);
  --keyboard-key-stroke: var(--border);
  --keyboard-ink: var(--ink);
  --keyboard-guidance-fill: #efd98c;
  --keyboard-guidance-stroke: #866c24;
  --finger-pinky-left-fill: #eddadd;
  --finger-pinky-left-stroke: #bda0a5;
  --finger-ring-left-fill: #f0dec8;
  --finger-ring-left-stroke: #b8a186;
  --finger-middle-left-fill: #e8e4c7;
  --finger-middle-left-stroke: #aaa783;
  --finger-index-left-fill: #d0e3d4;
  --finger-index-left-stroke: #93af9b;
  --finger-index-right-fill: #d0e0e4;
  --finger-index-right-stroke: #91aeb5;
  --finger-middle-right-fill: #dadcec;
  --finger-middle-right-stroke: #9c9fb9;
  --finger-ring-right-fill: #e4d8ea;
  --finger-ring-right-stroke: #b39bbb;
  --finger-pinky-right-fill: #ecd8e3;
  --finger-pinky-right-stroke: #bf9aad;
  --finger-thumb-fill: #e5e0d5;
  --finger-thumb-stroke: #aaa393;
}
${scope} app-keyboard .chassis {
  fill: var(--surface);
  stroke: var(--border);
  filter: drop-shadow(0 -2px 2px var(--neo-light));
}
${scope} app-keyboard .keycap {
  fill: var(--key-fill, var(--surface));
  stroke: var(--key-stroke, var(--border));
  filter: drop-shadow(-1px -1px 1px var(--neo-light)) drop-shadow(1px 2px 1px var(--neo-key-shade));
}
${scope} app-keyboard .guided .keycap {
  filter: drop-shadow(0 0 3px color-mix(in srgb, var(--accent) 35%, transparent));
}
${scope} app-keyboard .pressed .keycap { filter: none; }
${scope} app-pull-tab {
  --pull-tab-hover: var(--button-hover);
  --pull-tab-active: var(--button-pressed);
  --pull-tab-border: var(--border);
  --pull-tab-bg: var(--surface);
  --pull-tab-ink: var(--muted);
}
${scope} :is(dialog, app-popover .panel, app-select .options) {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-panel-radius);
  background: var(--page);
  color: var(--ink);
  box-shadow: var(--overlay-shadow);
}
${scope} dialog::backdrop { background: var(--backdrop); backdrop-filter: blur(4px); }
${scope} :is(.group-card, .unit-setting, .font-preview, .assessment-report, .empty-state, .test-result) {
  border-color: var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-inset);
}
${scope} app-select .trigger {
  min-height: 42px;
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-inset);
}
${scope} app-select .option { border-radius: 10px; }
${scope} app-select .option.active { background: var(--accent-soft); }
${scope} .draft {
  border-color: var(--border);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-inset);
}
${scope} :is(.close, .reset, .secondary, .cancel, .evaluate, .paste) {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--neo-small-raised);
}
${scope} :is(.primary, .apply, .done, .new-test) {
  --button-hover-bg: var(--accent-hover);
  --button-active-bg: var(--accent-pressed);
  border: 1px solid color-mix(in srgb, var(--accent) 75%, black);
  border-radius: var(--neo-control-radius);
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 3px 4px 9px var(--neo-shade), inset 0 1px 0 rgb(255 255 255 / 24%);
}
${scope} :is(.primary, .apply, .done, .new-test):disabled {
  background: var(--disabled-bg);
  color: var(--disabled-ink);
  box-shadow: none;
  border-color: var(--border);
}
${scope} :is(.platform-card, .color-options label, .caret-options label) {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-small-raised);
}
${scope} :is(.platform-card.selected, .color-options label.selected, .caret-options label.selected) {
  background: var(--accent-soft);
  border-color: var(--accent);
  box-shadow: var(--neo-inset);
}
${scope} :is(app-settings-panel, app-keyboard-options) input[type='checkbox'] {
  background: var(--switch-track);
  border-color: var(--switch-border);
  box-shadow: var(--neo-inset);
}
${scope} :is(app-settings-panel, app-keyboard-options) input[type='checkbox']::before {
  background: var(--switch-thumb);
  box-shadow: 1px 2px 3px var(--neo-shade);
}
${scope} :is(app-settings-panel, app-keyboard-options) input[type='checkbox']:checked {
  background: var(--accent);
  border-color: var(--accent);
}
${scope} :is(app-settings-panel, app-keyboard-options) input[type='checkbox']:checked::before {
  background: var(--on-accent);
}
${scope} app-range-slider input::-webkit-slider-thumb {
  width: 18px;
  height: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--neo-small-raised);
}
${scope} app-range-slider input::-moz-range-thumb {
  width: 18px;
  height: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--neo-small-raised);
}
${scope} app-history-page main { max-width: 1120px; }
${scope} app-history-page .empty-state {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-panel-radius);
  padding-block: 56px;
}
${scope} app-history-page .attempt-list li { border: 0; margin-bottom: 14px; }
${scope} app-history-page .attempt-row {
  border: 1px solid var(--neo-edge);
  border-radius: var(--neo-control-radius);
  background: var(--surface);
  box-shadow: var(--neo-small-raised);
}
${scope} app-history-page .attempt-row:hover { box-shadow: var(--neo-inset); }
${scope} app-history-page .sync-notice { box-shadow: var(--neo-small-raised); }
${scope} .result-hero { border-radius: var(--neo-control-radius); box-shadow: var(--neo-inset); }
${scope} .result-award { border-radius: 12px; box-shadow: var(--neo-small-raised); }
${scope} :is(button, a, input, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
}
${details}
@media (max-width: 960px) {
  ${scope} .metrics { padding-top: 0; gap: 12px; }
  ${scope} :is(app-typing-page, app-timed-test-page) .workspace { row-gap: 18px; }
}
@media (max-width: 850px) {
  ${scope} .rail-button { border-radius: 10px; }
  ${scope} .home-actions { gap: 20px; }
  ${scope} .home-action { padding: 24px; }
}
@media (max-width: 560px) {
  ${scope} .home-page { padding-block: 115px 56px; }
  ${scope} app-home-heading h1 { font-size: clamp(30px, 7.5vw, 42px); }
  ${scope} .home-content > p { margin-block: 16px 28px; font-size: 14px; }
  ${scope} .home-action { min-height: 145px; padding: 24px; }
  ${scope} .home-action-arrow { width: 38px; height: 38px; }
  ${scope} .home-pattern { width: 180px; height: 150px; }
  ${scope} :is(app-typing-page, app-timed-test-page) .toolbar { padding: 8px; }
  ${scope} .text-actions { gap: 6px; }
  ${scope} .text-button { padding: 7px 8px; }
  ${scope} .session-actions { gap: 6px; }
  ${scope} .session-button { width: 34px; height: 34px; }
  ${scope} :is(app-typing-text, app-timed-typing-text) .card { border-radius: 18px; }
  ${scope} dialog { border-radius: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  ${scope} .home-action:hover, ${scope} .home-action:active { transform: none; }
  ${scope} :is(.home-action, .rail-button, .keycap) { transition: none; }
}
`;
}

const mintScope = 'html[data-design="neo-mint"]';
const iceScope = 'html[data-design="neo-ice"]';

export const NEO_THEMES: Record<string, string> = {
  'neo-mint': neomorphicTheme(
    'neo-mint',
    `
    --page: #edeae2;
    --surface: #edeae2;
    --rail: #edeae2;
    --ink: #273c34;
    --muted: #5c6a60;
    --accent: #2a715b;
    --on-accent: #ffffff;
    --accent-hover: #23634f;
    --accent-pressed: #1e5443;
    --accent-text: #235b47;
    --accent-soft: #c1dfca;
    --success: #2a715b;
    --error: #b03a4d;
    --error-strong: #982d3e;
    --border: #c6ccbf;
    --placeholder: #687368;
    --button-hover: #e2e8dd;
    --button-pressed: #d6dfd2;
    --disabled-bg: #dadfd4;
    --disabled-ink: #697366;
    --switch-track: #d8ddd1;
    --switch-border: #899985;
    --switch-thumb: #f6f3ec;
    --focus-ring: #4a8c70;
    --progress-track: #c6cfbf;
    --backdrop: rgb(38 55 42 / 25%);
    --neo-shade: #c8c9bf;
    --neo-key-shade: #bfc5b9;
    --neo-light: #fffdf6;
    --neo-edge: rgb(255 253 246 / 68%);
    --neo-control-radius: 16px;
    --neo-panel-radius: 30px;
    --neo-raised: 12px 12px 25px #c8c9bf, -10px -10px 24px #fffdf6, inset 0 1px 0 #fffdf6;
    --neo-small-raised: 4px 4px 9px #c8c9bf, -4px -4px 9px #fffdf6;
    --neo-inset: inset 4px 4px 9px #c8c9bf, inset -4px -4px 9px #fffdf6;
    `,
    `
${mintScope} body {
  background-image: radial-gradient(ellipse at 76% 16%, #dbe9d9 0, transparent 54%);
}
${mintScope} .home-action:first-child {
  background: linear-gradient(135deg, #c7e3d1, #b9d8c4);
  border-color: #e4f4e7;
  color: #244b38;
  box-shadow: 10px 10px 24px #c2c9ba, -8px -8px 21px #fffdf6, inset 1px 1px 1px #eff9ed;
}
${mintScope} .home-action:first-child .home-action-arrow {
  background: #c1dfca;
  box-shadow: 4px 4px 9px #a5c0ad, -4px -4px 9px #dff4e3;
}
${mintScope} .home-action::after {
  content: '';
  position: absolute;
  z-index: 0;
  width: 144px;
  height: 144px;
  right: -38px;
  top: -65px;
  border: 1px solid rgb(255 255 255 / 55%);
  border-radius: 50%;
  box-shadow: inset 7px 7px 16px rgb(72 113 78 / 9%), inset -7px -7px 15px rgb(255 255 255 / 30%);
  pointer-events: none;
}
${mintScope} .home-action-label { max-width: 80%; }
${mintScope} :is(app-typing-text, app-timed-typing-text) .card {
  background: linear-gradient(145deg, #f2efe7, #ece9e1);
}
${mintScope} .test-heading { color: #294b3a; }
${mintScope} .duration-badge { background: #dce4d5; border-radius: 12px; border-color: #c3cebc; }
${mintScope} app-history-page h1 { color: #294b3a; }
${mintScope} .result-hero { box-shadow: inset 3px 3px 10px rgb(74 96 68 / 13%), inset -3px -3px 10px rgb(255 255 255 / 62%); }
`,
  ),
  'neo-ice': neomorphicTheme(
    'neo-ice',
    `
    --page: #e8edf3;
    --surface: #e8edf3;
    --rail: #e8edf3;
    --ink: #293c50;
    --muted: #586a7d;
    --accent: #3b64a0;
    --on-accent: #ffffff;
    --accent-hover: #30558b;
    --accent-pressed: #284875;
    --accent-text: #355b93;
    --accent-soft: #d1deef;
    --success: #307461;
    --error: #ab4154;
    --error-strong: #983348;
    --border: #bcc9d8;
    --placeholder: #657789;
    --button-hover: #dfe7f2;
    --button-pressed: #d4dfed;
    --disabled-bg: #d8e0e9;
    --disabled-ink: #687a8c;
    --switch-track: #d1dce9;
    --switch-border: #8b9db2;
    --switch-thumb: #f5f7fa;
    --focus-ring: #5278ac;
    --progress-track: #c3cede;
    --backdrop: rgb(34 53 77 / 28%);
    --neo-shade: #c5cfdc;
    --neo-key-shade: #bac8d9;
    --neo-light: #ffffff;
    --neo-edge: rgb(255 255 255 / 75%);
    --neo-control-radius: 11px;
    --neo-panel-radius: 20px;
    --neo-raised: 9px 10px 22px #c5cfdc, -8px -8px 20px #ffffff, inset 0 1px 0 #ffffff;
    --neo-small-raised: 3px 4px 8px #c5cfdc, -3px -3px 8px #ffffff;
    --neo-inset: inset 3px 4px 8px #c5cfdc, inset -3px -3px 8px #ffffff;
    `,
    `
${iceScope} body {
  background-image: radial-gradient(ellipse at 90% 0%, #f1f4f8 0, transparent 52%);
  font-family: 'Avenir Next', 'Segoe UI', sans-serif;
}
${iceScope} .rail-button.active::before {
  content: '';
  position: absolute;
  left: -9px;
  top: 13px;
  bottom: 13px;
  width: 3px;
  border-radius: 3px;
  background: var(--accent);
  pointer-events: none;
}
${iceScope} app-home-heading h1 { font-weight: 650; letter-spacing: -.06em; }
${iceScope} .home-action {
  flex-direction: column;
  align-items: flex-start;
  min-height: 232px;
  gap: 24px;
  background: linear-gradient(145deg, #f0f3f7, #e4e9f0);
}
${iceScope} .home-action:first-child { border-top: 3px solid #6990c5; }
${iceScope} .home-action:last-child { border-top: 3px solid #899bb4; }
${iceScope} .home-action-arrow { align-self: flex-end; border-radius: 50%; }
${iceScope} .home-pattern { left: -20px; right: auto; bottom: -25px; color: #55779f; }
${iceScope} .home-action-label { max-width: 100%; }
${iceScope} :is(app-typing-text, app-timed-typing-text) .card {
  background: linear-gradient(145deg, #edf1f6, #e6ebf2);
  border-top: 2px solid #ffffff;
}
${iceScope} :is(app-typing-page, app-timed-test-page) .toolbar {
  background: var(--surface);
  box-shadow: var(--neo-inset);
}
${iceScope} .time { letter-spacing: -.045em; }
${iceScope} .duration-badge { background: #dce5f0; border-color: #b9cadd; }
${iceScope} app-history-page .list-heading { border-color: #b8c8da; }
${iceScope} app-history-page .attempt-row { border-left: 3px solid color-mix(in srgb, var(--row-accent) 60%, var(--surface)); }
${iceScope} app-history-page h1 { font-weight: 600; }
${iceScope} .result-hero { box-shadow: inset 3px 3px 10px rgb(48 69 105 / 12%), inset -3px -3px 10px rgb(255 255 255 / 75%); }
@media (max-width: 850px) {
  ${iceScope} .rail-button.active::before { left: -3px; top: 12px; bottom: 12px; }
}
@media (max-width: 560px) {
  ${iceScope} .home-action { flex-direction: row; align-items: center; min-height: 145px; }
  ${iceScope} .home-action-arrow { align-self: center; }
}
`,
  ),
};
