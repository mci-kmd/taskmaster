import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CopilotClientOptions,
  ModelInfo,
  PermissionRequest,
  SessionConfig,
  SessionEvent
} from '@github/copilot-sdk'
import type {
  CopilotModelSelection,
  CopilotPastedText,
  CopilotSendInput,
  CopilotSessionSnapshot,
  PersistedThread
} from '../../shared/app-types'
import { IPC_CHANNELS } from '../../shared/contracts/ipc'
import { createCopilotSessionService } from './copilot-session-service'

const harness = vi.hoisted(() => ({
  clientOptions: null as CopilotClientOptions | null,
  clientCount: 0,
  activity: vi.fn(),
  recordPerformanceSample: vi.fn(),
  config: null as SessionConfig | null,
  listener: null as ((event: SessionEvent) => void) | null,
  getEvents: vi.fn(),
  send: vi.fn(),
  abort: vi.fn(),
  disconnect: vi.fn(),
  setModel: vi.fn(),
  getCurrentModel: vi.fn(),
  setAllowedModels: vi.fn(),
  listModels: vi.fn(),
  listSkills: vi.fn(),
  invokeCommand: vi.fn(),
  listMcpServers: vi.fn(),
  mcpLogin: vi.fn(),
  pendingItems: vi.fn(),
  removeAt: vi.fn(),
  openExternal: vi.fn(),
  createSession: vi.fn(),
  ping: vi.fn(),
  forceStop: vi.fn(),
  fork: vi.fn(),
  truncate: vi.fn(),
  compact: vi.fn(),
  abortManualCompaction: vi.fn(),
  getUsageMetrics: vi.fn(),
  contextInfo: vi.fn(),
  recomputeContextTokens: vi.fn(),
  listTasks: vi.fn(),
  broadcast: vi.fn(),
  startUpdateChecks: vi.fn(),
  installLatest: vi.fn(),
  unsubscribe: vi.fn()
}))
vi.mock('electron', () => ({
  app: { getVersion: () => 'test' },
  dialog: {},
  shell: { openExternal: harness.openExternal },
  BrowserWindow: { getAllWindows: () => [{ webContents: { send: harness.broadcast } }] }
}))
vi.mock('./copilot-sdk-manager', () => ({
  CopilotSdkManager: class {
    setStatusListener = vi.fn()
    setRuntimeStatus = vi.fn()
    startUpdateChecks = harness.startUpdateChecks
    installLatest = harness.installLatest
    stopUpdateChecks = vi.fn()
    loadSdk = async (): Promise<unknown> => ({
      version: 'test',
      runtimePath: 'C:\\runtime\\copilot-runtime.exe',
      module: {
        CopilotClient: class {
          constructor(options: CopilotClientOptions) {
            harness.clientOptions = options
            harness.clientCount += 1
          }
          start = vi.fn()
          stop = vi.fn()
          forceStop = harness.forceStop
          ping = harness.ping
          getAuthStatus = async (): Promise<unknown> => ({ isAuthenticated: true })
          getStatus = async (): Promise<unknown> => ({ version: 'test' })
          listModels = harness.listModels
          createSession = harness.createSession
          resumeSession = harness.createSession
          rpc = { sessions: { fork: harness.fork } }
        }
      }
    })
  }
}))

function event(type: string, data: unknown, extra = {}): SessionEvent {
  return {
    type,
    data,
    id: crypto.randomUUID(),
    timestamp: '2026-09-18T10:00:00Z',
    ...extra
  } as SessionEvent
}
function emit(type: string, data: unknown): void {
  harness.listener!(event(type, data))
}
function setup(
  yoloEnabled = true,
  overrides: Partial<Parameters<typeof createCopilotSessionService>[0]> = {}
): ReturnType<typeof createCopilotSessionService> {
  return createCopilotSessionService({
    resolveThread: (id) => ({
      thread: {
        id,
        resumeSessionId: null,
        latestCopilotTitle: null
      } as PersistedThread,
      cwd: '/project',
      yoloEnabled
    }),
    onSessionStarted: vi.fn(),
    onTitleChanged: vi.fn(),
    onUserMessage: vi.fn(),
    onActivity: harness.activity,
    recordPerformanceSample: harness.recordPerformanceSample,
    getPerformanceSamples: () => [],
    ...overrides
  })
}
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  return {
    promise: new Promise<T>((r) => {
      resolve = r
    }),
    resolve: (value) => resolve(value)
  }
}

function shellPermissionRequest(managedApprovalRequired = false): PermissionRequest {
  return {
    kind: 'shell',
    intention: 'Check status',
    fullCommandText: 'git status',
    canOfferSessionApproval: true,
    commands: [{ identifier: 'git', readOnly: true }],
    hasWriteFileRedirection: false,
    possiblePaths: [],
    possibleUrls: [],
    managedApprovalRequired
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  harness.clientOptions = null
  harness.clientCount = 0
  harness.startUpdateChecks.mockResolvedValue({ updateAvailable: false })
  harness.getEvents.mockResolvedValue([])
  harness.getCurrentModel.mockResolvedValue({ modelId: 'model' })
  harness.listSkills.mockResolvedValue({ skills: [] })
  harness.listMcpServers.mockResolvedValue({ servers: [] })
  harness.mcpLogin.mockResolvedValue({})
  harness.pendingItems.mockResolvedValue({ items: [], steeringMessages: [] })
  harness.removeAt.mockResolvedValue({ removed: true })
  harness.openExternal.mockResolvedValue(undefined)
  harness.invokeCommand.mockResolvedValue({
    kind: 'agent-prompt',
    prompt: 'Expanded instructions',
    displayPrompt: '/review'
  })
  harness.listModels.mockResolvedValue([])
  harness.ping.mockResolvedValue({ message: 'pong', timestamp: '' })
  harness.forceStop.mockResolvedValue(undefined)
  harness.fork.mockResolvedValue({ sessionId: 'forked-session' })
  harness.truncate.mockResolvedValue({ eventsRemoved: 0 })
  harness.compact.mockResolvedValue({
    success: true,
    tokensRemoved: 60_000,
    messagesRemoved: 10,
    contextWindow: { tokenLimit: 200_000, currentTokens: 15_000, messagesLength: 4 }
  })
  harness.abortManualCompaction.mockResolvedValue({ cancelled: true })
  harness.getUsageMetrics.mockResolvedValue({
    totalPremiumRequests: 0,
    totalApiDurationMs: 0,
    sessionStartTime: 0,
    codeChanges: { linesAdded: 0, linesRemoved: 0, filesModified: [] },
    modelMetrics: {},
    lastCallInputTokens: 0,
    lastCallOutputTokens: 0
  })
  harness.contextInfo.mockResolvedValue({ contextInfo: null })
  harness.recomputeContextTokens.mockResolvedValue({
    totalTokens: 0,
    messagesTokenCount: 0,
    systemTokenCount: 0
  })
  harness.listTasks.mockResolvedValue({ tasks: [] })
  harness.setModel.mockResolvedValue(undefined)
  harness.setAllowedModels.mockResolvedValue({})
  harness.send.mockResolvedValue('message-id')
  harness.abort.mockResolvedValue(undefined)
  harness.disconnect.mockResolvedValue(undefined)
  harness.createSession.mockImplementation(async (config: SessionConfig) => {
    harness.config = config
    return {
      sessionId: 'session-id',
      getEvents: harness.getEvents,
      send: harness.send,
      abort: harness.abort,
      disconnect: harness.disconnect,
      setModel: harness.setModel,
      rpc: {
        model: { getCurrent: harness.getCurrentModel, setAllowedModels: harness.setAllowedModels },
        mode: { get: async () => 'plan' },
        skills: { list: harness.listSkills },
        commands: { invoke: harness.invokeCommand },
        mcp: { list: harness.listMcpServers, oauth: { login: harness.mcpLogin } },
        queue: { pendingItems: harness.pendingItems, removeAt: harness.removeAt },
        history: {
          truncate: harness.truncate,
          compact: harness.compact,
          abortManualCompaction: harness.abortManualCompaction
        },
        usage: { getMetrics: harness.getUsageMetrics },
        metadata: {
          contextInfo: harness.contextInfo,
          recomputeContextTokens: harness.recomputeContextTokens
        },
        tasks: { list: harness.listTasks }
      },
      on: (listener: (event: SessionEvent) => void) => {
        harness.listener = listener
        return harness.unsubscribe
      }
    }
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

it('registers session tools for the thread', async () => {
  const tool = { name: 'taskmaster_list_tasks', handler: vi.fn() }
  const getSessionTools = vi.fn(() => [tool])
  const service = setup(true, { getSessionTools })
  await service.start('thread')
  expect(getSessionTools).toHaveBeenCalledWith('thread')
  expect(harness.config?.tools).toEqual([tool])
})

describe('startup SDK update', () => {
  it('installs a pending update before Copilot connects when enabled', async () => {
    const check = deferred<unknown>()
    const install = deferred<unknown>()
    harness.startUpdateChecks.mockReturnValue(check.promise)
    harness.installLatest.mockReturnValue(install.promise)
    const service = setup(true, { autoUpdateSdkOnStartup: () => true })

    const started = service.start('thread')
    check.resolve({ updateAvailable: true })
    await vi.waitFor(() => expect(harness.installLatest).toHaveBeenCalledTimes(1))
    expect(harness.clientCount).toBe(0)

    install.resolve({})
    await expect(started).resolves.toMatchObject({ ok: true })
    expect(harness.clientCount).toBe(1)
  })

  it('connects without installing when no update is pending or the setting is off', async () => {
    harness.startUpdateChecks.mockResolvedValue({ updateAvailable: true })
    await setup(true, { autoUpdateSdkOnStartup: () => false }).start('thread')
    harness.startUpdateChecks.mockResolvedValue({ updateAvailable: false })
    await setup(true, { autoUpdateSdkOnStartup: () => true }).start('thread')

    expect(harness.startUpdateChecks).toHaveBeenCalledTimes(2)
    expect(harness.installLatest).not.toHaveBeenCalled()
    expect(harness.clientCount).toBe(2)
  })
})

it('records model usage with call timing, including subagents, and ignores unmeasurable calls', async () => {
  const service = setup()
  await service.start('thread')
  const usage = event('assistant.usage', {
    model: 'model-a',
    outputTokens: 120,
    duration: 2400,
    timeToFirstTokenMs: 310
  })
  harness.listener!(usage)
  expect(harness.recordPerformanceSample).toHaveBeenCalledWith({
    id: usage.id,
    model: 'model-a',
    timestamp: usage.timestamp,
    outputTokens: 120,
    durationMs: 2400,
    timeToFirstTokenMs: 310,
    nanoAiu: null
  })
  harness.listener!(
    event('assistant.usage', { model: 'model-b', outputTokens: 40, duration: 1000 })
  )
  expect(harness.recordPerformanceSample).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: 'model-b', timeToFirstTokenMs: null })
  )
  harness.listener!(event('assistant.usage', { model: 'model-c', outputTokens: 0, duration: 1000 }))
  harness.listener!(event('assistant.usage', { model: 'model-d', outputTokens: 100, duration: 0 }))
  harness.listener!(
    event(
      'assistant.usage',
      { model: 'subagent', outputTokens: 30, duration: 200 },
      { agentId: 'child' }
    )
  )
  expect(harness.recordPerformanceSample).toHaveBeenCalledTimes(3)
  expect(harness.recordPerformanceSample).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: 'subagent', outputTokens: 30 })
  )
})

it('records billed usage per call for credit charts, even without timing', async () => {
  const service = setup()
  await service.start('thread')
  const copilotUsage = (totalNanoAiu: number): unknown => ({ totalNanoAiu, tokenDetails: [] })
  harness.listener!(
    event('assistant.usage', {
      model: 'model-a',
      outputTokens: 50,
      duration: 1000,
      copilotUsage: copilotUsage(3_000_000_000)
    })
  )
  expect(harness.recordPerformanceSample).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: 'model-a', outputTokens: 50, nanoAiu: 3_000_000_000 })
  )
  const untimed = event('assistant.usage', {
    model: 'model-b',
    copilotUsage: copilotUsage(1_000_000_000)
  })
  harness.listener!(untimed)
  expect(harness.recordPerformanceSample).toHaveBeenLastCalledWith({
    id: untimed.id,
    model: 'model-b',
    timestamp: untimed.timestamp,
    outputTokens: 0,
    durationMs: 0,
    timeToFirstTokenMs: null,
    nanoAiu: 1_000_000_000
  })
  harness.listener!(
    event(
      'assistant.usage',
      { model: 'subagent', copilotUsage: copilotUsage(500_000_000) },
      { agentId: 'child' }
    )
  )
  expect(harness.recordPerformanceSample).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: 'subagent', nanoAiu: 500_000_000 })
  )
  harness.listener!(
    event('assistant.usage', { model: 'model-c', copilotUsage: copilotUsage(Number.NaN) })
  )
  expect(harness.recordPerformanceSample).toHaveBeenCalledTimes(3)
})

