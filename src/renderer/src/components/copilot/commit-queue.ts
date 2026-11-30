import { useSyncExternalStore } from 'react'
import type {
  CopilotAgentMode,
  CopilotSendInput,
  CopilotStartResult,
  ThreadCommitPhase,
  ThreadCommitResult
} from '../../../../shared/app-types'
import {
  attachmentMarker,
  expandPastedText,
  withUniqueNames,
  type DraftAttachment
} from './attachment-markers'
import type { CommitButtonAction } from './CommitButton'
import { updateSessionDraft, type Draft } from './session-drafts'

export type CommitQueuedMessage = {
  id: string
  /** Raw composer prompt (with attachment markers intact) so failure restores it losslessly. */
  prompt: string
  attachments: DraftAttachment[]
  agentMode: CopilotAgentMode
  draftAgentMode: CopilotAgentMode | null
  skipAutoCompact: boolean
  /** Preview shown in PendingMessages. */
  text: string
}

export type ActiveThreadCommit = {
  action: CommitButtonAction
  phase: ThreadCommitPhase
}

export type ThreadCommitQueueState = {
  active: ActiveThreadCommit | null
  queued: CommitQueuedMessage[]
  error: string | null
  flushing: boolean
}

export type CommitViewHandlers = {
  onCommitSettled: (result: ThreadCommitResult) => void
  beforeFlushedSend: () => number
  onFlushedSend: (result: CopilotStartResult, revision: number) => void
}

const EMPTY_STATE: ThreadCommitQueueState = {
  active: null,
  queued: [],
  error: null,
  flushing: false
}

