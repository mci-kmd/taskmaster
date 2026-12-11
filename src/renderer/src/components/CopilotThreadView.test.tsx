// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  BranchStatusSnapshot,
  CopilotApi,
  CopilotSessionSnapshot,
  ThreadCommitPhase,
  ThreadSnapshot
} from '../../../shared/app-types'
import CopilotThreadView from './CopilotThreadView'

const mock = vi.hoisted(() => ({
  getSession: vi.fn(),
  listSkills: vi.fn(),
  start: vi.fn(),
  send: vi.fn(),
  cancelQueued: vi.fn(),
  abort: vi.fn(),
  respond: vi.fn(),
  authenticateMcpServer: vi.fn(),
  setModel: vi.fn(),
  getFavoriteModels: vi.fn(),
  setModelFavorite: vi.fn(),
  onFavoriteModels: vi.fn(),
  getSdkStatus: vi.fn(),
  updateSdk: vi.fn(),
  pickAttachments: vi.fn(),
  getPathForFile: vi.fn(),
  resetToMessage: vi.fn(),
  resetAside: vi.fn(),
  onSession: vi.fn(),
  onSessionItems: vi.fn(),
  onSdkStatus: vi.fn()
}))
const appState = vi.hoisted(() => ({
  getBranchStatus: vi.fn(),
  commitThreadChanges: vi.fn(),
  pushThreadChanges: vi.fn(),
  moveThreadCheckout: vi.fn(),
  onCommitProgress: vi.fn()
}))
vi.mock('../shared/api/client', () => ({ getRendererApi: () => ({ copilot: mock, appState }) }))
let listener: Parameters<CopilotApi['onSession']>[0]
let itemsListener: Parameters<CopilotApi['onSessionItems']>[0]
let commitProgress: (payload: { threadId: string; phase: ThreadCommitPhase }) => void
let threadCount = 0
const thread = (): ThreadSnapshot => ({ id: `test-${++threadCount}` }) as ThreadSnapshot
function snapshot(
  threadId: string,
  patch: Partial<CopilotSessionSnapshot> = {}
): CopilotSessionSnapshot {
  return {
    threadId,
    sessionId: 'session',
    title: null,
    phase: 'idle',
    model: 'model',
    reasoningEffort: null,
    nextModelSelection: null,
    agentMode: 'interactive',
    models: [
      {
        id: 'model',
        name: 'Test model',
        supportsVision: true,
        supportedReasoningEfforts: ['low', 'high'],
        defaultReasoningEffort: null
      }
    ],
    timeline: [],
    pendingInteraction: null,
    mcpServersNeedingAuth: [],
    mcpServersSigningIn: [],
    queuedMessages: [],
    steeringMessages: [],
    error: null,
    ...patch
  }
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
const input = (): HTMLTextAreaElement => screen.getByRole('combobox', { name: 'Message Copilot' })
const send = (): HTMLButtonElement => screen.getByRole('button', { name: 'Send' })
async function ready(): Promise<void> {
  await screen.findByText('Ready')
}

beforeEach(() => {
  vi.resetAllMocks()
  mock.getSession.mockImplementation(async (id) => snapshot(id))
  mock.listSkills.mockResolvedValue({ skills: [] })
  mock.getSdkStatus.mockResolvedValue(null)
  mock.onSession.mockImplementation((callback) => {
    listener = callback
    return vi.fn()
  })
  mock.onSessionItems.mockImplementation((callback) => {
    itemsListener = callback
    return vi.fn()
  })
  mock.onSdkStatus.mockReturnValue(vi.fn())
  mock.getFavoriteModels.mockResolvedValue([])
  mock.onFavoriteModels.mockReturnValue(vi.fn())
  mock.send.mockResolvedValue({ ok: true })
  mock.respond.mockResolvedValue(true)
  appState.getBranchStatus.mockResolvedValue(null)
  appState.onCommitProgress.mockImplementation((callback) => {
    commitProgress = callback
    return vi.fn()
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function chooseOption(label: string, option: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  if (label === 'Model') {
    fireEvent.click(screen.getByRole('treeitem', { name: 'Other models' }))
    fireEvent.click(screen.getByRole('treeitem', { name: option }))
  } else {
    fireEvent.click(screen.getByRole('option', { name: option }))
  }
}

describe('Copilot session composer', () => {
  it('lets the user sign in to an MCP server while Copilot waits for input', async () => {
    const t = thread()
    const needsAuth = snapshot(t.id, {
      phase: 'running',
      mcpServersNeedingAuth: ['azure_devops'],
      pendingInteraction: {
        id: 'ask',
        kind: 'user-input',
        title: 'Copilot needs your input',
        description: 'Run /mcp auth azure_devops',
        choices: ['Authenticated; continue'],
        allowFreeform: true
      }
    })
    mock.getSession.mockResolvedValue(needsAuth)
    mock.authenticateMcpServer.mockResolvedValue({
      ok: true,
      snapshot: { ...needsAuth, mcpServersSigningIn: ['azure_devops'] }
    })
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to azure_devops' }))
    expect(mock.authenticateMcpServer).toHaveBeenCalledWith({
      threadId: t.id,
      serverName: 'azure_devops'
    })
    expect(
      await screen.findByText('Finish signing in to azure_devops in your browser.')
    ).toBeTruthy()

    act(() => listener({ snapshot: { ...needsAuth, mcpServersNeedingAuth: [] } }))
    expect(screen.queryByRole('button', { name: /sign-in|sign in/i })).toBeNull()
  })

  it('omits the visible session status header while keeping updates accessible', async () => {
    const sdkStatus = {
      installedVersion: '1.0.0',
      runtimeVersion: '1.0.0',
      latestVersion: '2.0.0',
      updateAvailable: true,
      updateState: 'idle',
      blockingThreads: []
    }
    mock.getSdkStatus.mockResolvedValue(sdkStatus)
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()

    expect(document.querySelector('.tm-session-header')).toBeNull()
    expect(screen.getByRole('status').classList.contains('sr-only')).toBe(true)
    expect(
      screen.getByRole('button', { name: 'Update available' }).closest('.tm-session-bottom')
    ).not.toBeNull()
  })

  it('keeps drafts and attachments per thread, including after changing views', async () => {
    const a = thread(),
      b = thread()
    const attachment = { id: 'file', type: 'file', displayName: 'notes.md', path: '/notes.md' }
    mock.pickAttachments.mockResolvedValue({ ok: true, attachments: [attachment] })
    const view = render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Draft for A' } })
    const attach = screen.getByRole('button', { name: 'Attach files' })
    expect(attach.querySelector('svg')).toBeTruthy()
    expect(attach.textContent).not.toContain('＋')
    fireEvent.click(attach)
    await screen.findByRole('button', { name: 'Remove notes.md' })
    view.rerender(<CopilotThreadView thread={b} onSessionChange={vi.fn()} />)
    expect(input().value).toBe('')
    expect(screen.queryByRole('button', { name: 'Remove notes.md' })).toBeNull()
    await ready()
    fireEvent.change(input(), { target: { value: 'Draft for B' } })
    view.rerender(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    expect(input().value).toBe('Draft for A [📎 notes.md] ')
    expect(screen.getByRole('button', { name: 'Remove notes.md' })).toBeTruthy()
    view.unmount()
    render(<CopilotThreadView thread={b} onSessionChange={vi.fn()} />)
    expect(input().value).toBe('Draft for B')
  })

  it('marks pasted and picked files where they were added and shows image thumbnails', async () => {
    const a = thread()
    mock.pickAttachments.mockResolvedValue({
      ok: true,
      attachments: [
        {
          id: 'picked',
          type: 'file',
          path: '/shot.png',
          displayName: 'image.png',
          previewUrl: 'data:image/png;base64,cGlja2Vk'
        }
      ]
    })
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Compare this with that' } })
    input().setSelectionRange(12, 12)
    const image = new File(['png'], 'image.png', { type: 'image/png' })
    fireEvent.paste(input(), { clipboardData: { files: [image] } })
    const pasted = await screen.findByRole('button', { name: 'Remove image.png' })
    expect(input().value).toBe('Compare this [📎 image.png] with that')
    expect(input().selectionStart).toBe('Compare this [📎 image.png]'.length)
    expect(pasted.querySelector('img')?.getAttribute('src')).toBe(
      `data:image/png;base64,${btoa('png')}`
    )

    input().setSelectionRange(input().value.length, input().value.length)
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    const picked = await screen.findByRole('button', { name: 'Remove image (2).png' })
    expect(picked.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,cGlja2Vk')
    expect(input().value).toBe('Compare this [📎 image.png] with that [📎 image (2).png] ')

    fireEvent.click(pasted)
    expect(input().value).toBe('Compare this with that [📎 image (2).png] ')
    const chip = document.querySelector('.tm-session-prompt-marker')
    expect(chip?.textContent).toBe('[📎 image (2).png]')
    expect(chip?.closest('[aria-hidden="true"]')).toBeTruthy()

    const value = input().value
    const inside = value.indexOf('[') + 5
    fireEvent.change(input(), {
      target: {
        value: value.slice(0, inside) + 'x' + value.slice(inside),
        selectionStart: inside + 1,
        selectionEnd: inside + 1
      }
    })
    expect(input().value).toBe('Compare this with that [📎 image (2).png]x ')
    const typed = input().value
    const end = typed.indexOf(']') + 1
    fireEvent.change(input(), {
      target: {
        value: typed.slice(0, end - 1) + typed.slice(end),
        selectionStart: end - 1,
        selectionEnd: end - 1
      }
    })
    expect(input().value).toBe('Compare this with that x ')
    expect(screen.queryByRole('button', { name: 'Remove image (2).png' })).toBeNull()
    expect(document.querySelector('.tm-session-prompt-marker')).toBeNull()
  })

  it('collapses long pasted text into a pill that opens read-only and sends the full text', async () => {
    const a = thread()
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const text = Array.from({ length: 20 }, (_, index) => `log line ${index + 1}`).join('\n')
    const paste = (value: string): void => {
      fireEvent.paste(input(), { clipboardData: { files: [], getData: () => value } })
    }
    fireEvent.change(input(), { target: { value: 'Why did this fail?\n' } })
    input().setSelectionRange(input().value.length, input().value.length)
    paste('short\npaste')
    expect(screen.queryByRole('button', { name: /Pasted text/ })).toBeNull()
    paste(`${text}\n`)
    expect(input().value).toBe('Why did this fail?\n[📎 Pasted text, 20 lines]')

    fireEvent.click(screen.getByRole('button', { name: 'Pasted text, 20 lines' }))
    const dialog = await screen.findByRole('dialog', { name: 'Pasted text, 20 lines' })
    expect(within(dialog).getByLabelText('Pasted text').textContent).toBe(`${text}\n`)
    expect(within(dialog).queryByRole('textbox')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }))

    paste(text)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Pasted text, 20 lines (2)' }))
    expect(input().value).toBe('Why did this fail?\n[📎 Pasted text, 20 lines]')

    fireEvent.click(send())
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: `Why did this fail?\n${text}`, attachments: [] })
      )
    )
  })

  it('drops attachments whose markers a long paste replaces', async () => {
    const a = thread()
    mock.pickAttachments.mockResolvedValue({
      ok: true,
      attachments: [{ id: 'picked', type: 'file', path: '/a.png', displayName: 'image.png' }]
    })
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'See ' } })
    input().setSelectionRange(4, 4)
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    await screen.findByRole('button', { name: 'Remove image.png' })
    expect(input().value).toBe('See [📎 image.png] ')
    // The selection ends inside the marker, so the whole marker is replaced.
    input().setSelectionRange(0, 8)
    const text = Array.from({ length: 16 }, (_, index) => `line ${index + 1}`).join('\n')
    fireEvent.paste(input(), { clipboardData: { files: [], getData: () => text } })
    expect(input().value).toBe('[📎 Pasted text, 16 lines] ')
    expect(screen.queryByRole('button', { name: 'Remove image.png' })).toBeNull()
  })

  it('sends files with their markers', async () => {
    const a = thread()
    mock.pickAttachments.mockResolvedValue({
      ok: true,
      attachments: [{ id: 'picked', type: 'file', path: '/a.png', displayName: 'image.png' }]
    })
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Compare' } })
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    await screen.findByRole('button', { name: 'Remove image.png' })
    input().setSelectionRange(8, 8)
    fireEvent.keyDown(input(), { key: 'ArrowRight' })
    expect(input().selectionStart).toBe('Compare [📎 image.png]'.length)
    fireEvent.keyDown(input(), { key: 'ArrowLeft' })
    expect(input().selectionStart).toBe(8)
    fireEvent.click(send())
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'Compare [📎 image.png]',
          attachments: [expect.objectContaining({ id: 'picked', displayName: 'image.png' })]
        })
      )
    )
  })

  it('shows file markers inline in sent messages', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        timeline: [
          {
            id: 'user',
            type: 'user',
            content: 'Look at [📎 a [1].png] then fix it',
            attachments: ['a [1].png', 'notes.md'],
            timestamp: ''
          }
        ]
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const message = await screen.findByRole('article', { name: 'Your message' })
    const inline = message.querySelector('.tm-session-inline-attachment')
    expect(inline?.textContent).toBe('a [1].png')
    expect(message.textContent).toContain('Look at a [1].png then fix it')
    expect(
      [...message.querySelectorAll('.tm-session-attachment')].map((chip) => chip.textContent)
    ).toEqual(['notes.md'])
  })

  it('retains the draft and recovers controls after a rejected send', async () => {
    mock.send.mockRejectedValueOnce(new Error('Connection lost'))
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Please fix it' } })
    fireEvent.click(send())
    expect((await screen.findByRole('alert')).textContent).toContain('Connection lost')
    expect(input().value).toBe('Please fix it')
    expect(send().disabled).toBe(false)
    fireEvent.click(send())
    await waitFor(() => expect(input().value).toBe(''))
    expect(mock.send).toHaveBeenCalledTimes(2)
  })

  it('preserves edits made while sending, and prevents duplicate sends', async () => {
    const pending = deferred<{ ok: boolean }>()
    mock.send.mockReturnValue(pending.promise)
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'First message' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    fireEvent.keyDown(input(), { key: 'Enter' })
    fireEvent.change(input(), { target: { value: 'Next message' } })
    await act(async () => pending.resolve({ ok: true }))
    expect(mock.send).toHaveBeenCalledTimes(1)
    expect(input().value).toBe('Next message')
  })

  it('does not submit IME composition, Shift+Enter, connecting sessions, or pending requests', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(snapshot(a.id, { phase: 'connecting' }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await act(async () => undefined)
    fireEvent.change(input(), { target: { value: 'Hello' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mock.send).not.toHaveBeenCalled()
    act(() => listener({ snapshot: snapshot(a.id) }))
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(input(), { key: 'Enter', keyCode: 229 })
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true })
    expect(mock.send).not.toHaveBeenCalled()
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          phase: 'running',
          pendingInteraction: {
            id: 'permission',
            kind: 'permission',
            title: 'Allow read access?',
            description: '/file',
            allowSessionApproval: true
          }
        })
      })
    )
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mock.send).not.toHaveBeenCalled()
    expect(input().placeholder).toBe('Answer Copilot’s request above to continue…')
    expect((screen.getByRole('button', { name: 'Steer' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement).disabled).toBe(
      false
    )
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('replies to a pending question from the composer instead of answering the form', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        phase: 'running',
        pendingInteraction: {
          id: 'question',
          kind: 'elicitation',
          title: 'Copilot needs more information',
          description: 'Which approach?',
          mode: 'form',
          replyMode: 'steer'
        }
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const reply = await screen.findByRole('button', { name: 'Reply' })
    expect(input().placeholder).toBe('Or skip the questions and reply in your own words…')
    expect((reply as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(input(), { target: { value: 'Ask the team first' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'Ask the team first', replyToInteractionId: 'question' })
      )
    )
    expect(mock.send.mock.lastCall?.[0]).not.toHaveProperty('delivery')
  })

  it('steers by default while Copilot works and can queue follow-ups instead', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(snapshot(a.id, { phase: 'running' }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const steer = await screen.findByRole('button', { name: 'Steer' })
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
    expect(input().placeholder).toBe('Steer Copilot while it works…')
    fireEvent.change(input(), { target: { value: 'Use JWT instead' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'Use JWT instead', delivery: 'steer' })
      )
    )
    await waitFor(() => expect(input().value).toBe(''))
    expect(steer.closest('.tm-send')?.getAttribute('data-mode')).toBe('steer')

    const toggle = screen.getByRole('button', { name: 'Choose how to send while Copilot works' })
    fireEvent.click(toggle)
    const menu = screen.getByRole('menu', { name: 'Send while Copilot works' })
    expect(
      within(menu).getByRole('menuitemradio', { name: /Steer/ }).getAttribute('aria-checked')
    ).toBe('true')
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /Queue/ }))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(input())
    expect(screen.getByRole('button', { name: 'Queue' })).toBeTruthy()
    expect(input().placeholder).toBe('Queue a follow-up for when Copilot finishes…')
    fireEvent.change(input(), { target: { value: 'Then add tests' } })
    fireEvent.click(screen.getByRole('button', { name: 'Queue' }))
    await waitFor(() =>
      expect(mock.send).toHaveBeenLastCalledWith(
        expect.objectContaining({ prompt: 'Then add tests', delivery: 'queue' })
      )
    )

    act(() => listener({ snapshot: snapshot(a.id) }))
    expect(send()).toBeTruthy()
    const idleToggle = document.querySelector<HTMLButtonElement>('.tm-send-toggle')
    expect(idleToggle?.disabled).toBe(true)
    expect(idleToggle?.getAttribute('aria-hidden')).toBe('true')
    fireEvent.change(input(), { target: { value: 'New turn' } })
    fireEvent.click(send())
    await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(3))
    expect(mock.send.mock.calls[2][0]).not.toHaveProperty('delivery')
  })

  it('shows messages waiting for Copilot and cancels queued ones', async () => {
    const a = thread()
    const waiting = snapshot(a.id, {
      phase: 'running',
      steeringMessages: ['Keep the v1 API'],
      queuedMessages: [
        { id: 'q1', text: 'Add migration scripts' },
        { id: 'q2', text: 'Update the README' }
      ]
    })
    mock.getSession.mockResolvedValue(waiting)
    mock.cancelQueued.mockResolvedValue({
      ok: true,
      snapshot: { ...waiting, queuedMessages: [{ id: 'q2', text: 'Update the README' }] }
    })
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const list = await screen.findByRole('list', { name: 'Messages waiting for Copilot' })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['SteeringKeep the v1 API', 'QueuedAdd migration scripts', 'QueuedUpdate the README'])
    expect(within(list).getAllByRole('button')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Stop' }).title).toContain('discard')
    fireEvent.click(
      within(list).getByRole('button', { name: 'Cancel queued message: Add migration scripts' })
    )
    expect(mock.cancelQueued).toHaveBeenCalledWith({ threadId: a.id, queuedId: 'q1' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2))
    expect(screen.queryByText('Add migration scripts')).toBeNull()

    mock.cancelQueued.mockResolvedValue({
      ok: false,
      error: 'That message has already been sent to Copilot.'
    })
    fireEvent.click(
      within(list).getByRole('button', { name: 'Cancel queued message: Update the README' })
    )
    expect((await screen.findByRole('alert')).textContent).toContain('already been sent')
  })

  it('marks steered messages in the conversation', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        timeline: [
          { id: 'u1', type: 'user', content: 'Start', timestamp: '' },
          { id: 'u2', type: 'user', content: 'Adjust', timestamp: '', steered: true }
        ]
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const [first, second] = await screen.findAllByRole('article', { name: 'Your message' })
    expect(first.textContent).not.toContain('steered')
    expect(second.textContent).toContain('You · steered')
  })

  it('ignores late responses from the previously selected thread', async () => {
    const a = thread(),
      b = thread()
    const pending = deferred<CopilotSessionSnapshot>()
    mock.getSession.mockImplementation((id) =>
      id === a.id ? pending.promise : Promise.resolve(snapshot(id))
    )
    const view = render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    view.rerender(<CopilotThreadView thread={b} onSessionChange={vi.fn()} />)
    await ready()
    await act(async () =>
      pending.resolve(
        snapshot(a.id, {
          timeline: [{ id: 'old', type: 'assistant', content: 'Wrong thread', timestamp: '' }]
        })
      )
    )
    expect(screen.queryByText('Wrong thread')).toBeNull()
  })

  it('does not let a late initial snapshot overwrite a newer session event', async () => {
    const a = thread()
    const pending = deferred<CopilotSessionSnapshot>()
    mock.getSession.mockReturnValue(pending.promise)
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          phase: 'running',
          timeline: [{ id: 'new', type: 'assistant', content: 'Latest answer', timestamp: '' }]
        })
      })
    )
    await act(async () => pending.resolve(snapshot(a.id)))
    expect(screen.getByText('Latest answer')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('pins Copilot messages and lists them in a rail at the right edge', async () => {
    const a = { ...thread(), pinnedMessageIds: ['a1'] } as ThreadSnapshot
    mock.getSession.mockImplementation(async (id) =>
      snapshot(id, {
        timeline: [
          { id: 'u1', type: 'user', content: 'Question', timestamp: '' },
          { id: 'a1', type: 'assistant', content: 'First answer', timestamp: '' },
          { id: 'a2', type: 'assistant', content: '**Second** answer', timestamp: '' }
        ]
      })
    )
    const saved = deferred<void>()
    const onSetMessagePinned = vi.fn(() => saved.promise)
    const view = render(
      <CopilotThreadView
        thread={a}
        onSessionChange={vi.fn()}
        onSetMessagePinned={onSetMessagePinned}
      />
    )
    await ready()
    const rail = (): HTMLElement[] =>
      within(screen.getByRole('navigation', { name: 'Pinned messages' })).getAllByRole('button')
    expect(rail().map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'Pinned message 1 of 1: First answer'
    ])
    expect(screen.getByRole('region', { name: 'Conversation' }).className).toContain(
      'tm-session-scroll--with-pins'
    )

    const pins = screen.getAllByRole('button', { name: /^(Pin|Unpin) message$/ })
    expect(pins.map((pin) => pin.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    fireEvent.click(pins[1])
    expect(onSetMessagePinned).toHaveBeenCalledWith('a2', true)
    // Shows at once, before the saved thread arrives.
    expect(rail()).toHaveLength(2)
    view.rerender(
      <CopilotThreadView
        thread={{ ...a, pinnedMessageIds: ['a1', 'a2'] }}
        onSessionChange={vi.fn()}
        onSetMessagePinned={onSetMessagePinned}
      />
    )
    await act(async () => saved.resolve())
    expect(rail()[1].getAttribute('aria-label')).toBe('Pinned message 2 of 2: Second answer')
    // The generated heading replaces the message's start once it arrives.
    view.rerender(
      <CopilotThreadView
        thread={{
          ...a,
          pinnedMessageIds: ['a1', 'a2'],
          pinnedMessageTitles: { a2: 'Bolded follow-up' }
        }}
        onSessionChange={vi.fn()}
        onSetMessagePinned={onSetMessagePinned}
      />
    )
    expect(rail()[1].getAttribute('aria-label')).toBe('Pinned message 2 of 2: Bolded follow-up')

    // A failed save puts the pin back.
    onSetMessagePinned.mockImplementationOnce(() => Promise.reject(new Error('nope')))
    fireEvent.click(screen.getAllByRole('button', { name: 'Unpin message' })[0])
    expect(rail()).toHaveLength(1)
    await waitFor(() => expect(rail()).toHaveLength(2))
  })

  it('offers no pins without a way to save them', async () => {
    mock.getSession.mockImplementation(async (id) =>
      snapshot(id, {
        timeline: [{ id: 'a1', type: 'assistant', content: 'Answer', timestamp: '' }]
      })
    )
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    expect(screen.queryByRole('button', { name: 'Pin message' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Pinned messages' })).toBeNull()
  })

  it('resets to and forks from the end of a turn', async () => {
    const a = thread()
    const timeline = [
      { id: 'u1', type: 'user' as const, content: 'First', timestamp: '' },
      { id: 'a1', type: 'assistant' as const, content: 'Working on it', timestamp: '' },
      { id: 'a2', type: 'assistant' as const, content: 'First answer', timestamp: '' },
      { id: 'u2', type: 'user' as const, content: 'Second', timestamp: '' },
      { id: 'a3', type: 'assistant' as const, content: 'Second answer', timestamp: '' }
    ]
    mock.getSession.mockImplementation(async (id) => snapshot(id, { timeline }))
    const onForkThread = vi.fn(async () => {})
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} onForkThread={onForkThread} />)
    await ready()
    // Only the first turn's end can be reset to; both turns' ends can be forked from.
    expect(screen.getAllByRole('button', { name: 'Reset to here' })).toHaveLength(1)
    const forks = screen.getAllByRole('button', { name: 'Fork from here' })
    expect(forks).toHaveLength(2)
    fireEvent.click(forks[1])
    await waitFor(() => expect(onForkThread).toHaveBeenCalledWith('a3'))

    mock.resetToMessage.mockResolvedValueOnce({ ok: false, cancelled: true })
    fireEvent.click(screen.getByRole('button', { name: 'Reset to here' }))
    await waitFor(() =>
      expect(mock.resetToMessage).toHaveBeenCalledWith({ threadId: a.id, messageId: 'a2' })
    )
    expect(screen.queryByRole('alert')).toBeNull()

    mock.resetToMessage.mockResolvedValueOnce({
      ok: true,
      snapshot: snapshot(a.id, { timeline: timeline.slice(0, 3) })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset to here' }))
    await waitFor(() => expect(screen.queryByText('Second answer')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Reset to here' })).toBeNull()
  })

  it('opens an aside over the thread and closes it with Escape', async () => {
    const a = thread()
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Open aside' }))
    const aside = await screen.findByRole('complementary', { name: 'Aside' })
    await within(aside).findByText('Ask about this thread')
    expect(mock.getSession).toHaveBeenCalledWith(`aside:${a.id}`)
    expect(screen.getAllByRole('button', { name: 'Close aside' })).toHaveLength(2)
    fireEvent.keyDown(within(aside).getByRole('combobox', { name: 'Message Copilot' }), {
      key: 'Escape'
    })
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Aside' })).toBeNull())
  })

  it('shows inherited thread context above the aside seam when the thread has history', async () => {
    const a = thread()
    const asideContext = {
      earlierMessageCount: 5,
      lastMessage: {
        id: 'assistant:a5',
        role: 'assistant' as const,
        content: 'Latest summary from the main thread.',
        timestamp: '',
        model: 'gemini-4-neon'
      }
    }
    mock.getSession.mockImplementation(async (id) =>
      id === `aside:${a.id}` ? snapshot(id, { asideContext }) : snapshot(id)
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Open aside' }))
    const aside = await screen.findByRole('complementary', { name: 'Aside' })
    const anchor = await within(aside).findByRole('region', { name: 'Inherited thread context' })
    expect(within(anchor).getByText('5 earlier messages in context')).toBeTruthy()
    expect(within(anchor).getByText('Latest reply · gemini-4-neon')).toBeTruthy()
    expect(within(anchor).getByText('Latest summary from the main thread.')).toBeTruthy()
    expect(within(aside).getByRole('separator', { name: 'Aside starts here' })).toBeTruthy()
    expect(within(aside).queryByText('Ask about this thread')).toBeNull()
    expect(
      within(aside).getByRole('button', { name: 'Summarize the progress so far' })
    ).toBeTruthy()
  })

  it('lists prompts in a rail in the thread but not in its aside', async () => {
    mock.getSession.mockImplementation(async (id) =>
      snapshot(id, {
        timeline: [{ id: 'u1', type: 'user', content: 'Question', timestamp: '' }]
      })
    )
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Open aside' }))
    const aside = await screen.findByRole('complementary', { name: 'Aside' })
    await within(aside).findByText('Question')
    expect(screen.getAllByRole('navigation', { name: 'Prompts in this thread' })).toHaveLength(1)
    expect(within(aside).queryByRole('navigation', { name: 'Prompts in this thread' })).toBeNull()
  })

  it('toggles the aside with Ctrl+Shift+A and focuses its message box', async () => {
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    const press = (): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', {
        key: 'A',
        ctrlKey: true,
        shiftKey: true,
        cancelable: true
      })
      act(() => {
        window.dispatchEvent(event)
      })
      return event
    }
    expect(press().defaultPrevented).toBe(true)
    const aside = await screen.findByRole('complementary', { name: 'Aside' })
    const input = await within(aside).findByRole('combobox', { name: 'Message Copilot' })
    await waitFor(() => expect(document.activeElement).toBe(input))
    press()
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Aside' })).toBeNull())
  })

  it('shows model and approval failures, without swallowing them', async () => {
    const a = thread()
    mock.setModel.mockResolvedValue({ ok: false, error: 'Model unavailable' })
    mock.respond.mockRejectedValue(new Error('Response failed'))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    chooseOption('Reasoning effort', 'High')
    expect((await screen.findByRole('alert')).textContent).toContain('Model unavailable')
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          phase: 'running',
          pendingInteraction: {
            id: 'permission',
            kind: 'permission',
            title: 'Allow read access?',
            description: '/file',
            allowSessionApproval: false
          }
        })
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Response failed'))
    expect(
      (
        screen
          .getByRole('button', { name: 'Allow once' })
          .closest('fieldset') as HTMLFieldSetElement
      ).disabled
    ).toBe(false)
  })

  it('keeps a scrolled-up reader in place while streaming, then jumps on request', async () => {
    const a = thread()
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const conversation = screen.getByRole('region', { name: 'Conversation' })
    Object.defineProperties(conversation, {
      scrollHeight: { value: 1000, configurable: true },
      clientHeight: { value: 300 }
    })
    conversation.scrollTop = 200
    fireEvent.scroll(conversation)
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          phase: 'running',
          timeline: [
            {
              id: 'reply',
              type: 'assistant',
              content: 'Streaming output',
              timestamp: '',
              streaming: true
            }
          ]
        })
      })
    )
    expect(conversation.scrollTop).toBe(200)
    fireEvent.click(screen.getByRole('button', { name: '↓ Jump to latest' }))
    expect(conversation.scrollTop).toBe(1000)
    expect(screen.queryByRole('button', { name: '↓ Jump to latest' })).toBeNull()
  })

  it('applies incremental streamed item updates without re-notifying workspace status', async () => {
    const a = thread()
    const onSessionChange = vi.fn()
    render(<CopilotThreadView thread={a} onSessionChange={onSessionChange} />)
    await ready()
    onSessionChange.mockClear()

    act(() =>
      itemsListener({
        threadId: a.id,
        sessionId: 'session',
        items: [
          {
            id: 'assistant:1',
            type: 'assistant',
            content: 'Chunk 1',
            timestamp: '',
            streaming: true
          }
        ]
      })
    )
    expect(screen.getByText('Chunk 1')).toBeTruthy()
    expect(onSessionChange).not.toHaveBeenCalled()
  })

  it('stops following immediately when the reader wheels upward near the bottom', async () => {
    const a = thread()
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const conversation = screen.getByRole('region', { name: 'Conversation' })
    Object.defineProperties(conversation, {
      scrollHeight: { value: 1000, configurable: true },
      clientHeight: { value: 300, configurable: true }
    })
    conversation.scrollTop = 700
    fireEvent.scroll(conversation)
    // Wheel up slightly (within 64px of bottom) — auto-follow must disengage so streaming won't yank back.
    fireEvent.wheel(conversation, { deltaY: -20 })
    conversation.scrollTop = 680
    fireEvent.scroll(conversation)

    act(() =>
      itemsListener({
        threadId: a.id,
        sessionId: 'session',
        items: [
          {
            id: 'reply',
            type: 'assistant',
            content: 'More output',
            timestamp: '',
            streaming: true
          }
        ]
      })
    )
    expect(conversation.scrollTop).toBe(680)
  })

  it('navigates to an older pinned message when scrolled to the bottom of a long thread', async () => {
    const timeline = Array.from({ length: 100 }, (_, index) => ({
      id: `m${index}`,
      type: 'assistant' as const,
      content: `Answer ${index}`,
      timestamp: ''
    }))
    const a = { ...thread(), pinnedMessageIds: ['m5', 'm99'] } as ThreadSnapshot
    mock.getSession.mockResolvedValue(snapshot(a.id, { timeline }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()

    const conversation = screen.getByRole('region', { name: 'Conversation' })
    Object.defineProperties(conversation, {
      scrollHeight: {
        get: () => conversation.querySelectorAll('article').length * 100,
        configurable: true
      },
      clientHeight: { value: 400, configurable: true }
    })
    conversation.scrollTop = conversation.scrollHeight - conversation.clientHeight
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this === conversation) {
          return {
            top: 0,
            bottom: 400,
            height: 400,
            left: 0,
            right: 0,
            width: 0,
            x: 0,
            y: 0
          } as DOMRect
        }
        const id = this.getAttribute('data-message-id')
        if (id) {
          const index = [...conversation.querySelectorAll('article')].indexOf(this)
          const top = index * 100 - conversation.scrollTop
          return {
            top,
            bottom: top + 100,
            height: 100,
            left: 0,
            right: 0,
            width: 0,
            x: 0,
            y: top
          } as DOMRect
        }
        return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0, x: 0, y: 0 } as DOMRect
      })
    try {
      const scrollTo = vi.fn((options?: ScrollToOptions | number) => {
        if (typeof options === 'object' && typeof options.top === 'number') {
          conversation.scrollTop = options.top
        }
      })
      conversation.scrollTo = scrollTo as typeof conversation.scrollTo

      // m5 is initially unmounted while following at the bottom.
      expect(screen.queryByText('Answer 5')).toBeNull()
      const pinNav = screen.getByRole('navigation', { name: 'Pinned messages' })
      fireEvent.click(within(pinNav).getByRole('button', { name: /^Pinned message 1 of 2/ }))

      expect(screen.queryByText('Answer 5')).not.toBeNull()
      expect(scrollTo).toHaveBeenCalledWith({ top: 484, behavior: 'auto' })

      // Further streaming must not yank scroll back to the bottom after navigating to the pin.
      const landed = conversation.scrollTop
      act(() =>
        itemsListener({
          threadId: a.id,
          sessionId: 'session',
          items: [
            {
              id: 'm100',
              type: 'assistant',
              content: 'New streamed answer',
              timestamp: '',
              streaming: true
            }
          ]
        })
      )
      expect(conversation.scrollTop).toBe(landed)
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('does not re-engage auto-follow on sub-pixel upward scroll frames from the bottom', async () => {
    const a = { ...thread(), pinnedMessageIds: ['m1', 'm2'] } as ThreadSnapshot
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        timeline: [
          { id: 'm1', type: 'assistant', content: 'Earlier pinned', timestamp: '' },
          { id: 'm2', type: 'assistant', content: 'Latest pinned', timestamp: '' }
        ]
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()

    const conversation = screen.getByRole('region', { name: 'Conversation' })
    Object.defineProperties(conversation, {
      scrollHeight: { value: 1200, configurable: true },
      clientHeight: { value: 400, configurable: true }
    })
    conversation.scrollTop = 800
    conversation.getBoundingClientRect = () =>
      ({ top: 0, bottom: 400, height: 400, left: 0, right: 0, width: 0, x: 0, y: 0 }) as DOMRect
    conversation.querySelector<HTMLElement>('[data-message-id="m1"]')!.getBoundingClientRect = () =>
      ({
        top: -600,
        bottom: -500,
        height: 100,
        left: 0,
        right: 0,
        width: 0,
        x: 0,
        y: -600
      }) as DOMRect
    conversation.scrollTo = vi.fn() as typeof conversation.scrollTo

    const pinNav = screen.getByRole('navigation', { name: 'Pinned messages' })
    fireEvent.click(within(pinNav).getByRole('button', { name: /^Pinned message 1 of 2/ }))
    expect(conversation.scrollTo).toHaveBeenCalledWith({ top: 184, behavior: 'smooth' })

    // Simulate the first ease-in smooth-scroll frame moving up by less than 1px while still within 8px of the bottom.
    conversation.scrollTop = 799.5
    fireEvent.scroll(conversation)

    act(() =>
      itemsListener({
        threadId: a.id,
        sessionId: 'session',
        items: [
          { id: 'm3', type: 'assistant', content: 'Streamed', timestamp: '', streaming: true }
        ]
      })
    )
    expect(conversation.scrollTop).toBe(799.5)
  })
})

