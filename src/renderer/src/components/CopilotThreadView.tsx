import Select from './ui/Select'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react'
import { flushSync } from 'react-dom'
import type {
  BranchStatusSnapshot,
  CopilotAttachment,
  CopilotInteractionResponse,
  CopilotReasoningEffort,
  CopilotSdkStatus,
  CopilotSendDelivery,
  CopilotSessionSnapshot,
  CopilotStartResult,
  RepositorySnapshot,
  ThreadSetup,
  ThreadSnapshot
} from '../../../shared/app-types'
import { getRendererApi } from '../shared/api/client'
import type { ThreadSessionState } from './TerminalSessions'
import Button from './ui/Button'
import Presence from './ui/Presence'
import { AsideIcon, CloseIcon, PaperclipIcon, RefreshIcon } from './Icons'
import { canAnimate, usePresence } from '../lib/motion'
import { usePresenceList } from '../lib/use-presence-list'
import { toCopilotThreadSessionState } from '../lib/copilot-thread-status'
import InteractionPanel from './copilot/InteractionPanel'
import SessionModelControls from './copilot/SessionModelControls'
import SessionTimeline, { type TimelineRevealRequest } from './copilot/SessionTimeline'
import { applySessionItems, reconcileSessionSnapshot } from '../lib/session-snapshot'
import PromptRail from './copilot/PromptRail'
import { messagePreview, type RailPrompt } from './copilot/prompt-rail'
import SessionPromptInput from './copilot/SessionPromptInput'
import ThreadSetupPanel from './copilot/ThreadSetupPanel'
import SendButton from './copilot/SendButton'
import CommitButton, { type CommitButtonAction } from './copilot/CommitButton'
import PendingMessages from './copilot/PendingMessages'
import AttachmentChips from './copilot/AttachmentChips'
import { CopyButton } from './copilot/SessionMarkdown'
import AsideContextAnchor from './copilot/AsideContextAnchor'
import {
  AsideContextStarter,
  EmptyConversation,
  RunningSubagents,
  WatchingIndicator,
  WorkingIndicator
} from './copilot/ConversationStates'
import { registerComposer, useSessionDraft } from './copilot/session-drafts'
import {
  cancelCommitQueued,
  clearCommitError,
  enqueueCommitMessage,
  flushCommitQueue,
  registerCommitViewHandlers,
  startThreadCommit,
  updateThreadCommitPhase,
  useThreadCommitQueue
} from './copilot/commit-queue'
import {
  expandPastedText,
  hasAttachmentMarker,
  insertAttachmentMarkers,
  markerRanges,
  removeAttachmentMarkers,
  withUniqueNames,
  type DraftAttachment
} from './copilot/attachment-markers'
import { stepReasoningEffort } from '../../../shared/reasoning-effort'
import { asideSessionKey } from '../../../shared/aside'
import {
  formatContextUsage,
  isCacheStale,
  resolveAutoCompactThresholdTokens,
  shouldAutoCompact
} from '../../../shared/auto-compact'

const api = getRendererApi()
type Props = {
  thread: ThreadSnapshot
  onSessionChange: (threadId: string, state: ThreadSessionState) => void
  // Another session is working in this thread's checkout, so committing now would race it.
  sharedCheckoutBusy?: boolean
  /** Model ids the model picker tucks under a Legacy row. */
  legacyModels?: string[]
  /** Shows the agent mode picker; otherwise every message is sent in interactive mode. */
  showModePicker?: boolean
  /** App-level context threshold for stale-cache auto-compaction (`null` disables it). */
  autoCompactThresholdTokens?: number | null
  /** Pins or unpins a Copilot message; without it messages can't be pinned. */
  onSetMessagePinned?: (messageId: string, pinned: boolean) => Promise<unknown> | void
  /** Opens a new thread from the end of a message's turn, or from the latest turn without one. */
  onForkThread?: (messageId?: string) => Promise<unknown> | void
  /** The thread's project, for picking the checkout of a thread that has none yet. */
  repository?: RepositorySnapshot | null
  /** Changes the checkout a new thread gets with its first message. */
  onChangeSetup?: (setup: ThreadSetup) => Promise<unknown> | void
}
type SessionViewProps = Props & {
  /** The session shown: the thread's own by default, or its aside's. */
  sessionKey: string
  variant: 'thread' | 'aside'
  /** The toggle for the thread's aside panel. */
  aside?: { open: boolean; running: boolean; onToggle: () => void }
}
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const WORKING_TREE_POLL_MS = 15_000
const NONE: never[] = []
/** `instant` lands at once; `follow` glides over short distances; `jump` always glides. */
type ScrollMode = 'instant' | 'follow' | 'jump'
/** Share of the remaining distance the transcript moves per frame while following output. */
const FOLLOW_STEP = 0.25
const hasChanges = (status: BranchStatusSnapshot | null): boolean =>
  Boolean(
    status &&
    status.staged + status.modified + status.deleted + status.untracked + status.conflicted > 0
  )

/** Keeps an array reference stable while its element references are unchanged. */
function useStableItems<T>(items: T[]): T[] {
  const [stable, setStable] = useState(items)
  if (stable.length !== items.length || stable.some((item, index) => item !== items[index])) {
    setStable(items)
    return items
  }
  return stable
}

async function imagePreview(file: File): Promise<string | undefined> {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function') return undefined
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return canvas.toDataURL('image/webp', 0.85)
  } catch {
    return undefined
  }
}

async function fileToAttachment(file: File): Promise<CopilotAttachment> {
  const path = api.copilot.getPathForFile(file)
  const previewUrl = await imagePreview(file)
  if (path)
    return { id: crypto.randomUUID(), type: 'file', path, displayName: file.name, previewUrl }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () => reject(reader.error ?? new Error('File read failed.')))
    reader.readAsDataURL(file)
  })
  return {
    id: crypto.randomUUID(),
    type: 'blob',
    data: dataUrl.slice(dataUrl.indexOf(',') + 1),
    mimeType: file.type || 'application/octet-stream',
    displayName: file.name || (file.type.startsWith('image/') ? 'Pasted image' : 'Pasted file'),
    previewUrl
  }
}

/** Reactive check for whether a known prompt-cache expiration timestamp has passed. */
function useCacheStale(cacheExpiresAt: string | null | undefined): boolean {
  const [, setTick] = useState(0)
  const stale = isCacheStale(cacheExpiresAt)
  useEffect(() => {
    if (stale || typeof cacheExpiresAt !== 'string' || !cacheExpiresAt) return
    const expiresAtMs = Date.parse(cacheExpiresAt)
    if (!Number.isFinite(expiresAtMs)) return
    const delay = Math.min(2_147_483_647, Math.max(0, expiresAtMs - Date.now() + 25))
    const timer = window.setTimeout(() => setTick((count) => count + 1), delay)
    return () => window.clearTimeout(timer)
  }, [cacheExpiresAt, stale])
  return stale
}

// Which threads have their aside panel open, so it stays open when switching threads and back.
const openAsides = new Set<string>()

/** Whether a thread's aside is working, for its toggle while the panel is closed. */
function useAsideRunning(threadId: string, enabled: boolean): boolean {
  const key = asideSessionKey(threadId)
  const [state, setState] = useState<{ key: string; running: boolean } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let received = false
    const unsubscribe = api.copilot.onSession(({ snapshot }) => {
      if (snapshot.threadId !== key) return
      received = true
      const nextRunning = snapshot.phase === 'running'
      setState((previous) =>
        previous?.key === key && previous.running === nextRunning
          ? previous
          : { key, running: nextRunning }
      )
    })
    void api.copilot
      .getSession(key)
      .then((snapshot) => {
        if (!cancelled && !received) setState({ key, running: snapshot?.phase === 'running' })
      })
      .catch(() => {
        /* Only the indicator depends on it. */
      })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [key, enabled])
  return enabled && state?.key === key && state.running
}