describe('prompt summaries', () => {
  const at = (seconds: number): { timestamp: string } => ({
    timestamp: new Date(Date.UTC(2026, 8, 18, 10, 0, seconds)).toISOString()
  })
  const usage = (nanoAiu: number, extra = {}): SessionEvent =>
    event(
      'assistant.usage',
      { model: 'model', copilotUsage: { totalNanoAiu: nanoAiu, tokenDetails: [] } },
      extra
    )
  const summaries = (service: ReturnType<typeof setup>): unknown[] =>
    service.getSession('thread')!.timeline.filter((item) => item.type === 'summary')

  it('adds duration and billed usage, including sub-agents, when the prompt finishes', async () => {
    const savePromptSummary = vi.fn()
    const service = setup(true, { savePromptSummary })
    await service.start('thread')
    harness.listener!(event('user.message', { content: 'Hi', messageId: 'u1' }, at(0)))
    expect(service.getSession('thread')!.workingSince).toBe(at(0).timestamp)
    harness.listener!(event('assistant.turn_start', {}, at(1)))
    expect(service.getSession('thread')!.workingSince).toBe(at(0).timestamp)
    harness.listener!(usage(2_000_000_000))
    harness.listener!(usage(500_000_000, { agentId: 'child' }))
    harness.listener!(usage(Number.NaN))
    harness.listener!(event('assistant.message', { messageId: 'a1', content: 'Hello' }, at(70)))
    expect(summaries(service)).toEqual([])
    harness.listener!(event('assistant.idle', {}, at(72)))
    expect(service.getSession('thread')!.workingSince).toBeFalsy()
    const timeline = service.getSession('thread')!.timeline
    expect(timeline.map((item) => item.type)).toEqual(['user', 'assistant', 'summary'])
    expect(timeline[2]).toMatchObject({ durationMs: 72_000, nanoAiu: 2_500_000_000 })
    expect(savePromptSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-id',
        anchorId: 'assistant:a1',
        durationMs: 72_000,
        nanoAiu: 2_500_000_000
      })
    )
    harness.listener!(usage(100_000_000, { agentId: 'background' }))
    expect(summaries(service)).toEqual([expect.objectContaining({ nanoAiu: 2_600_000_000 })])
    expect(savePromptSummary).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: timeline[2].id, nanoAiu: 2_600_000_000 })
    )
  })

  it('tracks sub-agents with model, effort, runtime and usage, including background ones', async () => {
    const savePromptSummary = vi.fn()
    const service = setup(true, { savePromptSummary })
    await service.start('thread')
    const agent = (agentId: string, type: string, data: object): SessionEvent =>
      event(type, data, { agentId })
    harness.listener!(event('user.message', { content: 'Hi', messageId: 'u1' }, at(0)))
    harness.listener!(usage(1_000_000_000))
    harness.listener!(agent('a', 'subagent.started', { toolCallId: 'c1', model: 'm1' }))
    harness.listener!(agent('a', 'subagent.configured', { model: 'm2', reasoningEffort: 'high' }))
    harness.listener!(agent('a', 'assistant.turn_start', {}))
    harness.listener!(usage(200_000_000, { agentId: 'a' }))
    harness.listener!(agent('a', 'subagent.completed', { toolCallId: 'c1', durationMs: 3000 }))
    harness.listener!(agent('b', 'subagent.started', { toolCallId: 'c2' }))
    harness.listener!(
      event(
        'assistant.usage',
        {
          model: 'm3',
          reasoningEffort: 'low',
          copilotUsage: { totalNanoAiu: 50_000_000, tokenDetails: [] }
        },
        { agentId: 'b' }
      )
    )
    harness.listener!(event('assistant.idle', {}, at(10)))
    expect(service.getSession('thread')!.phase).toBe('idle')
    expect(summaries(service)).toEqual([
      expect.objectContaining({
        nanoAiu: 1_250_000_000,
        subagents: [
          { id: 'a', model: 'm2', reasoningEffort: 'high', durationMs: 3000, nanoAiu: 200_000_000 },
          { id: 'b', model: 'm3', reasoningEffort: 'low', durationMs: null, nanoAiu: 50_000_000 }
        ]
      })
    ])
    // Background agent b finishes after the prompt, during the next one.
    harness.listener!(event('user.message', { content: 'Next', messageId: 'u2' }, at(20)))
    harness.listener!(usage(10_000_000, { agentId: 'b' }))
    harness.listener!(agent('b', 'subagent.completed', { toolCallId: 'c2', durationMs: 9000 }))
    harness.listener!(agent('b', 'subagent.completed', { toolCallId: 'c2', durationMs: 9000 }))
    harness.listener!(event('assistant.idle', {}, at(25)))
    expect(summaries(service)).toEqual([
      expect.objectContaining({
        nanoAiu: 1_260_000_000,
        subagents: [
          expect.objectContaining({ id: 'a' }),
          expect.objectContaining({ id: 'b', durationMs: 9000, nanoAiu: 60_000_000 })
        ]
      }),
      expect.objectContaining({ nanoAiu: null, subagents: [] })
    ])
    expect(savePromptSummary).toHaveBeenCalledWith(
      expect.objectContaining({ subagents: [expect.anything(), expect.anything()] })
    )
  })

  it('lists running sub-agents until they finish or the session goes idle', async () => {
    const service = setup()
    await service.start('thread')
    const agent = (agentId: string, type: string, data: object): SessionEvent =>
      event(type, data, { agentId, ...at(1) })
    const running = (): unknown => service.getSession('thread')!.runningSubagents
    harness.listener!(event('user.message', { content: 'Hi', messageId: 'u1' }, at(0)))
    harness.listener!(
      agent('a', 'subagent.started', {
        toolCallId: 'c1',
        agentName: 'explore',
        agentDisplayName: 'Explore',
        agentDescription: 'Finds code'
      })
    )
    harness.listener!(agent('a', 'subagent.configured', { model: 'm2' }))
    harness.listener!(
      agent('b', 'subagent.started', { toolCallId: 'c2', agentName: 'task', agentDescription: '' })
    )
    harness.listener!(agent('b', 'subagent.started', { toolCallId: 'c2', agentName: 'task' }))
    const startedAt = at(1).timestamp
    expect(running()).toEqual([
      { id: 'a', name: 'Explore', description: 'Finds code', model: 'm2', startedAt },
      { id: 'b', name: 'task', description: '', model: null, startedAt }
    ])
    harness.listener!(agent('a', 'subagent.failed', { toolCallId: 'c1', error: 'x' }))
    expect(running()).toEqual([expect.objectContaining({ id: 'b' })])
    // Background agents outlive the agent's turn.
    harness.listener!(event('assistant.idle', {}, at(5)))
    expect(running()).toEqual([expect.objectContaining({ id: 'b' })])
    harness.listener!(event('session.idle', {}, at(9)))
    expect(running()).toEqual([])
  })

  it('reports time only without billing data and splits queued prompts', async () => {
    const service = setup()
    await service.start('thread')
    harness.listener!(event('user.message', { content: 'One', messageId: 'u1' }, at(0)))
    harness.listener!(event('user.message', { content: 'Steer', delivery: 'steering' }, at(2)))
    harness.listener!(event('user.message', { content: 'Two', messageId: 'u2' }, at(5)))
    harness.listener!(usage(1_000_000_000))
    harness.listener!(event('assistant.idle', {}, at(9)))
    expect(summaries(service)).toEqual([
      expect.objectContaining({ durationMs: 5000, nanoAiu: null }),
      expect.objectContaining({ durationMs: 4000, nanoAiu: 1_000_000_000 })
    ])
  })

  it('shows skills loaded by the user or by Copilot', async () => {
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: '/review', messageId: 'u1' }),
      event('skill.invoked', {
        name: 'review',
        description: ' Review the diff ',
        path: '/skills/review/SKILL.md',
        content: '...',
        trigger: 'user-invoked'
      })
    ])
    const service = setup()
    await service.start('thread')
    harness.listener!(
      event('skill.invoked', { name: 'docs', path: '', content: '...', trigger: 'agent-invoked' })
    )
    expect(service.getSession('thread')!.timeline.filter((item) => item.type === 'skill')).toEqual([
      expect.objectContaining({
        name: 'review',
        description: 'Review the diff',
        invokedBy: 'user'
      }),
      expect.objectContaining({ name: 'docs', description: null, invokedBy: 'copilot' })
    ])
  })

  it('restores saved interactions and summaries after their anchor items on resume', async () => {
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: 'Hi', messageId: 'u1' }),
      event('tool.execution_start', { toolCallId: 't1', toolName: 'ask_user' }),
      event('assistant.message', { messageId: 'a1', content: 'Done' })
    ])
    const interaction = {
      sessionId: 'session-id',
      id: 'interaction:1',
      anchorId: 'tool:t1',
      timestamp: '2026-09-18T10:00:00Z',
      title: 'Copilot needs your input',
      prompt: 'Which approach?',
      answer: 'Safe',
      outcome: 'answered' as const
    }
    const service = setup(true, {
      getInteractions: () => [interaction, { ...interaction, id: 'interaction:2' }],
      getPromptSummaries: () => [
        {
          sessionId: 'session-id',
          id: 'summary:1',
          anchorId: 'assistant:a1',
          timestamp: '2026-09-18T10:00:01Z',
          durationMs: 1000,
          nanoAiu: null
        }
      ]
    })
    await service.start('thread')
    expect(service.getSession('thread')!.timeline.map((item) => item.id)).toEqual([
      'user:u1',
      'tool:t1',
      'interaction:1',
      'interaction:2',
      'assistant:a1',
      'summary:1'
    ])
  })

  it('restores saved summaries after their anchor item on resume', async () => {
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: 'Hi', messageId: 'u1' }),
      event('assistant.message', { messageId: 'a1', content: 'Hello' }),
      event('user.message', { content: 'Again', messageId: 'u2' })
    ])
    const record = (id: string, anchorId: string): Record<string, unknown> => ({
      sessionId: 'session-id',
      id,
      anchorId,
      timestamp: '2026-09-18T10:00:00Z',
      durationMs: 1000,
      nanoAiu: 5
    })
    const service = setup(true, {
      getPromptSummaries: () =>
        [record('summary:1', 'assistant:a1'), record('summary:2', 'missing')] as never
    })
    await service.start('thread')
    expect(service.getSession('thread')!.timeline.map((item) => item.id)).toEqual([
      'user:u1',
      'assistant:a1',
      'summary:1',
      'user:u2'
    ])
    expect(summaries(service)).toEqual([expect.objectContaining({ subagents: [] })])
  })
})