describe('Copilot session tool groups', () => {
  it('hides empty reasoning without splitting calls and shows it when content arrives', async () => {
    const a = thread()
    const tool = {
      id: 'one',
      type: 'tool' as const,
      title: 'Read file',
      detail: 'File contents',
      status: 'complete' as const,
      timestamp: ''
    }
    const reasoning = {
      id: 'reasoning',
      type: 'reasoning' as const,
      content: ' \n\t ',
      timestamp: '',
      streaming: true
    }
    const timeline = [
      tool,
      reasoning,
      { ...tool, id: 'two' },
      { ...reasoning, id: 'empty', content: '', streaming: false }
    ]
    mock.getSession.mockResolvedValue(snapshot(a.id, { timeline }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    expect(screen.queryByText('Reasoning')).toBeNull()
    expect(screen.queryByText('Thinking…')).toBeNull()
    expect(screen.getByRole('button', { name: /2 tool calls/ })).toBeTruthy()

    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          timeline: timeline.map((item) =>
            item.id === 'reasoning' ? { ...reasoning, content: 'Compare the two files.' } : item
          )
        })
      })
    )
    expect(screen.getAllByRole('button', { name: /1 tool call/ })).toHaveLength(2)
    expect(screen.getByText('Thinking…').closest('details')).toBeNull()
    expect(screen.getByText('Compare the two files.')).toBeTruthy()
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          timeline: timeline.map((item) =>
            item.id === 'reasoning'
              ? { ...reasoning, content: 'Compare the two files and decide.', streaming: false }
              : item
          )
        })
      })
    )
    expect(screen.getByText('Reasoning').closest('details')).toBeNull()
    expect(screen.getByText('Compare the two files and decide.')).toBeTruthy()
  })

  it('merges calls across empty assistant messages and restores a boundary when text streams in', async () => {
    const a = thread()
    const tool = (id: string): CopilotSessionSnapshot['timeline'][number] => ({
      id,
      type: 'tool',
      title: 'Read file',
      detail: 'File contents',
      status: 'complete',
      timestamp: ''
    })
    const empty = (id: string, content = ''): CopilotSessionSnapshot['timeline'][number] => ({
      id,
      type: 'assistant',
      content,
      model: 'model',
      timestamp: '',
      streaming: true
    })
    const timeline = [
      empty('leading'),
      tool('one'),
      tool('two'),
      empty('middle', ' \n\t '),
      tool('three'),
      tool('four'),
      empty('trailing'),
      tool('five')
    ]
    mock.getSession.mockResolvedValue(snapshot(a.id, { timeline }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    expect(screen.getAllByRole('button', { name: /tool calls/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /5 tool calls/ })).toBeTruthy()
    expect(screen.queryByRole('article', { name: 'Copilot message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy message' })).toBeNull()

    const content = '  Here is what I found.\n'
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          timeline: timeline.map((item) => (item.id === 'middle' ? { ...item, content } : item))
        })
      })
    )
    expect(screen.getByRole('button', { name: /2 tool calls/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /3 tool calls/ })).toBeTruthy()
    const message = screen.getByRole('article', { name: 'Copilot message' })
    expect(within(message).getByText('Here is what I found.')).toBeTruthy()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    fireEvent.click(within(message).getByRole('button', { name: 'Copy message' }))
    await screen.findByText('Copied')
    expect(writeText).toHaveBeenCalledWith(content)
  })

  it('keeps attachment-only user messages as boundaries without offering to copy empty text', async () => {
    const a = thread()
    const tool = {
      id: 'one',
      type: 'tool' as const,
      title: 'Read file',
      detail: '',
      status: 'complete' as const,
      timestamp: ''
    }
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        timeline: [
          tool,
          { id: 'user', type: 'user', content: ' \n ', attachments: ['notes.md'], timestamp: '' },
          { ...tool, id: 'two', detail: ' \t ' }
        ]
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const message = screen.getByRole('article', { name: 'Your message' })
    expect(within(message).getByText('notes.md')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy message' })).toBeNull()
    const groups = screen.getAllByRole('button', { name: /1 tool call/ })
    expect(groups).toHaveLength(2)
    for (const group of groups) fireEvent.click(group)
    expect(screen.queryByRole('button', { name: 'Copy output' })).toBeNull()
  })

  it('collapses consecutive calls without grouping across messages, reasoning, or notices', async () => {
    const a = thread()
    const tool = (id: string): CopilotSessionSnapshot['timeline'][number] => ({
      id,
      type: 'tool',
      title: 'Read file',
      detail: `Output ${id}`,
      status: 'complete',
      timestamp: ''
    })
    mock.getSession.mockResolvedValue(
      snapshot(a.id, {
        timeline: [
          tool('one'),
          tool('two'),
          { id: 'assistant', type: 'assistant', content: 'Checking the result', timestamp: '' },
          tool('three'),
          { id: 'reasoning', type: 'reasoning', content: 'Consider the next step', timestamp: '' },
          tool('four'),
          {
            id: 'notice',
            type: 'notice',
            tone: 'warning',
            content: 'Check permissions',
            timestamp: ''
          },
          tool('five'),
          { id: 'user', type: 'user', content: 'Continue please', timestamp: '' },
          tool('six')
        ]
      })
    )
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const conversation = screen.getByRole('region', { name: 'Conversation' })
    const groups = within(conversation).getAllByRole('button', { name: /tool calls?/ })
    expect(groups).toHaveLength(5)
    expect(groups[0].textContent).toContain('2 tool callsRead file ×2Done')
    expect(groups.every((group) => group.getAttribute('aria-expanded') === 'false')).toBe(true)
    expect(screen.queryByText('Output one')).toBeNull()
    const ordered = [
      groups[0],
      screen.getByText('Checking the result'),
      groups[1],
      screen.getByText('Reasoning'),
      groups[2],
      screen.getByText('Check permissions'),
      groups[3],
      screen.getByText('Continue please'),
      groups[4]
    ]
    for (let index = 1; index < ordered.length; index++) {
      expect(
        ordered[index - 1].compareDocumentPosition(ordered[index]) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }
    fireEvent.click(groups[0])
    const details = screen.getByRole('region', { name: 'Tool calls' })
    expect(groups[0].getAttribute('aria-controls')).toBe(details.id)
    const call = within(details).getByText('Output one').closest('details')!
    expect(call.open).toBe(false)
    fireEvent.click(call.querySelector('summary')!)
    expect(call.open).toBe(true)
    expect(within(call).getByRole('button', { name: 'Copy output' })).toBeTruthy()
    fireEvent.click(groups[0])
    expect(screen.queryByRole('region', { name: 'Tool calls' })).toBeNull()
  })

  it('preserves expansion as calls arrive and exposes running, failed, and stopped status', async () => {
    const a = thread()
    const first = {
      id: 'one',
      type: 'tool' as const,
      title: 'Read file',
      detail: 'File contents',
      status: 'running' as const,
      timestamp: ''
    }
    mock.getSession.mockResolvedValue(snapshot(a.id, { timeline: [first], phase: 'running' }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    const group = await screen.findByRole('button', { name: /1 tool call.*1 running/ })
    fireEvent.click(group)
    const next: CopilotSessionSnapshot['timeline'] = [
      { ...first, status: 'complete' },
      { ...first, id: 'two', title: 'Run tests', detail: 'Tests failed', status: 'failed' },
      { ...first, id: 'three', title: 'Check types', detail: 'Checking', status: 'running' }
    ]
    act(() => listener({ snapshot: snapshot(a.id, { timeline: next, phase: 'running' }) }))
    expect(
      screen.getByRole('button', { name: /3 tool calls.*Check types.*1 running · 1 failed/ })
    ).toBe(group)
    expect(group.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Tests failed').closest('details')!.open).toBe(true)
    fireEvent.click(group)
    act(() =>
      listener({
        snapshot: snapshot(a.id, {
          timeline: next.map((item) =>
            item.type === 'tool' && item.status === 'running'
              ? { ...item, status: 'cancelled' }
              : item
          )
        })
      })
    )
    expect(group.getAttribute('aria-expanded')).toBe('false')
    expect(group.textContent).toContain('1 failed · 1 stopped')
    expect(group.textContent).not.toContain('running')
  })
})

describe('Copilot session settings and surrounding controls', () => {
  it('selects model and effort while working and marks them for the next message', async () => {
    const a = thread()
    const running = snapshot(a.id, {
      phase: 'running',
      models: [
        ...snapshot(a.id).models,
        {
          id: 'other',
          name: 'Other model',
          supportsVision: false,
          supportedReasoningEfforts: ['low', 'high'],
          defaultReasoningEffort: 'low'
        }
      ]
    })
    mock.getSession.mockResolvedValue(running)
    mock.setModel.mockImplementation(async ({ model, reasoningEffort }) => ({
      ok: true,
      snapshot: {
        ...running,
        nextModelSelection: { model, reasoningEffort }
      }
    }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await screen.findByText('Working…')
    expect((screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement).disabled).toBe(
      false
    )
    chooseOption('Model', 'Other model')
    await screen.findByText('For next message')
    expect(mock.setModel).toHaveBeenCalledWith({
      threadId: a.id,
      model: 'other',
      reasoningEffort: 'low'
    })
    expect((screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement).value).toBe(
      'other'
    )
    chooseOption('Reasoning effort', 'High')
    await waitFor(() =>
      expect(mock.setModel).toHaveBeenLastCalledWith({
        threadId: a.id,
        model: 'other',
        reasoningEffort: 'high'
      })
    )
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Steer' }).disabled).toBe(true)
  })

  it('raises and lowers the effort with Page Up and Page Down in the message box', async () => {
    const a = thread()
    const idle = snapshot(a.id, { reasoningEffort: 'low' })
    mock.getSession.mockResolvedValue(idle)
    mock.setModel.mockImplementation(async ({ model, reasoningEffort }) => ({
      ok: true,
      snapshot: { ...idle, model, reasoningEffort }
    }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await screen.findByText('Ready')
    const input = screen.getByRole('combobox', { name: 'Message Copilot' })
    fireEvent.keyDown(input, { key: 'PageDown' })
    expect(mock.setModel).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'PageUp' })
    await waitFor(() =>
      expect(mock.setModel).toHaveBeenCalledWith({
        threadId: a.id,
        model: 'model',
        reasoningEffort: 'high'
      })
    )
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('combobox', { name: 'Reasoning effort' }).value
      ).toBe('high')
    )
    fireEvent.keyDown(input, { key: 'PageUp' })
    fireEvent.keyDown(input, { key: 'PageDown' })
    await waitFor(() => expect(mock.setModel).toHaveBeenCalledTimes(2))
    expect(mock.setModel).toHaveBeenLastCalledWith({
      threadId: a.id,
      model: 'model',
      reasoningEffort: 'low'
    })
  })

  it('applies a model and its default effort, shows progress, and preserves the draft', async () => {
    const a = thread()
    const initial = snapshot(a.id)
    initial.models.push({
      id: 'other',
      name: 'Other model',
      supportsVision: false,
      supportedReasoningEfforts: ['medium', 'high'],
      defaultReasoningEffort: 'medium'
    })
    mock.getSession.mockResolvedValue(initial)
    const pending = deferred<{ ok: boolean; snapshot: CopilotSessionSnapshot }>()
    mock.setModel.mockReturnValue(pending.promise)
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Keep my draft' } })
    chooseOption('Model', 'Other model')
    expect(mock.setModel).toHaveBeenCalledWith({
      threadId: a.id,
      model: 'other',
      reasoningEffort: 'medium'
    })
    expect(screen.getByText('Applying model settings…')).toBeTruthy()
    expect(send().disabled).toBe(true)
    const applied = { ...initial, model: 'other', reasoningEffort: 'medium' as const }
    await act(async () => pending.resolve({ ok: true, snapshot: applied }))
    expect((screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement).value).toBe(
      'other'
    )
    expect(
      (screen.getByRole('combobox', { name: 'Reasoning effort' }) as HTMLButtonElement).value
    ).toBe('medium')
    expect(input().value).toBe('Keep my draft')
    mock.setModel.mockResolvedValue({ ok: true, snapshot: { ...applied, reasoningEffort: 'high' } })
    chooseOption('Reasoning effort', 'High')
    await waitFor(() =>
      expect(mock.setModel).toHaveBeenLastCalledWith({
        threadId: a.id,
        model: 'other',
        reasoningEffort: 'high'
      })
    )
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Reasoning effort' }) as HTMLButtonElement).value
      ).toBe('high')
    )
  })

  it('retains the active model after a failed change and hides unsupported reasoning controls', async () => {
    const a = thread()
    const initial = snapshot(a.id)
    initial.models.push({
      id: 'plain',
      name: 'Plain model',
      supportsVision: false,
      supportedReasoningEfforts: [],
      defaultReasoningEffort: null
    })
    mock.getSession.mockResolvedValue(initial)
    mock.setModel.mockResolvedValueOnce({
      ok: false,
      error: 'Model unavailable',
      snapshot: initial
    })
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    chooseOption('Model', 'Plain model')
    await screen.findByRole('alert')
    expect((screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement).value).toBe(
      'model'
    )
    expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toBeTruthy()
    mock.setModel.mockResolvedValueOnce({
      ok: true,
      snapshot: { ...initial, model: 'plain', reasoningEffort: null }
    })
    chooseOption('Model', 'Plain model')
    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
    )
    expect(mock.setModel).toHaveBeenLastCalledWith({
      threadId: a.id,
      model: 'plain',
      reasoningEffort: null
    })
  })

  it('keeps an unavailable current model visible instead of silently showing another model', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(snapshot(a.id, { model: 'legacy-model', models: [] }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    const model = screen.getByRole('combobox', { name: 'Model' }) as HTMLButtonElement
    expect(model.value).toBe('legacy-model')
    expect(model.disabled).toBe(true)
    expect(model.textContent).toBe('legacy-model')
  })

  it('hides the mode picker by default and sends every message in interactive mode', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(snapshot(a.id, { agentMode: 'plan' }))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    expect(screen.queryByRole('combobox', { name: 'Agent mode' })).toBeNull()
    fireEvent.change(input(), { target: { value: 'Do it' } })
    fireEvent.click(send())
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(expect.objectContaining({ agentMode: 'interactive' }))
    )
  })

  it('uses the selected mode for the next message and follows subsequent runtime mode changes', async () => {
    const a = thread()
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} showModePicker />)
    await ready()
    chooseOption('Agent mode', 'Plan')
    fireEvent.change(input(), { target: { value: 'Plan this feature' } })
    mock.send.mockImplementation(async () => {
      act(() => listener({ snapshot: snapshot(a.id, { phase: 'running', agentMode: 'plan' }) }))
      return { ok: true }
    })
    fireEvent.click(send())
    await waitFor(() => expect(input().value).toBe(''))
    expect(mock.send).toHaveBeenCalledWith({
      threadId: a.id,
      prompt: 'Plan this feature',
      attachments: [],
      agentMode: 'plan'
    })
    act(() =>
      listener({ snapshot: snapshot(a.id, { phase: 'running', agentMode: 'interactive' }) })
    )
    expect((screen.getByRole('combobox', { name: 'Agent mode' }) as HTMLButtonElement).value).toBe(
      'interactive'
    )
  })

  it('keeps Stop available during file selection and prevents duplicate aborts', async () => {
    const a = thread()
    const picker = deferred<{ ok: boolean; cancelled: boolean }>()
    const abort = deferred<boolean>()
    mock.getSession.mockResolvedValue(snapshot(a.id, { phase: 'running' }))
    mock.pickAttachments.mockReturnValue(picker.promise)
    mock.abort.mockReturnValue(abort.promise)
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await screen.findByText('Working…')
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    const stop = screen.getByRole('button', { name: 'Stop' }) as HTMLButtonElement
    expect(stop.disabled).toBe(false)
    fireEvent.click(stop)
    fireEvent.click(screen.getByRole('button', { name: 'Stopping…' }))
    expect(mock.abort).toHaveBeenCalledTimes(1)
    act(() => listener({ snapshot: snapshot(a.id) }))
    expect(send().disabled).toBe(true)
    await act(async () => {
      abort.resolve(true)
      picker.resolve({ ok: false, cancelled: true })
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Stopping…' })).toBeNull()
  })

  it('offers a retry after Stop fails', async () => {
    const a = thread()
    mock.getSession.mockResolvedValue(snapshot(a.id, { phase: 'running' }))
    mock.abort.mockRejectedValueOnce(new Error('Stop failed'))
    render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Stop failed')
    expect((screen.getByRole('button', { name: 'Stop' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('does not let a late status read replace newer connection status', async () => {
    const status = deferred<{ installedVersion: string }>()
    mock.getSdkStatus.mockReturnValue(status.promise)
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    const onStatus = mock.onSdkStatus.mock.calls[0][0]
    act(() => onStatus({ status: { installedVersion: '2.0.0', runtimeVersion: 'current' } }))
    await act(async () => status.resolve({ installedVersion: '1.0.0' }))
    expect(screen.getByRole('status').getAttribute('title')).toContain('2.0.0')
  })
})

describe('prompt recall and skill completions', () => {
  const skills = [
    {
      name: 'review',
      commandName: 'review',
      description: 'Review code changes',
      source: 'project',
      argumentHint: '[files]'
    },
    {
      name: 'test',
      commandName: 'test',
      description: 'Run the test suite',
      source: 'personal-copilot'
    }
  ]
  const historyItems = [
    { id: 'one', type: 'user' as const, content: 'First request', timestamp: '' },
    { id: 'two', type: 'assistant' as const, content: 'An answer', timestamp: '' },
    { id: 'three', type: 'user' as const, content: 'Second request', timestamp: '' },
    { id: 'four', type: 'user' as const, content: 'Second request', timestamp: '' },
    { id: 'five', type: 'user' as const, content: '', timestamp: '', attachments: ['image.png'] }
  ]

  it('recalls sent prompts in order, skips duplicates and attachments, and returns to an empty draft', async () => {
    mock.getSession.mockImplementation(async (id) => snapshot(id, { timeline: historyItems }))
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('Second request')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('First request')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('First request')
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    expect(input().value).toBe('Second request')
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    expect(input().value).toBe('')
  })

  it('protects edited drafts, attached files, modifier keys and IME from history navigation', async () => {
    mock.getSession.mockImplementation(async (id) => snapshot(id, { timeline: historyItems }))
    mock.pickAttachments.mockResolvedValue({
      ok: true,
      attachments: [{ id: 'a', type: 'file', path: '/notes', displayName: 'notes' }]
    })
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.keyDown(input(), { key: 'ArrowUp', isComposing: true })
    fireEvent.keyDown(input(), { key: 'ArrowUp', ctrlKey: true })
    expect(input().value).toBe('')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    fireEvent.change(input(), { target: { value: 'Edited recall' } })
    input().setSelectionRange(0, 0)
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('Edited recall')
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Attach files' }))
    await screen.findByRole('button', { name: 'Remove notes' })
    expect(input().value).toBe('[📎 notes] ')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('[📎 notes] ')
  })

  it('uses restored session history and keeps recall isolated when switching threads', async () => {
    const a = thread(),
      b = thread()
    mock.getSession.mockImplementation(async (id) =>
      snapshot(id, { timeline: id === a.id ? historyItems : [] })
    )
    const view = render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('Second request')
    view.rerender(<CopilotThreadView thread={b} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('')
    fireEvent.change(input(), { target: { value: 'B draft' } })
    view.rerender(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    expect(input().value).toBe('Second request')
  })

  it('filters skills by description, completes with Tab or Enter, and only sends on a later Enter', async () => {
    mock.listSkills.mockResolvedValue({ skills })
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: '/suite' } })
    const option = await screen.findByRole('option', { name: /\/test/ })
    expect(option.textContent).toContain('personal copilot')
    fireEvent.keyDown(input(), { key: 'Tab' })
    expect(input().value).toBe('/test ')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(mock.send).not.toHaveBeenCalled()
    fireEvent.change(input(), { target: { value: '/' } })
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(input().value).toBe('/test ')
    expect(mock.send).not.toHaveBeenCalled()
    fireEvent.keyDown(input(), { key: 'Enter' })
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(expect.objectContaining({ prompt: '/test' }))
    )
  })

  it('dismisses skills with Escape, keeps multiline editing, and replaces just the command token', async () => {
    mock.listSkills.mockResolvedValue({ skills })
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: '$rev' } })
    await screen.findByRole('option', { name: /\$review/ })
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true })
    expect(input().value).toBe('$rev')
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input().value).toBe('$rev')
    fireEvent.change(input(), {
      target: { value: '/rev existing arguments', selectionStart: 4, selectionEnd: 4 }
    })
    fireEvent.click(await screen.findByRole('option', { name: /\/review/ }))
    expect(input().value).toBe('/review existing arguments')
    expect(input().selectionStart).toBe(8)
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true })
    expect(mock.send).not.toHaveBeenCalled()
  })

  it('shows loading, failure and empty states without losing the draft', async () => {
    const loading = deferred<{ skills: typeof skills }>()
    mock.listSkills.mockReturnValueOnce(loading.promise)
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: '/' } })
    expect(screen.getByText('Loading skills…')).toBeTruthy()
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mock.send).not.toHaveBeenCalled()
    await act(async () => loading.resolve({ skills: [] }))
    expect(screen.getByText('No skills available for this session.')).toBeTruthy()
    expect(input().value).toBe('/')
  })

  it('does not show another thread’s skills from a late catalog response', async () => {
    const a = thread(),
      b = thread()
    const loading = deferred<{ skills: typeof skills }>()
    mock.listSkills.mockImplementation((id) =>
      id === a.id ? loading.promise : Promise.resolve({ skills: [] })
    )
    const view = render(<CopilotThreadView thread={a} onSessionChange={vi.fn()} />)
    await ready()
    view.rerender(<CopilotThreadView thread={b} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: '/' } })
    await act(async () => loading.resolve({ skills }))
    expect(screen.queryByRole('option', { name: /\/review/ })).toBeNull()
    expect(screen.getByText('No skills available for this session.')).toBeTruthy()
  })
})

