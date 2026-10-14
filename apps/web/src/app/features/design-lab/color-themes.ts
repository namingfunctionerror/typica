/** Experimental styles are injected only into the design lab's app iframe. */
type Palette = {
  page: string;
  surface: string;
  rail: string;
  ink: string;
  muted: string;
  primary: string;
  primaryHover: string;
  primaryPressed: string;
  soft: string;
  border: string;
  success: string;
  error: string;
  cardOne: string;
  cardTwo: string;
};

const RETRO: Palette = {
  page: '#f8eddd',
  surface: '#eee5d6',
  rail: '#accab2',
  ink: '#392f26',
  muted: '#78614d',
  primary: '#923116',
  primaryHover: '#7d2810',
  primaryPressed: '#6b210d',
  soft: '#f3d3b2',
  border: '#b6a38c',
  success: '#35604b',
  error: '#a02b16',
  cardOne: '#accab2',
  cardTwo: '#e9a752',
};

const FIG: Palette = {
  page: '#fbf1eb',
  surface: '#f3d8ce',
  rail: '#d1c791',
  ink: '#421b15',
  muted: '#76544a',
  primary: '#5e1104',
  primaryHover: '#771a0a',
  primaryPressed: '#490c02',
  soft: '#e7d2ba',
  border: '#c4a899',
  success: '#535820',
  error: '#a22424',
  cardOne: '#f3d8ce',
  cardTwo: '#d1c791',
};

function colors(name: string, palette: Palette): string {
  const scope = `html[data-design="${name}"]`;
  return `
${scope}:root {
  color-scheme: light;
  --page: ${palette.page};
  --surface: ${palette.surface};
  --rail: ${palette.rail};
  --ink: ${palette.ink};
  --muted: ${palette.muted};
  --accent: ${palette.primary};
  --on-accent: #fff8ef;
  --accent-hover: ${palette.primaryHover};
  --accent-pressed: ${palette.primaryPressed};
  --accent-soft: ${palette.soft};
  --accent-text: ${palette.primary};
  --border: ${palette.border};
  --button-hover: color-mix(in srgb, ${palette.surface} 70%, ${palette.rail});
  --button-pressed: color-mix(in srgb, ${palette.surface} 65%, ${palette.border});
  --success: ${palette.success};
  --error: ${palette.error};
  --error-strong: ${palette.error};
  --placeholder: ${palette.muted};
  --disabled-bg: color-mix(in srgb, ${palette.surface} 75%, ${palette.border});
  --disabled-ink: ${palette.muted};
  --switch-track: ${palette.border};
  --switch-border: ${palette.muted};
  --switch-thumb: #fff8ef;
  --focus-ring: ${palette.primary};
  --progress-track: ${palette.border};
  --progress-started: ${palette.primary};
  --caret-ink: ${palette.primary};
  --caret-fill: ${palette.soft};
  --field-bg: ${palette.page};
  --result-surface: ${palette.soft};
  --result-label: ${palette.primary};
  --result-value: ${palette.primary};
  --language-check: ${palette.primary};
  --icon-filter: none;
  --backdrop: rgb(57 32 25 / 30%);
  --rarity-common: ${palette.muted};
  --rarity-uncommon: ${palette.success};
  --rarity-rare: #2d607f;
  --rarity-epic: #794075;
  --rarity-legendary: ${palette.primary};
  --card-shadow: 0 4px 5px rgb(0 0 0 / 8%);
  --rail-shadow: initial;
  --overlay-shadow: initial;
  background: var(--page);
  color: var(--ink);
}
${scope} .home-action.practice-action {
  background-color: ${palette.cardOne};
  color: ${palette.ink};
  --home-card: ${palette.cardOne};
}
${scope} .home-action.test-action {
  background-color: ${palette.cardTwo};
  color: ${palette.ink};
  --home-card: ${palette.cardTwo};
}
${scope} .home-action:hover {
  background-color: color-mix(in srgb, var(--home-card) 88%, white);
}
${scope} .home-pattern,
${scope} .home-action-arrow {
  color: ${palette.primary};
}
${scope}:root app-pull-tab {
  --pull-tab-bg: ${palette.surface};
  --pull-tab-border: ${palette.border};
  --pull-tab-ink: ${palette.ink};
  --pull-tab-hover: ${palette.soft};
  --pull-tab-active: ${palette.border};
}
${scope}:root app-keyboard {
  --keyboard-chassis-fill: ${palette.surface};
  --keyboard-chassis-stroke: ${palette.border};
  --keyboard-key-stroke: ${palette.muted};
  --keyboard-ink: ${palette.ink};
  --keyboard-guidance-fill: ${palette.cardTwo};
  --keyboard-guidance-stroke: ${palette.primary};
  --finger-pinky-left-fill: #f3d8ce;
  --finger-pinky-left-stroke: #aa6a60;
  --finger-ring-left-fill: #ead4aa;
  --finger-ring-left-stroke: #9e763b;
  --finger-middle-left-fill: #d1c791;
  --finger-middle-left-stroke: #7f8330;
  --finger-index-left-fill: #accab2;
  --finger-index-left-stroke: #527a5e;
  --finger-index-right-fill: #b7cecc;
  --finger-index-right-stroke: #527779;
  --finger-middle-right-fill: #c6c7dd;
  --finger-middle-right-stroke: #74749a;
  --finger-ring-right-fill: #d8c5d8;
  --finger-ring-right-stroke: #97749a;
  --finger-pinky-right-fill: #e7c4cc;
  --finger-pinky-right-stroke: #a56e7b;
  --finger-thumb-fill: #e7dbcc;
  --finger-thumb-stroke: #99836a;
}
`;
}

