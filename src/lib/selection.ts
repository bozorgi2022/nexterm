export interface SelectionState {
  selected: Set<string>;
  anchor: string | null;
}

export interface ClickModifiers {
  ctrl: boolean;
  shift: boolean;
  /** Checkbox clicks toggle like Ctrl+Click. */
  toggle?: boolean;
}

/** Explorer-style selection: click = single, Ctrl = toggle, Shift = range from anchor. */
export function clickSelect(state: SelectionState, id: string, mods: ClickModifiers, ordered: string[]): SelectionState {
  if (mods.shift && state.anchor && ordered.includes(state.anchor)) {
    const a = ordered.indexOf(state.anchor);
    const b = ordered.indexOf(id);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const range = ordered.slice(lo, hi + 1);
    const selected = mods.ctrl ? new Set([...state.selected, ...range]) : new Set(range);
    return { selected, anchor: state.anchor };
  }
  if (mods.ctrl || mods.toggle) {
    const selected = new Set(state.selected);
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    return { selected, anchor: id };
  }
  return { selected: new Set([id]), anchor: id };
}

/** Toggle a whole group (folder): if all are selected, deselect them; otherwise add them. */
export function toggleGroup(state: SelectionState, ids: string[]): SelectionState {
  const all = ids.length > 0 && ids.every((id) => state.selected.has(id));
  const selected = new Set(state.selected);
  for (const id of ids) {
    if (all) selected.delete(id);
    else selected.add(id);
  }
  return { selected, anchor: state.anchor };
}
