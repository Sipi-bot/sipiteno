import { AsyncLocalStorage } from "node:async_hooks";

// Deadline-checked tools poll a known transaction until 27 s from request start.
export const receiptPollContext = new AsyncLocalStorage();