function tactile(name: string, shadow: string, highlight: string): string {
  const scope = `html[data-design="${name}"]`;
  return `
${scope}:root {
  --lab-shadow: ${shadow};
  --lab-highlight: ${highlight};
  --lab-raised: 10px 10px 24px var(--lab-shadow), -8px -8px 20px var(--lab-highlight);
  --lab-control: 4px 4px 9px var(--lab-shadow), -3px -3px 8px var(--lab-highlight);
  --lab-inset: inset 4px 4px 9px var(--lab-shadow), inset -4px -4px 9px var(--lab-highlight);
  --card-shadow: var(--lab-raised);
  --rail-shadow: 5px 0 18px var(--lab-shadow), inset -1px 0 0 var(--lab-highlight);
  --overlay-shadow: 18px 18px 55px var(--lab-shadow), -12px -12px 35px var(--lab-highlight);
}
${scope} body {
  background: radial-gradient(ellipse at 95% 5%, color-mix(in srgb, var(--accent-soft) 75%, transparent), transparent 45%), var(--page);
}
${scope} .rail {
  background: var(--rail);
  border-right: 1px solid color-mix(in srgb, white 55%, transparent);
}
${scope} .rail-button {
  border-radius: 15px;
  background: var(--rail);
  box-shadow: var(--lab-control);
  border: 1px solid color-mix(in srgb, white 30%, transparent);
  transition: background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}
${scope} .rail-button.active {
  --account-icon-base: var(--accent);
  --button-hover-bg: var(--accent-hover);
  --button-active-bg: var(--accent-pressed);
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
  box-shadow: inset 2px 2px 5px rgb(0 0 0 / 20%), inset -1px -1px 3px rgb(255 255 255 / 17%);
}
${scope} .rail-button:not(.active):hover {
  background: var(--button-hover);
}
${scope} .brand {
  color: var(--accent);
}
${scope} .release-channel {
  background: var(--surface);
  border-color: transparent;
  box-shadow: var(--lab-inset);
}
${scope} .home-content {
  width: min(920px, 100%);
}
${scope} app-home-heading h1 {
  font-size: clamp(34px, 4.5vw, 60px);
  line-height: 1.12;
  font-weight: 600;
  letter-spacing: -0.05em;
}
${scope} .home-content > p {
  max-width: 610px;
  margin-top: 20px;
  margin-bottom: 46px;
  font-size: clamp(15px, 1.3vw, 18px);
}
${scope} .home-actions {
  gap: 28px;
}
${scope} .home-action {
  min-height: 230px;
  padding: 34px;
  border-radius: 34px;
  border-color: color-mix(in srgb, white 55%, transparent);
  box-shadow: 12px 12px 28px var(--lab-shadow), -9px -9px 22px var(--lab-highlight), inset 1px 1px 2px rgb(255 255 255 / 70%);
  align-items: flex-start;
  font-weight: 600;
  font-size: clamp(26px, 2.8vw, 39px);
  letter-spacing: -0.035em;
}
${scope} .home-action:hover {
  transform: translateY(-4px);
  box-shadow: 15px 18px 30px var(--lab-shadow), -9px -9px 22px var(--lab-highlight), inset 1px 1px 2px rgb(255 255 255 / 80%);
}
${scope} .home-action-arrow {
  display: grid;
  place-items: center;
  flex: 0 0 42px;
  width: 42px;
  height: 42px;
  border: 1px solid rgb(255 255 255 / 55%);
  border-radius: 50%;
  background: color-mix(in srgb, var(--home-card) 72%, white);
  box-shadow: 4px 4px 8px rgb(57 32 25 / 15%), -3px -3px 8px rgb(255 255 255 / 42%);
  font-size: 25px;
}
${scope} .home-pattern {
  width: 285px;
  height: 190px;
  mask-image: linear-gradient(145deg, transparent 3%, black 95%);
}
${scope} .seigaiha::before {
  opacity: 0.25;
}
${scope} .ichimatsu::before {
  opacity: 0.18;
}
${scope} .interface-languages summary {
  background: var(--page);
  border: 1px solid color-mix(in srgb, white 65%, transparent);
  border-radius: 20px;
  padding: 9px 12px;
  box-shadow: var(--lab-control);
  color: var(--ink);
}
${scope} .interface-languages nav,
${scope} app-popover .panel,
${scope} app-select .options {
  border-radius: 18px;
  border-color: color-mix(in srgb, white 65%, var(--border));
  background: var(--page);
  box-shadow: var(--overlay-shadow);
}
${scope} app-typing-text .card,
${scope} app-timed-typing-text .card {
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, white 50%, transparent);
  background: var(--surface);
  box-shadow: var(--lab-inset), 1px 1px 0 var(--lab-highlight);
}
${scope} .workspace .metrics {
  color: var(--ink);
}
${scope} .workspace .time {
  color: var(--accent);
  font-weight: 650;
}
${scope} .workspace .time.ending {
  color: var(--error);
}
${scope} .text-button,
${scope} .session-button,
${scope} .option-button,
${scope} .duration-badge,
${scope} app-caret-toggle button {
  color: var(--ink);
  background: var(--page);
  border: 1px solid color-mix(in srgb, white 50%, transparent);
  border-radius: 10px;
  box-shadow: var(--lab-control);
}
${scope} .text-button {
  padding: 6px 9px;
}
${scope} .option-button[aria-pressed="true"] {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
  --button-hover-bg: var(--accent-hover);
  --button-active-bg: var(--accent-pressed);
  box-shadow: inset 2px 2px 5px rgb(0 0 0 / 20%);
}
${scope} dialog {
  background: var(--page);
  border: 1px solid color-mix(in srgb, white 65%, var(--border));
  border-radius: 28px;
  box-shadow: var(--overlay-shadow);
}
${scope} dialog::backdrop {
  background: var(--backdrop);
  backdrop-filter: blur(5px);
}
${scope} .group-card {
  background: var(--surface);
  border-color: color-mix(in srgb, white 65%, var(--border));
  border-radius: 18px;
  box-shadow: var(--lab-control);
}
${scope} .font-preview,
${scope} .unit-setting,
${scope} .assessment-report,
${scope} .draft,
${scope} app-select .trigger {
  background: var(--page);
  border-color: color-mix(in srgb, var(--border) 60%, var(--page));
  border-radius: 12px;
  box-shadow: var(--lab-inset);
}
${scope} .caret-options label,
${scope} .platform-card,
${scope} .color-options label {
  background: var(--page);
  border-radius: 14px;
  box-shadow: var(--lab-control);
}
${scope} .caret-options label.selected,
${scope} .platform-card.selected,
${scope} .color-options label.selected {
  background: var(--accent-soft);
  border-color: var(--accent);
  box-shadow: var(--lab-inset), 0 0 0 1px var(--accent);
}
${scope} .close,
${scope} .reset,
${scope} .secondary,
${scope} .evaluate,
${scope} .paste,
${scope} .detail-actions button,
${scope} .cancel {
  background: var(--page);
  color: var(--ink);
  border: 1px solid color-mix(in srgb, white 50%, var(--border));
  border-radius: 11px;
  box-shadow: var(--lab-control);
}
${scope} .primary,
${scope} .apply,
${scope} .done,
${scope} .new-test,
${scope} .detail-actions .primary {
  background: linear-gradient(145deg, var(--accent-hover), var(--accent));
  color: var(--on-accent);
  border: 1px solid var(--accent);
  border-radius: 12px;
  box-shadow: 4px 4px 9px var(--lab-shadow), inset 1px 1px 1px rgb(255 255 255 / 25%);
  --button-hover-bg: var(--accent-hover);
  --button-active-bg: var(--accent-pressed);
}
${scope} :is(.primary, .apply, .done, .new-test):not(:disabled):hover {
  background: var(--accent-hover);
}
${scope} :is(.primary, .apply, .done, .new-test):not(:disabled):active {
  background: var(--accent-pressed);
  box-shadow: inset 2px 2px 5px rgb(0 0 0 / 20%);
}
${scope} button:disabled {
  box-shadow: none;
  background: var(--disabled-bg);
  color: var(--disabled-ink);
}
${scope} app-settings-panel input[type="checkbox"] {
  box-shadow: inset 2px 2px 4px rgb(0 0 0 / 13%);
}
${scope} app-settings-panel input[type="checkbox"]::before {
  box-shadow: 2px 2px 4px rgb(0 0 0 / 15%);
}
${scope} app-range-slider input::-webkit-slider-thumb {
  width: 18px;
  height: 18px;
  background: var(--page);
  border: 1px solid var(--border);
  box-shadow: var(--lab-control);
}
${scope} app-range-slider input::-moz-range-thumb {
  width: 18px;
  height: 18px;
  background: var(--page);
  border: 1px solid var(--border);
  box-shadow: var(--lab-control);
}
${scope} .empty-state,
${scope} .sync-notice,
${scope} .error-notice,
${scope} .test-result,
${scope} .connection-state {
  background: var(--surface);
  border: 1px solid color-mix(in srgb, white 60%, var(--border));
  border-radius: 24px;
  box-shadow: var(--lab-raised);
}
${scope} app-history-page .attempt-list li {
  border-bottom: 0;
  margin: 12px 0;
}
${scope} .attempt-row {
  border: 1px solid color-mix(in srgb, white 50%, var(--border));
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--lab-control);
}
${scope} .attempt-row.timed-attempt {
  background: var(--accent-soft);
}
${scope} .result-hero {
  border-radius: 24px;
  box-shadow: var(--lab-inset);
}
${scope} .result-award {
  border-radius: 12px;
  box-shadow: var(--lab-control);
}
${scope} .goal-track {
  height: 8px;
  box-shadow: var(--lab-inset);
}
${scope} .keyboard-sheet .main-body,
${scope} .keyboard-sheet .numpad-clip {
  border-radius: 20px;
  filter: drop-shadow(5px 6px 8px var(--lab-shadow));
}
${scope} app-keyboard .chassis {
  stroke: color-mix(in srgb, white 65%, var(--border));
}
${scope} app-keyboard .key:not(.pressed):not(.guided):not(.error) .keycap {
  fill: var(--key-fill, var(--page));
  stroke: var(--key-stroke, color-mix(in srgb, var(--border) 70%, white));
  filter: drop-shadow(1.5px 2px 1px rgb(50 30 20 / 16%));
}
${scope} .pull-tab {
  box-shadow: 3px -3px 8px var(--lab-shadow), inset 1px 1px 1px var(--lab-highlight);
}
@media (max-width: 850px) {
  ${scope} .home-action {
    min-height: 190px;
    padding: 26px;
  }
  ${scope} .home-actions {
    gap: 22px;
  }
  ${scope} .rail-button {
    border-radius: 12px;
    box-shadow: 2px 3px 6px var(--lab-shadow), -2px -2px 5px var(--lab-highlight);
  }
}
@media (max-width: 560px) {
  ${scope} .home-page {
    padding-top: 110px;
    padding-bottom: 56px;
  }
  ${scope} .home-content > p {
    margin-bottom: 30px;
  }
  ${scope} .home-action {
    min-height: 158px;
    padding: 24px;
    border-radius: 26px;
  }
  ${scope} .home-action-arrow {
    width: 36px;
    height: 36px;
    flex-basis: 36px;
    font-size: 22px;
  }
  ${scope} .home-pattern {
    width: 210px;
    height: 125px;
  }
  ${scope} .interface-languages summary {
    padding: 6px 8px;
  }
  ${scope} dialog {
    border-radius: 22px;
  }
  ${scope} .text-actions {
    gap: 8px;
  }
  ${scope} .text-button {
    padding: 5px 7px;
  }
}
@media (prefers-reduced-motion: reduce) {
  ${scope} .home-action:hover {
    transform: none;
  }
  ${scope} .rail-button {
    transition: none;
  }
}
`;
}