describe('MCP server sign-in', () => {
  function broadcastSnapshots(): CopilotSessionSnapshot[] {
    return harness.broadcast.mock.calls
      .filter(([channel]) => channel === IPC_CHANNELS.copilot.session)
      .map(([, payload]) => payload.snapshot)
  }

  function expectNoSignInNotices(): void {
    const snapshots = broadcastSnapshots()
    expect(snapshots.length).toBeGreaterThan(0)
    for (const snapshot of snapshots) {
      expect(snapshot.mcpServersNeedingAuth).toEqual([])
      expect(snapshot.mcpServersSigningIn).toEqual([])
    }
  }

  it('automatically reconnects servers using cached credentials without a browser', async () => {
    harness.listMcpServers.mockResolvedValue({
      servers: [
        { name: 'azure_devops', status: 'needs-auth' },
        { name: 'local', status: 'connected' }
      ]
    })
    const service = setup()
    await service.start('thread')
    expect(harness.config?.mcpOAuthTokenStorage).toBe('persistent')
    await vi.waitFor(() =>
      expect(harness.mcpLogin).toHaveBeenCalledWith(
        expect.objectContaining({ serverName: 'azure_devops', clientName: 'Taskmaster' })
      )
    )
    await vi.waitFor(() => expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual([]))
    expect(harness.openExternal).not.toHaveBeenCalled()

    await service.stopThread('thread')
    const restarted = setup()
    await restarted.start('thread')
    await vi.waitFor(() => expect(harness.mcpLogin).toHaveBeenCalledTimes(2))
    await vi.waitFor(() =>
      expect(restarted.getSession('thread')?.mcpServersNeedingAuth).toEqual([])
    )
    expectNoSignInNotices()
  })

  it('never publishes a sign-in notice while automatic authentication is pending', async () => {
    harness.listMcpServers.mockResolvedValue({
      servers: [{ name: 'azure_devops', status: 'needs-auth' }]
    })
    const login = deferred<{ authorizationUrl?: string }>()
    harness.mcpLogin.mockReturnValueOnce(login.promise)
    const service = setup()
    await service.start('thread')
    await vi.waitFor(() => expect(harness.mcpLogin).toHaveBeenCalledTimes(1))
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    emit('session.mcp_servers_loaded', {
      servers: [{ name: 'azure_devops', status: 'needs-auth' }]
    })
    expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual([])
    expectNoSignInNotices()

    const pending = service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    expect(harness.mcpLogin).toHaveBeenCalledTimes(1)
    login.resolve({})
    expect((await pending).ok).toBe(true)
    expectNoSignInNotices()
    expect(harness.openExternal).not.toHaveBeenCalled()
  })

  it('publishes browser sign-in and retry controls together only after opening the browser', async () => {
    const service = setup()
    await service.start('thread')
    const opened = deferred<void>()
    harness.openExternal.mockReturnValueOnce(opened.promise)
    harness.mcpLogin.mockResolvedValueOnce({ authorizationUrl: 'https://login.example/authorize' })
    emit('mcp.oauth_required', { serverName: 'azure_devops' })
    await vi.waitFor(() =>
      expect(harness.openExternal).toHaveBeenCalledWith('https://login.example/authorize')
    )
    expectNoSignInNotices()

    opened.resolve()
    await vi.waitFor(() =>
      expect(service.getSession('thread')?.mcpServersSigningIn).toEqual(['azure_devops'])
    )
    const notices = broadcastSnapshots().filter(
      (snapshot) => snapshot.mcpServersNeedingAuth.length > 0
    )
    expect(notices).toHaveLength(1)
    expect(notices[0].mcpServersSigningIn).toEqual(['azure_devops'])
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'connected' })
    expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual([])
    expect(service.getSession('thread')?.mcpServersSigningIn).toEqual([])
  })

  it('clears silent authentication requirements when a server is removed from the loaded list', async () => {
    const service = setup()
    await service.start('thread')
    const login = deferred<{ authorizationUrl?: string }>()
    harness.mcpLogin.mockReturnValueOnce(login.promise)
    emit('mcp.oauth_required', { serverName: 'azure_devops' })
    const pending = service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    emit('session.mcp_servers_loaded', { servers: [] })
    expect(
      (await service.authenticateMcpServer({ threadId: 'thread', serverName: 'azure_devops' })).ok
    ).toBe(true)
    expectNoSignInNotices()

    login.resolve({ authorizationUrl: 'https://login.example/authorize' })
    expect((await pending).ok).toBe(true)
    expect(harness.openExternal).not.toHaveBeenCalled()
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    await vi.waitFor(() => expect(harness.mcpLogin).toHaveBeenCalledTimes(2))
    expectNoSignInNotices()
  })

  it('opens the sign-in page automatically when required, and supports manual retry', async () => {
    const service = setup()
    await service.start('thread')
    expect((await service.authenticateMcpServer({ threadId: 'thread', serverName: 'x' })).ok).toBe(
      true
    )
    expect(harness.mcpLogin).not.toHaveBeenCalled()

    harness.mcpLogin.mockResolvedValueOnce({ authorizationUrl: 'https://login.example/authorize' })
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    await vi.waitFor(() =>
      expect(harness.openExternal).toHaveBeenCalledWith('https://login.example/authorize')
    )
    expect(harness.mcpLogin).toHaveBeenCalledWith(
      expect.objectContaining({ serverName: 'azure_devops', clientName: 'Taskmaster' })
    )
    expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual(['azure_devops'])
    expect(service.getSession('thread')?.mcpServersSigningIn).toEqual(['azure_devops'])
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    expect(harness.mcpLogin).toHaveBeenCalledTimes(1)

    harness.mcpLogin.mockResolvedValueOnce({ authorizationUrl: 'https://login.example/again' })
    const retry = await service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    expect(retry.ok).toBe(true)
    expect(harness.openExternal).toHaveBeenLastCalledWith('https://login.example/again')
    expect(retry.snapshot?.mcpServersSigningIn).toEqual(['azure_devops'])

    harness.mcpLogin.mockResolvedValueOnce({ authorizationUrl: 'file:///C:/evil.exe' })
    const unsafe = await service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    expect(unsafe.ok).toBe(false)
    expect(harness.openExternal).toHaveBeenCalledTimes(2)

    harness.mcpLogin.mockResolvedValueOnce({})
    const cached = await service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    expect(cached.snapshot?.mcpServersNeedingAuth).toEqual([])
    expect(cached.snapshot?.mcpServersSigningIn).toEqual([])
  })

  it('deduplicates pending sign-ins and retries after a later authentication failure', async () => {
    const service = setup()
    await service.start('thread')
    const login = deferred<{ authorizationUrl?: string }>()
    harness.mcpLogin.mockReturnValueOnce(login.promise)
    emit('mcp.oauth_required', { serverName: 'azure_devops' })
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    const manual = service.authenticateMcpServer({
      threadId: 'thread',
      serverName: 'azure_devops'
    })
    expect(harness.mcpLogin).toHaveBeenCalledTimes(1)
    login.resolve({})
    expect((await manual).snapshot?.mcpServersNeedingAuth).toEqual([])

    harness.mcpLogin.mockResolvedValueOnce({})
    emit('session.mcp_server_status_changed', { serverName: 'azure_devops', status: 'needs-auth' })
    await vi.waitFor(() => expect(harness.mcpLogin).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual([]))
  })

  it.each(['login', 'browser'])(
    'keeps failed automatic %s sign-ins visible for manual retry',
    async (failure) => {
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      try {
        const service = setup()
        await service.start('thread')
        if (failure === 'login') {
          harness.mcpLogin.mockRejectedValueOnce(new Error('Authentication unavailable'))
        } else {
          harness.mcpLogin.mockResolvedValueOnce({
            authorizationUrl: 'https://login.example/authorize'
          })
          harness.openExternal.mockRejectedValueOnce(new Error('Authentication unavailable'))
        }
        emit('session.mcp_server_status_changed', {
          serverName: 'azure_devops',
          status: 'needs-auth'
        })
        expectNoSignInNotices()
        await vi.waitFor(() =>
          expect(warning).toHaveBeenCalledWith(
            'Could not sign in to MCP server azure_devops:',
            'Authentication unavailable'
          )
        )
        expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual(['azure_devops'])
        expect(service.getSession('thread')?.mcpServersSigningIn).toEqual([])
        harness.mcpLogin.mockResolvedValueOnce({})
        expect(
          (await service.authenticateMcpServer({ threadId: 'thread', serverName: 'azure_devops' }))
            .ok
        ).toBe(true)
        expect(service.getSession('thread')?.mcpServersNeedingAuth).toEqual([])
      } finally {
        warning.mockRestore()
      }
    }
  )
})

describe('global model defaults', () => {
  it('uses the last confirmed choice for new threads in another project and after restart', async () => {
    let saved: CopilotModelSelection | null = null
    const preferences = {
      getModelDefaults: () => saved,
      onModelSelected: (value: CopilotModelSelection) => {
        saved = value
      },
      resolveThread: (id: string) => ({
        thread: {
          id,
          repositoryId: id,
          resumeSessionId: null
        } as PersistedThread,
        cwd: `/projects/${id}`,
        yoloEnabled: true
      })
    }
    const service = setup(true, preferences)
    await service.start('first')
    harness.getCurrentModel.mockResolvedValue({ modelId: 'chosen-model', reasoningEffort: 'high' })
    expect(
      (
        await service.setModel({
          threadId: 'first',
          model: 'chosen-model',
          reasoningEffort: 'high'
        })
      ).ok
    ).toBe(true)
    expect(saved).toEqual({ model: 'chosen-model', reasoningEffort: 'high' })
    await service.start('second')
    expect(harness.config).toMatchObject({
      workingDirectory: '/projects/second',
      model: 'chosen-model',
      reasoningEffort: 'high'
    })
    await service.shutdown()
    await setup(true, preferences).start('third')
    expect(harness.config).toMatchObject({
      workingDirectory: '/projects/third',
      model: 'chosen-model',
      reasoningEffort: 'high'
    })
  })

  it('does not remember rejected model changes or settings the runtime did not apply', async () => {
    const onModelSelected = vi.fn()
    const service = setup(true, { onModelSelected })
    await service.start('thread')
    harness.setModel.mockRejectedValueOnce(new Error('Unavailable model'))
    expect(
      (await service.setModel({ threadId: 'thread', model: 'unavailable', reasoningEffort: null }))
        .ok
    ).toBe(false)
    expect(
      (
        await service.setModel({
          threadId: 'thread',
          model: 'different-model',
          reasoningEffort: 'high'
        })
      ).ok
    ).toBe(false)
    expect(onModelSelected).not.toHaveBeenCalled()
  })

  it('keeps the most recent choice when changes in separate threads finish out of order', async () => {
    const onModelSelected = vi.fn()
    const service = setup(true, { onModelSelected })
    await service.start('first')
    await service.start('second')
    const pending = deferred<void>()
    harness.setModel.mockReturnValueOnce(pending.promise)
    const first = service.setModel({ threadId: 'first', model: 'earlier', reasoningEffort: 'low' })
    await vi.waitFor(() => expect(harness.setModel).toHaveBeenCalledTimes(1))
    harness.getCurrentModel.mockResolvedValueOnce({ modelId: 'latest', reasoningEffort: 'high' })
    await service.setModel({ threadId: 'second', model: 'latest', reasoningEffort: 'high' })
    harness.getCurrentModel.mockResolvedValueOnce({ modelId: 'earlier', reasoningEffort: 'low' })
    pending.resolve(undefined)
    await first
    expect(onModelSelected).toHaveBeenCalledTimes(1)
    expect(onModelSelected).toHaveBeenCalledWith({ model: 'latest', reasoningEffort: 'high' })
  })
})

describe('background model discovery', () => {
  const catalog = [
    {
      id: 'model',
      name: 'Available model',
      capabilities: { supports: { vision: true } }
    }
  ] as ModelInfo[]

  it('opens threads and accepts prompts before the shared model catalog arrives', async () => {
    const pending = deferred<ModelInfo[]>()
    harness.listModels.mockReturnValueOnce(pending.promise)
    const service = setup()
    const [first, second] = await Promise.all([service.start('first'), service.start('second')])
    expect(first.snapshot).toMatchObject({ phase: 'idle', models: [] })
    expect(second.snapshot).toMatchObject({ phase: 'idle', models: [] })
    expect(harness.listModels).toHaveBeenCalledTimes(1)
    expect(
      (
        await service.send({
          threadId: 'first',
          prompt: 'Hello',
          attachments: [],
          agentMode: 'interactive'
        })
      ).ok
    ).toBe(true)

    pending.resolve(catalog)
    await vi.waitFor(() => {
      for (const id of ['first', 'second']) {
        expect(service.getSession(id)?.models).toEqual([
          expect.objectContaining({ id: 'model', name: 'Available model' })
        ])
      }
    })
    expect(service.getSession('first')?.phase).toBe('running')
    expect(service.getSession('second')?.phase).toBe('idle')
  })

  it('keeps the conversation usable when discovery fails and retries on the next start', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      harness.listModels.mockRejectedValueOnce(new Error('Catalog unavailable'))
      const service = setup()
      expect((await service.start('thread')).snapshot?.phase).toBe('idle')
      expect(warning).toHaveBeenCalled()
      harness.listModels.mockResolvedValueOnce(catalog)
      await service.start('thread')
      await vi.waitFor(() => expect(service.getSession('thread')?.models).toHaveLength(1))
      expect(harness.listModels).toHaveBeenCalledTimes(2)
    } finally {
      warning.mockRestore()
    }
  })

  it('drops duplicate catalog entries by id', async () => {
    harness.listModels.mockResolvedValueOnce([...catalog, ...catalog])
    const service = setup()
    await service.start('thread')
    await vi.waitFor(() => expect(service.getSession('thread')?.models).toHaveLength(1))
  })

  it('ignores catalog results from a replaced SDK client', async () => {
    const stale = deferred<ModelInfo[]>()
    harness.listModels.mockReturnValueOnce(stale.promise)
    const service = setup()
    await service.start('first')
    harness.ping.mockRejectedValueOnce(new Error('Runtime exited'))
    await service.start('second')
    expect(harness.clientCount).toBe(2)
    stale.resolve(catalog)
    await stale.promise
    expect(service.getSession('second')?.models).toEqual([])
    expect(service.getSession('first')).toBeNull()
  })

  it('can shut down while model discovery is pending without publishing late results', async () => {
    const pending = deferred<ModelInfo[]>()
    harness.listModels.mockReturnValueOnce(pending.promise)
    const service = setup()
    await service.start('thread')
    await service.shutdown()
    harness.broadcast.mockClear()
    pending.resolve(catalog)
    await pending.promise
    expect(service.getSession('thread')).toBeNull()
    expect(harness.broadcast).not.toHaveBeenCalled()
  })
})

