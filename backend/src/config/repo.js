/**
 * Selección del módulo de almacenamiento (PostgreSQL o memoria).
 */
import * as memory from "../storage.js";
import * as db from "../storageDb.js";
import { useDb } from "./index.js";

export const repo = useDb ? db : memory;

/** Envuelve una función del repo en una Promise para unificar sync/async */
export const call = (fn, ...args) => Promise.resolve(fn(...args));