const neoRetroColors: Palette = {
  ...RETRO,
  page: '#e3d6bb',
  surface: '#ecdfc4',
  rail: '#b8cdbc',
  soft: '#edbd85',
  ink: '#382e20',
  muted: '#6f5a43',
  cardOne: '#9cc7ad',
  cardTwo: '#e9a752',
};

const neoFigColors: Palette = {
  ...FIG,
  page: '#edd2c6',
  surface: '#f3d8ce',
  rail: '#d1c791',
  soft: '#d9cfab',
  muted: '#704b42',
  cardOne: '#d1c791',
  cardTwo: '#deb5a5',
};

export const COLOR_THEMES: Record<string, string> = {
  'palette-retro': colors('palette-retro', RETRO),
  'palette-fig': colors('palette-fig', FIG),
  'neo-retro':
    colors('neo-retro', neoRetroColors) +
    tactile('neo-retro', '#b9ab8e', '#fff4d9') +
    `
html[data-design="neo-retro"]:root {
  --lab-orange: #d44720;
  --lab-mint: #accab2;
  --lab-honey: #e9a752;
}
html[data-design="neo-retro"] .home-action.test-action {
  background-image: linear-gradient(135deg, #f0bd72, #e9a752);
}
html[data-design="neo-retro"] .home-action.practice-action {
  background-image: linear-gradient(135deg, #b3d8bf, #9cc7ad);
}
html[data-design="neo-retro"] .workspace .toolbar {
  background: #e9a752;
  border: 1px solid #f8d6a0;
  border-radius: 16px;
  padding: 10px 12px;
  box-shadow: 5px 5px 12px var(--lab-shadow), -4px -4px 10px var(--lab-highlight);
}
html[data-design="neo-retro"] .workspace .toolbar .text-button,
html[data-design="neo-retro"] .workspace .toolbar app-caret-toggle button {
  background: #efbf79;
}
html[data-design="neo-retro"] .workspace .toolbar .count {
  color: #573d20;
}
html[data-design="neo-retro"] app-typing-text .card,
html[data-design="neo-retro"] app-timed-typing-text .card {
  background: #f2e5c9;
  border-color: #fff3d8;
}
html[data-design="neo-retro"] .empty-state,
html[data-design="neo-retro"] .sync-notice {
  --muted: #4d4b36;
  background: #accab2;
}
html[data-design="neo-retro"] .result-hero {
  background: #e9a752;
  border-color: #f8d6a0;
}
html[data-design="neo-retro"] .result-hero .headline-metrics strong {
  color: #923116;
}
html[data-design="neo-retro"]:root app-keyboard {
  --keyboard-chassis-fill: #accab2;
  --keyboard-key-stroke: #85775e;
}
`,
  'neo-fig':
    colors('neo-fig', neoFigColors) +
    tactile('neo-fig', '#c2a497', '#ffece1') +
    `
html[data-design="neo-fig"] .home-action.practice-action {
  background-image: linear-gradient(140deg, #e2d8aa, #c8bd86);
}
html[data-design="neo-fig"] .home-action.test-action {
  background-image: linear-gradient(140deg, #f3d8ce, #deb5a5);
}
html[data-design="neo-fig"] .rail-button:not(.active) {
  box-shadow: 4px 4px 9px #b0a975, -3px -3px 8px #f0e6ba;
}
html[data-design="neo-fig"] .workspace .test-heading h2 {
  color: #5e1104;
}
html[data-design="neo-fig"] .workspace .text-button,
html[data-design="neo-fig"] .workspace app-caret-toggle button,
html[data-design="neo-fig"] .workspace .session-button {
  background: #d1c791;
  border-color: #e8deb1;
  color: #421b15;
  box-shadow: 3px 3px 7px #c2ac92, -3px -3px 7px #fae5d5;
}
html[data-design="neo-fig"] .workspace .option-button:not([aria-pressed="true"]) {
  background: #d1c791;
  border-color: #e8deb1;
}
html[data-design="neo-fig"] .group-card > * + * {
  border-top-color: #d6b6a8;
}
html[data-design="neo-fig"] .result-hero {
  background: #d1c791;
  border-color: #e8deb1;
}
html[data-design="neo-fig"] .result-hero .headline-metrics strong {
  color: #5e1104;
}
html[data-design="neo-fig"] .result-award,
html[data-design="neo-fig"] .empty-state {
  --muted: #5c4535;
  background: #d1c791;
}
html[data-design="neo-fig"]:root app-keyboard {
  --keyboard-chassis-fill: #d1c791;
  --keyboard-chassis-stroke: #9b9165;
}
`,
};
