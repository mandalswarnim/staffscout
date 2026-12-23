// Moving a venue on the Progress board: show it in its new stage straight away, then tell the
// server. No React or DOM here, so the rules can be tested.

import type { Lead } from "../../lib/types.ts";

type Status = Lead["status"];
type Row = { id: string; status: Status; contactedAt?: string };
/** Stages asked for that the server has not yet answered, by venue. */
export type Moves = ReadonlyMap<string, Status>;

/** The rows as they will look once the moves have happened. */
export function applyMoves<T extends Row>(rows: T[], moves: Moves): T[] {
  if (!moves.size) return rows;
  return rows.map((row) => {
    const status = moves.get(row.id);
    if (!status || status === row.status) return row;
    // Newly contacted restarts the follow-up clock, so an old reminder mustn't show.
    return { ...row, status, ...(status === "contacted" && { contactedAt: undefined }) };
  });
}

/**
 * `send` asks the server; `confirm` writes an accepted stage into the shared data. Moves of one
 * venue are sent one at a time, so the server applies them in the order they were made.
 */
export function createMover(
  send: (id: string, status: Status) => Promise<boolean>,
  confirm: (id: string, status: Status) => void,
) {
  let moves: Moves = new Map();
  const last = new Map<string, Promise<boolean>>();
  const listeners = new Set<() => void>();

  function set(id: string, status?: Status) {
    const next = new Map(moves);
    if (status) next.set(id, status);
    else next.delete(id);
    moves = next;
    listeners.forEach((notify) => notify());
  }

  /** Resolves to false only when this venue had to be put back. */
  function move(id: string, status: Status): Promise<boolean> {
    set(id, status);
    const turn: Promise<boolean> = (last.get(id) ?? Promise.resolve(true)).then(async () => {
      const ok = await send(id, status).catch(() => false);
      if (ok) confirm(id, status);
      // A later move of the same venue decides what shows.
      if (last.get(id) !== turn) return true;
      last.delete(id);
      set(id);
      return ok;
    });
    last.set(id, turn);
    return turn;
  }

  return {
    move,
    read: () => moves,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => void listeners.delete(notify);
    },
  };
}
