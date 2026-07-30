// A field that picks one value out of a list too long to show at once: it filters
// as you type, and it draws the list in sections. Emits `select` with the chosen
// value, like every other control here; the screen decides what that means and
// passes the new `value` back down.
//
// It is an *editable combobox*, the pattern the ARIA practices call "combobox
// with list autocomplete": the text field is the control itself, not a decoration
// next to a button. That is what lets one keyboard do everything — type to narrow,
// arrows to walk, Enter to take, Escape to give up — and what lets a screen reader
// announce the list as it shrinks. Hence `role="combobox"` on the <input>,
// `aria-expanded` saying whether the list is out, and `aria-activedescendant`
// pointing at the option the arrows are on, since the focus itself never leaves
// the field.
//
// Sections are options too. A section stands for everything under it (the group
// of modes, in this app's only use of the component), so it has to be choosable;
// what tells the two apart is a look and an `aria-label` that spells the whole
// path out, since "Europe" on its own says nothing about which "Europe" it is.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { base } from "../styles/base.ts";
import { icon, iconStyles } from "../icons.ts";
import { fieldLook } from "../styles/controls.ts";

/** One line of the list. Sections come first and own the items following them. */
export interface ComboItem {
  value: string;
  /** What the line reads as, in its section's context ("Europe"). */
  label: string;
  /**
   * The whole path, for the closed field, for screen readers, and for what typing
   * matches against ("Capitales — Europe"). Defaults to `label`.
   */
  path?: string;
  /** A section head: drawn as one, and stands for everything under it. */
  section?: boolean;
}

/** Lowercase and unaccented, so "amerique" finds "Amérique". */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

@customElement("gq-combobox")
export class GqCombobox extends LitElement {
  /** What the field is, shown above it — same rule as <gq-input>. */
  @property() label = "";
  /** Everything choosable, sections included, in the order they are drawn. */
  @property({ attribute: false }) items: readonly ComboItem[] = [];
  /** The chosen value; the field reads empty when it matches no item. */
  @property() value = "";

  @state() private open = false;
  @state() private search = "";
  /** Index into the visible list, or -1 when nothing is being walked. */
  @state() private active = -1;

  @query("input") private input!: HTMLInputElement;