it('completes inline dollar references while preserving the surrounding draft', async () => {
  mock.listSkills.mockResolvedValue({
    skills: [
      { name: 'review', commandName: 'review', description: 'Review code', source: 'project' }
    ]
  })
  render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
  await ready()
  fireEvent.change(input(), {
    target: { value: 'Please use $rev on this diff', selectionStart: 15, selectionEnd: 15 }
  })
  fireEvent.click(await screen.findByRole('option', { name: /\$review/ }))
  expect(input().value).toBe('Please use $review on this diff')
  expect(input().selectionStart).toBe(19)
  expect(mock.send).not.toHaveBeenCalled()
})

describe('AI commit button', () => {
  const dirty: BranchStatusSnapshot = {
    ahead: 0,
    behind: 0,
    staged: 0,
    modified: 2,
    deleted: 0,
    untracked: 1,
    conflicted: 0
  }
  const clean: BranchStatusSnapshot = { ...dirty, modified: 0, untracked: 0 }
  const commitButton = (): HTMLButtonElement | null =>
    document.querySelector<HTMLButtonElement>('.tm-commit')

  it('appears left of Send only while idle with uncommitted changes', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const t = thread()
    const view = render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    const button = commitButton()!
    expect(appState.getBranchStatus).toHaveBeenCalledWith({ threadId: t.id })
    expect(button.title).toBe('Commit all changes with an AI-written message (Ctrl+S)')
    expect(button.getAttribute('aria-label')).toBe('Commit')
    expect(button.querySelector('svg')).toBeTruthy()
    expect(button.nextElementSibling?.classList.contains('tm-send')).toBe(true)

    act(() => listener({ snapshot: snapshot(t.id, { phase: 'running' }) }))
    expect(commitButton()).toBeNull()
    act(() => listener({ snapshot: snapshot(t.id) }))
    await waitFor(() => expect(commitButton()).not.toBeNull())

    view.rerender(<CopilotThreadView thread={t} onSessionChange={vi.fn()} sharedCheckoutBusy />)
    expect(commitButton()).toBeNull()
  })

  it('stays hidden for clean trees and general projects', async () => {
    appState.getBranchStatus.mockResolvedValue(clean)
    const view = render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(appState.getBranchStatus).toHaveBeenCalled())
    expect(commitButton()).toBeNull()
    view.unmount()

    appState.getBranchStatus.mockClear()
    appState.getBranchStatus.mockResolvedValue(dirty)
    render(
      <CopilotThreadView
        thread={{ ...thread(), projectKind: 'general' }}
        onSessionChange={vi.fn()}
      />
    )
    await ready()
    expect(appState.getBranchStatus).not.toHaveBeenCalled()
    expect(commitButton()).toBeNull()
  })

  it('mentions pushing in the tooltip when the project pushes after committing', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    render(
      <CopilotThreadView thread={{ ...thread(), commitAutoPush: true }} onSessionChange={vi.fn()} />
    )
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    expect(commitButton()!.title).toBe(
      'Commit and push all changes with an AI-written message (Ctrl+S)'
    )
    expect(commitButton()!.getAttribute('aria-label')).toBe('Commit and push')
  })

  it('shows each phase while committing and switches composer to queueing until done', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const pending = deferred<{ ok: boolean; committed?: boolean }>()
    appState.commitThreadChanges.mockReturnValue(pending.promise)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    fireEvent.change(input(), { target: { value: 'Next task' } })

    fireEvent.click(commitButton()!)
    expect(appState.commitThreadChanges).toHaveBeenCalledWith(t.id)
    expect(commitButton()!.dataset.phase).toBe('generating')
    expect(commitButton()!.title).toBe('Writing commit message…')
    const queue = screen.getByRole('button', { name: 'Queue' }) as HTMLButtonElement
    expect(queue.disabled).toBe(false)

    act(() => commitProgress({ threadId: 'other', phase: 'hook' }))
    expect(commitButton()!.dataset.phase).toBe('generating')
    act(() => commitProgress({ threadId: t.id, phase: 'hook' }))
    expect(commitButton()!.dataset.phase).toBe('hook')
    expect(commitButton()!.title).toBe('Running pre-commit hook…')
    fireEvent.click(commitButton()!)
    expect(appState.commitThreadChanges).toHaveBeenCalledTimes(1)

    appState.getBranchStatus.mockResolvedValue(clean)
    await act(async () => pending.resolve({ ok: true, committed: true }))
    await waitFor(() => expect(commitButton()).toBeNull())
    expect(send().disabled).toBe(false)
  })

  it('keeps showing a commit started before the view opened and flushes queued prompts', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const t = { ...thread(), commitPhase: 'generating' as const }
    const view = render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    fireEvent.change(input(), { target: { value: 'Next task' } })
    await waitFor(() => expect(commitButton()).not.toBeNull())
    expect(commitButton()!.dataset.phase).toBe('generating')
    expect(commitButton()!.dataset.action).toBe('commit')
    expect(commitButton()!.getAttribute('aria-busy')).toBe('true')
    const queue = screen.getByRole('button', { name: 'Queue' }) as HTMLButtonElement
    expect(queue.disabled).toBe(false)
    fireEvent.click(commitButton()!)
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
    expect(mock.send).not.toHaveBeenCalled()
    expect(screen.getByText('Next task')).toBeTruthy()
    expect(input().value).toBe('')

    view.rerender(
      <CopilotThreadView thread={{ ...t, commitPhase: 'pushing' }} onSessionChange={vi.fn()} />
    )
    expect(commitButton()!.dataset.phase).toBe('pushing')
    expect(commitButton()!.dataset.action).toBe('push')

    appState.getBranchStatus.mockClear()
    appState.getBranchStatus.mockResolvedValue(clean)
    view.rerender(
      <CopilotThreadView thread={{ ...t, commitPhase: null }} onSessionChange={vi.fn()} />
    )
    await waitFor(() => expect(commitButton()).toBeNull())
    expect(appState.getBranchStatus).toHaveBeenCalled()
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ threadId: t.id, prompt: 'Next task' })
      )
    )
    expect(send().disabled).toBe(true)
  })

  it('queues prompts while committing and sends them once the commit succeeds', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const pending = deferred<{ ok: boolean; committed?: boolean }>()
    appState.commitThreadChanges.mockReturnValue(pending.promise)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    fireEvent.click(commitButton()!)
    fireEvent.change(input(), { target: { value: 'First queued prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Queue' }))
    expect(mock.send).not.toHaveBeenCalled()
    expect(input().value).toBe('')
    expect(screen.getByText('First queued prompt')).toBeTruthy()

    fireEvent.change(input(), { target: { value: 'Second queued prompt' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.getByText('Second queued prompt')).toBeTruthy()

    appState.getBranchStatus.mockResolvedValue(clean)
    await act(async () => pending.resolve({ ok: true, committed: true }))

    await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(2))
    expect(mock.send.mock.calls[0][0]).toMatchObject({
      threadId: t.id,
      prompt: 'First queued prompt'
    })
    expect(mock.send.mock.calls[0][0].delivery).toBeUndefined()
    expect(mock.send.mock.calls[1][0]).toMatchObject({
      threadId: t.id,
      prompt: 'Second queued prompt',
      delivery: 'queue'
    })
  })

  it('cancels queued prompts and restores their text when committing or pushing fails', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const pending = deferred<{ ok: boolean; committed?: boolean; error?: string }>()
    appState.commitThreadChanges.mockReturnValue(pending.promise)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    fireEvent.click(commitButton()!)
    fireEvent.change(input(), { target: { value: 'Do not lose this prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Queue' }))
    expect(input().value).toBe('')
    expect(screen.getByText('Do not lose this prompt')).toBeTruthy()

    // Text typed afterwards is kept alongside the restored queued prompt.
    fireEvent.change(input(), { target: { value: 'Extra detail' } })

    await act(async () =>
      pending.resolve({ ok: false, committed: true, error: 'Committed, but push failed: rejected' })
    )

    expect(mock.send).not.toHaveBeenCalled()
    expect(await screen.findByText('Committed, but push failed: rejected')).toBeTruthy()
    expect(screen.queryByLabelText('Queued messages')).toBeNull()
    expect(input().value).toBe('Do not lose this prompt\n\nExtra detail')
  })

  it('queues prompts while pushing and cancels or sends based on push outcome', async () => {
    appState.getBranchStatus.mockResolvedValue({ ...clean, ahead: 1 })
    const firstPush = deferred<{ ok: boolean; pushed?: boolean; error?: string }>()
    appState.pushThreadChanges.mockReturnValueOnce(firstPush.promise)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()?.dataset.action).toBe('push'))

    fireEvent.click(commitButton()!)
    fireEvent.change(input(), { target: { value: 'Follow up after push' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mock.send).not.toHaveBeenCalled()
    expect(screen.getByText('Follow up after push')).toBeTruthy()

    await act(async () => firstPush.resolve({ ok: false, pushed: false, error: 'Push rejected' }))
    expect(mock.send).not.toHaveBeenCalled()
    expect(await screen.findByText('Push rejected')).toBeTruthy()
    expect(input().value).toBe('Follow up after push')

    const secondPush = deferred<{ ok: boolean; pushed?: boolean }>()
    appState.pushThreadChanges.mockReturnValueOnce(secondPush.promise)
    fireEvent.click(commitButton()!)
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(input().value).toBe('')

    appState.getBranchStatus.mockResolvedValue(clean)
    await act(async () => secondPush.resolve({ ok: true, pushed: true }))
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ threadId: t.id, prompt: 'Follow up after push' })
      )
    )
  })

  it('lets the user cancel a commit-queued prompt and keeps the queue across thread switches', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    const pending = deferred<{ ok: boolean; committed?: boolean }>()
    appState.commitThreadChanges.mockReturnValue(pending.promise)
    const first = thread()
    const second = thread()
    const view = render(<CopilotThreadView thread={first} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    fireEvent.click(commitButton()!)
    fireEvent.change(input(), { target: { value: 'Remove me' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    fireEvent.change(input(), { target: { value: 'Keep me' } })
    fireEvent.keyDown(input(), { key: 'Enter' })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel queued message: Remove me' }))
    expect(screen.queryByText('Remove me')).toBeNull()
    expect(screen.getByText('Keep me')).toBeTruthy()

    // Switch away to another thread while the commit finishes in the background.
    view.rerender(<CopilotThreadView thread={second} onSessionChange={vi.fn()} />)
    await ready()
    expect(screen.queryByText('Keep me')).toBeNull()

    await act(async () => pending.resolve({ ok: true, committed: true }))
    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({ threadId: first.id, prompt: 'Keep me' })
      )
    )
  })

  it('commits with Ctrl+S and reports failures', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    appState.commitThreadChanges.mockResolvedValue({
      ok: false,
      committed: true,
      error: 'Committed, but push failed: rejected'
    })
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(appState.commitThreadChanges).toHaveBeenCalledWith(t.id)
    expect(await screen.findByText('Committed, but push failed: rejected')).toBeTruthy()
  })

  it('keeps commit errors visible when attaching files and lets the user copy them', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    const commitError = 'Commit failed:\nFAIL src/a.test.ts\nTimed out'
    appState.getBranchStatus.mockResolvedValue(dirty)
    appState.commitThreadChanges.mockResolvedValue({ ok: false, error: commitError })
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    fireEvent.click(commitButton()!)
    const alert = await screen.findByRole('alert')
    expect(alert.hasAttribute('data-multiline')).toBe(true)
    expect(alert.querySelector('.tm-session-error-message')?.textContent).toBe(commitError)

    const image = new File(['png'], 'image.png', { type: 'image/png' })
    fireEvent.paste(input(), { clipboardData: { files: [image] } })
    await screen.findByRole('button', { name: 'Remove image.png' })
    expect(screen.getByRole('alert').textContent).toContain('FAIL src/a.test.ts')

    fireEvent.click(screen.getByRole('button', { name: 'Copy error' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(commitError))
  })

  it('leaves Ctrl+S alone while the view is fading out', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    render(
      <div data-state="closed">
        <CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />
      </div>
    )
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
  })

  it('ignores Ctrl+S without changes and disables commits with conflicts', async () => {
    appState.getBranchStatus.mockResolvedValue(clean)
    const view = render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(appState.getBranchStatus).toHaveBeenCalled())
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
    view.unmount()

    appState.getBranchStatus.mockResolvedValue({ ...dirty, conflicted: 1 })
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    expect(commitButton()!.getAttribute('aria-disabled')).toBe('true')
    expect(commitButton()!.title).toBe('Resolve merge conflicts before committing')
    fireEvent.click(commitButton()!)
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
  })

  it('switches to a push button once only unpushed commits remain', async () => {
    appState.getBranchStatus.mockResolvedValue({ ...clean, ahead: 2 })
    const pending = deferred<{ ok: boolean; pushed?: boolean }>()
    appState.pushThreadChanges.mockReturnValue(pending.promise)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    expect(commitButton()!.dataset.action).toBe('push')
    expect(commitButton()!.title).toBe('Push commits to the remote (Ctrl+D)')
    expect(commitButton()!.getAttribute('aria-keyshortcuts')).toBe('Control+D')

    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
    fireEvent.click(commitButton()!)
    expect(appState.pushThreadChanges).toHaveBeenCalledWith(t.id)
    expect(commitButton()!.dataset.phase).toBe('pushing')
    expect(commitButton()!.dataset.action).toBe('push')

    appState.getBranchStatus.mockResolvedValue(clean)
    await act(async () => pending.resolve({ ok: true, pushed: true }))
    await waitFor(() => expect(commitButton()).toBeNull())
  })

  it('pushes with Ctrl+D even with uncommitted changes and reports failures', async () => {
    appState.getBranchStatus.mockResolvedValue({ ...dirty, ahead: 1 })
    appState.pushThreadChanges.mockResolvedValue({
      ok: false,
      pushed: false,
      error: 'Push failed: rejected'
    })
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    expect(commitButton()!.dataset.action).toBe('commit')

    const event = new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, cancelable: true })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(appState.pushThreadChanges).toHaveBeenCalledWith(t.id)
    expect(await screen.findByText('Push failed: rejected')).toBeTruthy()
  })

  it('ignores Ctrl+D without unpushed commits', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    render(<CopilotThreadView thread={thread()} onSessionChange={vi.fn()} />)
    await ready()
    await waitFor(() => expect(commitButton()).not.toBeNull())
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true })
    expect(appState.pushThreadChanges).not.toHaveBeenCalled()
  })

  it('offers a worktree instead of committing to a protected primary branch', async () => {
    appState.getBranchStatus.mockResolvedValue(dirty)
    appState.moveThreadCheckout.mockResolvedValue({ ok: true })
    const t = { ...thread(), onPrimaryBranch: true, primaryBranchProtected: true }
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    const move = await screen.findByRole('button', { name: 'Move to worktree' })
    expect(commitButton()).toBeNull()

    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(appState.commitThreadChanges).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('protected primary branch')

    fireEvent.click(move)
    await waitFor(() =>
      expect(appState.moveThreadCheckout).toHaveBeenCalledWith({
        threadId: t.id,
        kind: 'worktree',
        branchName: undefined
      })
    )
  })

  it('offers to track a branch the checkout switched to', async () => {
    appState.getBranchStatus.mockResolvedValue(clean)
    appState.moveThreadCheckout.mockResolvedValue({ ok: true })
    const t = { ...thread(), checkoutDrift: 'feature/x' }
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()

    fireEvent.click(screen.getByRole('button', { name: 'Track branch' }))
    await waitFor(() =>
      expect(appState.moveThreadCheckout).toHaveBeenCalledWith({
        threadId: t.id,
        kind: 'branch',
        branchName: 'feature/x'
      })
    )
  })
})

