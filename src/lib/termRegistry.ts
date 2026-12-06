import { ExitDetector } from "./exitDetect";

/** Live xterm handles, kept outside React so MultiExec / macros can reach any tab. */
export interface TermHandle {
  focus(): void;
  fit(): void;
  paste(text: string): void;
  clear(): void;
  updateTypography?(fontFamily: string, fontSize?: number): void;
  detector: ExitDetector;
}

const handles = new Map<string, TermHandle>();
const pendingFits = new Set<string>();
const priorityFits = new Set<string>();
let fitRafId: number | null = null;

let lastDimensions: { cols: number; rows: number } = { cols: 120, rows: 35 };

/**
 * Processes queued terminal fits within an ~8ms frame budget (max 2 terminals per frame)
 * so toggling MultiExec or resizing the window with 10-30 open servers never freezes the UI.
 */
function flushPendingFits() {
  fitRafId = null;
  const start = typeof performance !== "undefined" ? performance.now() : Date.now();
  let fitted = 0;

  while ((priorityFits.size > 0 || pendingFits.size > 0) && fitted < 2) {
    let nextId: string | undefined;
    if (priorityFits.size > 0) {
      nextId = priorityFits.values().next().value;
      if (nextId !== undefined) {
        priorityFits.delete(nextId);
        pendingFits.delete(nextId);
      }
    } else {
      nextId = pendingFits.values().next().value;
      if (nextId !== undefined) {
        pendingFits.delete(nextId);
      }
    }
    if (nextId === undefined) break;

    handles.get(nextId)?.fit();
    fitted++;

    const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
    if (elapsed >= 4) break;
  }

  if (priorityFits.size > 0 || pendingFits.size > 0) {
    fitRafId = requestAnimationFrame(flushPendingFits);
  }
}

export const termRegistry = {
  set(tabId: string, h: TermHandle) {
    handles.set(tabId, h);
  },
  get(tabId: string) {
    return handles.get(tabId);
  },
  delete(tabId: string) {
    handles.delete(tabId);
    pendingFits.delete(tabId);
    priorityFits.delete(tabId);
  },
  scheduleFit(tabId: string, priority = false) {
    if (!handles.has(tabId)) return;
    if (priority) {
      priorityFits.add(tabId);
    } else {
      pendingFits.add(tabId);
    }
    if (fitRafId === null && typeof requestAnimationFrame !== "undefined") {
      fitRafId = requestAnimationFrame(flushPendingFits);
    }
  },
  fitAll() {
    handles.forEach((_, id) => this.scheduleFit(id));
  },
  updateTypographyAll(fontFamily: string, fontSize?: number) {
    handles.forEach((h) => {
      try {
        h.updateTypography?.(fontFamily, fontSize);
      } catch (err) {
        console.warn("Failed to update typography for terminal:", err);
      }
    });
  },
  setDimensions(cols: number, rows: number) {
    if (cols >= 40 && rows >= 10) {
      lastDimensions = { cols, rows };
    }
  },
  getDimensions(): { cols: number; rows: number } {
    return { ...lastDimensions };
  },
};
