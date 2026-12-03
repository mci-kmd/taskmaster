import type { Tool, ToolInvocation, ToolResultObject } from '@github/copilot-sdk'
import { describe, expect, it, vi } from 'vitest'
import type { PersistedThread, ThreadWorkItem } from '../../shared/app-types'
import {
  createThreadTools,
  THREAD_TOOL_NAMES,
  type ThreadCheckoutMoveOutcome
} from './thread-tools'

function setup(workItems?: ThreadWorkItem[]): {
  thread: PersistedThread
  onThreadChanged: ReturnType<typeof vi.fn>
  snoozeThread: ReturnType<typeof vi.fn>
  moveCheckout: ReturnType<typeof vi.fn>
  call: (name: string, args: unknown) => ToolResultObject
  tools: Tool[]
} {
  const thread: PersistedThread = {
    id: 'thread-1',
    repositoryId: 'repo-1',
    customTitle: null,
    latestCopilotTitle: null,
    lastUserMessage: null,
    mode: 'active-branch',
    branchName: 'main',
    worktreePath: null,
    resumeSessionId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    lastActivityAt: '2026-01-01T00:00:00.000Z',
    ...(workItems ? { workItems } : {})
  }
  const onThreadChanged = vi.fn()
  const snoozeThread = vi.fn((until: Date): string | null => {
    thread.snoozedUntil = until.toISOString()
    return null
  })
  const moveCheckout = vi.fn(
    async (kind: 'branch' | 'worktree', branchName?: string): Promise<ThreadCheckoutMoveOutcome> =>
      branchName === 'taken'
        ? { ok: false, error: 'Branch is taken.' }
        : {
            ok: true,
            kind,
            branchName: branchName ?? 'login-fix',
            previousCwd: '/repo',
            cwd: kind === 'worktree' ? '/repo.worktrees/login-fix' : '/repo',
            outcome: 'created',
            carriedChanges: true,
            leftChanges: false,
            sessionMoved: true
          }
  )
  const tools = createThreadTools({
    resolveThread: () => thread,
    settleThread: () => {
      thread.settledAt = '2026-02-01T00:00:00.000Z'
      return true
    },
    snoozeThread,
    setWorkItems: (items) => {
      if (items.length > 0) thread.workItems = items
      else delete thread.workItems
      return true
    },
    findTask: (number) =>
      number === 12
        ? { title: 'Fix login', status: 'open' }
        : number === 3
          ? { title: 'Old work', status: 'completed' }
          : undefined,
    setTaskNumbers: (numbers) => {
      if (numbers.length > 0) thread.taskNumbers = numbers
      else delete thread.taskNumbers
      return true
    },
    moveCheckout,
    onThreadChanged,
    // Wednesday 2026-01-14, 15:20 local time.
    now: () => new Date(2026, 0, 14, 15, 20)
  })
  const call = (name: string, args: unknown): ToolResultObject =>
    tools.find((tool) => tool.name === name)!.handler!(
      args,
      {} as ToolInvocation
    ) as ToolResultObject
  return { thread, onThreadChanged, snoozeThread, moveCheckout, call, tools }
}

function parse(result: ToolResultObject): Record<string, unknown> {
  expect(result.resultType).toBe('success')
  return JSON.parse(result.textResultForLlm) as Record<string, unknown>
}

const issue: ThreadWorkItem = {
  provider: 'github',
  url: 'https://github.com/octo/app/issues/12',
  container: 'octo/app',
  number: 12,
  title: 'Crash on start'
}

