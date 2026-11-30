import { describe, expect, it, vi } from 'vitest'
import type { CopilotSendInput, CopilotStartResult } from '../../../../shared/app-types'
import { attachmentMarker, type DraftAttachment } from './attachment-markers'
import {
  cancelCommitQueued,
  enqueueCommitMessage,
  mergeCancelledIntoDraft,
  startThreadCommit,
  type CommitQueuedMessage
} from './commit-queue'
import { updateSessionDraft, type Draft } from './session-drafts'

const emptyDraft: Draft = {
  prompt: '',
  attachments: [],
  agentMode: null,
  skipAutoCompact: false
}

const fileAttachment = (id: string, displayName: string): DraftAttachment => ({
  id,
  type: 'file',
  path: `/tmp/${displayName}`,
  displayName
})

const queuedItem = (
  id: string,
  prompt: string,
  overrides: Partial<CommitQueuedMessage> = {}
): CommitQueuedMessage => ({
  id,
  prompt,
  attachments: [],
  agentMode: 'interactive',
  draftAgentMode: null,
  skipAutoCompact: false,
  text: prompt,
  ...overrides
})

describe('mergeCancelledIntoDraft', () => {
  it('restores cancelled prompts ahead of newer input and deduplicates attachment names', () => {
    const firstFile = fileAttachment('a', 'notes.txt')
    const secondFile = fileAttachment('b', 'notes.txt')
    const currentFile = fileAttachment('c', 'notes.txt')

    const merged = mergeCancelledIntoDraft(
      [
        queuedItem('q1', `Check ${attachmentMarker('notes.txt')}`, {
          attachments: [firstFile],
          draftAgentMode: 'plan',
          skipAutoCompact: true
        }),
        queuedItem('q2', `Compare ${attachmentMarker('notes.txt')}`, {
          attachments: [secondFile]
        })
      ],
      {
        prompt: `Also ${attachmentMarker('notes.txt')}`,
        attachments: [currentFile],
        agentMode: null,
        skipAutoCompact: false
      }
    )

    expect(merged.prompt).toBe(
      `Check ${attachmentMarker('notes.txt')}\n\n` +
        `Compare ${attachmentMarker('notes (2).txt')}\n\n` +
        `Also ${attachmentMarker('notes (3).txt')}`
    )
    expect(merged.attachments.map((item) => item.displayName)).toEqual([
      'notes.txt',
      'notes (2).txt',
      'notes (3).txt'
    ])
    expect(merged.agentMode).toBe('plan')
    expect(merged.skipAutoCompact).toBe(true)
  })

  it('restores directly into an empty draft without extra blank lines', () => {
    const merged = mergeCancelledIntoDraft([queuedItem('q1', 'Run tests')], emptyDraft)
    expect(merged.prompt).toBe('Run tests')
    expect(merged.attachments).toEqual([])
  })
})

describe('startThreadCommit', () => {
  it('flushes multiple queued prompts in order on success', async () => {
    const threadId = 'commit-queue-flush-test'
    updateSessionDraft(threadId, () => emptyDraft)

    let finishCommit!: (result: { ok: boolean; committed?: boolean }) => void
    const send = vi.fn(async (): Promise<CopilotStartResult> => ({
      ok: true
    })) as unknown as ReturnType<
      typeof vi.fn<(input: CopilotSendInput) => Promise<CopilotStartResult>>
    >

    const running = startThreadCommit(
      threadId,
      'commit',
      () => new Promise((resolve) => (finishCommit = resolve)),
      send
    )

    enqueueCommitMessage(threadId, queuedItem('q1', 'First follow-up', { skipAutoCompact: true }))
    enqueueCommitMessage(threadId, queuedItem('q2', 'Dropped follow-up'))
    enqueueCommitMessage(threadId, queuedItem('q3', 'Second follow-up'))
    expect(cancelCommitQueued(threadId, 'q2')).toBe(true)

    finishCommit({ ok: true, committed: true })
    await running

    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0][0]).toMatchObject({
      threadId,
      prompt: 'First follow-up',
      skipAutoCompact: true
    })
    expect(send.mock.calls[0][0].delivery).toBeUndefined()
    expect(send.mock.calls[1][0]).toMatchObject({
      threadId,
      prompt: 'Second follow-up',
      delivery: 'queue'
    })
  })

  it('cancels queued prompts and restores them to the draft when commit fails', async () => {
    const threadId = 'commit-queue-fail-test'
    updateSessionDraft(threadId, () => emptyDraft)

    let finishCommit!: (result: { ok: boolean; error?: string }) => void
    const send = vi.fn(async (): Promise<CopilotStartResult> => ({
      ok: true
    })) as unknown as ReturnType<
      typeof vi.fn<(input: CopilotSendInput) => Promise<CopilotStartResult>>
    >

    const running = startThreadCommit(
      threadId,
      'push',
      () => new Promise((resolve) => (finishCommit = resolve)),
      send
    )

    enqueueCommitMessage(threadId, queuedItem('q1', 'Queued prompt'))
    updateSessionDraft(threadId, () => ({ ...emptyDraft, prompt: 'More notes' }))

    finishCommit({ ok: false, error: 'Push rejected' })
    await running

    expect(send).not.toHaveBeenCalled()
    let restored: Draft = emptyDraft
    updateSessionDraft(threadId, (current) => {
      restored = current
      return current
    })
    expect(restored.prompt).toBe('Queued prompt\n\nMore notes')
    updateSessionDraft(threadId, () => emptyDraft)
  })
})
