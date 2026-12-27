"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { FlowError } from "./errors";

let now = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => {
    now = Date.now();
    listeners.forEach((notify) => notify());
  }, 1_000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** The time, updated every second. Zero while the page is loading. */
export const useNow = () => useSyncExternalStore(subscribe, () => (now ||= Date.now()), () => 0);

export type ActionStatus = { kind: "idle" } | { kind: "loading" } | { kind: "success" | "error"; message: string };

/** Tracks one button's progress and ignores repeat presses while it is working. */
export function useAction() {
  const [status, setStatus] = useState<ActionStatus>({ kind: "idle" });
  const working = useRef(false);
  const run = useCallback(async (action: () => Promise<string>) => {
    if (working.current) return;
    working.current = true;
    setStatus({ kind: "loading" });
    try {
      setStatus({ kind: "success", message: await action() });
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof FlowError ? error.message : "Something went wrong. Check your wallet's activity before you try again." });
    } finally {
      working.current = false;
    }
  }, []);
  const clear = useCallback(() => setStatus((current) => (current.kind === "loading" ? current : { kind: "idle" })), []);
  return { status, busy: status.kind === "loading", run, clear };
}