describe('Copilot session interactions', () => {
  it('removes inherited Copilot CLI Git prompt restrictions from the runtime', async () => {
    vi.stubEnv('COPILOT_CLI', '1')
    vi.stubEnv('COPILOT_AGENT_SESSION_ID', 'parent-session')
    vi.stubEnv('GCM_INTERACTIVE', 'Never')
    vi.stubEnv('GIT_TERMINAL_PROMPT', '0')
    vi.stubEnv('GIT_ASKPASS', '')
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', 'credential.interactive')
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'never')

    const service = setup()
    await service.start('thread')

    const env = harness.clientOptions?.env
    expect(env).toBeDefined()
    for (const key of [
      'COPILOT_CLI',
      'COPILOT_AGENT_SESSION_ID',
      'GCM_INTERACTIVE',
      'GIT_TERMINAL_PROMPT',
      'GIT_ASKPASS',
      'GIT_CONFIG_COUNT',
      'GIT_CONFIG_KEY_0',
      'GIT_CONFIG_VALUE_0'
    ]) {
      expect(env).not.toHaveProperty(key)
    }
    expect(env?.COPILOT_CLI_PATH).toBe('C:\\runtime\\copilot-runtime.exe')
  })

  it('configures an Entra app so Entra-backed MCP servers can sign in and renew tokens', async () => {
    const service = setup()
    await service.start('thread')

    expect(harness.clientOptions).toMatchObject({
      entra: { clientId: 'aebc6443-996d-45c2-90f0-388ff96faa56' }
    })
  })

  it('replaces a dead SDK client when reconnecting after startup fails', async () => {
    harness.createSession.mockRejectedValueOnce(
      new Error('fatal: Cannot prompt because user interactivity has been disabled.')
    )
    const service = setup()
    expect((await service.start('thread')).ok).toBe(false)

    harness.ping.mockRejectedValueOnce(new Error('Cannot call write after a stream was destroyed'))
    const result = await service.start('thread')

    expect(result.snapshot?.phase).toBe('idle')
    expect(harness.clientCount).toBe(2)
    expect(harness.forceStop).toHaveBeenCalledTimes(1)
  })

  it('auto-approves when enabled while preserving managed-policy approval prompts', async () => {
    const service = setup()
    await service.start('thread')

    await expect(
      harness.config!.onPermissionRequest!(shellPermissionRequest(), {
        sessionId: 'session-id'
      })
    ).resolves.toEqual({ kind: 'approve-once' })
    expect(service.getSession('thread')!.pendingInteraction).toBeNull()

    const managedApproval = harness.config!.onPermissionRequest!(shellPermissionRequest(true), {
      sessionId: 'session-id',
      managedSettingsEnabled: true
    })
    const interaction = service.getSession('thread')!.pendingInteraction!
    service.respond({
      threadId: 'thread',
      interactionId: interaction.id,
      action: 'approve-once'
    })
    await expect(managedApproval).resolves.toEqual({
      kind: 'approve-once',
      approvedInteractively: true
    })
  })

  it('queues concurrent approvals, rejects duplicate responses, and preserves later requests', async () => {
    const service = setup(false)
    await service.start('thread')
    const first = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/a' },
      { sessionId: 'session-id' }
    )
    const firstId = service.getSession('thread')!.pendingInteraction!.id
    const second = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/b' },
      { sessionId: 'session-id' }
    )
    expect(service.getSession('thread')!.pendingInteraction!.id).toBe(firstId)
    const response = { threadId: 'thread', interactionId: firstId, action: 'approve-once' as const }
    expect(service.respond(response)).toBe(true)
    expect(service.respond(response)).toBe(false)
    await expect(first).resolves.toEqual({ kind: 'approve-once', approvedInteractively: true })
    const secondId = service.getSession('thread')!.pendingInteraction!.id
    expect(secondId).not.toBe(firstId)
    service.respond({ threadId: 'thread', interactionId: secondId, action: 'reject' })
    await expect(second).resolves.toEqual({ kind: 'reject' })
    expect(service.getSession('thread')!.pendingInteraction).toBeNull()
  })

  it('stops pending approvals and partial streams without leaving the view busy', async () => {
    const service = setup(false)
    await service.start('thread')
    await service.send({
      threadId: 'thread',
      prompt: 'Hello',
      attachments: [],
      agentMode: 'interactive'
    })
    emit('assistant.message_delta', { messageId: 'reply', deltaContent: 'Partial answer' })
    emit('tool.execution_start', { toolCallId: 'tool', toolName: 'shell' })
    const approval = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/a' },
      { sessionId: 'session-id' }
    )
    const another = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/b' },
      { sessionId: 'session-id' }
    )
    await service.abort('thread')
    await expect(approval).resolves.toEqual({ kind: 'reject' })
    await expect(another).resolves.toEqual({ kind: 'reject' })
    expect(service.getSession('thread')).toMatchObject({
      phase: 'idle',
      pendingInteraction: null,
      timeline: [{ content: 'Partial answer', streaming: false }, { status: 'cancelled' }]
    })
  })

  it('does not publish stale interaction state after a thread is stopped', async () => {
    const service = setup(false)
    await service.start('thread')
    const response = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/a' },
      { sessionId: 'session-id' }
    )
    await service.stopThread('thread')
    await response
    expect(service.getSession('thread')).toBeNull()
    expect(harness.broadcast.mock.calls.at(-1)?.[1].snapshot.phase).toBe('disconnected')
  })

  it('blocks overlapping sends but queues model changes while a response runs', async () => {
    const service = setup()
    await service.start('thread')
    const input = {
      threadId: 'thread',
      prompt: 'Hello',
      attachments: [],
      agentMode: 'interactive' as const
    }
    const results = await Promise.all([service.send(input), service.send(input)])
    expect(results.map((result) => result.ok)).toEqual([true, false])
    expect(harness.send).toHaveBeenCalledTimes(1)
    expect(
      await service.setModel({ threadId: 'thread', model: 'another', reasoningEffort: null })
    ).toMatchObject({
      ok: true,
      snapshot: { nextModelSelection: { model: 'another', reasoningEffort: null } }
    })
    expect(harness.setModel).not.toHaveBeenCalled()
  })

  it('names threads with a running response for the quit prompt', async () => {
    const service = setup(true, {
      resolveThread: (id) => ({
        thread: { id, customTitle: 'Fix login' } as PersistedThread,
        cwd: '/project',
        yoloEnabled: true
      })
    })
    await service.start('thread')
    expect(service.runningThreadNames()).toEqual([])
    await service.send({
      threadId: 'thread',
      prompt: 'Hello',
      attachments: [],
      agentMode: 'interactive'
    })
    expect(service.runningThreadNames()).toEqual(['Fix login'])
    emit('session.idle', {})
    expect(service.runningThreadNames()).toEqual([])
  })

  it('stays working while background sub-agents outlive the turn or are messaged again', async () => {
    const service = setup()
    await service.start('thread')
    harness.listener!(event('user.message', { content: 'Hi', messageId: 'u1' }))
    harness.listener!(
      event('subagent.started', { toolCallId: 'c1', agentName: 'writer' }, { agentId: 'a' })
    )
    emit('assistant.idle', {})
    expect(service.getSession('thread')!.phase).toBe('idle')
    expect(service.isThreadWorking('thread')).toBe(true)
    expect(service.runningThreadNames()).toHaveLength(1)
    harness.listener!(event('subagent.completed', { toolCallId: 'c1' }, { agentId: 'a' }))
    expect(service.isThreadWorking('thread')).toBe(false)
    expect(service.runningThreadNames()).toEqual([])

    // Copilot messages the idle sub-agent again; it works without starting anew.
    harness.listener!(event('user.message', { content: 'Follow-up' }, { agentId: 'a' }))
    expect(service.getSession('thread')!.runningSubagents).toEqual([
      expect.objectContaining({ id: 'a', name: 'writer' })
    ])
    expect(service.isThreadWorking('thread')).toBe(true)
    harness.listener!(event('user.message', { content: 'Unknown' }, { agentId: 'z' }))
    expect(service.getSession('thread')!.runningSubagents).toHaveLength(1)
    emit('system.notification', {
      content: '',
      kind: { type: 'agent_idle', agentId: 'a', agentType: 'writer' }
    })
    expect(service.getSession('thread')!.runningSubagents).toEqual([])
    expect(service.isThreadWorking('thread')).toBe(false)
  })

  it('counts attached background shells until the session goes idle', async () => {
    const service = setup()
    await service.start('thread')
    const shell = (status: string, attachmentMode = 'attached'): unknown => ({
      type: 'shell',
      id: crypto.randomUUID(),
      status,
      attachmentMode
    })
    harness.listTasks.mockResolvedValueOnce({
      tasks: [
        shell('running'),
        shell('running', 'detached'),
        shell('completed'),
        { type: 'agent', status: 'running' }
      ]
    })
    emit('session.background_tasks_changed', {})
    await vi.waitFor(() => expect(service.getSession('thread')!.backgroundShells).toBe(1))
    emit('assistant.idle', {})
    expect(service.getSession('thread')!.backgroundShells).toBe(1)
    expect(service.isThreadWorking('thread')).toBe(false)

    // A listing still in flight when the session goes idle is stale.
    const late = deferred<unknown>()
    harness.listTasks.mockReturnValueOnce(late.promise)
    emit('session.background_tasks_changed', {})
    emit('session.idle', {})
    expect(service.getSession('thread')!.backgroundShells).toBe(0)
    late.resolve({ tasks: [shell('running')] })
    await Promise.resolve()
    await Promise.resolve()
    expect(service.getSession('thread')!.backgroundShells).toBe(0)
  })

  it('reconnects a failed session rather than returning the same error snapshot', async () => {
    const service = setup()
    await service.start('thread')
    emit('session.error', { message: 'Connection lost' })
    harness.disconnect.mockRejectedValueOnce(
      new Error('Cannot call write after a stream was destroyed')
    )
    const result = await service.start('thread')
    expect(harness.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.createSession).toHaveBeenCalledTimes(2)
    expect(harness.forceStop).toHaveBeenCalledTimes(1)
    expect(result.snapshot?.phase).toBe('idle')
  })
})

describe('Copilot timeline hydration', () => {
  it('preserves tool names and partial output at completion, in history and live events', async () => {
    harness.getEvents.mockResolvedValue([
      event('tool.execution_start', {
        toolCallId: 'old',
        toolName: 'shell',
        shellToolInfo: { displayCommand: 'git status' }
      }),
      event('tool.execution_complete', { toolCallId: 'old', success: true }),
      event('assistant.message', { messageId: 'agent', content: 'Nested' }, { agentId: 'child' })
    ])
    const service = setup()
    const result = await service.start('thread')
    expect(result.snapshot).toMatchObject({
      agentMode: 'plan',
      timeline: [{ title: 'shell', detail: 'git status', status: 'complete' }]
    })
    emit('tool.execution_start', { toolCallId: 'live', toolName: 'read_file' })
    emit('tool.execution_partial_result', { toolCallId: 'live', partialOutput: 'File contents' })
    emit('tool.execution_complete', { toolCallId: 'live', success: true })
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      title: 'read_file',
      detail: 'File contents',
      status: 'complete'
    })
  })

  it('replaces tool output on cumulative partial snapshots and ignores late partials after completion', async () => {
    const service = setup()
    await service.start('thread')

    emit('tool.execution_start', {
      toolCallId: 'ps-1',
      toolName: 'powershell',
      shellToolInfo: { displayCommand: 'npm run build' }
    })
    emit('tool.execution_partial_result', { toolCallId: 'ps-1', partialOutput: '' })
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      detail: 'npm run build',
      status: 'running'
    })

    emit('tool.execution_partial_result', {
      toolCallId: 'ps-1',
      partialOutput: 'npm notice\nline 1\n'
    })
    emit('tool.execution_partial_result', {
      toolCallId: 'ps-1',
      partialOutput: 'npm notice\nline 1\nline 2\n'
    })
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      detail: 'npm notice\nline 1\nline 2\n',
      status: 'running'
    })

    emit('tool.execution_complete', {
      toolCallId: 'ps-1',
      success: true,
      result: '<command with shellId: 7036 moved to background>'
    })
    emit('tool.execution_partial_result', {
      toolCallId: 'ps-1',
      partialOutput: 'npm notice\nline 1\nline 2\nline 3\n'
    })
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      title: 'powershell',
      detail: '<command with shellId: 7036 moved to background>',
      status: 'complete'
    })
  })

  it('buffers live events while history loads and makes concurrent starts await hydration', async () => {
    const history = deferred<SessionEvent[]>()
    harness.getEvents.mockReturnValue(history.promise)
    const service = setup()
    const first = service.start('thread')
    await vi.waitFor(() => expect(harness.getEvents).toHaveBeenCalled())
    expect(service.getSession('thread')?.phase).toBe('connecting')
    const second = service.start('thread')
    emit('assistant.message', { messageId: 'live', content: 'Arrived during load' })
    history.resolve([event('user.message', { messageId: 'old', content: 'Earlier message' })])
    const results = await Promise.all([first, second])
    expect(harness.createSession).toHaveBeenCalledTimes(1)
    for (const result of results)
      expect(result.snapshot?.timeline).toMatchObject([
        { content: 'Earlier message' },
        { content: 'Arrived during load' }
      ])
  })

  it('does not revive a thread closed during history hydration', async () => {
    const history = deferred<SessionEvent[]>()
    harness.getEvents.mockReturnValue(history.promise)
    const service = setup()
    const starting = service.start('thread')
    await vi.waitFor(() => expect(harness.getEvents).toHaveBeenCalled())
    const stopping = service.stopThread('thread')
    history.resolve([])
    expect((await starting).ok).toBe(false)
    await stopping
    expect(service.hasSession('thread')).toBe(false)
    expect(harness.unsubscribe).toHaveBeenCalled()
  })
})