describe('thread tools', () => {
  it('moves the checkout and tells the agent where to work', async () => {
    const { call, moveCheckout, onThreadChanged } = setup()

    const moved = parse(await call(THREAD_TOOL_NAMES.moveCheckout, { kind: 'worktree' }))
    expect(moveCheckout).toHaveBeenCalledWith('worktree', undefined)
    expect(moved).toMatchObject({
      branch: 'login-fix',
      workingDirectory: '/repo.worktrees/login-fix'
    })
    expect(String(moved.notes)).toContain('Shells started earlier are still in /repo')
    expect(onThreadChanged).toHaveBeenCalledTimes(1)

    const failed = await call(THREAD_TOOL_NAMES.moveCheckout, {
      kind: 'branch',
      branchName: 'taken'
    })
    expect(failed).toMatchObject({ resultType: 'failure', error: 'Branch is taken.' })
    expect((await call(THREAD_TOOL_NAMES.moveCheckout, { kind: 'tag' })).resultType).toBe('failure')
    expect(onThreadChanged).toHaveBeenCalledTimes(1)
  })
  it('only settles when asked, and says so in the description', () => {
    const { tools, thread, call, onThreadChanged } = setup()
    expect(tools.map((tool) => tool.name)).toEqual(Object.values(THREAD_TOOL_NAMES))
    const settle = tools.find((tool) => tool.name === THREAD_TOOL_NAMES.settle)!
    expect(settle.description).toContain('NEVER call this on your own initiative')
    expect(settle.description).toContain('explicitly asked')

    expect(parse(call(THREAD_TOOL_NAMES.settle, {})).message).toBe('Resolved this thread.')
    expect(thread.settledAt).toBe('2026-02-01T00:00:00.000Z')
    expect(onThreadChanged).toHaveBeenCalledTimes(1)
    expect(parse(call(THREAD_TOOL_NAMES.settle, {})).message).toBe(
      'This thread is already resolved.'
    )
    expect(onThreadChanged).toHaveBeenCalledTimes(1)
  })

  it('snoozes only when asked, using the menu presets or a custom time', () => {
    const { tools, thread, call, onThreadChanged, snoozeThread } = setup()
    const snooze = tools.find((tool) => tool.name === THREAD_TOOL_NAMES.snooze)!
    expect(snooze.description).toContain('NEVER call this on your own initiative')
    expect(snooze.description).toContain('next Monday at 08:00')

    const nextWeek = parse(call(THREAD_TOOL_NAMES.snooze, { preset: 'next-week' }))
    expect(nextWeek.snoozedUntil).toBe(new Date(2026, 0, 19, 8, 0).toISOString())
    expect(thread.snoozedUntil).toBe(new Date(2026, 0, 19, 8, 0).toISOString())
    expect(onThreadChanged).toHaveBeenCalledTimes(1)

    parse(call(THREAD_TOOL_NAMES.snooze, { preset: 'tomorrow' }))
    expect(thread.snoozedUntil).toBe(new Date(2026, 0, 15, 8, 0).toISOString())
    parse(call(THREAD_TOOL_NAMES.snooze, { preset: 'hour' }))
    expect(thread.snoozedUntil).toBe(new Date(2026, 0, 14, 16, 20).toISOString())
    parse(call(THREAD_TOOL_NAMES.snooze, { until: '2026-01-16T14:30' }))
    expect(thread.snoozedUntil).toBe(new Date(2026, 0, 16, 14, 30).toISOString())
    expect(snoozeThread).toHaveBeenCalledTimes(4)

    for (const args of [
      {},
      { preset: 'later' },
      { until: 'soon' },
      { preset: 'hour', until: '2026-01-16T14:30' }
    ]) {
      expect(call(THREAD_TOOL_NAMES.snooze, args).resultType).toBe('failure')
    }
    snoozeThread.mockReturnValueOnce('Pick a snooze time in the future.')
    const past = call(THREAD_TOOL_NAMES.snooze, { until: '2020-01-01T00:00' })
    expect(past.textResultForLlm).toBe('Pick a snooze time in the future.')
    expect(snoozeThread).toHaveBeenCalledTimes(5)
    expect(onThreadChanged).toHaveBeenCalledTimes(4)

    thread.settledAt = '2026-01-14T00:00:00.000Z'
    expect(call(THREAD_TOOL_NAMES.snooze, { preset: 'hour' }).resultType).toBe('failure')
    expect(snoozeThread).toHaveBeenCalledTimes(5)
  })

  it('tells the agent to link work items automatically', () => {
    const { tools } = setup()
    const link = tools.find((tool) => tool.name === THREAD_TOOL_NAMES.linkWorkItems)!
    expect(link.description).toContain('ALWAYS call this automatically')
    expect(link.description).toContain('cannot edit them by hand')
  })

  it('adds, updates and unlinks work items by canonical URL', () => {
    const { thread, call, onThreadChanged } = setup([issue])
    const added = parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        workItems: [
          { url: 'octo/app#12' },
          {
            url: 'https://dev.azure.com/contoso/My%20Project/_workitems/edit/345',
            title: ' Login '
          }
        ]
      })
    )
    expect(added.workItems).toEqual([
      { reference: 'octo/app#12', url: issue.url, title: 'Crash on start' },
      {
        reference: 'contoso/My Project#345',
        url: 'https://dev.azure.com/contoso/My%20Project/_workitems/edit/345',
        title: 'Login'
      }
    ])
    expect(onThreadChanged).toHaveBeenCalledTimes(1)

    parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        unlink: ['https://contoso.visualstudio.com/My%20Project/_workitems/edit/345']
      })
    )
    expect(thread.workItems).toEqual([issue])

    const replaced = parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        replace: true,
        workItems: [{ url: 'https://github.com/octo/app/pull/7/files' }]
      })
    )
    expect(replaced.workItems).toEqual([
      { reference: 'octo/app#7', url: 'https://github.com/octo/app/pull/7' }
    ])

    parse(call(THREAD_TOOL_NAMES.linkWorkItems, { replace: true, workItems: [] }))
    expect(thread).not.toHaveProperty('workItems')
  })

  it('deduplicates and unlinks alternate URLs for the same ADO or GitHub work item', () => {
    const guidUrl =
      'https://dev.azure.com/kmddk/35572292-98f1-4a44-9113-b5d3f7853c09/_workitems/edit/2253327'
    const namedUrl = 'https://dev.azure.com/kmddk/KMD%20Identity/_workitems/edit/2253327'
    const { thread, call } = setup([
      {
        provider: 'azure-devops',
        url: guidUrl,
        container: 'kmddk/35572292-98f1-4a44-9113-b5d3f7853c09',
        number: 2253327,
        title: 'Aspire portal startup issues'
      }
    ])

    // Linking named-project URL upgrades the existing GUID link instead of adding a duplicate.
    const upgraded = parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, { workItems: [{ url: namedUrl }] })
    )
    expect(upgraded.workItems).toEqual([
      {
        reference: 'kmddk/KMD Identity#2253327',
        url: namedUrl,
        title: 'Aspire portal startup issues'
      }
    ])

    // Re-linking the GUID URL keeps the named project and updates the title.
    const keptNamed = parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        workItems: [{ url: guidUrl, title: 'Updated title' }]
      })
    )
    expect(keptNamed.workItems).toEqual([
      {
        reference: 'kmddk/KMD Identity#2253327',
        url: namedUrl,
        title: 'Updated title'
      }
    ])

    // Unlinking by the GUID alias removes the named-project entry.
    parse(call(THREAD_TOOL_NAMES.linkWorkItems, { unlink: [guidUrl] }))
    expect(thread).not.toHaveProperty('workItems')

    // GitHub: linking a PR URL upgrades an existing issue/shorthand link and unlinks across case.
    parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        workItems: [{ url: 'Octo/App#12', title: 'Fix' }]
      })
    )
    const upgradedPr = parse(
      call(THREAD_TOOL_NAMES.linkWorkItems, {
        workItems: [{ url: 'https://github.com/octo/app/pull/12' }]
      })
    )
    expect(upgradedPr.workItems).toEqual([
      {
        reference: 'octo/app#12',
        url: 'https://github.com/octo/app/pull/12',
        title: 'Fix'
      }
    ])
    parse(call(THREAD_TOOL_NAMES.linkWorkItems, { unlink: ['OCTO/APP#12'] }))
    expect(thread).not.toHaveProperty('workItems')
  })

  it('lists links without changes and rejects anything that is not a work item', () => {
    const { thread, call, onThreadChanged } = setup([issue])
    expect(parse(call(THREAD_TOOL_NAMES.linkWorkItems, {})).workItems).toHaveLength(1)
    const invalid = call(THREAD_TOOL_NAMES.linkWorkItems, {
      workItems: [{ url: 'https://example.com/1' }]
    })
    expect(invalid.resultType).toBe('failure')
    expect(invalid.textResultForLlm).toContain('workItems[0].url')
    expect(call(THREAD_TOOL_NAMES.linkWorkItems, { replace: 'yes' }).resultType).toBe('failure')
    expect(thread.workItems).toEqual([issue])
    expect(onThreadChanged).not.toHaveBeenCalled()
  })

  it('links and unlinks Taskmaster tasks of the project by id', () => {
    const { thread, call, onThreadChanged } = setup([issue])
    const link = call(THREAD_TOOL_NAMES.linkWorkItems, {})
    expect(parse(link).tasks).toEqual([])

    const linked = parse(call(THREAD_TOOL_NAMES.linkWorkItems, { tasks: [12, '#3', 12] }))
    expect(linked.tasks).toEqual([
      { id: 12, title: 'Fix login', status: 'open' },
      { id: 3, title: 'Old work', status: 'completed' }
    ])
    expect(thread.taskNumbers).toEqual([12, 3])
    expect(thread.workItems).toEqual([issue])
    expect(onThreadChanged).toHaveBeenCalledTimes(1)

    const unknown = call(THREAD_TOOL_NAMES.linkWorkItems, { tasks: [99] })
    expect(unknown.resultType).toBe('failure')
    expect(unknown.textResultForLlm).toContain('#99')
    expect(call(THREAD_TOOL_NAMES.linkWorkItems, { tasks: ['x'] }).resultType).toBe('failure')
    expect(thread.taskNumbers).toEqual([12, 3])

    parse(call(THREAD_TOOL_NAMES.linkWorkItems, { unlinkTasks: [3] }))
    expect(thread.taskNumbers).toEqual([12])

    parse(call(THREAD_TOOL_NAMES.linkWorkItems, { replace: true }))
    expect(thread).not.toHaveProperty('taskNumbers')
    expect(thread).not.toHaveProperty('workItems')
  })
})
