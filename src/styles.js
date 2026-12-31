/**
 * Mindmap workspace styles. Host UI surfaces use only --dsw-alias-* tokens;
 * map artwork uses its own saved palette through the inline geometry variables.
 */

export const MINDMAP_CSS = `
.mm-app,
.mm-dialog-backdrop,
.mm-toast {
  --mm-bg: var(--dsw-alias-bg-base);
  --mm-layer: var(--dsw-alias-bg-layer-1);
  --mm-layer-2: var(--dsw-alias-bg-layer-2);
  --mm-border: var(--dsw-alias-border-l1);
  --mm-border-strong: var(--dsw-alias-border-l2);
  --mm-text: var(--dsw-alias-label-primary);
  --mm-muted: var(--dsw-alias-label-secondary);
  --mm-accent: var(--dsw-alias-brand-primary);
  --mm-danger: var(--dsw-alias-state-error-primary);
  --mm-success: var(--dsw-alias-state-success-primary);
  --mm-warn: var(--dsw-alias-state-warn-primary);
  --mm-hover: color-mix(in srgb, var(--mm-text) 7%, transparent);
  --mm-active: color-mix(in srgb, var(--mm-accent) 13%, transparent);
  --mm-shadow-color: color-mix(in srgb, var(--mm-text) 18%, transparent);
  --mm-shadow-soft: color-mix(in srgb, var(--mm-text) 8%, transparent);
  --mm-font: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
  --mm-mono: "Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
}

.mm-app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--mm-text);
  background: var(--mm-bg);
  font-family: var(--mm-font);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

.mm-app *,
.mm-dialog *,
.mm-toast * {
  box-sizing: border-box;
}

.mm-app button,
.mm-app input,
.mm-app textarea,
.mm-dialog button,
.mm-dialog input,
.mm-dialog textarea,
.mm-toast button {
  font-family: inherit;
}

.mm-sr-only {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}

/* ---------- Top bar ---------- */

.mm-topbar {
  position: relative;
  z-index: 60;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 54px;
  padding: 0 13px 0 15px;
  border-bottom: 1px solid var(--mm-border);
  background: var(--mm-layer);
}

.mm-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  color: var(--mm-text);
  user-select: none;
}

.mm-brand-mark {
  display: grid;
  place-items: center;
  width: 29px;
  height: 29px;
  border-radius: 9px;
  color: var(--mm-accent);
  background: color-mix(in srgb, var(--mm-accent) 13%, var(--mm-layer));
}

.mm-brand-name {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.005em;
}

.mm-topbar-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
}

.mm-title-field {
  width: min(340px, 34vw);
  min-width: 70px;
  height: 34px;
  padding: 5px 9px;
  border: 1px solid transparent;
  border-radius: 8px;
  outline: none;
  background: transparent;
  color: var(--mm-text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.006em;
  text-overflow: ellipsis;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.mm-title-field:hover {
  background: var(--mm-hover);
}

.mm-title-field:focus {
  border-color: var(--mm-border-strong);
  background: var(--mm-bg);
}

.mm-title-field::placeholder {
  color: var(--mm-muted);
  font-weight: 500;
}

.mm-save-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  color: var(--mm-muted);
  font-size: 11.5px;
  white-space: nowrap;
}

.mm-save-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--mm-success);
}

.mm-save-dot.is-saving {
  background: var(--mm-warn);
}

.mm-save-dot.is-error,
.mm-save-state.is-error .mm-save-dot {
  background: var(--mm-danger);
}

.mm-save-state.is-saving .mm-save-dot {
  background: var(--mm-warn);
}

.mm-save-state.is-error {
  color: var(--mm-danger);
}

.mm-topbar-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
}

.mm-topbar-divider {
  width: 1px;
  height: 22px;
  margin: 0 4px;
  background: var(--mm-border);
}

/* ---------- Open map tabs ---------- */

.mm-tabs {
  display: flex;
  flex: 0 0 auto;
  align-items: stretch;
  gap: 5px;
  padding: 7px 13px 0;
  overflow-x: auto;
  overflow-y: hidden;
  border-bottom: 1px solid var(--mm-border);
  background: var(--mm-layer-2);
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.mm-tabs::-webkit-scrollbar {
  display: none;
}

.mm-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 0 0 auto;
  max-width: 220px;
  padding: 6px 7px 6px 12px;
  border: 1px solid transparent;
  border-bottom: 0;
  border-radius: 9px 9px 0 0;
  outline: none;
  background: color-mix(in srgb, var(--mm-text) 5%, transparent);
  color: var(--mm-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}

.mm-tab::before {
  content: '';
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--mm-muted) 55%, transparent);
}

.mm-tab:hover {
  background: color-mix(in srgb, var(--mm-text) 9%, transparent);
  color: var(--mm-text);
}

.mm-tab:focus-visible {
  border-color: var(--mm-accent);
}

.mm-tab.is-active {
  border-color: color-mix(in srgb, var(--mm-accent) 45%, var(--mm-border));
  background: color-mix(in srgb, var(--mm-accent) 14%, var(--mm-layer));
  box-shadow: inset 0 2px 0 var(--mm-accent);
  color: var(--mm-text);
  font-weight: 650;
}

.mm-tab.is-active::before {
  background: var(--mm-accent);
}

.mm-tab-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-tab-close {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  outline: none;
  background: transparent;
  color: var(--mm-muted);
  cursor: pointer;
  opacity: 0.65;
  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;
}

.mm-tab-close:hover {
  background: color-mix(in srgb, var(--mm-text) 12%, transparent);
  color: var(--mm-text);
  opacity: 1;
}

.mm-tab-close:focus-visible {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--mm-accent) 35%, transparent);
  opacity: 1;
}

.mm-tab.is-active .mm-tab-close {
  opacity: 0.8;
}

/* ---------- Buttons and fields ---------- */

.mm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 32px;
  padding: 0 11px;
  border: 1px solid transparent;
  border-radius: 9px;
  outline: none;
  color: var(--mm-text);
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease, opacity 120ms ease;
}

.mm-btn svg {
  flex: 0 0 auto;
}

.mm-btn:hover {
  background: var(--mm-hover);
}

.mm-btn:focus-visible,
.mm-icon-btn:focus-visible,
.mm-option-card:focus-visible,
.mm-theme-card:focus-visible,
.mm-template-card:focus-visible,
.mm-switch:focus-visible,
.mm-inspector-tab:focus-visible,
.mm-zoom-value:focus-visible,
.mm-mode-chip:focus-visible,
.mm-note-mark:focus-visible,
.mm-fold-badge:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--mm-accent) 75%, transparent);
  outline-offset: 2px;
}

.mm-btn:disabled,
.mm-icon-btn:disabled {
  opacity: 0.36;
  cursor: not-allowed;
}

.mm-btn:disabled:hover,
.mm-icon-btn:disabled:hover {
  background: transparent;
}

.mm-btn.is-active {
  color: var(--mm-accent);
  background: var(--mm-active);
  border-color: color-mix(in srgb, var(--mm-accent) 26%, transparent);
}

.mm-btn-sm {
  height: 29px;
  padding: 0 9px;
  gap: 5px;
  border-radius: 8px;
  font-size: 11.5px;
}

.mm-btn-primary {
  color: var(--mm-layer);
  background: var(--mm-accent);
  border-color: color-mix(in srgb, var(--mm-accent) 80%, var(--mm-text));
}

.mm-btn-primary:hover {
  background: color-mix(in srgb, var(--mm-accent) 86%, var(--mm-text));
}

.mm-btn-soft {
  background: var(--mm-layer-2);
  border-color: var(--mm-border);
}

.mm-btn-soft:hover {
  background: color-mix(in srgb, var(--mm-layer-2) 78%, var(--mm-text));
}

.mm-btn-ghost {
  color: var(--mm-text);
}

.mm-btn-danger {
  color: var(--mm-danger);
  border-color: color-mix(in srgb, var(--mm-danger) 22%, transparent);
  background: color-mix(in srgb, var(--mm-danger) 6%, transparent);
}

.mm-btn-danger:hover {
  background: color-mix(in srgb, var(--mm-danger) 13%, transparent);
}

.mm-btn-danger-solid {
  color: var(--mm-layer);
  background: var(--mm-danger);
  border-color: color-mix(in srgb, var(--mm-danger) 82%, var(--mm-text));
}

.mm-btn-danger-solid:hover {
  background: color-mix(in srgb, var(--mm-danger) 84%, var(--mm-text));
}

.mm-icon-btn {
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 9px;
  outline: none;
  color: var(--mm-text);
  background: transparent;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease, border-color 120ms ease;
}

.mm-icon-btn:hover {
  background: var(--mm-hover);
}

.mm-icon-btn.is-active {
  color: var(--mm-accent);
  background: var(--mm-active);
}

.mm-icon-btn-surface {
  width: 28px;
  height: 28px;
  border-color: transparent;
  background: transparent;
}

.mm-field {
  display: block;
  width: 100%;
  min-height: 34px;
  padding: 8px 10px;
  border: 1px solid var(--mm-border);
  border-radius: 9px;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  resize: vertical;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

.mm-field:hover {
  border-color: var(--mm-border-strong);
}

.mm-field:focus {
  border-color: var(--mm-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--mm-accent) 14%, transparent);
}

.mm-field::placeholder {
  color: var(--mm-muted);
  opacity: 0.82;
}

.mm-field-multiline {
  min-height: 58px;
  line-height: 1.6;
}

.mm-field-hint {
  margin: 6px 0 0;
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.5;
}

.mm-label {
  display: block;
  margin-bottom: 5px;
  color: var(--mm-muted);
  font-size: 11px;
  font-weight: 600;
}

/* ---------- Workspace columns ---------- */

.mm-workspace {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--mm-bg);
}

.mm-center {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}

.mm-inspector {
  position: relative;
  z-index: 34;
  display: flex;
  flex: 0 0 324px;
  flex-direction: column;
  width: 324px;
  min-height: 0;
  border-left: 1px solid var(--mm-border);
  background: var(--mm-layer);
}

.mm-panel-head {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 15px 12px 8px 16px;
}

.mm-panel-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.005em;
}

.mm-panel-head p {
  margin: 3px 0 0;
  color: var(--mm-muted);
  font-size: 11.5px;
  line-height: 1.4;
}

.mm-inspector-tabs {
  display: flex;
  flex: 0 0 auto;
  gap: 3px;
  margin: 0 12px 6px;
  padding: 3px;
  border-radius: 9px;
  background: var(--mm-layer-2);
}

.mm-inspector-tab {
  flex: 1 1 0;
  padding: 6px 8px;
  border: 0;
  border-radius: 7px;
  outline: none;
  background: transparent;
  color: var(--mm-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.mm-inspector-tab:hover {
  color: var(--mm-text);
}

.mm-inspector-tab.is-on {
  background: var(--mm-layer);
  color: var(--mm-text);
  box-shadow: 0 1px 3px var(--mm-shadow-soft);
}

.mm-inspector-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 2px 14px 30px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--mm-text) 22%, transparent) transparent;
}

.mm-section {
  padding: 12px 2px 14px;
  border-bottom: 1px solid var(--mm-border);
}

.mm-section:last-child {
  border-bottom: 0;
}

.mm-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 9px;
}

.mm-section-head h3 {
  margin: 0;
  color: var(--mm-text);
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.045em;
  text-transform: uppercase;
}

.mm-section-head p {
  margin: 4px 0 0;
  color: var(--mm-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.mm-topic-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-height: 22px;
  margin-bottom: 9px;
}

.mm-selection-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px 3px 7px;
  border-radius: 999px;
  background: var(--mm-layer-2);
  color: var(--mm-text);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.mm-badge-dot {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--mm-layer-2);
}

.mm-multi-note {
  color: var(--mm-muted);
  font-size: 11px;
}

.mm-cover-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 10px;
  color: var(--mm-muted);
  font-size: 11px;
}

.mm-cover-list > span:first-child {
  margin-right: 2px;
  font-weight: 600;
}

.mm-cover-chip {
  display: inline-flex;
  max-width: 100%;
  padding: 2px 7px;
  overflow: hidden;
  border: 1px solid var(--mm-border);
  border-radius: 999px;
  background: var(--mm-layer-2);
  color: var(--mm-text);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-note-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mm-note-field {
  background: var(--mm-layer);
}

.mm-note-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--mm-muted);
  font-size: 10.5px;
}

.mm-note-preview-head > span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.mm-note-hint {
  font-weight: 400;
  text-align: right;
}

.mm-note-preview {
  min-height: 64px;
  padding: 10px 11px;
  overflow-wrap: anywhere;
  border: 1px solid var(--mm-border);
  border-radius: 9px;
  background: var(--mm-layer);
  color: var(--mm-text);
  font-size: 12px;
  line-height: 1.65;
}

.mm-note-preview.is-empty {
  display: flex;
  align-items: center;
}

.mm-note-preview.is-empty p {
  margin: 0;
  color: var(--mm-muted);
  font-style: italic;
}

.mm-md > :first-child {
  margin-top: 0;
}

.mm-md > :last-child {
  margin-bottom: 0;
}

.mm-md p {
  margin: 0 0 8px;
  white-space: pre-wrap;
}

.mm-md h1,
.mm-md h2,
.mm-md h3,
.mm-md h4,
.mm-md h5,
.mm-md h6 {
  margin: 12px 0 6px;
  font-weight: 650;
  line-height: 1.35;
}

.mm-md h1 { font-size: 16px; }
.mm-md h2 { font-size: 14.5px; }
.mm-md h3 { font-size: 13.5px; }
.mm-md h4, .mm-md h5, .mm-md h6 { font-size: 12.5px; }

.mm-md strong {
  font-weight: 700;
}

.mm-md a {
  color: var(--mm-accent);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
}

.mm-md-code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--mm-layer-2);
  font-family: var(--mm-mono);
  font-size: 0.92em;
}

.mm-md-pre {
  margin: 0 0 8px;
  padding: 9px 10px;
  overflow-x: auto;
  border-radius: 8px;
  background: var(--mm-layer-2);
  font-family: var(--mm-mono);
  font-size: 11px;
  line-height: 1.6;
}

.mm-md-pre code {
  font-family: inherit;
}

.mm-md-quote {
  margin: 0 0 8px;
  padding: 2px 0 2px 10px;
  border-left: 2px solid var(--mm-border-strong);
  color: var(--mm-muted);
  white-space: pre-wrap;
}

.mm-md-list {
  margin: 0 0 8px;
}

.mm-md-li {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  padding: 2px 0;
  white-space: pre-wrap;
}

.mm-md-bullet {
  flex: 0 0 auto;
  min-width: 12px;
  color: var(--mm-muted);
  font-weight: 600;
}

.mm-md-hr {
  height: 1px;
  margin: 10px 0;
  border: 0;
  background: var(--mm-border);
}

.mm-action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.mm-action-grid .mm-btn {
  justify-content: flex-start;
  width: 100%;
  min-width: 0;
  overflow: hidden;
}

.mm-action-grid .mm-btn-label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.mm-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.mm-object-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mm-object-list .mm-btn {
  justify-content: flex-start;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  border-color: var(--mm-border);
}

.mm-object-list .mm-btn-label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.mm-relation-ends {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border: 1px solid var(--mm-border);
  border-radius: 9px;
  background: var(--mm-layer);
  color: var(--mm-muted);
}

.mm-relation-ends > div {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mm-relation-ends span {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.mm-relation-ends strong {
  overflow-wrap: anywhere;
  color: var(--mm-text);
  font-size: 12px;
  font-weight: 600;
}

.mm-relation-ends svg {
  flex: 0 0 auto;
  color: var(--mm-muted);
}

.mm-structure-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.mm-option-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 9px 9px 8px;
  border: 1px solid var(--mm-border);
  border-radius: 10px;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.mm-option-card:hover {
  border-color: var(--mm-border-strong);
  background: var(--mm-layer-2);
}

.mm-option-card svg {
  color: var(--mm-muted);
}

.mm-option-card.is-on {
  border-color: var(--mm-accent);
  background: var(--mm-active);
}

.mm-option-card.is-on svg {
  color: var(--mm-accent);
}

.mm-option-title {
  font-size: 12px;
  font-weight: 600;
}

.mm-option-desc {
  color: var(--mm-muted);
  font-size: 10.5px;
  line-height: 1.45;
}

.mm-theme-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.mm-theme-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 7px;
  border: 1px solid var(--mm-border);
  border-radius: 10px;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.mm-theme-card:hover {
  border-color: var(--mm-border-strong);
}

.mm-theme-card.is-on {
  border-color: var(--mm-accent);
  background: var(--mm-active);
}

.mm-theme-preview {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  width: 44px;
  height: 32px;
  padding: 5px;
  overflow: hidden;
  border: 1px solid var(--mm-border);
  border-radius: 7px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mm-text) 5%, transparent);
}

.mm-theme-root {
  position: relative;
  z-index: 1;
  flex: 0 0 auto;
  width: 11px;
  height: 11px;
  border-radius: 50%;
}

.mm-theme-branches {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(2, 1fr);
  gap: 2px;
}

.mm-theme-branches span {
  display: block;
  height: 5px;
  border: 1px solid;
  border-radius: 3px;
}

.mm-theme-name {
  flex: 1 1 auto;
  overflow: hidden;
  font-size: 11.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-theme-check {
  position: absolute;
  top: -6px;
  right: -6px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 2px solid var(--mm-layer);
  border-radius: 50%;
  background: var(--mm-accent);
  color: var(--mm-layer);
}

.mm-switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0 4px;
}

.mm-switch-row label {
  display: block;
  font-size: 12px;
  font-weight: 600;
}

.mm-switch-row p {
  margin: 4px 0 0;
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.5;
}

.mm-switch {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  width: 36px;
  height: 21px;
  padding: 2px;
  border: 1px solid var(--mm-border-strong);
  border-radius: 999px;
  outline: none;
  background: var(--mm-layer-2);
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.mm-switch-thumb {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--mm-muted);
  box-shadow: 0 1px 3px var(--mm-shadow-color);
  transition: transform 140ms ease, background-color 140ms ease;
}

.mm-switch.is-on {
  border-color: var(--mm-accent);
  background: var(--mm-accent);
}

.mm-switch.is-on .mm-switch-thumb {
  background: var(--mm-layer);
  transform: translateX(15px);
}

.mm-stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--mm-border);
  border-radius: 10px;
  background: var(--mm-border);
}

.mm-stats-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 8px;
  background: var(--mm-layer);
}

.mm-stats-grid strong {
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.mm-stats-grid span {
  color: var(--mm-muted);
  font-size: 10.5px;
}

.mm-inspector-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 34px 16px;
  color: var(--mm-muted);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.mm-inspector-empty p {
  margin: 0;
}

/* ---------- Canvas and artwork ---------- */

.mm-surface {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  isolation: isolate;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  cursor: grab;
  touch-action: none;
  user-select: none;
  container-type: inline-size;
}

.mm-surface:focus-visible {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--mm-accent) 38%, transparent);
}

.mm-surface.is-panning {
  cursor: grabbing;
}

.mm-grid-layer {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.mm-svg {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.mm-world {
  position: absolute;
  inset: 0;
  z-index: 2;
  transform-origin: 0 0;
  pointer-events: none;
}

.mm-node,
.mm-callout,
.mm-boundary-title,
.mm-relation-label,
.mm-inline-editor {
  position: absolute;
  box-sizing: border-box;
  border-style: solid;
  pointer-events: auto;
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: pre-wrap;
  -webkit-user-select: none;
  user-select: none;
}

.mm-node {
  display: flex;
  align-items: center;
  overflow: visible;
  cursor: grab;
  font-family: var(--mm-font);
  transition: box-shadow 140ms ease, background-color 140ms ease, border-color 140ms ease;
}

.mm-node:active {
  cursor: grabbing;
}

.mm-node-text,
.mm-node-placeholder {
  display: block;
  width: 100%;
  min-width: 0;
}

.mm-node-placeholder {
  opacity: 0.48;
  font-style: italic;
  font-weight: 500;
}

.mm-callout {
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 8;
  text-align: center;
  cursor: default;
  font-family: var(--mm-font);
}

.mm-boundary-title {
  display: flex;
  align-items: center;
  z-index: 3;
  cursor: default;
  font-family: var(--mm-font);
}

.mm-relation-label {
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 8;
  text-align: center;
  cursor: default;
  font-family: var(--mm-font);
}

.mm-placeholder {
  opacity: 0.55;
  font-style: italic;
  font-weight: 500;
}

.mm-note-mark {
  position: absolute;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid var(--mm-note-border);
  border-radius: 50%;
  outline: none;
  background: var(--mm-note-bg);
  color: var(--mm-note-ink);
  box-shadow: 0 2px 7px -3px rgba(0, 0, 0, 0.28);
  cursor: pointer;
  transition: transform 120ms ease;
}

.mm-note-mark:hover {
  transform: scale(1.1);
}

.mm-fold-badge {
  position: absolute;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1.6px solid var(--mm-fold-border);
  border-radius: 50%;
  outline: none;
  background: var(--mm-fold-bg);
  color: var(--mm-fold-ink);
  font: inherit;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 2px 7px -3px rgba(0, 0, 0, 0.28);
  cursor: pointer;
  transition: transform 120ms ease;
}

.mm-fold-badge:hover {
  transform: scale(1.08);
}

.mm-inline-editor {
  z-index: 100;
  display: block;
  margin: 0;
  overflow: hidden;
  border-style: solid;
  outline: none;
  resize: none;
  font-family: var(--mm-font);
  box-shadow: 0 8px 24px -16px rgba(0, 0, 0, 0.35);
  scrollbar-width: none;
  -webkit-user-select: text;
  user-select: text;
}

.mm-inline-editor::-webkit-scrollbar {
  display: none;
}

.mm-drop-ring {
  position: absolute;
  z-index: 90;
  border: 2px dashed;
  border-radius: 16px;
  pointer-events: none;
}

.mm-drop-line {
  position: absolute;
  z-index: 90;
  height: 3px;
  border-radius: 999px;
  pointer-events: none;
}

/* ---------- Canvas chrome ---------- */

.mm-toolbar {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 3px;
  max-width: calc(100% - 24px);
  padding: 5px 6px;
  overflow-x: auto;
  border: 1px solid var(--mm-border);
  border-radius: 13px;
  background: var(--mm-layer);
  box-shadow: 0 8px 24px -14px var(--mm-shadow-color), 0 1px 3px -1px var(--mm-shadow-color);
  transform: translateX(-50%);
  scrollbar-width: none;
}

.mm-toolbar::-webkit-scrollbar {
  display: none;
}

.mm-toolbar .mm-btn {
  height: 30px;
  padding: 0 9px;
  border-radius: 8px;
}

.mm-toolbar-divider {
  flex: 0 0 auto;
  width: 1px;
  height: 20px;
  margin: 0 3px;
  background: var(--mm-border);
}

.mm-relate-banner {
  position: absolute;
  top: 64px;
  left: 50%;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 32px);
  padding: 7px 9px 7px 12px;
  border: 1px solid color-mix(in srgb, var(--mm-accent) 50%, var(--mm-border));
  border-radius: 999px;
  background: var(--mm-layer);
  box-shadow: 0 8px 24px -14px var(--mm-shadow-color);
  color: var(--mm-text);
  font-size: 12px;
  transform: translateX(-50%);
}

.mm-relate-banner > svg {
  flex: 0 0 auto;
  color: var(--mm-accent);
}

.mm-relate-banner > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-banner-cancel {
  flex: 0 0 auto;
  padding: 3px 9px;
  border: 1px solid var(--mm-border);
  border-radius: 999px;
  outline: none;
  background: var(--mm-layer-2);
  color: var(--mm-text);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.mm-banner-cancel:hover {
  background: var(--mm-hover);
}

.mm-zoom {
  position: absolute;
  left: 14px;
  bottom: 14px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--mm-border);
  border-radius: 11px;
  background: var(--mm-layer);
  box-shadow: 0 6px 18px -12px var(--mm-shadow-color);
  pointer-events: auto;
}

.mm-zoom-value {
  min-width: 42px;
  height: 28px;
  padding: 0 3px;
  border: 0;
  border-radius: 7px;
  outline: none;
  background: transparent;
  color: var(--mm-text);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.mm-zoom-value:hover {
  background: var(--mm-hover);
}

.mm-zoom-divider {
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: var(--mm-border);
}

.mm-mode-chip {
  position: absolute;
  right: 14px;
  bottom: 14px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--mm-border);
  border-radius: 999px;
  outline: none;
  background: var(--mm-layer);
  box-shadow: 0 6px 18px -12px var(--mm-shadow-color);
  color: var(--mm-muted);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.mm-mode-chip:hover {
  color: var(--mm-text);
}

.mm-mode-chip.is-auto {
  color: var(--mm-text);
}

.mm-mode-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--mm-muted);
}

.mm-mode-chip.is-auto .mm-mode-dot {
  background: var(--mm-success);
}

.mm-hints {
  position: absolute;
  bottom: 18px;
  left: 50%;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--mm-border);
  border-radius: 999px;
  background: var(--mm-layer);
  box-shadow: 0 6px 18px -15px var(--mm-shadow-color);
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  transform: translateX(-50%);
}

/* Narrow canvas containers keep the toolbar usable without covering the map. */
@container (max-width: 740px) {
  .mm-toolbar {
    gap: 2px;
    padding: 4px 5px;
  }
  .mm-toolbar .mm-btn {
    width: 31px;
    padding: 0;
  }
  .mm-toolbar .mm-btn-label {
    display: none;
  }
  .mm-toolbar-divider {
    margin: 0 1px;
  }
  .mm-hints {
    display: none;
  }
}

@container (max-width: 460px) {
  .mm-mode-chip {
    display: none;
  }
  .mm-relate-banner {
    top: 54px;
    font-size: 11px;
  }
}

.mm-backdrop {
  position: absolute;
  inset: 0;
  z-index: 35;
  padding: 0;
  border: 0;
  background: color-mix(in srgb, var(--mm-text) 28%, transparent);
  cursor: pointer;
}

/* ---------- Overlay panels ---------- */

.mm-app.is-narrow .mm-inspector {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 44;
  width: min(350px, calc(100vw - 44px));
  max-width: 92%;
  box-shadow: -18px 0 50px -30px var(--mm-shadow-color), -2px 0 12px -8px var(--mm-shadow-soft);
}

.mm-app.is-mobile .mm-inspector {
  z-index: 46;
  width: min(350px, 100vw);
  max-width: 100%;
}

/* ---------- Dialog and toasts ---------- */

.mm-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: color-mix(in srgb, var(--mm-text) 32%, transparent);
  color: var(--mm-text);
  font-family: var(--mm-font);
  font-size: 13px;
  line-height: 1.45;
  backdrop-filter: blur(3px);
  -webkit-font-smoothing: antialiased;
}

.mm-dialog {
  display: flex;
  flex-direction: column;
  width: min(var(--mm-dialog-width, 540px), 100%);
  max-height: min(88vh, 940px);
  overflow: hidden;
  border: 1px solid var(--mm-border-strong);
  border-radius: 18px;
  outline: none;
  background: var(--mm-layer);
  box-shadow: 0 30px 80px -30px color-mix(in srgb, var(--mm-text) 42%, transparent), 0 2px 10px -4px var(--mm-shadow-soft);
  color: var(--mm-text);
}

.mm-dialog-head {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 16px 12px 24px;
}

.mm-dialog-head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.mm-dialog-head p {
  max-width: 620px;
  margin: 6px 0 0;
  color: var(--mm-muted);
  font-size: 12.5px;
  line-height: 1.55;
}

.mm-dialog-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 8px 24px 20px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--mm-text) 22%, transparent) transparent;
}

.mm-dialog-foot {
  display: flex;
  flex: 0 0 auto;
  justify-content: flex-end;
  gap: 8px;
  padding: 13px 20px;
  border-top: 1px solid var(--mm-border);
  background: var(--mm-layer);
}

.mm-dialog-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 14px 0 0;
  color: var(--mm-muted);
  font-size: 11.5px;
  line-height: 1.55;
}

.mm-dialog-note > svg {
  flex: 0 0 auto;
  margin-top: 2px;
}

.mm-confirm-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
}

.mm-template-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.mm-template-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 10px 12px;
  border: 1px solid var(--mm-border);
  border-radius: 14px;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms ease, transform 120ms ease, box-shadow 120ms ease;
}

.mm-template-card:hover {
  border-color: var(--mm-accent);
  box-shadow: 0 10px 20px -18px var(--mm-shadow-color);
  transform: translateY(-1px);
}

.mm-template-art {
  display: block;
  width: 100%;
  aspect-ratio: 10 / 7;
  margin-bottom: 6px;
  border: 1px solid var(--mm-border);
  border-radius: 10px;
}

.mm-template-title {
  padding: 0 3px;
  font-size: 13px;
  font-weight: 650;
}

.mm-template-desc {
  padding: 0 3px;
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.5;
}

.mm-export-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.mm-file-import {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--mm-border);
}

.mm-file-import-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mm-file-import-row .mm-path-field {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--mm-mono);
  font-size: 11.5px;
}

.mm-file-import-row .mm-btn {
  flex: 0 0 auto;
}

.mm-open-note {
  margin: 6px 2px;
  color: var(--mm-muted);
  font-size: 12px;
}

.mm-open-backdrop {
  position: fixed;
  inset: 0;
  z-index: 69;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: default;
}

.mm-open-popover {
  position: absolute;
  top: 60px;
  right: 13px;
  z-index: 70;
  display: flex;
  flex-direction: column;
  width: min(480px, calc(100vw - 24px));
  max-height: min(560px, calc(100vh - 84px));
  padding: 14px 14px 12px;
  overflow-y: auto;
  border: 1px solid var(--mm-border);
  border-radius: 14px;
  outline: none;
  background: var(--mm-layer);
  color: var(--mm-text);
  font-family: var(--mm-font);
  font-size: 13px;
  line-height: 1.45;
  box-shadow: 0 24px 60px -24px var(--mm-shadow-color), 0 2px 12px -6px var(--mm-shadow-soft);
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--mm-text) 22%, transparent) transparent;
}

.mm-open-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.mm-open-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
}

.mm-open-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: min(420px, calc(100vh - 130px));
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--mm-text) 22%, transparent) transparent;
}

.mm-open-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--mm-border);
  border-radius: 10px;
  outline: none;
  background: var(--mm-bg);
  color: var(--mm-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.mm-open-row:hover {
  background: var(--mm-hover);
  border-color: var(--mm-border-strong);
}

.mm-open-row:focus-visible {
  border-color: var(--mm-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--mm-accent) 25%, transparent);
}

.mm-open-row:disabled {
  opacity: 0.55;
  cursor: default;
}

.mm-open-row.is-current {
  border-color: color-mix(in srgb, var(--mm-accent) 35%, transparent);
  background: var(--mm-active);
}

.mm-open-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--mm-layer-2);
  color: var(--mm-muted);
}

.mm-open-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mm-open-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-open-titlerow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.mm-open-time {
  flex: 0 0 auto;
  color: var(--mm-muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.mm-open-path {
  overflow: hidden;
  color: var(--mm-muted);
  font-family: var(--mm-mono);
  font-size: 10.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mm-open-badge {
  flex: 0 0 auto;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--mm-accent) 15%, transparent);
  color: var(--mm-accent);
  font-size: 10.5px;
  font-weight: 650;
}

.mm-file-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 10px;
  border: 1px solid var(--mm-border);
  border-radius: 9px;
  background: var(--mm-layer);
}

.mm-file-path {
  overflow-wrap: anywhere;
  color: var(--mm-text);
  font-family: var(--mm-mono);
  font-size: 11px;
  line-height: 1.55;
  user-select: text;
}

.mm-file-state {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.45;
}

.mm-file-state.is-saved {
  color: var(--mm-success);
}

.mm-file-state.is-error,
.mm-file-state.is-missing {
  color: var(--mm-danger);
}

.mm-file-state.is-loading,
.mm-file-state.is-saving {
  color: var(--mm-warn);
}

.mm-file-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  margin-top: 4px;
  border-radius: 50%;
  background: currentColor;
}

.mm-export-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px 14px;
  border: 1px solid var(--mm-border);
  border-radius: 12px;
  background: var(--mm-bg);
}

.mm-export-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.mm-export-icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--mm-layer-2);
  color: var(--mm-accent);
}

.mm-export-head h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 650;
}

.mm-export-head p {
  margin: 4px 0 0;
  color: var(--mm-muted);
  font-size: 11px;
  line-height: 1.5;
}

.mm-export-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mm-outline-import {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--mm-border);
}

.mm-outline-field {
  min-height: 124px;
  font-family: var(--mm-mono);
  font-size: 12px;
  line-height: 1.6;
}

.mm-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
  color: var(--mm-danger);
  font-size: 11.5px;
}

.mm-shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 24px;
}

.mm-shortcut-group {
  padding: 6px 0 10px;
  break-inside: avoid;
}

.mm-shortcut-group h3 {
  margin: 0 0 6px;
  color: var(--mm-muted);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.mm-shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 4px 0;
  border-bottom: 1px dashed color-mix(in srgb, var(--mm-border) 68%, transparent);
  font-size: 12px;
}

.mm-shortcut-row:last-child {
  border-bottom: 0;
}

.mm-shortcut-keys {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
}

.mm-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--mm-border);
  border-bottom-width: 2px;
  border-radius: 6px;
  background: var(--mm-layer-2);
  color: var(--mm-text);
  font: inherit;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.mm-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  z-index: 1200;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: min(92vw, 620px);
  padding: 9px 10px 9px 14px;
  border: 1px solid var(--mm-border-strong);
  border-radius: 999px;
  background: var(--mm-layer);
  box-shadow: 0 14px 36px -18px var(--mm-shadow-color), 0 2px 8px -4px var(--mm-shadow-soft);
  color: var(--mm-text);
  font-family: var(--mm-font);
  font-size: 12px;
  transform: translateX(-50%);
}

.mm-toast > svg {
  flex: 0 0 auto;
  color: var(--mm-accent);
}

.mm-toast.is-error {
  border-color: color-mix(in srgb, var(--mm-danger) 55%, var(--mm-border));
  color: var(--mm-danger);
}

.mm-toast.is-error > svg {
  color: var(--mm-danger);
}

.mm-toast > span {
  line-height: 1.4;
}

.mm-toast-close {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  outline: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.mm-toast-close:hover {
  background: var(--mm-hover);
}

/* ---------- Responsive chrome ---------- */

@media (max-width: 1040px) {
  .mm-save-text {
    display: none;
  }
  .mm-save-state.is-error .mm-save-text {
    display: inline;
  }
  .mm-title-field {
    width: min(280px, 30vw);
  }
}

@media (max-width: 780px) {
  .mm-topbar {
    gap: 6px;
    padding: 0 8px;
  }
  .mm-topbar-title {
    gap: 4px;
  }
  .mm-title-field {
    width: min(240px, 30vw);
    padding: 4px 6px;
    font-size: 13px;
  }
  .mm-topbar-actions .mm-btn {
    width: 32px;
    padding: 0;
  }
  .mm-topbar-actions .mm-btn .mm-btn-label {
    display: none;
  }
  .mm-topbar-divider {
    display: none;
  }
  .mm-open-popover {
    right: 8px;
    left: 8px;
    width: auto;
  }
  .mm-dialog-backdrop {
    padding: 12px;
  }
  .mm-dialog-head {
    padding: 16px 12px 10px 18px;
  }
  .mm-dialog-body {
    padding: 6px 18px 16px;
  }
  .mm-template-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mm-export-grid,
  .mm-shortcuts-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .mm-file-import-row {
    align-items: stretch;
    flex-direction: column;
  }
  .mm-file-import-row .mm-btn {
    width: 100%;
  }
  .mm-title-field {
    width: min(180px, 30vw);
  }
  .mm-brand-name {
    font-size: 15px;
  }
  .mm-template-grid {
    grid-template-columns: 1fr;
  }
  .mm-dialog {
    max-height: 92vh;
    border-radius: 15px;
  }
  .mm-shortcut-row {
    gap: 8px;
    font-size: 11.5px;
  }
}

@media (max-width: 440px) {
  .mm-topbar-title {
    display: flex;
    flex: 0 0 auto;
  }
  .mm-topbar-title .mm-title-field {
    display: none;
  }
  .mm-brand {
    flex: 1 1 auto;
  }
  .mm-dialog-backdrop {
    padding: 6px;
  }
  .mm-dialog-head {
    padding: 14px 10px 8px 15px;
  }
  .mm-dialog-body {
    padding: 4px 15px 14px;
  }
  .mm-export-actions .mm-btn {
    flex: 1 1 auto;
  }
  .mm-toast {
    bottom: 14px;
    border-radius: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mm-app *,
  .mm-app *::before,
  .mm-app *::after,
  .mm-dialog *,
  .mm-toast * {
    scroll-behavior: auto !important;
    transition: none !important;
    animation: none !important;
  }
}
`;
