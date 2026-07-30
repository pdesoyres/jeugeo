// Toasts: the place for what no form owns — a server that answered 500, a request
// that never left, a save that failed in the background. Anything a visitor can fix
// by editing a field belongs under that field instead (see <gq-input>), and anything
// about a form as a whole belongs in a <gq-message> inside it.
//
// The host is a singleton appended to <body> on first use, so `toast(...)` works
// from anywhere — a page, the game engine, a module with no element of its own —
// without every screen having to render a container it rarely fills.
//
// Being read out loud is the whole difficulty of a toast: it appears far from what
// the visitor was doing and leaves on its own. This follows what Clever Cloud's
// <cc-toaster> settled on (clever-components), which is worth restating because
// each part answers a failure mode of its own:
//
//   · ONE live region, on the stack, `aria-live="polite"` + `aria-atomic="true"`.
//     The region has to exist before the text lands in it, and be the only one:
//     a `role="alert"` on each toast inside a live region is what makes screen
//     readers announce twice, or not at all.
//   · The tone is spoken, not only coloured — "Erreur" / "Succès" is read before
//     the message, since the border says it to the eye alone.
//   · A toast that dismisses itself is focusable, and the countdown stops while it
//     is hovered or holds the focus: otherwise it disappears mid-sentence, and its
//     close button could never be reached by keyboard.
import { css, html, LitElement } from "lit";
import { customElement, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { base } from "../styles/base.ts";
import { icon, iconStyles } from "../icons.ts";

export type ToastKind = "error" | "notice";

/** How long a toast stays. Long enough to read twice; an error gets the longer one. */
const LIFETIME_MS: Record<ToastKind, number> = { error: 7000, notice: 4000 };

/** What the tone is called out loud, where the colour is all the eye is given. */
const KIND_LABEL: Record<ToastKind, string> = { error: "Erreur", notice: "Succès" };

interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
  /** The running timer, or null while paused. */
  timer: number | null;
  /** What is left of its lifetime, in ms. */
  remaining: number;
  startedAt: number;
}

let seq = 0;

@customElement("gq-toasts")
export class GqToasts extends LitElement {
  @state() private toasts: Toast[] = [];

  static override styles = [
    base,
    iconStyles,
    css`
      :host {
        /* Level 3 — the stack's own corner of the screen, and one toast in it.
           The inset is named once and the width leans on it, so moving the stack
           in from the edge keeps it clear of the opposite one too. */
        --gq-toast-inset: var(--gq-space-lg);
        --gq-toast-max-width: 380px;
        --gq-toast-gap: var(--gq-space-sm);
        --gq-toast-padding: var(--gq-pad-control);
        --gq-toast-radius: var(--gq-radius-3xl);
        --gq-toast-bg: var(--gq-color-surface-raised);
        --gq-toast-color: var(--gq-color-on-surface-raised);
        --gq-toast-font-size: var(--gq-font-size-body-lg);
        --gq-toast-border-width: var(--gq-border-width-emphasis);
        --gq-toast-border-color: var(--gq-color-text-muted);
        --gq-toast-border-color-error: var(--gq-color-danger);
        --gq-toast-border-color-notice: var(--gq-color-success);
        --gq-toast-shadow: var(--gq-shadow-md);
        --gq-toast-close-color: var(--gq-color-text-muted);
        --gq-toast-close-color-hover: var(--gq-color-text);

        position: fixed;
        right: var(--gq-toast-inset);
        bottom: var(--gq-toast-inset);
        z-index: var(--gq-z-toast);
        /* The stack is a strip down the side of the screen: it must not swallow
           clicks meant for the map behind it, only for the toasts themselves. */
        pointer-events: none;
        max-width: min(var(--gq-toast-max-width), calc(100vw - 2 * var(--gq-toast-inset)));
      }
      .stack {
        display: flex;
        flex-direction: column;
        gap: var(--gq-toast-gap);
      }
      .toast {
        pointer-events: auto;
        display: flex;
        align-items: flex-start;
        gap: var(--gq-space-md);
        padding: var(--gq-toast-padding);
        border-radius: var(--gq-toast-radius);
        /* The tone goes all the way round: a toast lands on whatever is behind it,
           and a frame is what separates it from that — a single coloured edge left
           the other three reading as part of the page. */
        border: var(--gq-toast-border-width) solid var(--gq-toast-border-color);
        background: var(--gq-toast-bg);
        color: var(--gq-toast-color);
        font-size: var(--gq-toast-font-size);
        box-shadow: var(--gq-toast-shadow);
        animation: appear var(--gq-duration-enter) var(--gq-easing-out);
      }
      .toast.error {
        border-color: var(--gq-toast-border-color-error);
      }
      .toast.notice {
        border-color: var(--gq-toast-border-color-notice);
      }
      .text {
        flex: 1;
      }
      .close {
        font: inherit;
        line-height: var(--gq-line-height-flat);
        cursor: pointer;
        background: none;
        border: none;
        padding: 0;
        color: var(--gq-toast-close-color);
      }
      .close:hover {
        color: var(--gq-toast-close-color-hover);
      }
      @keyframes appear {
        from {
          opacity: 0;
          transform: translateY(var(--gq-space-sm));
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .toast {
          animation: none;
        }
      }
    `,
  ];

  /** Add one, and forget it again on its own. */
  show(message: string, kind: ToastKind): void {
    const item: Toast = {
      id: ++seq,
      message,
      kind,
      timer: null,
      remaining: LIFETIME_MS[kind],
      startedAt: 0,
    };
    this.toasts = [...this.toasts, item];
    this.resume(item);
  }

  private dismiss(item: Toast): void {
    this.pause(item);
    this.toasts = this.toasts.filter((t) => t !== item);
  }

  /** Stop the countdown: the toast is being read, or aimed at. */
  private pause(item: Toast): void {
    if (item.timer === null) return;
    clearTimeout(item.timer);
    item.timer = null;
    item.remaining -= performance.now() - item.startedAt;
  }

  private resume(item: Toast): void {
    if (item.timer !== null) return;
    item.startedAt = performance.now();
    item.timer = window.setTimeout(() => this.dismiss(item), Math.max(0, item.remaining));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const item of this.toasts) this.pause(item);
  }

  override render() {
    // One live region for the whole stack, announced as a whole: see the note at
    // the top of this file for why nothing inside it carries a role of its own.
    return html`
      <div class="stack" aria-live="polite" aria-atomic="true">
        ${repeat(
          this.toasts,
          (t) => t.id,
          (t) => html`
            <div
              class="toast ${t.kind}"
              tabindex="0"
              @mouseenter=${() => this.pause(t)}
              @mouseleave=${() => this.resume(t)}
              @focusin=${() => this.pause(t)}
              @focusout=${() => this.resume(t)}
            >
              <span class="text"
                ><span class="sr-only">${KIND_LABEL[t.kind]} : </span>${t.message}</span
              >
              <button
                class="close"
                title="Fermer cette notification"
                aria-label="Fermer cette notification"
                @click=${() => this.dismiss(t)}
              >
                ${icon("close")}
              </button>
            </div>
          `,
        )}
      </div>
    `;
  }
}

let host: GqToasts | null = null;

/** The one stack, created on first use. */
function toastHost(): GqToasts {
  if (!host?.isConnected) {
    host = document.createElement("gq-toasts");
    document.body.append(host);
  }
  return host;
}

/** Say something that belongs to no form. */
export function toast(message: string, kind: ToastKind = "error"): void {
  toastHost().show(message, kind);
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-toasts": GqToasts;
  }
}