it('does not append buffered deltas to a finalized message already present in history', async () => {
  const history = deferred<SessionEvent[]>()
  harness.getEvents.mockReturnValue(history.promise)
  const service = setup()
  const starting = service.start('thread')
  await vi.waitFor(() => expect(harness.getEvents).toHaveBeenCalled())
  emit('assistant.message_delta', { messageId: 'reply', deltaContent: 'Hello' })
  history.resolve([event('assistant.message', { messageId: 'reply', content: 'Hello there' })])
  const result = await starting
  expect(result.snapshot?.timeline).toMatchObject([{ content: 'Hello there' }])
  expect(result.snapshot?.timeline[0]).not.toHaveProperty('streaming', true)
})

describe('legacy models', () => {
  const catalog = ['current', 'fresh', 'legacy', 'old'].map((id) => ({
    id,
    name: id,
    capabilities: { supports: { vision: false } }
  })) as ModelInfo[]
  const allowed = (): unknown[] =>
    harness.setAllowedModels.mock.calls.map(([params]) => params.allowedModels)

  beforeEach(() => {
    harness.listModels.mockResolvedValue(catalog)
    harness.getCurrentModel.mockResolvedValue({ modelId: 'current' })
  })

  it('leaves sessions unrestricted while no model is legacy', async () => {
    const service = setup(true, { getLegacyModels: () => [] })
    await service.start('thread')
    await vi.waitFor(() => expect(service.getSession('thread')?.models).toHaveLength(4))
    service.refreshAllowedModels()
    await Promise.resolve()
    expect(harness.setAllowedModels).not.toHaveBeenCalled()
  })

  it('keeps the agent off legacy models once the catalog arrives', async () => {
    const service = setup(true, { getLegacyModels: () => ['legacy', 'old'] })
    await service.start('thread')
    await vi.waitFor(() => expect(allowed()).toEqual([['current', 'fresh']]))
  })

  it('allows a legacy model the user chose, until they switch away from it', async () => {
    harness.getCurrentModel.mockResolvedValue({ modelId: 'legacy' })
    const service = setup(true, { getLegacyModels: () => ['legacy', 'old'] })
    await service.start('thread')
    await vi.waitFor(() => expect(allowed()).toEqual([['current', 'fresh', 'legacy']]))

    harness.getCurrentModel.mockResolvedValue({ modelId: 'old' })
    await service.setModel({ threadId: 'thread', model: 'old', reasoningEffort: null })
    await vi.waitFor(() => expect(allowed().at(-1)).toEqual(['current', 'fresh', 'old']))
    // The chosen model was allowed before the switch, alongside the one in use.
    expect(allowed()[1]).toEqual(['current', 'fresh', 'legacy', 'old'])
    expect(harness.setAllowedModels.mock.invocationCallOrder[1]).toBeLessThan(
      harness.setModel.mock.invocationCallOrder[0]
    )
  })

  it('follows changes to the legacy setting and lifts the restriction when it is cleared', async () => {
    let legacy = ['legacy']
    const service = setup(true, { getLegacyModels: () => legacy })
    await service.start('thread')
    await vi.waitFor(() => expect(allowed()).toEqual([['current', 'fresh', 'old']]))
    legacy = ['legacy', 'old']
    service.refreshAllowedModels()
    await vi.waitFor(() => expect(allowed().at(-1)).toEqual(['current', 'fresh']))
    legacy = []
    service.refreshAllowedModels()
    await vi.waitFor(() => expect(allowed().at(-1)).toBeNull())
    service.refreshAllowedModels()
    await Promise.resolve()
    expect(harness.setAllowedModels).toHaveBeenCalledTimes(3)
  })

  it('waits for the current model before restricting a session that is still loading', async () => {
    const history = deferred<SessionEvent[]>()
    harness.getEvents.mockReturnValueOnce(history.promise)
    harness.getCurrentModel.mockResolvedValue({ modelId: 'legacy' })
    const service = setup(true, { getLegacyModels: () => ['legacy', 'old'] })
    const started = service.start('thread')
    await vi.waitFor(() => expect(harness.listModels).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve))
    expect(harness.setAllowedModels).not.toHaveBeenCalled()
    history.resolve([])
    await started
    await vi.waitFor(() => expect(allowed()).toEqual([['current', 'fresh', 'legacy']]))
  })

  it('keeps working with SDK versions that cannot restrict models', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      harness.setAllowedModels.mockRejectedValue(new Error('Unknown method'))
      const service = setup(true, { getLegacyModels: () => ['legacy'] })
      await service.start('thread')
      await vi.waitFor(() => expect(warning).toHaveBeenCalled())
      expect(service.getSession('thread')?.phase).toBe('idle')
    } finally {
      warning.mockRestore()
    }
  })
})

it('uses the model default when resetting effort and reports the runtime settings', async () => {
  harness.listModels.mockResolvedValue([
    {
      id: 'model',
      name: 'Model',
      capabilities: { supports: { vision: true } },
      supportedReasoningEfforts: ['low', 'high'],
      defaultReasoningEffort: 'high'
    }
  ])
  const service = setup()
  await service.start('thread')
  harness.getCurrentModel.mockResolvedValue({ modelId: 'model', reasoningEffort: 'high' })
  const result = await service.setModel({
    threadId: 'thread',
    model: 'model',
    reasoningEffort: null
  })
  expect(harness.setModel).toHaveBeenCalledWith('model', {
    reasoningEffort: 'high',
    reasoningSummary: 'concise'
  })
  expect(result.snapshot).toMatchObject({ model: 'model', reasoningEffort: 'high' })
})

it('does not claim a model selection took effect when the runtime kept the existing settings', async () => {
  const service = setup()
  await service.start('thread')
  harness.getCurrentModel.mockResolvedValue({ modelId: 'model', reasoningEffort: 'low' })
  const result = await service.setModel({
    threadId: 'thread',
    model: 'requested-model',
    reasoningEffort: 'high'
  })
  expect(result.ok).toBe(false)
  expect(result.error).toContain('not applied')
  expect(result.snapshot).toMatchObject({ model: 'model', reasoningEffort: 'low' })
})

it('shows long pasted text in sent messages as pills, live, in history and in the queue', async () => {
  const saved = new Map<string, CopilotPastedText[]>()
  const savePastedTexts = vi.fn((_sessionId: string, content: string, texts: CopilotPastedText[]) =>
    saved.set(content, texts)
  )
  const service = setup(true, {
    getPastedTexts: (content) => saved.get(content) ?? null,
    savePastedTexts
  })
  await service.start('thread')
  const log = 'line 1\nline 2\n'
  const result = await service.send({
    threadId: 'thread',
    prompt: `Fix this:\n${log}`.trim(),
    attachments: [],
    agentMode: 'interactive',
    pastedTexts: [
      { name: 'Pasted text, 2 lines', text: log },
      { name: 'Deleted', text: 'not in the prompt' }
    ]
  })
  expect(result.ok).toBe(true)
  const pastedTexts = [{ name: 'Pasted text, 2 lines', text: 'line 1\nline 2' }]
  expect(savePastedTexts).toHaveBeenCalledWith(
    'session-id',
    'Fix this:\nline 1\nline 2',
    pastedTexts
  )
  emit('user.message', { content: 'Fix this:\nline 1\nline 2' })
  expect(service.getSession('thread')?.timeline.at(-1)).toMatchObject({ type: 'user', pastedTexts })

  harness.pendingItems.mockResolvedValue({
    items: [
      {
        id: '1',
        kind: 'message',
        displayText: 'Fix this:\nline 1\nline 2',
        agentMode: 'interactive'
      }
    ],
    steeringMessages: []
  })
  emit('pending_messages.modified', {})
  await vi.waitFor(() =>
    expect(service.getSession('thread')?.queuedMessages).toEqual([
      { id: '1', text: 'Fix this:\n[📎 Pasted text, 2 lines]' }
    ])
  )

  await service.stopThread('thread')
  harness.getEvents.mockResolvedValue([
    event('user.message', { content: 'Fix this:\nline 1\nline 2' }),
    event('user.message', { content: 'Plain' })
  ])
  const restarted = await service.start('thread')
  expect(restarted.snapshot?.timeline).toEqual([
    expect.objectContaining({ content: 'Fix this:\nline 1\nline 2', pastedTexts }),
    expect.not.objectContaining({ pastedTexts: expect.anything() })
  ])
})

it('prevents sending while model settings are still being applied', async () => {
  const service = setup()
  await service.start('thread')
  const pending = deferred<void>()
  harness.setModel.mockReturnValueOnce(pending.promise)
  const changing = service.setModel({ threadId: 'thread', model: 'model', reasoningEffort: null })
  await vi.waitFor(() => expect(harness.setModel).toHaveBeenCalled())
  const sending = await service.send({
    threadId: 'thread',
    prompt: 'Hello',
    attachments: [],
    agentMode: 'interactive'
  })
  expect(sending.ok).toBe(false)
  expect(harness.send).not.toHaveBeenCalled()
  pending.resolve(undefined)
  await changing
  expect(
    (
      await service.send({
        threadId: 'thread',
        prompt: 'Hello',
        attachments: [],
        agentMode: 'interactive'
      })
    ).ok
  ).toBe(true)
})

it('queues model and effort changes during a turn and applies the latest before the next prompt', async () => {
  const onModelSelected = vi.fn()
  const service = setup(true, { onModelSelected })
  await service.start('thread')
  emit('assistant.turn_start', { turnId: 'turn-1' })
  const first = await service.setModel({
    threadId: 'thread',
    model: 'next-model',
    reasoningEffort: 'low'
  })
  expect(first).toMatchObject({
    ok: true,
    snapshot: {
      phase: 'running',
      model: 'model',
      nextModelSelection: { model: 'next-model', reasoningEffort: 'low' }
    }
  })
  expect(harness.setModel).not.toHaveBeenCalled()
  await service.setModel({ threadId: 'thread', model: 'next-model', reasoningEffort: 'high' })
  expect(service.getSession('thread')?.nextModelSelection).toEqual({
    model: 'next-model',
    reasoningEffort: 'high'
  })
  expect(onModelSelected).not.toHaveBeenCalled()
  emit('session.idle', {})
  expect(harness.setModel).not.toHaveBeenCalled()
  harness.getCurrentModel.mockResolvedValue({ modelId: 'next-model', reasoningEffort: 'high' })
  const sent = await service.send({
    threadId: 'thread',
    prompt: 'Next prompt',
    attachments: [],
    agentMode: 'interactive'
  })
  expect(sent.ok).toBe(true)
  expect(harness.setModel).toHaveBeenCalledExactlyOnceWith('next-model', {
    reasoningEffort: 'high',
    reasoningSummary: 'concise'
  })
  expect(harness.setModel.mock.invocationCallOrder[0]).toBeLessThan(
    harness.send.mock.invocationCallOrder[0]
  )
  expect(sent.snapshot).toMatchObject({
    model: 'next-model',
    reasoningEffort: 'high',
    nextModelSelection: null
  })
  expect(onModelSelected).toHaveBeenCalledExactlyOnceWith({
    model: 'next-model',
    reasoningEffort: 'high'
  })
})

it('retains a queued selection and the unsent prompt if applying it fails', async () => {
  const service = setup()
  await service.start('thread')
  emit('assistant.turn_start', { turnId: 'turn-1' })
  await service.setModel({ threadId: 'thread', model: 'unavailable', reasoningEffort: null })
  emit('session.idle', {})
  harness.setModel.mockRejectedValueOnce(new Error('Model unavailable'))
  const result = await service.send({
    threadId: 'thread',
    prompt: 'Keep this prompt',
    attachments: [],
    agentMode: 'interactive'
  })
  expect(result).toMatchObject({
    ok: false,
    error: 'Model unavailable',
    snapshot: {
      phase: 'idle',
      model: 'model',
      nextModelSelection: { model: 'unavailable', reasoningEffort: null }
    }
  })
  expect(harness.send).not.toHaveBeenCalled()
  expect(service.getSession('thread')?.nextModelSelection?.model).toBe('unavailable')
})

