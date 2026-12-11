import { useMemo, useState } from 'react'
import Select from './ui/Select'
import Menu, { type MenuItem } from './ui/Menu'
import LeaveWith from './ui/LeaveWith'
import Button from './ui/Button'
import Presence from './ui/Presence'
import { useLastValue } from '../lib/motion'
import { richTooltip } from '../lib/tooltip'
import {
  useAnimatedListMotion,
  usePresenceList,
  type PresenceEntry
} from '../lib/use-presence-list'
import type { RepositorySnapshot, ThreadSnapshot, ThreadWorkItem } from '../../../shared/app-types'
import { formatWorkItemReference, workItemKey } from '../../../shared/work-items'
import type { SessionMap } from './TerminalSessions'
import type { CopilotThreadStatus } from './ThreadTerminal'
import ProjectIcon from './ProjectIcon'
import ModelFamilyIcon from './copilot/ModelFamilyIcon'
import { modelFamily } from './copilot/model-families'
import {
  AlertIcon,
  AutoSettleIcon,
  BranchIcon,
  FolderIcon,
  WorktreeIcon,
  ChevronRightIcon,
  CheckIcon,
  EyeIcon,
  GitCommitIcon,
  GitHubIssueIcon,
  GitPullRequestIcon,
  ThreadIcon,
  PencilIcon,
  GearIcon,
  PlayIcon,
  QuestionIcon,
  SnoozeIcon,
  SuspendIcon,
  TasksIcon,
  UndoIcon,
  UnsuspendIcon,
  WorkItemIcon
} from './Icons'
import { COMMIT_PHASE_LABELS } from '../../../shared/commit'
import { composeThreadTitle } from '../lib/title'
import { formatRelativeTime } from '../lib/time'
import { useNow } from '../lib/useNow'
import { getInboxThreads } from '../lib/inbox-threads'
import {
  threadMenuOptions,
  threadMenuActions,
  type ThreadMenuAction,
  type ThreadMenuEntry
} from '../lib/thread-menu'
import { formatSnoozeUntil, snoozeUntil } from '../lib/snooze'

type InboxEntry = ReturnType<typeof getInboxThreads>['active'][number]

const entryKey = (entry: InboxEntry): string => entry.thread.id

