// Tracks what the user types so a tab can be closed automatically when the
// remote side disconnects right after `exit` / `logout` / `quit` / Ctrl+D —
// even on devices that drop TCP instead of closing the SSH channel cleanly.

const EXIT_WORDS = /^(exit|logout|quit|bye|lo|logoff)$/i;
const WINDOW_MS = 8000;

export class ExitDetector {
  private line = "";
  private requestedAt: number | null = null;

  /** Feed raw input sent to the remote (xterm onData). */
  feed(data: string, now = Date.now()): void {
    for (const ch of data) {
      if (ch === "\r" || ch === "\n") {
        if (EXIT_WORDS.test(this.line.trim())) this.requestedAt = now;
        this.line = "";
      } else if (ch === "\x04") {
        if (this.line === "") this.requestedAt = now;
      } else if (ch === "\x7f" || ch === "\b") {
        this.line = this.line.slice(0, -1);
      } else if (ch === "\x03" || ch === "\x15") {
        this.line = "";
      } else if (ch === "\x1b") {
        // Arrow keys / history recall make the typed line unknowable.
        this.line = "\u0000";
      } else if (ch >= " ") {
        this.line += ch;
      }
    }
  }

  /** The line typed so far (\u0000 = unknown after history recall). */
  currentLine(): string {
    return this.line;
  }

  /** True if an exit command was sent recently. */
  exitRequested(now = Date.now()): boolean {
    return this.requestedAt !== null && now - this.requestedAt < WINDOW_MS;
  }
}

/** Should the tab close itself for this disconnect? */
export function shouldAutoClose(clean: boolean, detector: ExitDetector, autoCloseEnabled: boolean, now = Date.now()): boolean {
  if (!autoCloseEnabled) return false;
  return clean || detector.exitRequested(now);
}
