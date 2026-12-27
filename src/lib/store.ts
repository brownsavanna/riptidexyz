"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { SITE } from "@/config/site";
import { CREDITS, DEMO_TIMING, OPERATORS, STATE_VERSION, createSampleState } from "@/data/mockData";
import { FlowError, tick } from "./engine";
import { isActivityTotals, totalsOf } from "./totals";
import { CREDIT_SYMBOLS, type AppState } from "./types";

/**
 * The prototype's stand-in for a backend. State lives in this browser only. To connect real services, replace
 * `perform` and the state source; the screens do not need to change.
 */
export type SignInMethod = "passkey" | "email" | "wallet" | "sample";
export interface Session {
  method: SignInMethod;
  label: string;
}

const APP_KEY = `${SITE.slug}:state`;
const SESSION_KEY = `${SITE.slug}:session`;

let app: AppState | null = null;
let session: Session | null = null;
let now = 0;
let failNextAction = false;
let failNextHealthCheck = false;
/** Goes up on every reset, so an action that began before a reset cannot change the fresh data. */
let resets = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked. The prototype keeps working until the page is closed.
  }
}

function isAppState(value: unknown): value is AppState {
  const state = value as AppState | null;
  return (
    state?.version === STATE_VERSION &&
    Array.isArray(state.activity) &&
    Array.isArray(state.rentals) &&
    state.rentals.every((rental) => rental.credit in CREDITS && OPERATORS.some((operator) => operator.id === rental.operatorId)) &&
    typeof state.balances?.usdg === "number" &&
    CREDIT_SYMBOLS.every((symbol) => typeof state.vaults?.[symbol]?.reserve === "number" && typeof state.balances.credits?.[symbol] === "number")
  );
}

/** Data saved before the running totals existed starts them from its activity list. */
const withTotals = (state: AppState): AppState => (isActivityTotals(state.totals) ? state : { ...state, totals: totalsOf(state.activity) });

function isSession(value: unknown): value is Session {
  return typeof (value as Session | null)?.label === "string" && typeof (value as Session | null)?.method === "string";
}

function load() {
  now = Date.now();
  const savedApp = read(APP_KEY);
  const savedSession = read(SESSION_KEY);
  app = tick(isAppState(savedApp) ? withTotals(savedApp) : createSampleState(now), now);
  session = isSession(savedSession) ? savedSession : null;
  write(APP_KEY, app);
}

function setApp(next: AppState) {
  if (next === app) return;
  app = next;
  write(APP_KEY, next);
}

function advance() {
  now = Date.now();
  if (app) setApp(tick(app, now));
  emit();
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === APP_KEY || event.key === SESSION_KEY) {
    load();
    emit();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(advance, 1_000);
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getApp() {
  if (!app) load();
  return app;
}

/** Null while the page is loading. Screens show a loading state until it is ready. */
export const useAppState = () => useSyncExternalStore(subscribe, getApp, () => null);
export const useSession = () => useSyncExternalStore(subscribe, () => (getApp(), session), () => null);
export const getSession = () => (getApp(), session);
export const useNow = () => useSyncExternalStore(subscribe, () => (getApp(), now), () => 0);
export const useFailNextAction = () => useSyncExternalStore(subscribe, () => failNextAction, () => false);
export const useFailNextHealthCheck = () => useSyncExternalStore(subscribe, () => failNextHealthCheck, () => false);

export function setSession(next: Session | null) {
  session = next;
  write(SESSION_KEY, next);
  emit();
}

export function setFailNextAction(value: boolean) {
  failNextAction = value;
  emit();
}

export function setFailNextHealthCheck(value: boolean) {
  failNextHealthCheck = value;
  emit();
}

export function resetSampleData() {
  resets += 1;
  now = Date.now();
  failNextAction = false;
  failNextHealthCheck = false;
  setApp(createSampleState(now));
  emit();
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Change<T> = (state: AppState, at: number) => { state: AppState; result: T };

/** The last action in line. Each new one waits for it, whether it worked or not. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs one change after a short, network-like delay. Changes run one at a time, in the order they were asked for, so
 * each one starts from the state the one before it saved. A failed change alters nothing.
 */
export function perform<T>(change: Change<T>): Promise<T> {
  const resetsWhenAsked = resets;
  const turn = queue.then(() => apply(change, resetsWhenAsked));
  queue = turn.catch(() => undefined);
  return turn;
}

async function apply<T>(change: Change<T>, resetsWhenAsked: number): Promise<T> {
  const stopIfReset = () => {
    if (resets !== resetsWhenAsked) throw new FlowError("The sample data was reset, so this was cancelled. Nothing was charged.");
  };
  stopIfReset();
  await wait(DEMO_TIMING.actionMs);
  stopIfReset();
  if (failNextAction) {
    setFailNextAction(false);
    throw new FlowError("The network did not confirm this in time. Nothing was charged. Please try again.");
  }
  now = Date.now();
  const { state, result } = change(getApp() ?? createSampleState(now), now);
  setApp(state);
  emit();
  return result;
}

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
      setStatus({ kind: "error", message: error instanceof FlowError ? error.message : "Something went wrong. Nothing was charged. Please try again." });
    } finally {
      working.current = false;
    }
  }, []);
  const clear = useCallback(() => setStatus((current) => (current.kind === "loading" ? current : { kind: "idle" })), []);
  return { status, busy: status.kind === "loading", run, clear };
}