describe('AI commit button after reconnecting', () => {
  it('checks the working tree when the session connects', async () => {
    appState.getBranchStatus.mockResolvedValue({
      ahead: 0,
      behind: 0,
      staged: 0,
      modified: 1,
      deleted: 0,
      untracked: 0,
      conflicted: 0
    })
    const t = thread()
    mock.getSession.mockResolvedValue(snapshot(t.id, { phase: 'disconnected', sessionId: null }))
    mock.start.mockResolvedValue({ ok: true, snapshot: snapshot(t.id, { phase: 'connecting' }) })
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await waitFor(() => expect(mock.start).toHaveBeenCalled())
    act(() => listener({ snapshot: snapshot(t.id) }))
    await waitFor(() => expect(document.querySelector('.tm-commit')).not.toBeNull())
  })

  it('keeps the conversation on screen through a reconnect without animating it again', async () => {
    const t = thread()
    const history: CopilotSessionSnapshot['timeline'] = [
      { id: 'a', type: 'assistant', content: 'Earlier answer', timestamp: '' }
    ]
    mock.getSession.mockResolvedValue(snapshot(t.id, { timeline: history }))
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await ready()
    const answer = screen.getByText('Earlier answer').closest('article')

    // Reconnecting (e.g. after a Copilot update) starts from an empty placeholder.
    act(() => listener({ snapshot: snapshot(t.id, { phase: 'connecting' }) }))
    expect(screen.getByText('Earlier answer').closest('article')).toBe(answer)
    expect(screen.queryByText('What would you like to work on?')).toBeNull()

    act(() => listener({ snapshot: structuredClone(snapshot(t.id, { timeline: history })) }))
    expect(screen.getByText('Earlier answer').closest('article')).toBe(answer)
    expect(answer?.classList.contains('tm-rise-in')).toBe(false)
  })

  it('shows history restored after a failed start at once', async () => {
    const t = thread()
    mock.getSession.mockResolvedValue(snapshot(t.id, { phase: 'disconnected' }))
    mock.start.mockResolvedValue({
      ok: false,
      error: 'Not authenticated',
      snapshot: snapshot(t.id, { phase: 'error', error: 'Not authenticated' })
    })
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await waitFor(() => expect(mock.start).toHaveBeenCalled())

    act(() =>
      listener({
        snapshot: snapshot(t.id, {
          timeline: [{ id: 'a', type: 'assistant', content: 'Restored answer', timestamp: '' }]
        })
      })
    )
    const answer = await screen.findByText('Restored answer')
    expect(answer.closest('article')?.classList.contains('tm-rise-in')).toBe(false)
  })

  it('re-checks the working tree when a new session replaces an idle one', async () => {
    appState.getBranchStatus.mockResolvedValue(null)
    const t = thread()
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    await waitFor(() => expect(appState.getBranchStatus).toHaveBeenCalled())
    expect(document.querySelector('.tm-commit')).toBeNull()
    appState.getBranchStatus.mockResolvedValue({
      ahead: 0,
      behind: 0,
      staged: 0,
      modified: 1,
      deleted: 0,
      untracked: 0,
      conflicted: 0
    })
    act(() => listener({ snapshot: snapshot(t.id, { sessionId: 'reconnected' }) }))
    await waitFor(() => expect(document.querySelector('.tm-commit')).not.toBeNull())
  })
})