const states = new Map<string, ThreadCommitQueueState>()
const handlers = new Map<string, CommitViewHandlers>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const notify = (): void => {
  listeners.forEach((listener) => listener())
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

function getState(threadId: string): ThreadCommitQueueState {
  return states.get(threadId) ?? EMPTY_STATE
}

function setState(
  threadId: string,
  update: (current: ThreadCommitQueueState) => ThreadCommitQueueState
): ThreadCommitQueueState {
  const previous = getState(threadId)
  const next = update(previous)
  if (!next.active && next.queued.length === 0 && next.error === null && !next.flushing) {
    states.delete(threadId)
    notify()
    return EMPTY_STATE
  }
  states.set(threadId, next)
  notify()
  return next
}

/**
 * Merges cancelled queued prompts ahead of any text already in the composer so nothing is lost
 * and duplicate attachment names are kept distinct.
 */
export function mergeCancelledIntoDraft(cancelled: CommitQueuedMessage[], current: Draft): Draft {
  const chunks: Array<{ prompt: string; attachments: DraftAttachment[] }> = [
    ...cancelled.map((item) => ({ prompt: item.prompt, attachments: item.attachments })),
    ...(current.prompt || current.attachments.length
      ? [{ prompt: current.prompt, attachments: current.attachments }]
      : [])
  ]

  let mergedPrompt = ''
  const mergedAttachments: DraftAttachment[] = []

  for (const chunk of chunks) {
    const renamed = withUniqueNames(chunk.attachments, mergedAttachments)
    let chunkPrompt = chunk.prompt
    for (let index = 0; index < chunk.attachments.length; index++) {
      const originalName = chunk.attachments[index].displayName
      const nextName = renamed[index].displayName
      if (originalName !== nextName) {
        chunkPrompt = chunkPrompt.replaceAll(
          attachmentMarker(originalName),
          attachmentMarker(nextName)
        )
      }
    }
    if (chunkPrompt) {
      mergedPrompt = mergedPrompt ? `${mergedPrompt}\n\n${chunkPrompt}` : chunkPrompt
    }
    mergedAttachments.push(...renamed)
  }

  return {
    prompt: mergedPrompt,
    attachments: mergedAttachments,
    agentMode: current.agentMode ?? cancelled[0]?.draftAgentMode ?? null,
    skipAutoCompact: Boolean(
      current.skipAutoCompact || cancelled.some((item) => item.skipAutoCompact)
    )
  }
}

function restoreQueuedToDraft(threadId: string, cancelled: CommitQueuedMessage[]): void {
  if (!cancelled.length) return
  updateSessionDraft(threadId, (current) => mergeCancelledIntoDraft(cancelled, current))
}

export function useThreadCommitQueue(threadId: string | null): ThreadCommitQueueState {
  return useSyncExternalStore(subscribe, () => (threadId ? getState(threadId) : EMPTY_STATE))
}

export function registerCommitViewHandlers(
  threadId: string,
  viewHandlers: CommitViewHandlers
): () => void {
  handlers.set(threadId, viewHandlers)
  return () => {
    if (handlers.get(threadId) === viewHandlers) handlers.delete(threadId)
  }
}

export function enqueueCommitMessage(threadId: string, item: CommitQueuedMessage): void {
  setState(threadId, (current) => ({
    ...current,
    queued: [...current.queued, item]
  }))
}

export function cancelCommitQueued(threadId: string, queuedId: string): boolean {
  const current = getState(threadId)
  if (!current.queued.some((item) => item.id === queuedId)) return false
  setState(threadId, (state) => ({
    ...state,
    queued: state.queued.filter((item) => item.id !== queuedId)
  }))
  return true
}

export function updateThreadCommitPhase(threadId: string, phase: ThreadCommitPhase): void {
  const current = states.get(threadId)
  if (!current?.active || current.active.phase === phase) return
  setState(threadId, (state) =>
    state.active ? { ...state, active: { ...state.active, phase } } : state
  )
}

export function clearCommitError(threadId: string): void {
  if (!states.get(threadId)?.error) return
  setState(threadId, (state) => ({ ...state, error: null }))
}

export async function flushCommitQueue(
  threadId: string,
  send: (input: CopilotSendInput) => Promise<CopilotStartResult>
): Promise<void> {
  const current = getState(threadId)
  if (current.active || current.flushing || !current.queued.length) return

  const pending = current.queued
  setState(threadId, (state) => ({
    ...state,
    queued: [],
    error: null,
    flushing: true
  }))

  let failureError: string | null = null
  let failedIndex = -1
  try {
    for (let index = 0; index < pending.length; index++) {
      const item = pending[index]
      const expanded = expandPastedText(item.prompt, item.attachments)
      const view = handlers.get(threadId)
      const revision = view?.beforeFlushedSend() ?? 0
      let result: CopilotStartResult
      try {
        result = await send({
          threadId,
          prompt: expanded.prompt.trim(),
          attachments: expanded.attachments,
          ...(expanded.pastedTexts.length ? { pastedTexts: expanded.pastedTexts } : {}),
          agentMode: item.agentMode,
          ...(index === 0 && item.skipAutoCompact ? { skipAutoCompact: true } : {}),
          ...(index > 0 ? { delivery: 'queue' as const } : {})
        })
      } catch (cause) {
        failureError = errorMessage(cause)
        failedIndex = index
        break
      }
      handlers.get(threadId)?.onFlushedSend(result, revision)
      if (!result.ok) {
        failureError = result.error ?? 'Copilot could not complete that action.'
        failedIndex = index
        break
      }
    }
  } finally {
    if (failedIndex >= 0) {
      restoreQueuedToDraft(threadId, pending.slice(failedIndex))
    }
    setState(threadId, (state) => ({
      ...state,
      flushing: false,
      error: failureError ?? state.error
    }))
  }
}

export async function startThreadCommit(
  threadId: string,
  action: CommitButtonAction,
  execute: () => Promise<ThreadCommitResult>,
  send: (input: CopilotSendInput) => Promise<CopilotStartResult>
): Promise<void> {
  const current = getState(threadId)
  if (current.active || current.flushing) return

  setState(threadId, (state) => ({
    ...state,
    active: { action, phase: action === 'push' ? 'pushing' : 'generating' },
    error: null
  }))

  let result: ThreadCommitResult
  try {
    result = await execute()
  } catch (cause) {
    result = { ok: false, error: errorMessage(cause) }
  }

  const cancelled = result.ok ? [] : getState(threadId).queued
  setState(threadId, (state) => ({
    ...state,
    active: null,
    queued: result.ok ? state.queued : [],
    error: result.ok
      ? state.error
      : (result.error ??
        (action === 'push' ? 'Could not push the commits.' : 'Could not commit the changes.'))
  }))

  handlers.get(threadId)?.onCommitSettled(result)

  if (!result.ok) {
    restoreQueuedToDraft(threadId, cancelled)
    return
  }

  if (getState(threadId).queued.length > 0) {
    await flushCommitQueue(threadId, send)
  }
}