  static override styles = [
    base,
    fieldLook,
    iconStyles,
    css`
      :host {
        /* Level 3 — the label above, the caret inside the field, and the list
           that hangs off it. The field itself is dressed by the --gq-field-*
           block fieldLook puts on this same host. */
        --gq-combobox-gap: var(--gq-space-2xs);
        --gq-combobox-label-font-size: var(--gq-font-size-body);
        --gq-combobox-caret-inset: var(--gq-space-lg);
        --gq-combobox-caret-color: var(--gq-color-text-muted);
        --gq-combobox-caret-font-size: var(--gq-font-size-caption);

        --gq-combobox-list-offset: var(--gq-space-2xs);
        --gq-combobox-list-padding: var(--gq-space-2xs);
        --gq-combobox-list-max-height: 19rem;
        --gq-combobox-list-bg: var(--gq-color-surface);
        --gq-combobox-list-color: var(--gq-color-on-surface);
        --gq-combobox-list-border-color: var(--gq-color-border);
        --gq-combobox-list-radius: var(--gq-radius-2xl);
        --gq-combobox-list-shadow: var(--gq-shadow-lg);

        --gq-combobox-option-padding: var(--gq-space-sm) var(--gq-space-md);
        --gq-combobox-option-radius: var(--gq-radius-lg);
        --gq-combobox-option-font-size: var(--gq-font-size-body-lg);
        --gq-combobox-option-bg-active: var(--gq-color-surface-raised);
        --gq-combobox-option-color-selected: var(--gq-color-accent-ink);
        --gq-combobox-option-indent: var(--gq-space-4xl);
        --gq-combobox-section-color: var(--gq-color-text-muted);
        --gq-combobox-section-font-size: var(--gq-font-size-caption);

        display: flex;
        flex-direction: column;
        gap: var(--gq-combobox-gap);
        position: relative; /* the list hangs off the field */
        text-align: left;
      }
      label {
        font-size: var(--gq-combobox-label-font-size);
        font-weight: var(--gq-font-weight-semibold);
      }
      .field {
        width: 100%;
        /* Room for the caret: where it sits, plus its own width again. */
        padding-right: calc(
          var(--gq-combobox-caret-inset) + var(--gq-combobox-caret-font-size) + var(--gq-space-md)
        );
        cursor: pointer;
      }
      .field::placeholder {
        color: var(--gq-field-color);
        opacity: 1; /* while filtering, the placeholder *is* the current choice */
      }
      .caret {
        position: absolute;
        right: var(--gq-combobox-caret-inset);
        bottom: var(--gq-space-lg);
        color: var(--gq-combobox-caret-color);
        pointer-events: none;
        font-size: var(--gq-combobox-caret-font-size);
      }
      ul {
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        z-index: var(--gq-z-dropdown);
        margin: var(--gq-combobox-list-offset) 0 0;
        padding: var(--gq-combobox-list-padding);
        list-style: none;
        max-height: var(--gq-combobox-list-max-height);
        overflow-y: auto;
        background: var(--gq-combobox-list-bg);
        color: var(--gq-combobox-list-color);
        border: var(--gq-border-width) solid var(--gq-combobox-list-border-color);
        border-radius: var(--gq-combobox-list-radius);
        box-shadow: var(--gq-combobox-list-shadow);
      }
      li {
        display: flex;
        align-items: center;
        gap: var(--gq-space-sm);
        padding: var(--gq-combobox-option-padding);
        border-radius: var(--gq-combobox-option-radius);
        font-size: var(--gq-combobox-option-font-size);
        cursor: pointer;
      }
      /* A section reads as a heading, but it is an option like any other. */
      li.section {
        font-size: var(--gq-combobox-section-font-size);
        font-weight: var(--gq-font-weight-bold);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption-wide);
        color: var(--gq-combobox-section-color);
        margin-top: var(--gq-space-2xs);
      }
      li.section:first-child {
        margin-top: 0;
      }
      li.child {
        padding-left: var(--gq-combobox-option-indent);
      }
      li.on {
        background: var(--gq-combobox-option-bg-active);
      }
      li[aria-selected="true"] {
        color: var(--gq-combobox-option-color-selected);
      }
      li .tick {
        margin-left: auto;
        font-size: var(--gq-font-size-small);
      }
      .empty {
        padding: var(--gq-space-md);
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-body);
      }
    `,
  ];

  private path(item: ComboItem): string {
    return item.path ?? item.label;
  }

  /** What the closed field shows: the whole path of the chosen item. */
  private get chosen(): string {
    const item = this.items.find((i) => i.value === this.value);
    return item ? this.path(item) : "";
  }

  /**
   * The list as it currently stands, each line saying whether it sits under a
   * section (and so is drawn indented). A section shows when it matches, or when
   * any of its own items do; a section that matches itself brings all of its items
   * with it, so typing a group's name opens that group whole.
   */
  private get lines(): { item: ComboItem; child: boolean }[] {
    const q = norm(this.search.trim());
    const hit = (item: ComboItem): boolean => !q || norm(this.path(item)).includes(q);
    const out: { item: ComboItem; child: boolean }[] = [];
    let head: ComboItem | null = null;
    let headMatched = false; // the section's own name matches
    let headShown = false; // it has been pushed, one way or the other
    for (const item of this.items) {
      if (item.section) {
        head = item;
        headMatched = headShown = hit(item);
        if (headShown) out.push({ item, child: false });
        continue;
      }
      // An item before any section (here: "Tous les modes") speaks for itself.
      if (!head) {
        if (hit(item)) out.push({ item, child: false });
        continue;
      }
      if (headMatched) {
        out.push({ item, child: true });
        continue;
      }
      if (!hit(item)) continue;
      if (!headShown) {
        out.push({ item: head, child: false });
        headShown = true;
      }
      out.push({ item, child: true });
    }
    return out;
  }

  private show(): void {
    if (this.open) return;
    this.open = true;
    this.search = "";
    this.active = this.lines.findIndex((l) => l.item.value === this.value);
    void this.updateComplete.then(() => this.scrollToActive());
  }

