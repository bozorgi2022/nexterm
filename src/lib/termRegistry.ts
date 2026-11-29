import { ExitDetector } from "./exitDetect";

/** Live xterm handles, kept outside React so MultiExec / macros can reach any tab. */
export interface TermHandle {
  focus(): void;
  fit(): void;
  paste(text: string): void;
  clear(): void;
  detector: ExitDetector;
}

const handles = new Map<string, TermHandle>();

let lastDimensions: { cols: number; rows: number } = { cols: 120, rows: 35 };

export const termRegistry = {
  set(tabId: string, h: TermHandle) {
    handles.set(tabId, h);
  },
  get(tabId: string) {
    return handles.get(tabId);
  },
  delete(tabId: string) {
    handles.delete(tabId);
  },
  fitAll() {
    handles.forEach((h) => h.fit());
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