// Key the entire session lifecycle, including pending async work, to its thread.
export default function CopilotThreadView(props: Props): React.JSX.Element {
  const threadId = props.thread.id
  const [, rerender] = useReducer((count: number) => count + 1, 0)
  const hostRef = useRef<HTMLDivElement>(null)
  const asideOpen = openAsides.has(threadId)
  const setAsideOpen = useCallback(
    (open: boolean) => {
      if (open) openAsides.add(threadId)
      else {
        openAsides.delete(threadId)
        // Focus would otherwise be lost with the closing panel; hand it back to the thread.
        const host = hostRef.current
        const active = document.activeElement
        if (host && (!active || active === document.body || active.closest('.tm-aside')))
          host.querySelector<HTMLTextAreaElement>(':scope > .tm-session textarea')?.focus()
      }
      rerender()
    },
    [threadId]
  )
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        !event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'a' ||
        document.querySelector('[role="dialog"][aria-modal="true"]') ||
        // A view that is crossfading out (or otherwise inert) no longer owns the shortcut.
        hostRef.current?.closest('[data-state="closed"], [inert]')
      )
        return
      event.preventDefault()
      if (!event.repeat) setAsideOpen(!openAsides.has(threadId))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [threadId, setAsideOpen])
  // Only a thread that has had an aside can have one working.
  const asideRunning = useAsideRunning(threadId, Boolean(props.thread.aside))
  return (
    <div ref={hostRef} className="tm-session-host">
      <SessionView
        key={threadId}
        {...props}
        sessionKey={threadId}
        variant="thread"
        aside={{ open: asideOpen, running: asideRunning, onToggle: () => setAsideOpen(!asideOpen) }}
      />
      <AsidePanel
        key={asideSessionKey(threadId)}
        thread={props.thread}
        open={asideOpen}
        legacyModels={props.legacyModels}
        autoCompactThresholdTokens={props.autoCompactThresholdTokens}
        onClose={() => setAsideOpen(false)}
      />
    </div>
  )
}

const ignoreSessionChange = (): void => undefined

/** A side conversation on a fork of the thread's session, sliding in over its right side. */
function AsidePanel({
  thread,
  open,
  legacyModels,
  autoCompactThresholdTokens,
  onClose
}: {
  thread: ThreadSnapshot
  open: boolean
  legacyModels?: string[]
  autoCompactThresholdTokens?: number | null
  onClose: () => void
}): React.JSX.Element | null {
  const presence = usePresence(open)
  // Remounts the conversation once it starts over.
  const [generation, setGeneration] = useState(0)
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    // Let the composer mount first.
    const frame = requestAnimationFrame(() =>
      panelRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus()
    )
    return () => cancelAnimationFrame(frame)
  }, [open])
  const startOver = (): void => {
    if (restarting) return
    setRestarting(true)
    setError(null)
    void api.copilot
      .resetAside(thread.id)
      .then((result) => {
        if (!result.ok) setError(result.error ?? 'Could not start the aside over.')
      })
      .catch((cause) => setError(message(cause)))
      .finally(() => {
        setRestarting(false)
        setGeneration((value) => value + 1)
      })
  }
  if (!presence.mounted) return null
  return (
    <aside
      ref={panelRef}
      className="tm-aside"
      data-state={presence.state}
      aria-label="Aside"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <header className="tm-aside-header">
        <AsideIcon className="tm-aside-icon" aria-hidden="true" />
        <div className="tm-aside-title">
          <h2>Aside</h2>
          <p>Talk about this thread without affecting it.</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          disabled={restarting}
          aria-label="Start over"
          title="Start over from the thread's conversation as it is now"
          onClick={startOver}
        >
          <RefreshIcon aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          aria-label="Close aside"
          title="Close aside (Esc or Ctrl+Shift+A)"
          onClick={onClose}
        >
          <CloseIcon aria-hidden="true" />
        </Button>
      </header>
      {error ? (
        <div className="tm-aside-error" role="alert">
          {error}
        </div>
      ) : null}
      <div className="tm-aside-body">
        {restarting ? (
          <div className="tm-aside-restarting" role="status">
            Starting over…
          </div>
        ) : (
          <SessionView
            key={generation}
            thread={thread}
            sessionKey={asideSessionKey(thread.id)}
            variant="aside"
            legacyModels={legacyModels}
            autoCompactThresholdTokens={autoCompactThresholdTokens}
            onSessionChange={ignoreSessionChange}
          />
        )}
      </div>
    </aside>
  )
}