it('does not send a prompt if the session is stopped while applying queued settings', async () => {
  const service = setup()
  await service.start('thread')
  emit('assistant.turn_start', { turnId: 'turn-1' })
  await service.setModel({ threadId: 'thread', model: 'next-model', reasoningEffort: 'low' })
  emit('session.idle', {})
  const pending = deferred<void>()
  harness.setModel.mockReturnValueOnce(pending.promise)
  harness.getCurrentModel.mockResolvedValue({ modelId: 'next-model', reasoningEffort: 'low' })
  const sending = service.send({
    threadId: 'thread',
    prompt: 'Not sent',
    attachments: [],
    agentMode: 'interactive'
  })
  await vi.waitFor(() => expect(harness.setModel).toHaveBeenCalled())
  await service.abort('thread')
  pending.resolve(undefined)
  expect((await sending).ok).toBe(false)
  expect(harness.send).not.toHaveBeenCalled()
})

it('records activity when a running turn completes, but not when opening an idle session', async () => {
  const service = setup()
  await service.start('thread-1')
  emit('session.idle', {})
  expect(harness.activity).not.toHaveBeenCalled()
  emit('assistant.turn_start', { turnId: 'turn-1' })
  emit('session.idle', {})
  expect(harness.activity).toHaveBeenCalledExactlyOnceWith('thread-1')
  await service.shutdown()
})

it('persists favorite models and broadcasts changes', () => {
  let saved = ['a']
  const setFavoriteModels = vi.fn((models: string[]) => {
    saved = models
  })
  const service = setup(true, { getFavoriteModels: () => saved, setFavoriteModels })
  expect(service.getFavoriteModels()).toEqual(['a'])
  expect(service.setModelFavorite({ model: 'b', favorite: true })).toEqual(['a', 'b'])
  expect(harness.broadcast).toHaveBeenLastCalledWith('copilot:favorite-models', {
    models: ['a', 'b']
  })
  expect(service.setModelFavorite({ model: 'b', favorite: true })).toEqual(['a', 'b'])
  expect(service.setModelFavorite({ model: 'a', favorite: false })).toEqual(['b'])
  expect(setFavoriteModels).toHaveBeenCalledTimes(2)
  expect(saved).toEqual(['b'])
})
it('ends the turn on assistant.idle while background shells defer session.idle', async () => {
  const service = setup()
  await service.start('thread-1')
  emit('assistant.turn_start', { turnId: 'turn-1' })
  expect(service.getSession('thread-1')?.phase).toBe('running')
  emit('assistant.idle', {})
  expect(service.getSession('thread-1')?.phase).toBe('idle')
  expect(harness.activity).toHaveBeenCalledExactlyOnceWith('thread-1')
  emit('session.idle', {})
  expect(harness.activity).toHaveBeenCalledOnce()
  await service.shutdown()
})

describe('messages sent while Copilot works', () => {
  const message = (prompt: string, delivery?: 'steer' | 'queue'): CopilotSendInput => ({
    threadId: 'thread',
    prompt,
    attachments: [],
    agentMode: 'plan' as const,
    ...(delivery ? { delivery } : {})
  })
  async function running(): Promise<ReturnType<typeof setup>> {
    const service = setup()
    await service.start('thread')
    await service.send(message('Refactor the database layer'))
    return service
  }

  it('steers the current turn or queues a follow-up without leaving the running phase', async () => {
    const service = await running()
    expect((await service.send(message('Keep the v1 API', 'steer'))).ok).toBe(true)
    expect(harness.send).toHaveBeenLastCalledWith({
      prompt: 'Keep the v1 API',
      attachments: [],
      mode: 'immediate'
    })
    const file = { id: 'a', type: 'file' as const, path: '/a.md', displayName: 'a.md' }
    expect(
      (await service.send({ ...message('Then add tests', 'queue'), attachments: [file] })).ok
    ).toBe(true)
    expect(harness.send).toHaveBeenLastCalledWith({
      prompt: 'Then add tests',
      attachments: [{ type: 'file', path: '/a.md', displayName: 'a.md' }],
      mode: 'enqueue',
      agentMode: 'plan'
    })
    expect(harness.send).toHaveBeenCalledTimes(3)
    expect(service.getSession('thread')?.phase).toBe('running')
    expect((await service.send(message('', 'queue'))).ok).toBe(false)
    expect((await service.send(message('No delivery'))).ok).toBe(false)
    expect(harness.send).toHaveBeenCalledTimes(3)
  })

  it('does not steer past a pending request or deliver a message after Stop', async () => {
    const service = setup(false)
    await service.start('thread')
    await service.send(message('Hello'))
    const approval = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/a' },
      { sessionId: 'session-id' }
    )
    expect((await service.send(message('Adjust', 'steer'))).ok).toBe(false)
    await service.abort('thread')
    await approval
    emit('assistant.turn_start', { turnId: 'turn-2' })
    const expansion = deferred<unknown>()
    harness.invokeCommand.mockReturnValueOnce(expansion.promise)
    harness.listSkills.mockResolvedValue({
      skills: [
        {
          name: 'review',
          commandName: 'review',
          description: '',
          source: 'project',
          enabled: true,
          userInvocable: true
        }
      ]
    })
    const sending = service.send(message('/review', 'queue'))
    await vi.waitFor(() => expect(harness.invokeCommand).toHaveBeenCalled())
    await service.abort('thread')
    expansion.resolve({ kind: 'agent-prompt', prompt: 'Expanded' })
    expect(await sending).toMatchObject({ ok: false, error: 'Message cancelled.' })
    expect(harness.send).toHaveBeenCalledTimes(1)
  })

  it('lets the user skip a pending request by replying in their own words', async () => {
    const service = setup(false)
    await service.start('thread')
    await service.send(message('Refactor the database layer'))
    const approval = harness.config!.onPermissionRequest!(
      { kind: 'read', intention: 'Read file', path: '/a' },
      { sessionId: 'session-id' }
    )
    const permission = service.getSession('thread')!.pendingInteraction!
    expect(permission.replyMode).toBe('feedback')
    const reply = (prompt: string, interactionId: string): CopilotSendInput => ({
      ...message(prompt),
      replyToInteractionId: interactionId
    })
    expect((await service.send(reply('Use the cache instead', 'stale'))).ok).toBe(false)
    expect((await service.send(reply('Use the cache instead', permission.id))).ok).toBe(true)
    await expect(approval).resolves.toEqual({ kind: 'reject', feedback: 'Use the cache instead' })
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      type: 'interaction',
      title: 'Allow read access?',
      answer: 'Use the cache instead',
      outcome: 'declined'
    })

    const plan = harness.config!.onExitPlanModeRequest!(
      { summary: 'Plan', actions: ['autopilot'], recommendedAction: 'autopilot' },
      { sessionId: 'session-id' }
    )
    const planId = service.getSession('thread')!.pendingInteraction!.id
    expect((await service.send(reply('Split step 2', planId))).ok).toBe(true)
    await expect(plan).resolves.toEqual({ approved: false, feedback: 'Split step 2' })

    const question = harness.config!.onElicitationRequest!({
      sessionId: 'session-id',
      message: 'Which approach?',
      requestedSchema: {
        type: 'object',
        properties: { approach: { type: 'string', enum: ['Fast', 'Safe'] } }
      }
    })
    const questionId = service.getSession('thread')!.pendingInteraction!.id
    expect(harness.send).toHaveBeenCalledTimes(1)
    expect((await service.send(reply('Neither, ask the team first', questionId))).ok).toBe(true)
    expect(harness.send).toHaveBeenLastCalledWith({
      prompt: 'Neither, ask the team first',
      attachments: [],
      mode: 'immediate'
    })
    await expect(question).resolves.toEqual({ action: 'decline' })
    expect(service.getSession('thread')).toMatchObject({
      phase: 'running',
      pendingInteraction: null
    })
  })

  it('keeps readable option titles from elicitation schemas', async () => {
    const service = setup(false)
    await service.start('thread')
    await service.send(message('Clean up'))
    void harness.config!.onElicitationRequest!({
      sessionId: 'session-id',
      message: 'Which should I remove?',
      requestedSchema: {
        type: 'object',
        properties: {
          remove: {
            type: 'array',
            items: {
              anyOf: [
                { const: 'admin-cert', title: 'Admin certificate column' },
                { const: 'redirect-uris', title: 'redirect-uris' }
              ]
            }
          },
          mode: {
            type: 'string',
            oneOf: [{ const: 'drop', title: 'Drop the columns now' }]
          },
          speed: { type: 'string', enum: ['fast', 'safe'], enumNames: ['Fast', ''] }
        }
      }
    })
    const pending = service.getSession('thread')!.pendingInteraction!
    expect(pending.kind === 'elicitation' && pending.schema?.properties).toMatchObject({
      remove: {
        options: [
          { value: 'admin-cert', label: 'Admin certificate column' },
          { value: 'redirect-uris' }
        ]
      },
      mode: { options: [{ value: 'drop', label: 'Drop the columns now' }] },
      speed: { options: [{ value: 'fast', label: 'Fast' }, { value: 'safe' }] }
    })
  })

  it('records answered requests in the timeline and saves them', async () => {
    const saveInteraction = vi.fn()
    const service = setup(false, { saveInteraction })
    await service.start('thread')
    await service.send(message('Pick a database'))
    harness.listener!(event('tool.execution_start', { toolCallId: 't1', toolName: 'ask_user' }))
    const question = harness.config!.onElicitationRequest!({
      sessionId: 'session-id',
      message: 'Which database?',
      requestedSchema: {
        type: 'object',
        properties: { database: { type: 'string', enum: ['Postgres', 'SQLite'] } }
      }
    })
    const pending = service.getSession('thread')!.pendingInteraction!
    expect(
      service.respond({
        threadId: 'thread',
        interactionId: pending.id,
        action: 'accept',
        values: { database: 'Postgres' }
      })
    ).toBe(true)
    await expect(question).resolves.toEqual({
      action: 'accept',
      content: { database: 'Postgres' }
    })
    const record = {
      id: `interaction:${pending.id}`,
      title: 'Copilot needs more information',
      prompt: 'Which database?',
      answer: 'Postgres',
      outcome: 'answered'
    }
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      ...record,
      type: 'interaction'
    })
    expect(saveInteraction).toHaveBeenCalledWith(
      expect.objectContaining({ ...record, sessionId: 'session-id', anchorId: 'tool:t1' })
    )

    const approval = harness.config!.onPermissionRequest!(shellPermissionRequest(), {
      sessionId: 'session-id'
    })
    service.respond({
      threadId: 'thread',
      interactionId: service.getSession('thread')!.pendingInteraction!.id,
      action: 'approve-session'
    })
    await approval
    expect(service.getSession('thread')!.timeline.at(-1)).toMatchObject({
      type: 'interaction',
      prompt: 'git status',
      answer: 'Allowed for this session',
      outcome: 'answered'
    })
  })

  it('mirrors the runtime queue and cancels queued messages', async () => {
    const service = await running()
    harness.pendingItems.mockResolvedValue({
      items: [
        { id: '1', kind: 'message', displayText: 'Add tests', agentMode: 'interactive' },
        { id: '2', kind: 'command', displayText: '/model gpt', agentMode: 'interactive' },
        { id: '3', kind: 'message', displayText: 'Update docs', agentMode: 'interactive' }
      ],
      steeringMessages: ['Already applied', 'Keep the v1 API'],
      inFlightSteeringCount: 1
    })
    emit('pending_messages.modified', {})
    await vi.waitFor(() =>
      expect(service.getSession('thread')).toMatchObject({
        queuedMessages: [
          { id: '1', text: 'Add tests' },
          { id: '3', text: 'Update docs' }
        ],
        steeringMessages: ['Keep the v1 API']
      })
    )
    const broadcasts = harness.broadcast.mock.calls.length
    emit('pending_messages.modified', {})
    await vi.waitFor(() => expect(harness.pendingItems).toHaveBeenCalledTimes(2))
    await Promise.resolve()
    expect(harness.broadcast.mock.calls.length).toBe(broadcasts)

    harness.pendingItems.mockResolvedValue({
      items: [{ id: '3', kind: 'message', displayText: 'Update docs', agentMode: 'interactive' }],
      steeringMessages: []
    })
    const cancelled = await service.cancelQueued({ threadId: 'thread', queuedId: '1' })
    expect(harness.removeAt).toHaveBeenCalledWith({ id: '1' })
    expect(cancelled).toMatchObject({
      ok: true,
      snapshot: { queuedMessages: [{ id: '3', text: 'Update docs' }] }
    })
    harness.removeAt.mockResolvedValueOnce({ removed: false })
    expect(await service.cancelQueued({ threadId: 'thread', queuedId: '3' })).toMatchObject({
      ok: false,
      error: 'That message has already been sent to Copilot.'
    })

    harness.pendingItems.mockResolvedValue({ items: [], steeringMessages: [] })
    await service.abort('thread')
    await vi.waitFor(() => expect(service.getSession('thread')?.queuedMessages).toEqual([]))
  })

  it('ignores queue snapshots that arrive out of order or after the thread closes', async () => {
    const service = await running()
    const stale = deferred<unknown>()
    harness.pendingItems.mockReturnValueOnce(stale.promise)
    emit('pending_messages.modified', {})
    harness.pendingItems.mockResolvedValueOnce({ items: [], steeringMessages: ['Latest'] })
    emit('pending_messages.modified', {})
    await vi.waitFor(() =>
      expect(service.getSession('thread')?.steeringMessages).toEqual(['Latest'])
    )
    stale.resolve({ items: [], steeringMessages: ['Stale'] })
    await Promise.resolve()
    expect(service.getSession('thread')?.steeringMessages).toEqual(['Latest'])
    await service.stopThread('thread')
    expect(harness.broadcast.mock.calls.at(-1)?.[1].snapshot).toMatchObject({
      phase: 'disconnected',
      queuedMessages: [],
      steeringMessages: []
    })
  })

  it('marks steered prompts in the timeline', async () => {
    const service = await running()
    harness.listener!(
      event('user.message', { content: 'Keep the v1 API', delivery: 'steering', messageId: 's' })
    )
    harness.listener!(event('user.message', { content: 'Queued', delivery: 'queued' }))
    expect(service.getSession('thread')?.timeline).toEqual([
      expect.objectContaining({ content: 'Keep the v1 API', steered: true }),
      expect.not.objectContaining({ steered: true })
    ])
  })
})

