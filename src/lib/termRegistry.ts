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
};