export default function InboxThreads({
  repositories,
  selectedRepository,
  selectedThread,
  sessions,
  onSelectRepository,
  onSelectThread,
  onNewThread,
  onEditRepository,
  onOpenRepositoryTasks,
  onEditThread,
  onSettleThread,
  onAutoSettleThread,
  onSuspendThread,
  onSnoozeThread,
  onCustomSnoozeThread,
  onCloseThread,
  onConvertThreadToWorktree,
  convertingThread,
  closingThread,
  onToggleRepositoryFavorite,
  onRegenerateTitle,
  regeneratingTitleIds,
  onForkThread
}: {
  repositories: RepositorySnapshot[]
  selectedRepository: RepositorySnapshot | null
  selectedThread: ThreadSnapshot | null
  sessions: SessionMap
  onSelectRepository: (id: string) => void
  onSelectThread: (id: string) => void
  onNewThread: (id: string) => void
  onEditRepository: (id: string) => void
  onOpenRepositoryTasks: (id: string, taskNumber?: number) => void
  onEditThread: (id: string) => void
  onSettleThread: (id: string, settled: boolean) => void
  onAutoSettleThread?: (id: string, enabled: boolean) => void
  onSuspendThread?: (id: string, suspended: boolean) => void
  /** Snoozes a thread until an ISO time, or wakes it with null. */
  onSnoozeThread?: (id: string, until: string | null) => void
  /** Asks for a custom snooze time. */
  onCustomSnoozeThread?: (id: string) => void
  onCloseThread: (id: string) => void
  onConvertThreadToWorktree: (id: string) => void
  convertingThread: boolean
  closingThread: boolean
  onToggleRepositoryFavorite?: (id: string, favorite: boolean) => void
  onRegenerateTitle?: (id: string) => void
  regeneratingTitleIds?: ReadonlySet<string>
  onForkThread?: (id: string) => void
}): React.JSX.Element {
  const [settledExpanded, setSettledExpanded] = useState(false)
  const [snoozedExpanded, setSnoozedExpanded] = useState(false)

  const runThreadMenuAction = (thread: ThreadSnapshot, action: ThreadMenuAction): void => {
    if (action === 'edit') onEditThread(thread.id)
    else if (action === 'regenerate-title') onRegenerateTitle?.(thread.id)
    else if (action === 'fork-thread') onForkThread?.(thread.id)
    else if (action === 'convert-to-worktree') onConvertThreadToWorktree(thread.id)
    else if (action === 'snooze-hour')
      onSnoozeThread?.(thread.id, snoozeUntil('hour').toISOString())
    else if (action === 'snooze-tomorrow')
      onSnoozeThread?.(thread.id, snoozeUntil('tomorrow').toISOString())
    else if (action === 'snooze-next-week')
      onSnoozeThread?.(thread.id, snoozeUntil('next-week').toISOString())
    else if (action === 'snooze-custom') onCustomSnoozeThread?.(thread.id)
    else if (action === 'unsnooze') onSnoozeThread?.(thread.id, null)
    else if (action === 'auto-settle' || action === 'disable-auto-settle')
      onAutoSettleThread?.(thread.id, action === 'auto-settle')
    else if (action === 'settle-thread' || action === 'unsettle-thread')
      onSettleThread(thread.id, action === 'settle-thread')
    else if (action === 'close-thread') onCloseThread(thread.id)
  }
  const toMenuItem =
    (thread: ThreadSnapshot) =>
    ({ action, label, enabled, children }: ThreadMenuEntry): MenuItem =>
      children
        ? { label, disabled: !enabled, items: children.map(toMenuItem(thread)) }
        : { label, disabled: !enabled, onSelect: () => runThreadMenuAction(thread, action) }

  const threadMenuItems = (thread: ThreadSnapshot): MenuItem[] =>
    threadMenuActions(
      threadMenuOptions(
        thread,
        convertingThread,
        closingThread,
        regeneratingTitleIds?.has(thread.id)
      )
    ).map(toMenuItem(thread))
  const now = useNow(30_000)
  const { active, snoozed, settled } = useMemo(() => getInboxThreads(repositories), [repositories])
  // A right-clicked thread's menu, opened where the pointer is. It keeps only the thread's id
  // and reads the thread afresh, so its items follow the thread (e.g. a finished conversion),
  // and it closes when the thread leaves the list.
  const [contextMenu, setContextMenu] = useState<{
    threadId: string
    x: number
    y: number
    origin: HTMLElement
  } | null>(null)
  const contextThread = contextMenu
    ? [...active, ...snoozed, ...settled].find((entry) => entry.thread.id === contextMenu.threadId)
        ?.thread
    : undefined
  if (contextMenu && !contextThread) setContextMenu(null)
  const contextMenuOpen = useMemo(
    () => (contextMenu && contextThread ? { ...contextMenu, thread: contextThread } : null),
    [contextMenu, contextThread]
  )
  const contextMenuShown = useLastValue(contextMenuOpen)
  // Rows that leave a list (settled, restored, closed) stay mounted while they animate out.
  const activeEntries = usePresenceList(active, entryKey, 'inbox')
  const snoozedEntries = usePresenceList(snoozed, entryKey, 'inbox')
  const settledEntries = usePresenceList(settled, entryKey, 'inbox')
  const activeList = useAnimatedListMotion<HTMLUListElement>('inbox')
  const snoozedList = useAnimatedListMotion<HTMLUListElement>('inbox')
  const settledList = useAnimatedListMotion<HTMLUListElement>('inbox')
  const hasFavorites = repositories.some((repository) => repository.favorite)

  const row = ({ key, item, exitToken }: PresenceEntry<InboxEntry>): React.JSX.Element => {
    const { thread, repository } = item
    const exiting = exitToken !== null
    const session = sessions.get(thread.id)
    const title = composeThreadTitle(thread, session?.runtimeTitle)
    const suspended = Boolean(thread.suspendedAt) && !thread.settledAt && !thread.snoozedUntil
    const snoozedUntil = thread.settledAt ? null : (thread.snoozedUntil ?? null)
    const awakened = Boolean(thread.awakenedAt) && !thread.settledAt && !snoozedUntil
    const status = session?.copilotStatus ?? 'idle'
    const working =
      status === 'working' ||
      status === 'connecting' ||
      status === 'input' ||
      Boolean(thread.setupPhase)
    const linkedTasks = findLinkedTasks(thread, repository)
    const subtitle =
      thread.projectKind === 'general'
        ? repository.name
        : `${repository.name} · ${thread.displayBranchName}`
    return (
      <li
        key={key}
        className="tm-inbox-item"
        data-motion-key={key}
        data-suspended={suspended ? '' : undefined}
        data-auto-settle={thread.autoSettle ? '' : undefined}
        data-thread-id={thread.id}
        data-exiting={exiting ? '' : undefined}
        inert={exiting}
      >
        <LeaveWith leaving={exiting}>
          <div
            className="tm-inbox-row group"
            ref={richTooltip(
              <ThreadTooltip
                awakened={awakened}
                commitPhase={thread.commitPhase}
                lastActivity={formatRelativeTime(thread.lastActivityAt, now)}
                repository={repository}
                setupPhase={thread.setupPhase ?? null}
                status={session?.copilotStatus ?? 'idle'}
                thread={thread}
                title={title}
              />,
              'right'
            )}
            data-selected={selectedThread?.id === thread.id || undefined}
            data-working={status === 'working' || undefined}
            onContextMenu={(event) => {
              event.preventDefault()
              setContextMenu({
                threadId: thread.id,
                x: event.clientX,
                y: event.clientY,
                origin: event.currentTarget
              })
            }}
          >
            {suspended ? (
              <>
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.id)}
                  className="tm-inbox-row-main"
                  aria-description={`Suspended${thread.autoSettle ? ' · Auto settle' : ''} · ${subtitle}\n${thread.cwd}`}
                >
                  <ProjectIcon repository={repository} />
                  <span className="tm-inbox-row-title min-w-0 flex-1">{title}</span>
                  {thread.autoSettle ? (
                    <span
                      className="tm-inbox-auto-settle"
                      data-compact=""
                      role="img"
                      aria-label="Auto settle enabled"
                      title="Auto settles when linked work items complete"
                    >
                      <AutoSettleIcon width={11} height={11} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                  ) : null}
                </button>
                <div className="tm-inbox-side">
                  <div className="tm-inbox-actions">
                    <Button
                      className="tm-inbox-action"
                      data-action="settle"
                      iconOnly
                      size="xs"
                      variant="ghost"
                      onClick={() => onSettleThread(thread.id, true)}
                      aria-label={`Settle ${title}`}
                      title="Settle thread"
                    >
                      <CheckIcon width={13} height={13} strokeWidth={1.8} />
                    </Button>
                    <Button
                      className="tm-inbox-action"
                      data-action="unsuspend"
                      iconOnly
                      size="xs"
                      variant="ghost"
                      onClick={() => onSuspendThread?.(thread.id, false)}
                      aria-label={`Unsuspend ${title}`}
                      title="Unsuspend thread"
                    >
                      <UnsuspendIcon width={13} height={13} strokeWidth={1.7} />
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="tm-inbox-row-body">
                  <button
                    type="button"
                    onClick={() => onSelectThread(thread.id)}
                    className="tm-inbox-row-main"
                    data-has-work-items={
                      thread.workItems?.length || linkedTasks.length ? '' : undefined
                    }
                    // The details tooltip is visual; this keeps them available to assistive technology.
                    aria-description={`${subtitle}\n${thread.cwd}`}
                  >
                    <span className="mt-px">
                      <ProjectIcon repository={repository} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="tm-inbox-row-title">{title}</span>
                      <span className="tm-inbox-row-subtitle">{subtitle}</span>
                      <span className="tm-inbox-row-meta">
                        {snoozedUntil ? (
                          <span
                            className="tm-thread-status"
                            data-status="snoozed"
                            title={new Date(snoozedUntil).toLocaleString(undefined, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              hourCycle: 'h23'
                            })}
                          >
                            <SnoozeIcon
                              width={11}
                              height={11}
                              strokeWidth={1.7}
                              aria-hidden="true"
                            />
                            Until {formatSnoozeUntil(snoozedUntil, new Date(now))}
                          </span>
                        ) : (
                          <ThreadStatus
                            awakened={awakened}
                            commitPhase={thread.commitPhase}
                            setupPhase={thread.setupPhase ?? null}
                            status={session?.copilotStatus ?? 'idle'}
                          />
                        )}
                        <span className="text-fg-faint">·</span>
                        <span className="tabular-nums">
                          {formatRelativeTime(thread.lastActivityAt, now)}
                        </span>
                        <Presence show={thread.isRunCommandRunning} motion="fade">
                          <span
                            className="tm-inbox-app-running"
                            role="img"
                            aria-label="App running"
                            title="App running"
                          >
                            <PlayIcon width={9} height={9} />
                          </span>
                        </Presence>
                        {thread.autoSettle ? (
                          <span
                            className="tm-inbox-auto-settle"
                            data-settled={thread.settledAt ? '' : undefined}
                            title={
                              thread.settledAt
                                ? 'Auto settle enabled'
                                : 'Auto settles when linked work items complete'
                            }
                          >
                            <AutoSettleIcon
                              width={11}
                              height={11}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                            <span>Auto settle</span>
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                  {thread.workItems?.length || linkedTasks.length ? (
                    <ThreadWorkItems
                      items={thread.workItems ?? []}
                      tasks={linkedTasks}
                      onOpenTask={(number) => onOpenRepositoryTasks(repository.id, number)}
                    />
                  ) : null}
                </div>
                <div className="tm-inbox-side">
                  <ThreadIndicators thread={thread} />
                  <div className="tm-inbox-actions">
                    <Button
                      className="tm-inbox-action"
                      data-action={thread.settledAt ? 'unsettle' : 'settle'}
                      iconOnly
                      size="xs"
                      variant="ghost"
                      onClick={() => onSettleThread(thread.id, !thread.settledAt)}
                      aria-label={`${thread.settledAt ? 'Unsettle' : 'Settle'} ${title}`}
                      title={thread.settledAt ? 'Unsettle thread' : 'Settle thread'}
                    >
                      {thread.settledAt ? (
                        <UndoIcon width={12} height={12} strokeWidth={1.7} />
                      ) : (
                        <CheckIcon width={13} height={13} strokeWidth={1.8} />
                      )}
                    </Button>
                    {thread.settledAt ? null : snoozedUntil ? (
                      <Button
                        className="tm-inbox-action"
                        data-action="unsnooze"
                        iconOnly
                        size="xs"
                        variant="ghost"
                        onClick={() => onSnoozeThread?.(thread.id, null)}
                        aria-label={`Unsnooze ${title}`}
                        title="Unsnooze thread"
                      >
                        <PlayIcon width={11} height={11} />
                      </Button>
                    ) : (
                      <Button
                        className="tm-inbox-action"
                        data-action="suspend"
                        iconOnly
                        size="xs"
                        variant="ghost"
                        disabled={working}
                        onClick={() => onSuspendThread?.(thread.id, true)}
                        aria-label={`Suspend ${title}`}
                        title={
                          working
                            ? 'Wait for Copilot to finish before suspending'
                            : 'Suspend thread'
                        }
                      >
                        <SuspendIcon width={13} height={13} strokeWidth={1.7} />
                      </Button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </LeaveWith>
      </li>
    )
  }

  return (
    <div className="tm-inbox flex min-h-0 flex-1 flex-col">
      <Presence show={repositories.length > 0} motion="collapse">
        <div className="shrink-0">
          <div className="flex items-center gap-0.5 pt-0.5 pb-2">
            <Select
              aria-label="Project for new thread"
              className="mr-1 min-w-0 flex-1"
              value={selectedRepository?.id ?? repositories[0]?.id ?? ''}
              onChange={onSelectRepository}
              onToggleFavorite={onToggleRepositoryFavorite}
              opensAtTop
              options={projectOptions(repositories).map((repository) => ({
                value: repository.id,
                label: repository.name,
                description: repository.path,
                icon: <ProjectIcon repository={repository} />,
                favorite: repository.favorite === true,
                group: hasFavorites ? (repository.favorite ? 'Favorites' : 'Projects') : undefined
              }))}
            />
            <Button
              iconOnly
              size="sm"
              variant="ghost"
              title="Project tasks"
              aria-label="Project tasks"
              onClick={() => {
                if (selectedRepository) onOpenRepositoryTasks(selectedRepository.id)
              }}
            >
              <TasksIcon width={14} height={14} />
            </Button>
            <Button
              iconOnly
              size="sm"
              variant="ghost"
              title="Edit project"
              aria-label="Edit project"
              onClick={() => {
                if (selectedRepository) onEditRepository(selectedRepository.id)
              }}
            >
              <GearIcon width={14} height={14} />
            </Button>
            <Button
              iconOnly
              size="sm"
              variant="ghost"
              title="New thread (Ctrl+N)"
              aria-label="New thread"
              onClick={() => {
                if (selectedRepository) onNewThread(selectedRepository.id)
              }}
            >
              <PencilIcon width={14} height={14} />
            </Button>
          </div>
        </div>
      </Presence>
      <div className="tm-inbox-scroll min-h-0 flex-1">
        <ul ref={activeList} className="relative" aria-label="Active threads">
          {activeEntries.map(row)}
        </ul>
        <Presence show={active.length === 0} motion="fade">
          <p className="px-2 py-5 text-[12px] leading-5 text-fg-subtle">
            {repositories.length === 0
              ? 'Add a repository to start a thread.'
              : settled.length > 0 || snoozed.length > 0
                ? 'All caught up. Start a new thread or revisit a settled one.'
                : 'Create a thread to start your inbox.'}
          </p>
        </Presence>
      </div>
      <Presence show={snoozed.length > 0} motion="collapse">
        <div className="tm-inbox-shelf" data-shelf="snoozed">
          <button
            type="button"
            aria-expanded={snoozedExpanded}
            aria-controls="snoozed-threads"
            onClick={() => setSnoozedExpanded(!snoozedExpanded)}
            className="tm-inbox-shelf-toggle"
          >
            <ChevronRightIcon
              className="tm-inbox-shelf-chevron"
              data-expanded={snoozedExpanded}
              width={12}
              height={12}
              strokeWidth={1.8}
            />
            Snoozed threads{' '}
            <span key={snoozed.length} className="tm-inbox-shelf-count tm-fade-in">
              {snoozed.length}
            </span>
          </button>
          <div
            className="tm-inbox-settled-body"
            data-expanded={snoozedExpanded}
            inert={!snoozedExpanded}
            aria-hidden={!snoozedExpanded}
          >
            <ul
              ref={snoozedList}
              id="snoozed-threads"
              aria-label="Snoozed threads"
              className="relative pb-1"
            >
              {snoozedEntries.map(row)}
            </ul>
          </div>
        </div>
      </Presence>
      <div className="tm-inbox-shelf">
        <button
          type="button"
          aria-expanded={settledExpanded}
          aria-controls="settled-threads"
          onClick={() => setSettledExpanded(!settledExpanded)}
          className="tm-inbox-shelf-toggle"
        >
          <ChevronRightIcon
            className="tm-inbox-shelf-chevron"
            data-expanded={settledExpanded}
            width={12}
            height={12}
            strokeWidth={1.8}
          />
          Settled threads{' '}
          <span key={settled.length} className="tm-inbox-shelf-count tm-fade-in">
            {settled.length}
          </span>
        </button>
        <div
          className="tm-inbox-settled-body"
          data-expanded={settledExpanded}
          inert={!settledExpanded}
          aria-hidden={!settledExpanded}
        >
          <ul
            ref={settledList}
            id="settled-threads"
            aria-label="Settled threads"
            className="relative pb-1"
          >
            {settledEntries.map(row)}
          </ul>
        </div>
      </div>
      <Menu
        anchor={contextMenuShown}
        items={contextMenuShown ? threadMenuItems(contextMenuShown.thread) : []}
        label={
          contextMenuShown
            ? `Thread actions for ${composeThreadTitle(contextMenuShown.thread, sessions.get(contextMenuShown.thread.id)?.runtimeTitle)}`
            : 'Thread actions'
        }
        onClose={(restoreFocus) => {
          if (restoreFocus && contextMenu) {
            document
              .querySelector<HTMLElement>(
                `[data-thread-id="${CSS.escape(contextMenu.threadId)}"] .tm-inbox-row-main`
              )
              ?.focus()
          }
          setContextMenu(null)
        }}
        open={contextMenu !== null && contextThread !== undefined}
      />
    </div>
  )
}

/**
 * A thread's status in its meta line. Each status is keyed, so a change (working → done)
 * swaps in the new badge with an entrance instead of an instant replacement.
 */
function ThreadStatus({
  awakened = false,
  commitPhase,
  setupPhase = null,
  status
}: {
  /** Whether the thread returned from a snooze and hasn't been attended to yet. */
  awakened?: boolean
  commitPhase: ThreadSnapshot['commitPhase']
  setupPhase?: ThreadSnapshot['setupPhase']
  status: CopilotThreadStatus
}): React.JSX.Element {
  if (setupPhase) {
    const label = setupPhase === 'worktree' ? 'Setting up worktree' : 'Setting up checkout'
    return (
      <span
        key={label}
        className="tm-status-badge tm-fade-in"
        data-status="setting-up"
        title={label}
      >
        {setupPhase === 'worktree' ? (
          <WorktreeIcon className="tm-blink" width={11} height={11} strokeWidth={1.7} />
        ) : (
          <BranchIcon className="tm-blink" width={11} height={11} strokeWidth={1.7} />
        )}
        {label}
      </span>
    )
  }
  if (commitPhase) {
    const label = commitPhase === 'pushing' ? 'Pushing' : 'Committing'
    return (
      <span
        key={label}
        className="tm-status-badge tm-fade-in"
        data-status="committing"
        title={COMMIT_PHASE_LABELS[commitPhase]}
      >
        <GitCommitIcon className="tm-blink" width={11} height={11} strokeWidth={1.7} />
        {label}
      </span>
    )
  }
  if (awakened && !isBusyStatus(status)) {
    return (
      <span key="awakened" className="tm-status-badge tm-fade-in" data-status="awakened">
        <SnoozeIcon width={11} height={11} strokeWidth={1.8} />
        Awakened
      </span>
    )
  }
  if (status === 'done' || status === 'input') {
    return (
      <span key={status} className="tm-status-badge tm-fade-in" data-status={status}>
        {status === 'done' ? (
          <CheckIcon width={11} height={11} strokeWidth={2} />
        ) : (
          <QuestionIcon width={11} height={11} strokeWidth={1.8} />
        )}
        {status === 'done' ? 'Done' : 'Needs input'}
      </span>
    )
  }
  return (
    <span key={status} className="tm-thread-status tm-fade-in" data-status={status}>
      {status === 'working' || status === 'connecting' ? (
        <span className="tm-live-dot" aria-hidden="true" />
      ) : status === 'watching' ? (
        <EyeIcon width={12} height={12} strokeWidth={1.6} aria-hidden="true" />
      ) : status === 'error' ? (
        <AlertIcon width={11} height={11} strokeWidth={1.8} aria-hidden="true" />
      ) : (
        <span className="tm-thread-status-ring" aria-hidden="true" />
      )}
      {STATUS_LABELS[status]}
    </span>
  )
}

/** Statuses that outrank the awakened badge: the thread is busy or needs an answer. */
function isBusyStatus(status: CopilotThreadStatus): boolean {
  return status === 'working' || status === 'connecting' || status === 'input'
}

const STATUS_LABELS: Record<CopilotThreadStatus, string> = {
  idle: 'Idle',
  working: 'Working',
  watching: 'Watching',
  connecting: 'Connecting',
  input: 'Needs input',
  done: 'Done',
  error: 'Error',
  disconnected: 'Disconnected'
}

/** Favorite projects first, otherwise in snapshot order. */
function projectOptions(repositories: RepositorySnapshot[]): RepositorySnapshot[] {
  return [
    ...repositories.filter((repository) => repository.favorite),
    ...repositories.filter((repository) => !repository.favorite)
  ]
}

/** A thread's checkout mode, as the card's indicator and tooltip name it. */
function checkoutLabel(thread: ThreadSnapshot): string {
  return thread.mode === 'worktree' ? 'Worktree checkout' : 'Local branch checkout'
}

/**
 * The card's at-rest indicators, in the hover actions' place: the family of the model last
 * prompted and the checkout mode. Hover, focus or an open menu swaps them for the actions.
 */
function ThreadIndicators({ thread }: { thread: ThreadSnapshot }): React.JSX.Element | null {
  const showMode = thread.projectKind !== 'general'
  if (!thread.lastModel && !showMode) return null
  const family = thread.lastModel ? modelFamily(thread.lastModel) : null
  return (
    <div className="tm-inbox-indicators">
      {thread.lastModel && family ? (
        <span
          className="tm-inbox-indicator"
          data-indicator="model"
          data-family={family}
          role="img"
          aria-label={`Last model: ${thread.lastModel.name}`}
        >
          <ModelFamilyIcon family={family} width={13} height={13} />
        </span>
      ) : null}
      {showMode ? (
        <span
          className="tm-inbox-indicator"
          data-indicator="mode"
          data-mode={thread.mode}
          role="img"
          aria-label={checkoutLabel(thread)}
        >
          {thread.mode === 'worktree' ? (
            <WorktreeIcon width={13} height={13} />
          ) : (
            <BranchIcon width={13} height={13} />
          )}
        </span>
      ) : null}
    </div>
  )
}

/** A thread's details beside its card: what the card abbreviates, in full. */
function ThreadTooltip({
  thread,
  title,
  repository,
  status,
  awakened,
  commitPhase,
  setupPhase = null,
  lastActivity
}: {
  awakened: boolean
  thread: ThreadSnapshot
  title: string
  repository: RepositorySnapshot
  status: CopilotThreadStatus
  commitPhase: ThreadSnapshot['commitPhase']
  setupPhase?: ThreadSnapshot['setupPhase']
  lastActivity: string
}): React.JSX.Element {
  const showAwakened = awakened && !isBusyStatus(status)
  const tone = showAwakened
    ? 'warning'
    : status === 'working' || status === 'connecting' || status === 'watching'
      ? 'accent'
      : status === 'done'
        ? 'positive'
        : status === 'input'
          ? 'attention'
          : status === 'error'
            ? 'danger'
            : undefined
  return (
    <>
      <strong className="tm-tooltip-title">{title}</strong>
      <ul className="tm-tooltip-rows">
        <li className="tm-tooltip-row">
          <span className="tm-tooltip-icon">
            <ProjectIcon repository={repository} />
          </span>
          <span>{repository.name}</span>
        </li>
        {thread.projectKind === 'general' ? null : (
          <li className="tm-tooltip-row">
            {thread.mode === 'worktree' ? <WorktreeIcon /> : <BranchIcon />}
            <span>
              {thread.displayBranchName} · {checkoutLabel(thread)}
            </span>
          </li>
        )}
        {thread.lastModel ? (
          <li className="tm-tooltip-row">
            <ModelFamilyIcon family={modelFamily(thread.lastModel)} />
            <span>Last model: {thread.lastModel.name}</span>
          </li>
        ) : null}
        <li className="tm-tooltip-row">
          <FolderIcon />
          <span>{thread.cwd}</span>
        </li>
        <li className="tm-tooltip-row" data-tone={setupPhase || commitPhase ? 'accent' : tone}>
          {setupPhase ? (
            setupPhase === 'worktree' ? (
              <WorktreeIcon />
            ) : (
              <BranchIcon />
            )
          ) : commitPhase ? (
            <GitCommitIcon />
          ) : (
            <ThreadIcon />
          )}
          <span>
            {setupPhase
              ? setupPhase === 'worktree'
                ? 'Setting up worktree'
                : 'Setting up checkout'
              : commitPhase
                ? COMMIT_PHASE_LABELS[commitPhase]
                : showAwakened
                  ? 'Awakened'
                  : STATUS_LABELS[status]}{' '}
            · {lastActivity}
          </span>
        </li>
        {thread.isRunCommandRunning ? (
          <li className="tm-tooltip-row" data-tone="positive">
            <PlayIcon />
            <span>App running</span>
          </li>
        ) : null}
        {thread.autoSettle ? (
          <li className="tm-tooltip-row" data-tone={thread.settledAt ? 'positive' : 'accent'}>
            <AutoSettleIcon />
            <span>
              {thread.settledAt
                ? 'Auto settle enabled'
                : 'Auto settles when linked work items complete'}
            </span>
          </li>
        ) : null}
        {findLinkedTasks(thread, repository).map((task) => (
          <li key={`task-${task.number}`} className="tm-tooltip-row">
            <TasksIcon />
            <span>{describeTask(task)}</span>
          </li>
        ))}
        {thread.workItems?.map((item) => (
          <li key={workItemKey(item)} className="tm-tooltip-row">
            <WorkItemKindIcon item={item} />
            <span>{describeWorkItem(item)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function WorkItemKindIcon({
  item,
  ...props
}: { item: ThreadWorkItem } & React.SVGProps<SVGSVGElement>): React.JSX.Element {
  if (item.provider === 'azure-devops') return <WorkItemIcon {...props} />
  return isPullRequest(item) ? <GitPullRequestIcon {...props} /> : <GitHubIssueIcon {...props} />
}

function isPullRequest(item: ThreadWorkItem): boolean {
  return item.provider === 'github' && item.url.includes('/pull/')
}

function describeWorkItem(item: ThreadWorkItem): string {
  const reference = formatWorkItemReference(item)
  return item.title ? `${reference} · ${item.title}` : reference
}

type LinkedTask = { number: number; title: string; completed: boolean }

/** The project's tasks the agent linked the thread to; ones that no longer exist are skipped. */
function findLinkedTasks(thread: ThreadSnapshot, repository: RepositorySnapshot): LinkedTask[] {
  return (thread.taskNumbers ?? []).flatMap((number): LinkedTask[] => {
    const open = repository.tasks.find((task) => task.number === number)
    if (open) return [{ number, title: open.title, completed: false }]
    const completed = repository.completedTasks?.find((task) => task.number === number)
    return completed ? [{ number, title: completed.title, completed: true }] : []
  })
}

function describeTask(task: LinkedTask): string {
  return `Task #${task.number} · ${task.title}${task.completed ? ' (completed)' : ''}`
}

/** The tasks and work items the agent linked the thread to, as links under the card's text. */
function ThreadWorkItems({
  items,
  tasks,
  onOpenTask
}: {
  items: ThreadWorkItem[]
  tasks: LinkedTask[]
  onOpenTask: (number: number) => void
}): React.JSX.Element {
  return (
    <ul className="tm-inbox-work-items" aria-label="Linked work items">
      {tasks.map((task) => (
        <li key={`task-${task.number}`}>
          <button
            type="button"
            className="tm-inbox-work-item"
            data-provider="taskmaster"
            data-completed={task.completed ? '' : undefined}
            onClick={() => onOpenTask(task.number)}
            title={describeTask(task)}
            aria-label={`Open ${describeTask(task)}`}
          >
            <TasksIcon width={11} height={11} aria-hidden="true" />
            <span>#{task.number}</span>
          </button>
        </li>
      ))}
      {items.map((item) => {
        const kind =
          item.provider === 'azure-devops'
            ? 'work item'
            : isPullRequest(item)
              ? 'pull request'
              : 'issue'
        return (
          <li key={workItemKey(item)}>
            <a
              className="tm-inbox-work-item"
              data-provider={item.provider}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              title={describeWorkItem(item)}
              aria-label={`Open ${kind} ${describeWorkItem(item)}`}
            >
              <WorkItemKindIcon item={item} width={11} height={11} aria-hidden="true" />
              <span>#{item.number}</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}