describe('session skills and prompt history', () => {
  const skill = {
    name: 'review',
    commandName: 'plugin:review',
    description: 'Review changes',
    source: 'plugin',
    enabled: true,
    userInvocable: true
  }
  const input = {
    threadId: 'thread',
    prompt: '/plugin:review the diff',
    attachments: [],
    agentMode: 'interactive' as const
  }

  it('discovers skills in the session context and excludes disabled or non-invocable skills', async () => {
    harness.listSkills.mockResolvedValue({
      skills: [
        skill,
        { ...skill },
        { ...skill, commandName: 'disabled', enabled: false },
        { ...skill, commandName: 'hidden', userInvocable: false }
      ]
    })
    const service = setup()
    await service.start('thread')
    expect(harness.config).toMatchObject({
      workingDirectory: '/project',
      enableConfigDiscovery: true,
      enableSkills: true
    })
    expect(await service.listSkills('thread')).toEqual({
      skills: [
        {
          name: 'review',
          commandName: 'plugin:review',
          description: 'Review changes',
          source: 'plugin'
        }
      ]
    })
    expect((await service.listSkills('missing')).error).toContain('Connect')
  })

  it('expands selected skills with arguments, retaining the original command and attachments', async () => {
    harness.listSkills.mockResolvedValue({ skills: [skill] })
    const service = setup()
    const attachment = { id: 'a', type: 'file' as const, path: '/repo/file', displayName: 'file' }
    expect((await service.send({ ...input, attachments: [attachment] })).ok).toBe(true)
    expect(harness.invokeCommand).toHaveBeenCalledWith({ name: 'plugin:review', input: 'the diff' })
    expect(harness.send).toHaveBeenCalledWith({
      prompt: 'Expanded instructions',
      displayPrompt: input.prompt,
      agentMode: 'interactive',
      attachments: [{ type: 'file', path: '/repo/file', displayName: 'file' }]
    })
  })

  it('sends picked preview elements as hidden context next to their screenshots', async () => {
    const service = setup()
    const attachment = {
      id: 'a',
      type: 'blob' as const,
      data: 'AA==',
      mimeType: 'image/png',
      displayName: 'button “Save”',
      previewUrl: 'data:image/png;base64,AA==',
      element: {
        pageUrl: 'http://localhost:4000/',
        pageTitle: 'App',
        selector: '#save',
        tagName: 'button',
        role: 'button',
        accessibleName: 'Save',
        text: 'Save',
        html: '<button id="save">Save</button>',
        components: [],
        sourceFile: null,
        rect: { x: 0, y: 0, width: 10, height: 10 },
        viewport: { width: 100, height: 100 }
      }
    }
    const prompt = 'Make [📎 button “Save”] blue'
    expect((await service.send({ ...input, prompt, attachments: [attachment] })).ok).toBe(true)
    const sent = harness.send.mock.lastCall?.[0]
    expect(sent).toMatchObject({
      displayPrompt: prompt,
      attachments: [
        { type: 'blob', data: 'AA==', mimeType: 'image/png', displayName: 'button “Save”' }
      ]
    })
    expect(sent.prompt).toMatch(/^Make \[📎 button “Save”\] blue\n\n<preview_feedback>/)
    expect(sent.prompt).toContain('- Selector: `#save`')
    expect(sent.attachments[0]).not.toHaveProperty('element')
  })

  it("makes a new thread's checkout before its first prompt, moving into a new worktree", async () => {
    let cwd = '/project'
    const prepareThread = vi.fn(async () => {
      cwd = '/project.worktrees/fix'
      return { ok: true as const, cwdChanged: true }
    })
    const service = setup(true, {
      resolveThread: (id) => ({
        thread: { id, resumeSessionId: null, latestCopilotTitle: null } as PersistedThread,
        cwd,
        yoloEnabled: true
      }),
      prepareThread
    })
    await service.start('thread')
    expect(harness.config?.workingDirectory).toBe('/project')

    expect((await service.send({ ...input, prompt: 'Fix it' })).ok).toBe(true)

    expect(prepareThread).toHaveBeenCalledWith('thread', 'Fix it')
    expect(harness.createSession).toHaveBeenCalledTimes(2)
    expect(harness.config?.workingDirectory).toBe('/project.worktrees/fix')
    expect(harness.send).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'Fix it' }))
  })

  it('does not send when the checkout cannot be made', async () => {
    const service = setup(true, {
      prepareThread: async () => ({ ok: false, error: 'Commit or stash first.' })
    })
    expect(await service.send({ ...input, prompt: 'Fix it' })).toMatchObject({
      ok: false,
      error: 'Commit or stash first.'
    })
    expect(harness.send).not.toHaveBeenCalled()
  })

  it('accepts the leading dollar skill syntax without executing arbitrary CLI commands', async () => {
    harness.listSkills.mockResolvedValue({ skills: [skill] })
    const service = setup()
    await service.send({ ...input, prompt: '$plugin:review' })
    expect(harness.invokeCommand).toHaveBeenCalledWith({ name: 'plugin:review', input: '' })
    emit('session.idle', {})
    await service.send({ ...input, prompt: '/clear' })
    expect(harness.invokeCommand).toHaveBeenCalledTimes(1)
    expect(harness.send).toHaveBeenLastCalledWith(expect.objectContaining({ prompt: '/clear' }))
  })

  it('reports catalog failures without breaking the conversation or silently sending a skill', async () => {
    const service = setup()
    await service.start('thread')
    harness.listSkills.mockRejectedValueOnce(new Error('Catalog unavailable'))
    expect(await service.listSkills('thread')).toEqual({ skills: [], error: 'Catalog unavailable' })
    expect(service.getSession('thread')?.phase).toBe('idle')
    harness.listSkills.mockRejectedValueOnce(new Error('Skill lookup failed'))
    expect((await service.send(input)).error).toBe('Skill lookup failed')
    expect(harness.send).not.toHaveBeenCalled()
  })

  it('rejects manually typed disabled skills before invoking or sending', async () => {
    harness.listSkills.mockResolvedValue({ skills: [{ ...skill, enabled: false }] })
    expect((await setup().send(input)).error).toContain('not available')
    expect(harness.invokeCommand).not.toHaveBeenCalled()
    expect(harness.send).not.toHaveBeenCalled()
  })

  it('does not send a skill after stopping while its expansion is pending', async () => {
    harness.listSkills.mockResolvedValue({ skills: [skill] })
    const expansion = deferred<unknown>()
    harness.invokeCommand.mockReturnValueOnce(expansion.promise)
    const service = setup()
    await service.start('thread')
    const sending = service.send(input)
    await vi.waitFor(() => expect(harness.invokeCommand).toHaveBeenCalled())
    await service.abort('thread')
    expansion.resolve({ kind: 'agent-prompt', prompt: 'Instructions', displayPrompt: '/review' })
    expect((await sending).ok).toBe(false)
    expect(harness.send).not.toHaveBeenCalled()
    expect(service.getSession('thread')?.phase).toBe('idle')
  })

  it('keeps injected context and autopilot continuations out of recalled user prompts', async () => {
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: '/review', source: 'user' }),
      event('user.message', { content: 'Hidden skill instructions', source: 'skill-review' }),
      event('user.message', { content: 'Continue', isAutopilotContinuation: true })
    ])
    const service = setup()
    const result = await service.start('thread')
    expect(result.snapshot?.timeline).toEqual([
      expect.objectContaining({ type: 'user', content: '/review' })
    ])
    emit('user.message', { content: 'More injected instructions', source: 'system' })
    expect(service.getSession('thread')?.timeline).toHaveLength(1)
  })
})

it('expands multiple inline skills once each and preserves the surrounding request', async () => {
  harness.listSkills.mockResolvedValue({
    skills: ['review', 'test'].map((name) => ({
      name,
      description: name,
      source: 'project',
      enabled: true,
      userInvocable: true
    }))
  })
  harness.invokeCommand.mockImplementation(async ({ name }) => ({
    kind: 'agent-prompt',
    prompt: `Instructions for ${name}`,
    displayPrompt: `/${name}`
  }))
  const prompt = 'Use $review and $test, then $review again on this diff'
  const service = setup()
  expect(
    (await service.send({ threadId: 'thread', prompt, attachments: [], agentMode: 'interactive' }))
      .ok
  ).toBe(true)
  expect(harness.invokeCommand).toHaveBeenCalledTimes(2)
  expect(harness.invokeCommand).toHaveBeenCalledWith({ name: 'review', input: prompt })
  expect(harness.send).toHaveBeenCalledWith(
    expect.objectContaining({
      prompt: `Instructions for review\n\nInstructions for test\n\n${prompt}`,
      displayPrompt: prompt
    })
  )
})

describe('resetting and forking conversations', () => {
  const turns = (): SessionEvent[] => [
    event('user.message', { content: 'First' }, { id: 'u1' }),
    event('assistant.message', { messageId: 'a1', content: 'First answer' }, { id: 'e2' }),
    event('session.idle', {}, { id: 'e3' }),
    event('user.message', { content: 'Second' }, { id: 'u2' }),
    event('assistant.message', { messageId: 'a2', content: 'Second answer' }, { id: 'e5' }),
    event('session.idle', {}, { id: 'e6' })
  ]

  it('cuts the conversation after a turn once confirmed', async () => {
    const history = turns()
    harness.getEvents.mockResolvedValue(history)
    const confirmReset = vi.fn(async () => false)
    const onHistoryTruncated = vi.fn()
    const service = setup(true, { confirmReset, onHistoryTruncated })
    await service.start('thread')

    const cancelled = await service.resetToMessage({
      threadId: 'thread',
      messageId: 'assistant:a1'
    })
    expect(cancelled).toMatchObject({ ok: false, cancelled: true })
    expect(harness.truncate).not.toHaveBeenCalled()

    confirmReset.mockResolvedValue(true)
    harness.truncate.mockImplementation(async () => {
      harness.getEvents.mockResolvedValue(history.slice(0, 3))
    })
    const result = await service.resetToMessage({ threadId: 'thread', messageId: 'assistant:a1' })
    expect(harness.truncate).toHaveBeenCalledWith({ eventId: 'u2' })
    expect(result.ok).toBe(true)
    expect(result.snapshot?.timeline.map((item) => item.id)).toEqual(['user:u1', 'assistant:a1'])
    expect(onHistoryTruncated).toHaveBeenCalledWith('thread', {
      lastUserMessage: 'First',
      messageIds: ['assistant:a1']
    })
  })

  it("doesn't reset to the latest turn or while Copilot works", async () => {
    harness.getEvents.mockResolvedValue(turns())
    const service = setup(true, { confirmReset: async () => true })
    await service.start('thread')
    expect(
      await service.resetToMessage({ threadId: 'thread', messageId: 'assistant:a2' })
    ).toMatchObject({ ok: false, error: 'That message is already the latest one.' })
    emit('assistant.turn_start', { turnId: 't' })
    expect(service.getSession('thread')?.phase).toBe('running')
    expect(
      (await service.resetToMessage({ threadId: 'thread', messageId: 'assistant:a1' })).ok
    ).toBe(false)
    expect(harness.truncate).not.toHaveBeenCalled()
  })

  it('forks a thread from the end of a turn', async () => {
    harness.getEvents.mockResolvedValue(turns())
    const createForkedThread = vi.fn(() => ({ ok: true }))
    const service = setup(true, { createForkedThread })
    await service.start('thread')
    expect(await service.forkThread({ threadId: 'thread', messageId: 'assistant:a1' })).toEqual({
      ok: true
    })
    expect(harness.fork).toHaveBeenCalledWith({ sessionId: 'session-id', toEventId: 'u2' })
    expect(createForkedThread).toHaveBeenCalledWith({
      sourceThreadId: 'thread',
      sessionId: 'forked-session',
      history: { lastUserMessage: 'First', messageIds: ['assistant:a1'] }
    })

    await service.forkThread({ threadId: 'thread' })
    expect(harness.fork).toHaveBeenLastCalledWith({ sessionId: 'session-id' })
  })

  it('starts an aside on a fork of the thread, leaving out what it inherited', async () => {
    harness.getEvents.mockResolvedValue(turns())
    let aside: PersistedThread['aside'] = undefined
    const setAside = vi.fn((_threadId: string, value: PersistedThread['aside'] | null) => {
      aside = value ?? undefined
    })
    const onSessionStarted = vi.fn()
    const service = setup(true, { getAside: () => aside ?? null, setAside, onSessionStarted })
    await service.start('thread')
    harness.createSession.mockClear()

    const result = await service.start('aside:thread')
    expect(result.ok).toBe(true)
    expect(harness.fork).toHaveBeenCalledWith({ sessionId: 'session-id' })
    expect(aside).toMatchObject({ sessionId: 'session-id', baseEventId: 'e6' })
    expect(result.snapshot?.timeline).toEqual([])
    expect(result.snapshot?.asideContext).toMatchObject({
      earlierMessageCount: 3,
      lastMessage: { id: 'assistant:a2', role: 'assistant', content: 'Second answer' }
    })
    expect(result.snapshot?.title).toBeNull()
    expect(onSessionStarted).toHaveBeenCalledTimes(1)
    expect(harness.config?.tools).toBeUndefined()
  })

  it('derives asideContext skipping empty assistant or subagent messages and falls back to user message', async () => {
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: 'Prompt' }, { id: 'u1' }),
      event('assistant.message', { messageId: 'a1', content: '   ' }, { id: 'e2' }),
      event(
        'assistant.message',
        { messageId: 'sub', content: 'Subagent reply' },
        { id: 'e3', agentId: 'worker-1' }
      )
    ])
    let aside: PersistedThread['aside'] = undefined
    const service = setup(true, {
      getAside: () => aside ?? null,
      setAside: (_threadId, value) => {
        aside = value ?? undefined
      }
    })
    await service.start('thread')
    const result = await service.start('aside:thread')
    expect(result.snapshot?.asideContext).toMatchObject({
      earlierMessageCount: 0,
      lastMessage: { id: 'user:u1', role: 'user', content: 'Prompt' }
    })
  })
})

