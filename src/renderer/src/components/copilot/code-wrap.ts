import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'taskmaster:code-wrap'

const listeners = new Set<() => void>()
let current: boolean = readStoredCodeWrap()

function readStoredCodeWrap(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function setCodeWrap(wrap: boolean): void {
  if (wrap === current) return
  current = wrap
  try {
    window.localStorage.setItem(STORAGE_KEY, wrap ? 'true' : 'false')
  } catch {
    // Ignore storage failures so toggling still works in-memory.
  }
  listeners.forEach((listener) => listener())
}

export function toggleCodeWrap(): void {
  setCodeWrap(!current)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Shared line-wrap preference for markdown code blocks. */
export function useCodeWrap(): boolean {
  return useSyncExternalStore(subscribe, () => current)
}
