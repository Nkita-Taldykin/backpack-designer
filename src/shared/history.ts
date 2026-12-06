const HISTORY_LIMIT = 50

export type HistoryState<T> = {
  past: T[]
  present: T
  future: T[]
}

export function historyFrom<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [] }
}

export function historyPush<T>(state: HistoryState<T>, next: T): HistoryState<T> {
  if (Object.is(state.present, next)) return state
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  }
}

export function historyUndo<T>(state: HistoryState<T>): HistoryState<T> {
  const previous = state.past[state.past.length - 1]
  if (previous === undefined) return state
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  }
}

export function historyRedo<T>(state: HistoryState<T>): HistoryState<T> {
  const next = state.future[0]
  if (next === undefined) return state
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  }
}