describe('incremental streaming broadcasts', () => {
  it('coalesces streaming deltas over session-items without re-broadcasting full snapshots', async () => {
    vi.useFakeTimers()
    try {
      const service = setup()
      await service.start('thread')
      harness.broadcast.mockClear()

      // First token flushes immediately for zero first-token latency; rapid follow-ups coalesce.
      emit('assistant.message_delta', { messageId: 'm1', deltaContent: 'Hel' })
      emit('assistant.message_delta', { messageId: 'm1', deltaContent: 'lo ' })
      emit('assistant.message_delta', { messageId: 'm1', deltaContent: 'world' })

      // getSession() is always synchronously up to date.
      expect(service.getSession('thread')?.timeline).toEqual([
        expect.objectContaining({ id: 'assistant:m1', content: 'Hello world', streaming: true })
      ])
      // No full snapshot broadcast for streaming deltas.
      expect(
        harness.broadcast.mock.calls.filter(([ch]) => ch === IPC_CHANNELS.copilot.session)
      ).toHaveLength(0)
      const itemCallsBeforeTimer = harness.broadcast.mock.calls.filter(
        ([ch]) => ch === IPC_CHANNELS.copilot.sessionItems
      )
      expect(itemCallsBeforeTimer).toHaveLength(1)
      expect(itemCallsBeforeTimer[0][1].items).toEqual([
        expect.objectContaining({ id: 'assistant:m1', content: 'Hel' })
      ])

      // Advancing past the coalesce window sends a single combined update.
      vi.advanceTimersByTime(40)
      const itemCallsAfterTimer = harness.broadcast.mock.calls.filter(
        ([ch]) => ch === IPC_CHANNELS.copilot.sessionItems
      )
      expect(itemCallsAfterTimer).toHaveLength(2)
      expect(itemCallsAfterTimer[1][1].items).toEqual([
        expect.objectContaining({ id: 'assistant:m1', content: 'Hello world' })
      ])

      // A full snapshot cancels any pending coalesced delta timer so stale items never fire after it.
      harness.broadcast.mockClear()
      emit('assistant.message_delta', { messageId: 'm1', deltaContent: '!' })
      emit('session.idle', {})
      vi.advanceTimersByTime(100)
      expect(
        harness.broadcast.mock.calls.filter(([ch]) => ch === IPC_CHANNELS.copilot.sessionItems)
      ).toHaveLength(0)
      const finalSnapshot = harness.broadcast.mock.calls
        .filter(([ch]) => ch === IPC_CHANNELS.copilot.session)
        .at(-1)?.[1].snapshot
      expect(finalSnapshot?.timeline).toEqual([
        expect.objectContaining({ id: 'assistant:m1', content: 'Hello world!', streaming: false })
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('stale-cache auto-compaction', () => {
  const pastIso = (): string => new Date(Date.now() - 60_000).toISOString()
  const futureIso = (): string => new Date(Date.now() + 300_000).toISOString()

  it('tracks context size and cache expiration from live events, ignoring sub-agent and compaction usage', async () => {
    const saveSessionCache = vi.fn()
    const service = setup(true, { saveSessionCache })
    await service.start('thread')

    const expires = futureIso()
    emit('session.usage_info', { currentTokens: 72_000, tokenLimit: 200_000, messagesLength: 12 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: expires, inputTokens: 72_000 })
    expect(service.getSession('thread')).toMatchObject({
      contextTokens: 72_000,
      contextTokenLimit: 200_000,
      cacheExpiresAt: expires
    })
    expect(saveSessionCache).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sessionId: 'session-id',
        cacheByModel: { model: expires },
        contextTokens: 72_000,
        tokenLimit: 200_000
      })
    )

    // Sub-agent and compaction usage calls must not overwrite the main thread's cache timestamp.
    const otherExpires = new Date(Date.now() + 999_000).toISOString()
    harness.listener!(
      event(
        'assistant.usage',
        { model: 'model', cacheExpiresAt: otherExpires, interactionType: 'conversation-subagent' },
        { agentId: 'sub-1' }
      )
    )
    emit('assistant.usage', {
      model: 'model',
      cacheExpiresAt: otherExpires,
      interactionType: 'conversation-compaction'
    })
    expect(service.getSession('thread')?.cacheExpiresAt).toBe(expires)
  })

  it('hydrates cache state from persisted store and runtime metrics on resume', async () => {
    const stale = pastIso()
    harness.getEvents.mockResolvedValue([
      event('user.message', { content: 'Earlier' }),
      event('assistant.message', { messageId: 'a1', content: 'Answer' })
    ])
    harness.recomputeContextTokens.mockResolvedValue({
      totalTokens: 84_000,
      messagesTokenCount: 70_000,
      systemTokenCount: 14_000
    })
    const service = setup(true, {
      getSessionCache: () => ({
        sessionId: 'session-id',
        id: 'session-id',
        cacheByModel: { model: stale },
        contextTokens: 80_000,
        tokenLimit: 200_000,
        updatedAt: stale
      })
    })
    const started = await service.start('thread')
    expect(started.snapshot).toMatchObject({
      contextTokens: 84_000,
      contextTokenLimit: 200_000,
      cacheExpiresAt: stale
    })
  })

  it('compacts before sending when cache is stale and context exceeds threshold', async () => {
    const order: string[] = []
    harness.compact.mockImplementation(async () => {
      order.push('compact')
      return {
        success: true,
        tokensRemoved: 65_000,
        messagesRemoved: 12,
        contextWindow: { tokenLimit: 200_000, currentTokens: 15_000, messagesLength: 3 }
      }
    })
    harness.send.mockImplementation(async () => {
      order.push('send')
      return 'msg-1'
    })
    const service = setup(true, { getAutoCompactThresholdTokens: () => 50_000 })
    await service.start('thread')
    emit('session.usage_info', { currentTokens: 80_000, tokenLimit: 200_000, messagesLength: 15 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })

    const result = await service.send({
      threadId: 'thread',
      prompt: 'Continue',
      attachments: [],
      agentMode: 'interactive'
    })
    expect(result.ok).toBe(true)
    expect(order).toEqual(['compact', 'send'])
    expect(harness.compact).toHaveBeenCalledWith({ trigger: 'manual' })
    expect(service.getSession('thread')).toMatchObject({
      contextTokens: 15_000,
      cacheExpiresAt: null,
      compacting: false
    })
  })

  it('skips auto-compaction when opted out, cache is warm, below threshold, or disabled', async () => {
    let threshold: number | null = 50_000
    const service = setup(true, { getAutoCompactThresholdTokens: () => threshold })
    await service.start('thread')

    // Warm cache -> no compact
    emit('session.usage_info', { currentTokens: 80_000, tokenLimit: 200_000, messagesLength: 10 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: futureIso() })
    await service.send({
      threadId: 'thread',
      prompt: 'Warm',
      attachments: [],
      agentMode: 'interactive'
    })
    emit('session.idle', {})

    // Stale cache but at/below threshold -> no compact
    emit('session.usage_info', { currentTokens: 50_000, tokenLimit: 200_000, messagesLength: 10 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })
    await service.send({
      threadId: 'thread',
      prompt: 'At threshold',
      attachments: [],
      agentMode: 'interactive'
    })
    emit('session.idle', {})

    // Stale cache and above threshold, but user opted out -> no compact
    emit('session.usage_info', { currentTokens: 90_000, tokenLimit: 200_000, messagesLength: 10 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })
    await service.send({
      threadId: 'thread',
      prompt: 'Opt out',
      attachments: [],
      agentMode: 'interactive',
      skipAutoCompact: true
    })
    emit('session.idle', {})

    // Disabled threshold -> no compact
    threshold = null
    await service.send({
      threadId: 'thread',
      prompt: 'Disabled',
      attachments: [],
      agentMode: 'interactive'
    })

    expect(harness.compact).not.toHaveBeenCalled()
    expect(harness.send).toHaveBeenCalledTimes(4)
  })

  it('does not silently send and recache when compaction fails', async () => {
    harness.compact.mockResolvedValueOnce({
      success: false,
      tokensRemoved: 0,
      messagesRemoved: 0
    })
    const service = setup(true, { getAutoCompactThresholdTokens: () => 50_000 })
    await service.start('thread')
    emit('session.usage_info', { currentTokens: 85_000, tokenLimit: 200_000, messagesLength: 10 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })

    const result = await service.send({
      threadId: 'thread',
      prompt: 'Next step',
      attachments: [],
      agentMode: 'interactive'
    })
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Could not compact')
    expect(harness.send).not.toHaveBeenCalled()
    expect(service.getSession('thread')).toMatchObject({ phase: 'idle', compacting: false })
  })

  it('aborts compaction without sending when stopped in flight', async () => {
    const pendingCompact = deferred<{
      success: boolean
      tokensRemoved: number
      messagesRemoved: number
    }>()
    harness.compact.mockReturnValueOnce(pendingCompact.promise)
    const service = setup(true, { getAutoCompactThresholdTokens: () => 50_000 })
    await service.start('thread')
    emit('session.usage_info', { currentTokens: 90_000, tokenLimit: 200_000, messagesLength: 10 })
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })

    const sending = service.send({
      threadId: 'thread',
      prompt: 'Cancel me',
      attachments: [],
      agentMode: 'interactive'
    })
    await vi.waitFor(() => expect(service.getSession('thread')?.compacting).toBe(true))

    await service.abort('thread')
    expect(harness.abortManualCompaction).toHaveBeenCalledTimes(1)
    pendingCompact.resolve({ success: true, tokensRemoved: 10_000, messagesRemoved: 2 })

    expect((await sending).ok).toBe(false)
    expect(harness.send).not.toHaveBeenCalled()
    expect(service.getSession('thread')).toMatchObject({ phase: 'idle', compacting: false })
  })

  it('records a timeline notice and clears stale cache on session.compaction_complete', async () => {
    const service = setup()
    await service.start('thread')
    emit('assistant.usage', { model: 'model', cacheExpiresAt: pastIso() })
    emit('session.compaction_complete', {
      success: true,
      preCompactionTokens: 92_000,
      postCompactionTokens: 14_000,
      tokensRemoved: 78_000,
      tokenLimit: 200_000
    })

    const snap = service.getSession('thread')
    expect(snap).toMatchObject({
      contextTokens: 14_000,
      contextTokenLimit: 200_000,
      cacheExpiresAt: null,
      compacting: false
    })
    expect(snap?.timeline.at(-1)).toMatchObject({
      type: 'notice',
      tone: 'info',
      content: 'Compacted conversation (92k → 14k tokens).'
    })
  })
})