  private hide(): void {
    this.open = false;
    this.search = "";
    this.active = -1;
  }

  /**
   * Pressing the field opens the list, and pressing it again puts it away.
   *
   * This has to happen on the press rather than on the click, because of the
   * order the two arrive in: a press on a field that has yet to take the focus
   * fires `pointerdown`, *then* `focus` — and focus opens the list. Toggling on
   * the click would therefore see a list that the very same gesture had just
   * opened, and close it again. Deciding here, before the focus lands, is what
   * makes both presses read the state the visitor actually sees.
   */
  private toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  private pick(item: ComboItem): void {
    this.value = item.value;
    this.hide();
    this.input?.blur();
    this.dispatchEvent(
      new CustomEvent<string>("select", { detail: item.value, bubbles: true, composed: true }),
    );
  }

  /** Move the walked option by `step`, wrapping around the ends. */
  private move(step: number): void {
    const n = this.lines.length;
    if (!n) return;
    // From "nothing walked yet", down lands on the first and up on the last.
    const from = this.active < 0 ? (step > 0 ? -1 : 0) : this.active;
    this.active = (((from + step) % n) + n) % n;
    void this.updateComplete.then(() => this.scrollToActive());
  }

  private scrollToActive(): void {
    this.renderRoot.querySelector("li.on")?.scrollIntoView({ block: "nearest" });
  }

  private onKeydown(e: KeyboardEvent): void {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        if (!this.open) return this.show();
        return this.move(e.key === "ArrowDown" ? 1 : -1);
      case "Enter": {
        const line = this.lines[this.active];
        if (!this.open || !line) return;
        e.preventDefault();
        return this.pick(line.item);
      }
      case "Escape":
        if (!this.open) return;
        // This Escape closed the list; it is not the page's to act on as well.
        e.preventDefault();
        e.stopPropagation();
        return this.hide();
      case "Tab":
        return this.hide();
    }
  }

  private onInput(e: Event): void {
    this.search = (e.target as HTMLInputElement).value;
    this.open = true;
    // Whatever was being walked is gone; start at the top of what is left.
    this.active = this.lines.length ? 0 : -1;
  }

  private renderLine({ item, child }: { item: ComboItem; child: boolean }, i: number) {
    const selected = item.value === this.value;
    const classes = [
      item.section ? "section" : "",
      child ? "child" : "",
      i === this.active ? "on" : "",
    ].join(" ");
    return html`
      <li
        id="opt-${i}"
        class=${classes}
        role="option"
        aria-selected=${selected}
        aria-label=${this.path(item)}
        @click=${() => this.pick(item)}
      >
        <span>${item.label}</span>
        ${selected ? html`<span class="tick">${icon("check")}</span>` : nothing}
      </li>
    `;
  }

  override render() {
    const lines = this.lines;
    return html`
      ${this.label ? html`<label for="field">${this.label}</label>` : nothing}
      <input
        id="field"
        class="field"
        part="input"
        role="combobox"
        autocomplete="off"
        .value=${this.open ? this.search : this.chosen}
        placeholder=${this.open ? this.chosen : ""}
        aria-expanded=${this.open}
        aria-controls="list"
        aria-autocomplete="list"
        aria-activedescendant=${ifDefined(
          this.open && this.active >= 0 ? `opt-${this.active}` : undefined,
        )}
        @pointerdown=${() => this.toggle()}
        @focus=${() => this.show()}
        @blur=${() => this.hide()}
        @input=${(e: Event) => this.onInput(e)}
        @keydown=${(e: KeyboardEvent) => this.onKeydown(e)}
      />
      <span class="caret" aria-hidden="true">▼</span>
      ${this.open
        ? html`<ul
            id="list"
            role="listbox"
            aria-label=${this.label}
            @mousedown=${(e: Event) =>
              // The field closes the list when it loses the focus, and pressing
              // anywhere in the list would take it — including the scrollbar. The
              // click that follows still lands on the option it was aimed at.
              e.preventDefault()}
          >
            ${lines.length
              ? lines.map((line, i) => this.renderLine(line, i))
              : html`<li class="empty" role="presentation">Aucun résultat.</li>`}
          </ul>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-combobox": GqCombobox;
  }
}