function SessionView({
  thread,
  sessionKey,
  variant,
  aside,
  onSessionChange,
  sharedCheckoutBusy = false,
  legacyModels,
  showModePicker = false,
  autoCompactThresholdTokens,
  onSetMessagePinned,
  onForkThread,
  repository,
  onChangeSetup
}: SessionViewProps): React.JSX.Element {
  const isAside = variant === 'aside'
  const [session, setSession] = useState<CopilotSessionSnapshot | null>(null)
  const [sdk, setSdk] = useState<CopilotSdkStatus | null>(null)
  const [favoriteModels, setFavoriteModels] = useState<string[]>([])
  const [draft, updateDraft] = useSessionDraft(sessionKey)
  const { prompt, attachments } = draft
  const agentMode = showModePicker
    ? (draft.agentMode ?? session?.agentMode ?? 'interactive')
    : 'interactive'
  const [ownBusy, setBusy] = useState<string | null>(null)
  const commitQueue = useThreadCommitQueue(isAside ? null : thread.id)
  const activeCommit = commitQueue.active
  // A commit or push started before this view opened (e.g. before switching threads away and
  // back) keeps blocking the session just like one started here.
  const resumedCommitPhase = !isAside && !activeCommit ? (thread.commitPhase ?? null) : null
  const shownPhase = activeCommit?.phase ?? resumedCommitPhase
  const committing = shownPhase !== null
  const busy = ownBusy ?? (commitQueue.flushing ? 'send' : committing ? 'commit' : null)
  const committingRef = useRef(false)
  committingRef.current = committing
  const flushingRef = useRef(false)
  flushingRef.current = commitQueue.flushing
  const showSetup = !isAside && Boolean(thread.pendingSetup && repository && onChangeSetup)
  // Keeps the panel's contents while it collapses away once the checkout is made.
  const [shownSetup, setShownSetup] = useState(thread.pendingSetup)
  if (thread.pendingSetup && thread.pendingSetup !== shownSetup) setShownSetup(thread.pendingSetup)
  const [delivery, setDelivery] = useState<CopilotSendDelivery>('steer')
  const [cancelling, setCancelling] = useState<string | null>(null)
  const busyRef = useRef(false)
  const [stopping, setStopping] = useState(false)
  const stoppingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const localError = error ?? commitQueue.error
  const [atBottom, setAtBottom] = useState(true)
  const [following, setFollowing] = useState(true)
  const followOutput = useRef(true)
  const lastScrollTop = useRef(0)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const timelineRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const mounted = useRef(false)
  const sessionRevision = useRef(0)
  const onSessionChangeRef = useRef(onSessionChange)
  onSessionChangeRef.current = onSessionChange

  const updateSession = useCallback(
    (next: CopilotSessionSnapshot): void => {
      if (!mounted.current || next.threadId !== sessionKey) return
      setSession((previous) => reconcileSessionSnapshot(previous, next))
      onSessionChangeRef.current(sessionKey, toCopilotThreadSessionState(next))
    },
    [sessionKey]
  )

  const acceptResult = useCallback(
    (result: CopilotStartResult, revision: number): void => {
      if (!mounted.current) return
      // Events are newer than an in-flight IPC response; never roll them back.
      if (result.snapshot && revision === sessionRevision.current) updateSession(result.snapshot)
      if (!result.ok) throw new Error(result.error ?? 'Copilot could not complete that action.')
    },
    [updateSession]
  )

  const run = useCallback(
    async (
      name: string,
      operation: () => Promise<void>,
      options?: { allowDuringCommit?: boolean; preserveError?: boolean }
    ): Promise<void> => {
      if (
        busyRef.current ||
        flushingRef.current ||
        (!options?.allowDuringCommit && committingRef.current)
      )
        return
      busyRef.current = true
      setBusy(name)
      if (!options?.preserveError) {
        setError(null)
        if (!isAside) clearCommitError(thread.id)
      }
      try {
        await operation()
      } catch (cause) {
        if (mounted.current) setError(message(cause))
      } finally {
        busyRef.current = false
        if (mounted.current) setBusy(null)
      }
    },
    [isAside, thread.id]
  )

  useEffect(() => {
    mounted.current = true
    let cancelled = false
    let statusRevision = 0
    const unsubscribeSession = api.copilot.onSession(({ snapshot }) => {
      if (snapshot.threadId !== sessionKey) return
      sessionRevision.current++
      updateSession(snapshot)
    })
    const unsubscribeSessionItems =
      api.copilot.onSessionItems?.((event) => {
        if (!mounted.current || event.threadId !== sessionKey) return
        setSession((previous) => {
          const next = applySessionItems(previous, event)
          if (next !== previous) sessionRevision.current++
          return next
        })
      }) ?? (() => undefined)
    const unsubscribeStatus = api.copilot.onSdkStatus(({ status }) => {
      statusRevision++
      setSdk(status)
    })
    const revision = sessionRevision.current
    void (async () => {
      try {
        const existing = await api.copilot.getSession(sessionKey)
        if (cancelled) return
        if (existing && existing.phase !== 'disconnected') {
          if (revision === sessionRevision.current) updateSession(existing)
        } else {
          const result = await api.copilot.start(sessionKey)
          if (!cancelled) acceptResult(result, revision)
        }
      } catch (cause) {
        if (!cancelled) setError(message(cause))
      }
    })()
    void api.copilot
      .getSdkStatus()
      .then((status) => {
        if (!cancelled && statusRevision === 0) setSdk(status)
      })
      .catch((cause) => {
        if (!cancelled) setError(message(cause))
      })
    return () => {
      cancelled = true
      mounted.current = false
      unsubscribeSession()
      unsubscribeSessionItems()
      unsubscribeStatus()
    }
  }, [sessionKey, updateSession, acceptResult])

  useEffect(() => {
    let cancelled = false
    let changed = false
    const unsubscribe = api.copilot.onFavoriteModels(({ models }) => {
      changed = true
      setFavoriteModels(models)
    })
    void api.copilot
      .getFavoriteModels()
      .then((models) => {
        if (!cancelled && !changed) setFavoriteModels(models)
      })
      .catch(() => {
        /* Favorites are optional; the picker works without them. */
      })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  const toggleFavoriteModel = useCallback((model: string, favorite: boolean): void => {
    setFavoriteModels((current) =>
      favorite
        ? [...current.filter((id) => id !== model), model]
        : current.filter((id) => id !== model)
    )
    void api.copilot
      .setModelFavorite({ model, favorite })
      .then(setFavoriteModels)
      .catch((cause) => setError(message(cause)))
  }, [])

  const hasTimeline = Boolean(session?.timeline.length)
  // Connecting snapshots carry no history yet, and a failed start (e.g. not signed in) may still
  // have history to restore; only a running session's empty timeline means a new conversation.
  const historyLoaded = session?.phase === 'idle' || session?.phase === 'running'
  // Whether this conversation started out empty, so its first items animate in. Loaded
  // history appears at once.
  const [startedEmptyThread, setStartedEmptyThread] = useState<string | null>(null)
  if (historyLoaded && !hasTimeline && startedEmptyThread !== sessionKey)
    setStartedEmptyThread(sessionKey)
  const startedEmpty = startedEmptyThread === sessionKey
  const emptyState = usePresence(Boolean(session && session.phase !== 'connecting') && !hasTimeline)
  const mcpNotices = usePresenceList(
    session?.mcpServersNeedingAuth ?? NONE,
    (serverName: string) => serverName,
    sessionKey
  )

  const prompts = useStableItems(
    useMemo(
      () =>
        (session?.timeline ?? []).filter(
          (item): item is typeof item & RailPrompt => item.type === 'user'
        ),
      [session?.timeline]
    )
  )
  // The rail's gutter eases open when a conversation gets its first prompt, but not when a
  // thread opens with prompts (that would shift the whole history sideways).
  const [railAtLoad, setRailAtLoad] = useState<boolean | null>(null)
  if (session && railAtLoad === null) setRailAtLoad(prompts.length > 0)

  // Pins show at once and settle when the saved snapshot arrives.
  const [pinOverrides, setPinOverrides] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const savedPins = isAside ? undefined : thread.pinnedMessageIds
  const pinnedIds = useMemo(() => {
    const ids = new Set(savedPins ?? NONE)
    for (const [id, pinned] of pinOverrides) {
      if (pinned) ids.add(id)
      else ids.delete(id)
    }
    return ids
  }, [savedPins, pinOverrides])
  const pins = useStableItems(
    useMemo(
      () =>
        (session?.timeline ?? []).filter(
          (item): item is typeof item & RailPrompt =>
            item.type === 'assistant' && pinnedIds.has(item.id)
        ),
      [session?.timeline, pinnedIds]
    )
  )
  const [pinsAtLoad, setPinsAtLoad] = useState<boolean | null>(null)
  if (session && pinsAtLoad === null) setPinsAtLoad(pins.length > 0)
  // Generated headings arrive a moment after pinning; until then the message's start shows.
  const pinTitles = isAside ? undefined : thread.pinnedMessageTitles
  const pinPreview = useCallback(
    (item: RailPrompt) => pinTitles?.[item.id] ?? messagePreview(item),
    [pinTitles]
  )
  const pinRef = useRef(onSetMessagePinned)
  useLayoutEffect(() => {
    pinRef.current = onSetMessagePinned
  })
  const togglePin = useCallback((messageId: string, pinned: boolean) => {
    const save = pinRef.current
    if (!save) return
    setPinOverrides((current) => new Map(current).set(messageId, pinned))
    const settle = (): void =>
      setPinOverrides((current) => {
        if (current.get(messageId) !== pinned) return current
        const next = new Map(current)
        next.delete(messageId)
        return next
      })
    void (async () => {
      try {
        await save(messageId, pinned)
      } finally {
        settle()
      }
    })().catch(() => {})
  }, [])
  // Following output glides towards the end a frame at a time; scroll events at the positions
  // it sets are its own, so they don't count as the user scrolling away.
  const followFrame = useRef<number | null>(null)
  const ownScrollTop = useRef<number | null>(null)
  const stopFollowing = useCallback(() => {
    followOutput.current = false
    setFollowing(false)
    ownScrollTop.current = null
    if (timelineRef.current) lastScrollTop.current = timelineRef.current.scrollTop
    if (followFrame.current !== null) {
      cancelAnimationFrame(followFrame.current)
      followFrame.current = null
    }
  }, [])
  const handleTimelineScrollAdjusted = useCallback((scrollTop: number) => {
    ownScrollTop.current = scrollTop
    lastScrollTop.current = scrollTop
  }, [])
  // The prompt/pin rail can jump to an item the windowed history hasn't mounted yet.
  const [revealRequest, setRevealRequest] = useState<TimelineRevealRequest | null>(null)
  const revealNonce = useRef(0)
  const revealHistory = useCallback(
    (targetId?: string) => {
      const scroller = timelineRef.current
      const beforeHeight = scroller?.scrollHeight ?? 0
      const beforeTop = scroller?.scrollTop ?? 0
      followOutput.current = false
      ownScrollTop.current = null
      if (followFrame.current !== null) {
        cancelAnimationFrame(followFrame.current)
        followFrame.current = null
      }
      const nonce = ++revealNonce.current
      flushSync(() => {
        setFollowing(false)
        setRevealRequest({ id: targetId ?? null, nonce })
      })
      if (scroller) {
        const delta = scroller.scrollHeight - beforeHeight
        if (delta !== 0) {
          scroller.scrollTop = Math.max(0, beforeTop + delta)
          handleTimelineScrollAdjusted(scroller.scrollTop)
        }
      }
    },
    [handleTimelineScrollAdjusted]
  )
  const resetToMessage = useCallback(
    (messageId: string) =>
      void run('reset', async () => {
        const revision = sessionRevision.current
        const result = await api.copilot.resetToMessage({ threadId: sessionKey, messageId })
        if (result.cancelled) return
        acceptResult(result, revision)
      }),
    [run, acceptResult, sessionKey]
  )
  const forkRef = useRef(onForkThread)
  useLayoutEffect(() => {
    forkRef.current = onForkThread
  })
  const forkFromMessage = useCallback(
    (messageId: string) =>
      void run('fork', async () => {
        await forkRef.current?.(messageId)
      }),
    [run]
  )

  const scrollToLatest = useCallback((mode: ScrollMode) => {
    const element = timelineRef.current
    if (!element) return
    const distance = element.scrollHeight - element.clientHeight - element.scrollTop
    if (distance <= 0.5 && followFrame.current === null) return
    // Large catch-ups (opening a thread, a burst of output) land instantly.
    const glide =
      mode !== 'instant' &&
      canAnimate() &&
      distance > 1 &&
      (mode === 'jump' || distance <= element.clientHeight)
    if (!glide) {
      if (followFrame.current !== null) cancelAnimationFrame(followFrame.current)
      followFrame.current = null
      element.scrollTop = element.scrollHeight
      ownScrollTop.current = element.scrollTop
      lastScrollTop.current = element.scrollTop
      return
    }
    if (followFrame.current !== null) return
    const step = (): void => {
      const current = timelineRef.current
      if (!current || !followOutput.current) {
        followFrame.current = null
        return
      }
      const remaining = current.scrollHeight - current.clientHeight - current.scrollTop
      if (remaining <= 1) {
        current.scrollTop = current.scrollHeight
        ownScrollTop.current = current.scrollTop
        lastScrollTop.current = current.scrollTop
        followFrame.current = null
        return
      }
      const before = current.scrollTop
      current.scrollTop = before + Math.max(1, Math.round(remaining * FOLLOW_STEP))
      ownScrollTop.current = current.scrollTop
      lastScrollTop.current = current.scrollTop
      // Fractional DPI scaling can clamp scrollTop slightly shy of scrollHeight - clientHeight.
      if (current.scrollTop <= before) {
        followFrame.current = null
        return
      }
      followFrame.current = requestAnimationFrame(step)
    }
    followFrame.current = requestAnimationFrame(step)
  }, [])
  useEffect(
    () => () => {
      if (followFrame.current !== null) cancelAnimationFrame(followFrame.current)
    },
    []
  )
  const jumpToLatest = useCallback(
    (mode: ScrollMode = 'follow') => {
      followOutput.current = true
      setFollowing(true)
      setAtBottom(true)
      scrollToLatest(mode)
    },
    [scrollToLatest]
  )
  // The first snapshot lands at the end at once; later output glides there.
  const timelineLoaded = useRef(false)
  const sessionLoaded = session !== null
  useLayoutEffect(() => {
    if (followOutput.current) jumpToLatest(timelineLoaded.current ? 'follow' : 'instant')
    if (sessionLoaded) timelineLoaded.current = true
  }, [sessionLoaded, session?.timeline, session?.phase, session?.pendingInteraction, jumpToLatest])
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (followOutput.current) jumpToLatest()
    })
    if (contentRef.current) observer.observe(contentRef.current)
    if (timelineRef.current) observer.observe(timelineRef.current)
    return () => observer.disconnect()
  }, [jumpToLatest])

  const pendingCaret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (pendingCaret.current === null) return
    promptRef.current?.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [prompt])
  // Insert a marker at the caret so the message shows where each file belongs.
  const attach = (added: DraftAttachment[], replaceSelection = false): void => {
    if (!added.length) return
    const element = promptRef.current
    updateDraft((current) => {
      const named = withUniqueNames(added, current.attachments)
      let end = element?.selectionEnd ?? current.prompt.length
      let start = replaceSelection ? (element?.selectionStart ?? end) : end
      // A selection that cuts into a marker replaces all of it.
      for (const range of markerRanges(
        current.prompt,
        current.attachments.map((item) => item.displayName)
      ))
        if (start < end && range.start < end && range.end > start) {
          start = Math.min(start, range.start)
          end = Math.max(end, range.end)
        }
      const next = insertAttachmentMarkers(
        current.prompt,
        named.map((item) => item.displayName),
        start,
        end,
        // Pasted text goes back exactly where it was pasted.
        named.some((item) => item.type !== 'text')
      )
      pendingCaret.current = next.caret
      return {
        ...current,
        prompt: next.prompt,
        // Attachments whose markers the selection replaced are gone.
        attachments: [...current.attachments, ...named].filter((item) =>
          hasAttachmentMarker(next.prompt, item.displayName)
        )
      }
    })
    if (mounted.current) promptRef.current?.focus()
  }
  const attachRef = useRef(attach)
  attachRef.current = attach
  useEffect(() => registerComposer(sessionKey, (added) => attachRef.current(added)), [sessionKey])
  const addFiles = (files: File[], replaceSelection = false): void => {
    if (busyRef.current || flushingRef.current) {
      setError('Wait for the current action to finish, then attach your files again.')
      return
    }
    void run(
      'attachments',
      async () => {
        attach(await Promise.all(files.map(fileToAttachment)), replaceSelection)
      },
      { allowDuringCommit: true, preserveError: true }
    )
  }
  const running = session?.phase === 'running'
  // After its turn, Copilot may still have sub-agents working or shell commands it watches.
  const backgroundAgents = session?.phase === 'idle' && (session.runningSubagents?.length ?? 0) > 0
  const watching =
    session?.phase === 'idle' && !backgroundAgents && (session.backgroundShells ?? 0) > 0
  const ready = session?.phase === 'idle' && !session.pendingInteraction && !stopping
  const cacheStale = useCacheStale(session?.cacheExpiresAt)
  const autoCompactThreshold = resolveAutoCompactThresholdTokens(autoCompactThresholdTokens)
  const autoCompactDue =
    ready &&
    cacheStale &&
    shouldAutoCompact({
      contextTokens: session?.contextTokens,
      cacheExpiresAt: session?.cacheExpiresAt,
      thresholdTokens: autoCompactThreshold
    })
  const skipAutoCompact = Boolean(draft.skipAutoCompact)
  // Clear a prior opt-out once the cache refreshes or drops out of auto-compact range.
  useEffect(() => {
    if (!cacheStale && draft.skipAutoCompact) {
      updateDraft((current) =>
        current.skipAutoCompact ? { ...current, skipAutoCompact: false } : current
      )
    }
  }, [cacheStale, draft.skipAutoCompact, updateDraft])
  const autoCompactContextLabel =
    typeof session?.contextTokens === 'number'
      ? formatContextUsage(session.contextTokens, session.contextTokenLimit)
      : null
  const shownAutoCompactContext = useRef<string | null>(null)
  if (autoCompactDue && autoCompactContextLabel) {
    shownAutoCompactContext.current = autoCompactContextLabel
  }
  const toggleSkipAutoCompact = (): void => {
    updateDraft((current) => ({ ...current, skipAutoCompact: !current.skipAutoCompact }))
  }
  // Messages sent while Copilot works steer the current turn or wait in the queue.
  const sendWhileRunning = running && !session?.pendingInteraction && !stopping
  // Prompts entered while committing or pushing queue until the operation succeeds.
  const queueingForCommit = committing && ready && !ownBusy && !commitQueue.flushing
  // A pending request can be skipped by replying from the composer instead.
  const replyTo = stopping ? undefined : session?.pendingInteraction
  const replying = Boolean(replyTo?.replyMode) && (replyTo?.replyMode === 'feedback' || running)
  const send = (): void => {
    if (
      !(ready || sendWhileRunning || replying) ||
      stoppingRef.current ||
      (!prompt.trim() && !attachments.length)
    )
      return
    if (queueingForCommit) {
      enqueueCommitMessage(thread.id, {
        id: crypto.randomUUID(),
        prompt,
        attachments,
        agentMode,
        draftAgentMode: draft.agentMode,
        skipAutoCompact: Boolean(autoCompactDue && skipAutoCompact),
        text: prompt.trim() || attachments.map((item) => item.displayName).join(', ')
      })
      updateDraft(() => ({ prompt: '', attachments: [], agentMode: null, skipAutoCompact: false }))
      promptRef.current?.focus()
      return
    }
    const sentDelivery = replying ? 'steer' : sendWhileRunning ? delivery : undefined
    const sentSkipAutoCompact = !replying && !sentDelivery && autoCompactDue && skipAutoCompact
    void run('send', async () => {
      const revision = sessionRevision.current
      const message = expandPastedText(prompt, attachments)
      const result = await api.copilot.send({
        threadId: sessionKey,
        prompt: message.prompt.trim(),
        attachments: message.attachments,
        ...(message.pastedTexts.length ? { pastedTexts: message.pastedTexts } : {}),
        agentMode,
        ...(sentSkipAutoCompact ? { skipAutoCompact: true } : {}),
        ...(replying && replyTo
          ? { replyToInteractionId: replyTo.id }
          : sentDelivery
            ? { delivery: sentDelivery }
            : {})
      })
      acceptResult(result, revision)
      if (result.ok) {
        // Keep any draft changes made while this request was in flight.
        updateDraft((current) => {
          const nextPrompt = current.prompt === prompt ? '' : current.prompt
          return {
            ...current,
            prompt: nextPrompt,
            // Steering joins the running turn, so the chosen mode still applies to the next one.
            agentMode:
              sentDelivery !== 'steer' && current.agentMode === draft.agentMode
                ? null
                : current.agentMode,
            skipAutoCompact: sentDelivery === 'steer' ? current.skipAutoCompact : false,
            // An edited draft keeps the attachments its markers still refer to.
            attachments: current.attachments.filter(
              (item) =>
                !attachments.some((sent) => sent.id === item.id) ||
                hasAttachmentMarker(nextPrompt, item.displayName)
            )
          }
        })
        if (mounted.current) {
          jumpToLatest()
          promptRef.current?.focus()
        }
      }
    })
  }
  const cancelQueued = (queuedId: string): void => {
    if (!isAside && cancelCommitQueued(thread.id, queuedId)) return
    setCancelling(queuedId)
    setError(null)
    if (!isAside) clearCommitError(thread.id)
    void (async () => {
      try {
        const revision = sessionRevision.current
        acceptResult(await api.copilot.cancelQueued({ threadId: sessionKey, queuedId }), revision)
      } catch (cause) {
        if (mounted.current) setError(message(cause))
      } finally {
        if (mounted.current) setCancelling(null)
      }
    })()
  }
  const start = (): void => {
    void run('start', async () => {
      const revision = sessionRevision.current
      acceptResult(await api.copilot.start(sessionKey), revision)
    })
  }
  const respond = (response: CopilotInteractionResponse): void => {
    void run('respond', async () => {
      if (!(await api.copilot.respond(response)))
        throw new Error('This request is no longer available. Please try again.')
      promptRef.current?.focus()
    })
  }
  const signInToMcpServer = (serverName: string): void => {
    void run(`mcp-auth:${serverName}`, async () => {
      const revision = sessionRevision.current
      const result = await api.copilot.authenticateMcpServer({ threadId: sessionKey, serverName })
      acceptResult(result, revision)
    })
  }
  const stop = async (): Promise<void> => {
    if (stoppingRef.current) return
    stoppingRef.current = true
    setStopping(true)
    setError(null)
    if (!isAside) clearCommitError(thread.id)
    try {
      if (!(await api.copilot.abort(sessionKey)))
        throw new Error('This session is no longer running.')
    } catch (cause) {
      if (mounted.current) setError(message(cause))
    } finally {
      stoppingRef.current = false
      if (mounted.current) setStopping(false)
    }
  }
  const changeModel = (model: string, reasoningEffort: CopilotReasoningEffort | null): void => {
    void run('model', async () => {
      const revision = sessionRevision.current
      acceptResult(
        await api.copilot.setModel({ threadId: sessionKey, model, reasoningEffort }),
        revision
      )
    })
  }

  const modelControlsDisabled =
    (session?.phase !== 'idle' && session?.phase !== 'running') ||
    (session?.phase === 'idle' && Boolean(session.pendingInteraction)) ||
    Boolean(busy) ||
    stopping
  const stepEffort = (direction: 1 | -1): void => {
    if (modelControlsDisabled || !session) return
    const selection = session.nextModelSelection ?? {
      model: session.model,
      reasoningEffort: session.reasoningEffort
    }
    const model = session.models.find((option) => option.id === selection.model)
    if (!model) return
    const next = stepReasoningEffort(
      model.supportedReasoningEfforts,
      selection.reasoningEffort,
      model.defaultReasoningEffort,
      direction
    )
    if (next) changeModel(model.id, next)
  }

  const usesGit = !isAside && thread.projectKind !== 'general'
  const idle = session?.phase === 'idle'
  const [workingTree, setWorkingTree] = useState<BranchStatusSnapshot | null>(null)
  const workingTreeRevision = useRef(0)
  const refreshWorkingTree = useCallback(async (): Promise<void> => {
    const revision = ++workingTreeRevision.current
    try {
      const status = await api.appState.getBranchStatus({ threadId: thread.id })
      if (mounted.current && revision === workingTreeRevision.current) setWorkingTree(status)
    } catch {
      /* Without a status the commit button just stays hidden. */
    }
  }, [thread.id])
  const refreshWorkingTreeRef = useRef(refreshWorkingTree)
  refreshWorkingTreeRef.current = refreshWorkingTree
  const updateSessionRef = useRef(updateSession)
  updateSessionRef.current = updateSession
  const jumpToLatestRef = useRef(jumpToLatest)
  jumpToLatestRef.current = jumpToLatest
  useEffect(() => {
    if (isAside) return
    return registerCommitViewHandlers(thread.id, {
      onCommitSettled: (result) => {
        if ((result.committed || result.pushed) && mounted.current) setWorkingTree(null)
        void refreshWorkingTreeRef.current()
      },
      beforeFlushedSend: () => sessionRevision.current,
      onFlushedSend: (result, revision) => {
        if (!mounted.current) return
        if (result.snapshot && revision === sessionRevision.current) {
          updateSessionRef.current(result.snapshot)
        }
        if (result.ok) {
          jumpToLatestRef.current()
          promptRef.current?.focus()
        }
      }
    })
  }, [isAside, thread.id])
  // Re-check whenever a session connects (e.g. after a restart) or a turn ends, then keep it
  // fresh while idle.
  const connectedSessionId = idle ? (session?.sessionId ?? null) : null
  useEffect(() => {
    if (!usesGit || !idle) return
    void refreshWorkingTree()
    const interval = window.setInterval(() => void refreshWorkingTree(), WORKING_TREE_POLL_MS)
    const onFocus = (): void => void refreshWorkingTree()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [usesGit, idle, connectedSessionId, sharedCheckoutBusy, refreshWorkingTree])
  useEffect(() => {
    if (isAside || !thread.commitPhase) return
    updateThreadCommitPhase(thread.id, thread.commitPhase)
  }, [isAside, thread.id, thread.commitPhase])
  useEffect(() => {
    if (isAside) return
    return api.appState.onCommitProgress(({ threadId, phase }) => {
      if (threadId === thread.id) updateThreadCommitPhase(thread.id, phase)
    })
  }, [isAside, thread.id])
  // Once a resumed commit finishes, check what's left to commit or push and flush any queued
  // prompts.
  const resumedCommit = resumedCommitPhase !== null
  const wasResumedCommit = useRef(resumedCommit)
  useEffect(() => {
    const finished = wasResumedCommit.current && !resumedCommit && !activeCommit
    wasResumedCommit.current = resumedCommit
    if (!finished) return
    void refreshWorkingTree()
    if (!isAside) void flushCommitQueue(thread.id, api.copilot.send)
  }, [resumedCommit, activeCommit, isAside, refreshWorkingTree, thread.id])
  // Commits to a protected primary branch are off; the thread moves to a worktree instead.
  const protectedPrimary = usesGit && thread.primaryBranchProtected
  const canCommit =
    usesGit && ready && !sharedCheckoutBusy && !protectedPrimary && hasChanges(workingTree)
  const canPush =
    usesGit && ready && !sharedCheckoutBusy && !protectedPrimary && (workingTree?.ahead ?? 0) > 0
  const canMoveToWorktree =
    protectedPrimary &&
    thread.onPrimaryBranch &&
    !thread.checkoutDrift &&
    ready &&
    !sharedCheckoutBusy &&
    hasChanges(workingTree)
  const moveCheckout = (kind: 'branch' | 'worktree', branchName?: string): void =>
    void run('move', async () => {
      const result = await api.appState.moveThreadCheckout({
        threadId: thread.id,
        kind,
        branchName
      })
      if (!result.ok) throw new Error(result.error ?? 'Could not move the thread.')
      if (mounted.current) setWorkingTree(null)
      void refreshWorkingTree()
    })
  const protectedPrimaryError =
    'Commits to the protected primary branch are off. Move the thread to a worktree first.'
  // Keeps the banner's text while it collapses after the drift is resolved.
  const shownDrift = useRef<string | null>(null)
  if (thread.checkoutDrift) shownDrift.current = thread.checkoutDrift
  const shownAction: CommitButtonAction = activeCommit
    ? activeCommit.action
    : resumedCommitPhase !== null
      ? // Pushing without auto-push can only be a plain push.
        resumedCommitPhase === 'pushing' && !thread.commitAutoPush
        ? 'push'
        : 'commit'
      : canCommit
        ? 'commit'
        : 'push'
  const commitWaitLabel = shownAction === 'push' || shownPhase === 'pushing' ? 'push' : 'commit'
  const showCommit = shownPhase !== null || canCommit || canPush
  const commitDisabledReason =
    (workingTree?.conflicted ?? 0) > 0 && shownAction === 'commit'
      ? 'Resolve merge conflicts before committing'
      : busy
        ? 'Wait for the current action to finish'
        : null
  const commit = (): void => {
    if (protectedPrimary && hasChanges(workingTree)) return setError(protectedPrimaryError)
    if (!canCommit || shownPhase || commitDisabledReason || busyRef.current || flushingRef.current)
      return
    setError(null)
    void startThreadCommit(
      thread.id,
      'commit',
      () => api.appState.commitThreadChanges(thread.id),
      api.copilot.send
    )
  }
  const push = (): void => {
    if (protectedPrimary && (workingTree?.ahead ?? 0) > 0) return setError(protectedPrimaryError)
    if (!canPush || shownPhase || busy || busyRef.current || flushingRef.current) return
    setError(null)
    void startThreadCommit(
      thread.id,
      'push',
      () => api.appState.pushThreadChanges(thread.id),
      api.copilot.send
    )
  }
  const commitRef = useRef(commit)
  commitRef.current = commit
  const pushRef = useRef(push)
  pushRef.current = push
  useEffect(() => {
    if (isAside) return
    const handler = (event: KeyboardEvent): void => {
      const key = event.key.toLowerCase()
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        (key !== 's' && key !== 'd') ||
        document.querySelector('[role="dialog"][aria-modal="true"]') ||
        // A view that is crossfading out (or otherwise inert) no longer owns the shortcut.
        sectionRef.current?.closest('[data-state="closed"], [inert]')
      )
        return
      event.preventDefault()
      if (event.repeat) return
      if (key === 's') commitRef.current()
      else pushRef.current()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isAside])
  const pendingQueued = useMemo(
    () =>
      !isAside && commitQueue.queued.length
        ? [
            ...(session?.queuedMessages ?? NONE),
            ...commitQueue.queued.map(({ id, text }) => ({ id, text }))
          ]
        : (session?.queuedMessages ?? NONE),
    [isAside, commitQueue.queued, session?.queuedMessages]
  )
  const status = stopping
    ? 'Stopping…'
    : busy === 'start'
      ? 'Reconnecting…'
      : session?.pendingInteraction
        ? 'Needs your input'
        : running
          ? 'Working…'
          : backgroundAgents
            ? 'Sub-agents working…'
            : watching
              ? 'Watching background commands'
              : session?.phase === 'idle'
                ? 'Ready'
                : session?.phase === 'error' || (localError && !session)
                  ? session?.sessionId
                    ? 'Session error'
                    : 'Could not connect'
                  : session?.phase === 'disconnected'
                    ? 'Disconnected'
                    : 'Connecting…'

  return (
    <section
      ref={sectionRef}
      className="tm-session"
      aria-label="Copilot session"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        dragDepth.current++
        setDragging(true)
      }}
      onDragLeave={(event) => {
        event.preventDefault()
        if (--dragDepth.current <= 0) {
          dragDepth.current = 0
          setDragging(false)
        }
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
        dragDepth.current = 0
        setDragging(false)
        if (event.dataTransfer.files.length) addFiles(Array.from(event.dataTransfer.files))
      }}
    >
      <span
        className="sr-only"
        role="status"
        title={`Copilot SDK ${sdk?.installedVersion ?? '…'}${sdk?.runtimeVersion ? ` · Runtime ${sdk.runtimeVersion}` : ''}`}
      >
        {status}
      </span>
      <div className="relative min-h-0 flex-1">
        <div
          className={[
            'tm-session-scroll',
            prompts.length > 0 ? 'tm-session-scroll--with-rail' : '',
            pins.length > 0 ? 'tm-session-scroll--with-pins' : ''
          ]
            .filter(Boolean)
            .join(' ')}
          data-rail-motion={railAtLoad === false || pinsAtLoad === false || undefined}
          ref={timelineRef}
          role="region"
          aria-label="Conversation"
          tabIndex={0}
          onWheel={(event) => {
            if (event.deltaY < 0 && (followOutput.current || followFrame.current !== null)) {
              stopFollowing()
            }
          }}
          onScroll={() => {
            const element = timelineRef.current
            if (!element) return
            if (
              ownScrollTop.current !== null &&
              Math.abs(element.scrollTop - ownScrollTop.current) < 1.5
            ) {
              lastScrollTop.current = element.scrollTop
              return
            }
            ownScrollTop.current = null
            const distance = element.scrollHeight - element.scrollTop - element.clientHeight
            const scrolledUp = element.scrollTop < lastScrollTop.current - 1
            const scrolledDown = element.scrollTop > lastScrollTop.current
            lastScrollTop.current = element.scrollTop
            if (scrolledUp) {
              if (followOutput.current || followFrame.current !== null) stopFollowing()
            } else if (scrolledDown && distance <= 8) {
              followOutput.current = true
              setFollowing(true)
            } else if (distance >= 64) {
              if (followOutput.current || followFrame.current !== null) stopFollowing()
            }
            setAtBottom(distance < 64)
          }}
        >
          <div className="tm-session-transcript" ref={contentRef}>
            {isAside && session?.asideContext ? (
              <AsideContextAnchor context={session.asideContext} />
            ) : null}
            {/* Fades out over the first message; a thread that opens with history skips it. */}
            {isAside && session?.asideContext ? (
              <Presence
                show={Boolean(session && session.phase !== 'connecting') && !hasTimeline}
                motion="collapse"
              >
                <AsideContextStarter
                  onSuggest={(suggestion) => {
                    updateDraft((current) => ({ ...current, prompt: suggestion }))
                    promptRef.current?.focus()
                  }}
                />
              </Presence>
            ) : emptyState.mounted && (!hasTimeline || startedEmpty) ? (
              <EmptyConversation
                data-motion="fade"
                data-state={emptyState.state}
                variant={variant}
                onSuggest={(suggestion) => {
                  updateDraft((current) => ({ ...current, prompt: suggestion }))
                  promptRef.current?.focus()
                }}
              />
            ) : null}
            {session && hasTimeline ? (
              <SessionTimeline
                animateInitial={startedEmpty}
                items={session.timeline}
                key={sessionKey}
                following={following}
                revealRequest={revealRequest}
                onScrollAdjusted={handleTimelineScrollAdjusted}
                pinnedIds={pinnedIds}
                onTogglePin={!isAside && onSetMessagePinned ? togglePin : undefined}
                running={running}
                onReset={isAside ? undefined : resetToMessage}
                onFork={!isAside && onForkThread ? forkFromMessage : undefined}
                resetDisabled={!ready || Boolean(busy)}
                forkDisabled={Boolean(busy) || stopping}
              />
            ) : null}
            <Presence show={running} motion="collapse">
              <WorkingIndicator
                waiting={Boolean(session?.pendingInteraction)}
                compacting={Boolean(session?.compacting)}
                since={session?.workingSince}
              />
            </Presence>
            <Presence show={(session?.runningSubagents?.length ?? 0) > 0} motion="collapse">
              <RunningSubagents agents={session?.runningSubagents ?? []} />
            </Presence>
            <Presence show={watching} motion="collapse">
              <WatchingIndicator shells={session?.backgroundShells ?? 0} />
            </Presence>
          </div>
        </div>
        {isAside ? null : (
          <PromptRail
            prompts={prompts}
            scrollRef={timelineRef}
            onNavigate={stopFollowing}
            onRevealHistory={revealHistory}
          />
        )}
        <PromptRail
          prompts={pins}
          scrollRef={timelineRef}
          onNavigate={stopFollowing}
          onRevealHistory={revealHistory}
          side="right"
          label="Pinned messages"
          itemName="Pinned message"
          targetAttribute="data-message-id"
          minItems={1}
          preview={pinPreview}
        />
        <Presence show={!atBottom} motion="rise">
          <Button size="sm" className="tm-session-jump" onClick={() => jumpToLatest('jump')}>
            ↓ Jump to latest
          </Button>
        </Presence>
      </div>
      <div className="tm-session-bottom">
        <Presence show={!isAside && Boolean(sdk?.updateAvailable)} motion="collapse">
          <div className="tm-session-slot flex justify-end">
            <Button
              disabled={
                Boolean(busy) ||
                running ||
                stopping ||
                Boolean(session?.pendingInteraction) ||
                session?.phase === 'connecting' ||
                sdk?.updateState === 'installing'
              }
              title={`Update Copilot to ${sdk?.latestVersion ?? 'the latest version'}`}
              size="sm"
              variant="ghost"
              onClick={() =>
                void run('update', async () => {
                  const status = await api.copilot.updateSdk()
                  if (mounted.current) setSdk(status)
                  if (status.blockingThreads.length)
                    throw new Error(
                      `Finish or stop these sessions before updating: ${status.blockingThreads.map((item) => item.title).join(', ')}`
                    )
                  const revision = sessionRevision.current
                  acceptResult(await api.copilot.start(sessionKey), revision)
                })
              }
            >
              {sdk?.updateState === 'installing' ? 'Updating…' : 'Update available'}
            </Button>
          </div>
        </Presence>
        <Presence show={Boolean(localError || session?.error)} motion="collapse">
          <div className="tm-session-slot">
            <div
              className="tm-session-error"
              data-multiline={(localError ?? session?.error)?.includes('\n') || undefined}
              role="alert"
            >
              <span className="tm-session-error-message">{localError ?? session?.error}</span>
              <div className="tm-session-error-actions">
                {localError || session?.error ? (
                  <CopyButton
                    text={localError ?? session?.error ?? ''}
                    label="Copy error"
                    iconOnly
                  />
                ) : null}
                <Presence
                  show={Boolean(
                    localError && localError !== session?.error && localError !== sdk?.updateError
                  )}
                  motion="fade"
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setError(null)
                      if (!isAside) clearCommitError(thread.id)
                    }}
                    aria-label="Dismiss error"
                  >
                    Dismiss
                  </Button>
                </Presence>
              </div>
            </div>
          </div>
        </Presence>
        <Presence
          show={
            session?.phase === 'error' ||
            session?.phase === 'disconnected' ||
            (!session && !!localError)
          }
          motion="collapse"
        >
          <div className="tm-session-slot flex justify-end">
            <Button size="sm" disabled={Boolean(busy)} onClick={start}>
              {busy === 'start' ? 'Reconnecting…' : 'Reconnect'}
            </Button>
          </div>
        </Presence>
        {mcpNotices.map(({ key: serverName, exitToken }) => {
          const started = session?.mcpServersSigningIn.includes(serverName) ?? false
          return (
            <div
              className="tm-session-slot"
              key={serverName}
              data-motion="collapse"
              data-state={exitToken === null ? 'open' : 'closed'}
            >
              <div className="tm-session-notice" role="status">
                <span>
                  {started
                    ? `Finish signing in to ${serverName} in your browser.`
                    : `${serverName} needs you to sign in before Copilot can use it.`}
                </span>
                <Button
                  size="sm"
                  variant={started ? 'ghost' : 'primary'}
                  disabled={Boolean(busy)}
                  onClick={() => signInToMcpServer(serverName)}
                >
                  {busy === `mcp-auth:${serverName}`
                    ? 'Opening…'
                    : started
                      ? 'Open sign-in again'
                      : `Sign in to ${serverName}`}
                </Button>
              </div>
            </div>
          )
        })}
        <Presence show={usesGit && Boolean(thread.checkoutDrift)} motion="collapse">
          <div className="tm-session-slot">
            <div className="tm-session-notice tm-session-notice--info" role="status">
              <span>
                The checkout switched to &ldquo;{shownDrift.current}&rdquo;. Track that branch in
                this thread so commits and diffs follow it?
              </span>
              <Button
                size="sm"
                variant="primary"
                disabled={Boolean(busy) || !thread.checkoutDrift}
                onClick={() => moveCheckout('branch', thread.checkoutDrift ?? undefined)}
              >
                {busy === 'move' ? 'Tracking…' : 'Track branch'}
              </Button>
            </div>
          </div>
        </Presence>
        <Presence show={Boolean(sdk?.updateError)} motion="collapse">
          <div className="tm-session-slot">
            <div className="tm-session-notice tm-session-notice--warning" role="status">
              Copilot update: {sdk?.updateError}
            </div>
          </div>
        </Presence>
        <Presence show={autoCompactDue} motion="collapse">
          <div className="tm-session-slot">
            <div
              className={`tm-session-notice${skipAutoCompact ? '' : ' tm-session-notice--info'}`}
              role="status"
            >
              <span>
                {skipAutoCompact
                  ? `Skipping auto-compact for your next message (${shownAutoCompactContext.current ?? ''} will be recached).`
                  : `Prompt cache expired (${shownAutoCompactContext.current ?? ''}). Your next message will compact the conversation first.`}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={Boolean(ownBusy) || commitQueue.flushing}
                onClick={toggleSkipAutoCompact}
              >
                {skipAutoCompact ? 'Compact instead' : 'Skip compaction'}
              </Button>
            </div>
          </div>
        </Presence>
        <div className="tm-session-composer">
          <Presence show={Boolean(session?.pendingInteraction)} motion="collapse">
            <div>
              {session?.pendingInteraction ? (
                <div
                  className="tm-session-request"
                  role="region"
                  aria-label={session.pendingInteraction.title}
                >
                  <div className="tm-fade-in" key={session.pendingInteraction.id}>
                    <InteractionPanel
                      interaction={session.pendingInteraction}
                      threadId={sessionKey}
                      onRespond={respond}
                      busy={Boolean(busy) || stopping}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </Presence>
          <PendingMessages
            steering={session?.steeringMessages ?? NONE}
            queued={pendingQueued}
            cancelling={cancelling}
            onCancel={cancelQueued}
          />
          <AttachmentChips
            attachments={attachments}
            onRemove={(attachment) =>
              updateDraft((current) => ({
                ...current,
                prompt: removeAttachmentMarkers(current.prompt, attachment.displayName),
                attachments: current.attachments.filter((item) => item.id !== attachment.id)
              }))
            }
          />
          <SessionPromptInput
            threadId={sessionKey}
            sessionId={session?.sessionId ?? null}
            connected={session?.phase === 'idle' || session?.phase === 'running'}
            inputRef={promptRef}
            prompt={prompt}
            timeline={prompts}
            hasAttachments={attachments.length > 0}
            hasInteraction={Boolean(session?.pendingInteraction)}
            mode={replying ? 'reply' : queueingForCommit ? 'queue' : running ? delivery : 'send'}
            placeholder={
              queueingForCommit
                ? `Queue a message to send after the ${commitWaitLabel} finishes…`
                : undefined
            }
            interactionKind={session?.pendingInteraction?.kind}
            onChange={(value) =>
              updateDraft((current) => ({
                ...current,
                prompt: value,
                // A file stays attached only while its marker is in the message.
                attachments: current.attachments.filter((item) =>
                  hasAttachmentMarker(value, item.displayName)
                )
              }))
            }
            onSend={send}
            onFiles={(files) => addFiles(files, true)}
            onPastedText={(pasted) => attach([pasted], true)}
            onStepEffort={stepEffort}
            attachmentNames={attachments.map((item) => item.displayName)}
          />
          <div className="tm-session-controls">
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              disabled={Boolean(ownBusy) || commitQueue.flushing}
              aria-label="Attach files"
              title="Attach files (or drop them anywhere in this session)"
              onClick={() =>
                void run(
                  'attachments',
                  async () => {
                    const result = await api.copilot.pickAttachments()
                    if (!result.ok && !result.cancelled)
                      throw new Error(result.error ?? 'Could not attach files.')
                    if (result.attachments) attach(result.attachments)
                  },
                  { allowDuringCommit: true, preserveError: true }
                )
              }
            >
              <PaperclipIcon aria-hidden="true" />
            </Button>
            {aside ? (
              <Button
                size="sm"
                variant="ghost"
                iconOnly
                className="tm-aside-toggle"
                aria-pressed={aside.open}
                aria-label={aside.open ? 'Close aside' : 'Open aside'}
                title="Aside: talk about this thread without affecting it (Ctrl+Shift+A)"
                data-running={aside.running || undefined}
                onClick={aside.onToggle}
              >
                <AsideIcon aria-hidden="true" />
              </Button>
            ) : null}
            {showModePicker ? (
              <label className="tm-session-setting" title="Mode for your next message">
                <span>Mode</span>
                <Select
                  compact
                  aria-label="Agent mode"
                  value={agentMode}
                  onChange={(value) =>
                    updateDraft((current) => ({
                      ...current,
                      agentMode: value as typeof agentMode
                    }))
                  }
                  title="Mode for your next message"
                  options={[
                    { value: 'interactive', label: 'Interactive' },
                    { value: 'plan', label: 'Plan' },
                    { value: 'autopilot', label: 'Autopilot' }
                  ]}
                />
              </label>
            ) : null}
            <SessionModelControls
              session={session}
              disabled={modelControlsDisabled}
              busy={busy === 'model'}
              disabledReason={
                session?.pendingInteraction && !running
                  ? 'Respond to the pending request before changing models'
                  : busy
                    ? 'Wait for the current action to finish'
                    : 'Connect to Copilot to change models'
              }
              favoriteModels={favoriteModels}
              legacyModels={legacyModels}
              onChange={changeModel}
              onToggleFavorite={toggleFavoriteModel}
            />
            <div className="tm-session-actions">
              <Presence
                show={running || Boolean(session?.pendingInteraction) || stopping}
                motion="pop"
              >
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={stopping}
                  title={
                    session?.queuedMessages.length || session?.steeringMessages.length
                      ? 'Stop the current response and discard waiting messages'
                      : 'Stop the current response'
                  }
                  onClick={() => void stop()}
                >
                  {stopping ? 'Stopping…' : 'Stop'}
                </Button>
              </Presence>
              <Presence show={canMoveToWorktree && !showCommit} motion="pop">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={Boolean(busy)}
                  title="The primary branch is protected. Move this thread and its changes to a worktree on a new branch."
                  onClick={() => moveCheckout('worktree')}
                >
                  {busy === 'move' ? 'Moving…' : 'Move to worktree'}
                </Button>
              </Presence>
              <Presence show={showCommit} motion="pop">
                <CommitButton
                  phase={shownPhase}
                  action={shownAction}
                  autoPush={thread.commitAutoPush}
                  disabledReason={commitDisabledReason}
                  onCommit={commit}
                  onPush={push}
                />
              </Presence>
              <SendButton
                running={running || queueingForCommit}
                canSteer={running && !queueingForCommit}
                replying={replying}
                delivery={queueingForCommit ? 'queue' : delivery}
                queueTitle={
                  queueingForCommit
                    ? `Queue to send after the ${commitWaitLabel} finishes (Enter)`
                    : undefined
                }
                onDeliveryChange={(value) => {
                  setDelivery(value)
                  promptRef.current?.focus()
                }}
                busy={busy === 'send'}
                disabled={
                  (queueingForCommit ? false : Boolean(busy)) ||
                  !(ready || sendWhileRunning || replying) ||
                  (!prompt.trim() && !attachments.length)
                }
                onSend={send}
              />
            </div>
          </div>
        </div>
        <Presence show={showSetup} motion="collapse">
          <div>
            {shownSetup && repository && onChangeSetup ? (
              <ThreadSetupPanel
                key={thread.id}
                setup={shownSetup}
                repository={repository}
                settingUp={busy === 'send' || Boolean(thread.setupPhase) || !thread.pendingSetup}
                onChange={onChangeSetup}
              />
            ) : null}
          </div>
        </Presence>
      </div>
      <Presence show={dragging} motion="fade">
        <div className="tm-session-drop">
          <PaperclipIcon aria-hidden="true" />
          Drop files to attach
        </div>
      </Presence>
    </section>
  )
}