describe('stale-cache auto-compact notice', () => {
  it('shows context size before submit when cache is stale and exceeds threshold, and lets user opt out once', async () => {
    const t = thread()
    const stale = new Date(Date.now() - 60_000).toISOString()
    mock.getSession.mockResolvedValue(
      snapshot(t.id, {
        contextTokens: 85_200,
        contextTokenLimit: 200_000,
        cacheExpiresAt: stale
      })
    )
    render(
      <CopilotThreadView thread={t} onSessionChange={vi.fn()} autoCompactThresholdTokens={50_000} />
    )
    await ready()

    expect(
      screen.getByText(
        'Prompt cache expired (85.2k / 200k tokens). Your next message will compact the conversation first.'
      )
    ).toBeTruthy()

    // Opt out for this message
    fireEvent.click(screen.getByRole('button', { name: 'Skip compaction' }))
    expect(
      screen.getByText(
        'Skipping auto-compact for your next message (85.2k / 200k tokens will be recached).'
      )
    ).toBeTruthy()

    // Can flip back before sending
    fireEvent.click(screen.getByRole('button', { name: 'Compact instead' }))
    expect(screen.getByRole('button', { name: 'Skip compaction' })).toBeTruthy()

    // Opt out again and send
    fireEvent.click(screen.getByRole('button', { name: 'Skip compaction' }))
    fireEvent.change(input(), { target: { value: 'Keep full context' } })
    fireEvent.click(send())

    await waitFor(() =>
      expect(mock.send).toHaveBeenCalledWith(
        expect.objectContaining({
          threadId: t.id,
          prompt: 'Keep full context',
          skipAutoCompact: true
        })
      )
    )
    // Opt-out resets after sending
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Skip compaction' })).toBeTruthy()
    )
  })

  it('stays hidden while warm or below threshold, and appears automatically once cache expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const t = thread()
      const expiresSoon = new Date(Date.now() + 2_000).toISOString()
      mock.getSession.mockResolvedValue(
        snapshot(t.id, {
          contextTokens: 70_000,
          contextTokenLimit: 200_000,
          cacheExpiresAt: expiresSoon
        })
      )
      render(
        <CopilotThreadView
          thread={t}
          onSessionChange={vi.fn()}
          autoCompactThresholdTokens={50_000}
        />
      )
      await ready()

      expect(screen.queryByText(/Prompt cache expired/)).toBeNull()

      await act(() => vi.advanceTimersByTimeAsync(2_100))
      expect(
        screen.getByText(
          'Prompt cache expired (70k / 200k tokens). Your next message will compact the conversation first.'
        )
      ).toBeTruthy()

      // Below threshold hides it
      act(() =>
        listener({
          snapshot: snapshot(t.id, {
            contextTokens: 40_000,
            contextTokenLimit: 200_000,
            cacheExpiresAt: expiresSoon
          })
        })
      )
      await waitFor(() => expect(screen.queryByText(/Prompt cache expired/)).toBeNull())
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows Compacting conversation while compaction is running', async () => {
    const t = thread()
    mock.getSession.mockResolvedValue(snapshot(t.id, { phase: 'running', compacting: true }))
    render(<CopilotThreadView thread={t} onSessionChange={vi.fn()} />)
    expect(await screen.findByText('Compacting conversation…')).toBeTruthy()
  })
})
