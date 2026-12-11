import type { TaskmasterToolName, TaskmasterToolOverrides } from './copilot-tools'
import type { ThemeId } from './themes'
import type { ThreadWorkItem } from './work-items'

export type { ThreadWorkItem } from './work-items'

export type ThreadMode = 'active-branch' | 'new-branch' | 'worktree'
/** Checkout setup currently running for a thread. */
export type ThreadSetupPhase = 'worktree' | 'branch'
/** Where a thread on the primary branch moves: a branch in the same checkout, or a worktree. */
export type ThreadCheckoutMoveKind = 'branch' | 'worktree'

export interface MoveThreadCheckoutInput {
  threadId: string
  kind: ThreadCheckoutMoveKind
  /** A new or existing branch; absent names a new branch from the conversation. */
  branchName?: string
}
/** How a new thread's checkout is made: on the trunk branch, on a branch, or in a worktree. */
export type ThreadSetupMode = 'trunk' | 'branch' | 'worktree'

/** Checkout options picked in a new thread's composer, made when its first prompt is sent. */
export interface ThreadSetup {
  mode: ThreadSetupMode
  /** An existing branch or worktree branch, or a new name. Null generates one from the prompt. */
  branchName: string | null
}
export type TerminalKind = 'shell'
export type ProjectTaskTag = string
export type CopilotReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type CopilotAgentMode = 'interactive' | 'plan' | 'autopilot'

export interface RepositoryBranchOption {
  value: string
  kind: 'local' | 'remote'
  label: string
}

export interface RepositoryWorktreeOption {
  branchName: string
  path: string
}

export type RepositoryBackend = { kind: 'native' }

export interface PersistedProjectTask {
  id: string
  /** Per-project number shown to the user and agent as `#N`. Backfilled for legacy tasks. */
  number: number
  title: string
  description: string
  tags: ProjectTaskTag[]
  /** Canonical URL of the linked GitHub issue, if any. */
  githubIssueUrl?: string
  /** Files attached to the task. Absent means none. */
  attachments?: ProjectTaskAttachment[]
  createdAt: string
}

/** A file attached to a task, copied into Taskmaster's app data folder. */
export interface ProjectTaskAttachment {
  id: string
  displayName: string
  /** Absolute path of Taskmaster's copy of the file. */
  path: string
  mimeType?: string
}

/**
 * An attachment in a task form: one the task already has (by id), or a new file or pasted data
 * that is copied into Taskmaster's app data folder when the task is saved.
 */
export type ProjectTaskAttachmentInput =
  | { kind: 'existing'; id: string }
  | { kind: 'file'; path: string; displayName: string }
  | { kind: 'blob'; data: string; mimeType: string; displayName: string }

export interface PickedTaskAttachment {
  path: string
  displayName: string
  /** Small image data URL for the form's chip. */
  previewUrl?: string
}

export interface PickTaskAttachmentsResult {
  ok: boolean
  cancelled?: boolean
  error?: string
  files?: PickedTaskAttachment[]
}

export interface TaskAttachmentPreviewRequest {
  path: string
  /** A small thumbnail for chips, or the whole image for a preview dialog. */
  size: 'thumbnail' | 'full'
}

export interface OpenTaskAttachmentResult {
  ok: boolean
  error?: string
}

export interface PersistedCompletedProjectTask extends PersistedProjectTask {
  completedAt: string
}

export interface TerminalCreateRequest {
  cols: number
  rows: number
  kind?: TerminalKind
  cwd?: string
  executionCwd?: string
  backend?: RepositoryBackend
  threadId?: string
  threadMode?: ThreadMode
  branchName?: string
}

export interface TerminalLaunchSuccess {
  ok: true
  terminalId: string
  cwd: string
  launchedCommand: string
}

export interface TerminalLaunchFailure {
  ok: false
  error: string
}

export type TerminalLaunchResult = TerminalLaunchSuccess | TerminalLaunchFailure

export interface TerminalDataEvent {
  terminalId: string
  data: string
}

export interface TerminalExitEvent {
  terminalId: string
  exitCode: number
}

export interface TerminalApi {
  create: (request: TerminalCreateRequest) => Promise<TerminalLaunchResult>
  kill: (terminalId: string) => Promise<boolean>
  readClipboardText: () => Promise<string>
  input: (terminalId: string, data: string) => void
  resize: (terminalId: string, cols: number, rows: number) => void
  onData: (callback: (payload: TerminalDataEvent) => void) => () => void
  onExit: (callback: (payload: TerminalExitEvent) => void) => () => void
}

export interface PersistedSettings {
  yoloEnabled: boolean
  terminalFontFamilyInput: string
  taskTagsInput: string
  lastCopilotModelSelection?: CopilotModelSelection
  /** Model ids starred in the model picker, in the order they were starred. */
  favoriteCopilotModels?: string[]
  /** Model ids tucked under a Legacy row in their family in the model picker. */
  legacyCopilotModels?: string[]
  /** Absent means the default theme. */
  theme?: ThemeId
  /** Shows the agent mode picker in the composer. Absent means hidden: sessions stay interactive. */
  showAgentModePicker?: boolean
  /** Taskmaster tools turned off for every project unless a project overrides them. Absent means all on. */
  disabledTaskmasterTools?: TaskmasterToolName[]
  /** Checkout new threads start with unless a project overrides it. Absent means DEFAULT_THREAD_SETUP_MODE. */
  threadSetupMode?: ThreadSetupMode
  /** Installs a pending Copilot SDK update at startup. Absent means on; only false is stored. */
  autoUpdateCopilot?: false
  /**
   * Context-size threshold (in tokens) above which stale-cache threads auto-compact before the
   * next prompt. Absent means the default threshold; `null` disables auto-compaction.
   */
  autoCompactThresholdTokens?: number | null
}

export type CopilotModelSelection = {
  model: string
  reasoningEffort: CopilotReasoningEffort | null
}

/** 'general' is the built-in project for non-repository work, rooted in the user's home directory. */
export type ProjectKind = 'repository' | 'general'

export interface PersistedRepository {
  /** Absent for regular git repositories. */
  kind?: ProjectKind
  icon?: string
  iconColor?: string
  id: string
  name: string
  path: string
  backend: RepositoryBackend
  faviconPath: string | null
  runCommand: string | null
  solutionFilePath: string | null
  newWorktreeSetupCommand: string | null
  postWorktreeRemoveCommand: string | null
  /** Opt-in address served by the run command; may contain the run command's branch tokens. */
  previewUrl?: string
  /** Project-specific task tags, offered in addition to the global settings tags. */
  taskTagsInput?: string
  /** Model that writes AI commit messages. Absent means DEFAULT_COMMIT_MESSAGE_MODEL. */
  commitMessageModel?: CopilotModelSelection
  /** Push to the remote after an AI commit. Absent means off. */
  autoPushAfterCommit?: boolean
  /** Commit and push are off on the primary branch; threads move to a branch first. */
  primaryBranchProtected?: boolean
  /** Listed first in project pickers. Absent means not a favorite. */
  favorite?: boolean
  /** Taskmaster tools this project turns on or off. Absent tools follow the app setting. */
  taskmasterToolOverrides?: TaskmasterToolOverrides
  /** Checkout new threads start with in this project. Absent follows the app setting. */
  threadSetupMode?: ThreadSetupMode
  addedAt: string
  tasks: PersistedProjectTask[]
  /** Completed tasks, most recently completed first. Absent until a task is completed. */
  completedTasks?: PersistedCompletedProjectTask[]
}

export type ThreadModel = { id: string; name: string }

export interface PersistedThread {
  settledAt?: string | null
  /** Set while the user has suspended the thread to the bottom of the inbox. */
  suspendedAt?: string | null
  /** Set while the thread is snoozed; it returns to the inbox, awakened, at this time. */
  snoozedUntil?: string | null
  /** When the thread returned from a snooze; cleared once the user attends to it. */
  awakenedAt?: string | null
  id: string
  repositoryId: string
  /** Set by the user; replaces any generated title. */
  customTitle: string | null
  /** Written by the project's commit message model from the conversation. */
  generatedTitle?: string | null
  latestCopilotTitle: string | null
  lastUserMessage: string | null
  /** The model the latest prompt was sent to. Absent until the first prompt. */
  lastModel?: ThreadModel
  /** Linked by the agent through the taskmaster_link_work_items tool. Absent when none. */
  workItems?: ThreadWorkItem[]
  /** Numbers of the project's tasks the agent linked through taskmaster_link_work_items. */
  taskNumbers?: number[]
  /** When true, the thread settles automatically once all linked work items and tasks complete. */
  autoSettle?: boolean
  /** Timeline item ids of Copilot messages the user pinned, oldest pin first. Absent when none. */
  pinnedMessageIds?: string[]
  /** Generated headings of pinned messages by message id. Absent until one is written. */
  pinnedMessageTitles?: Record<string, string>
  /** The side conversation forked from this thread's session. Absent until one is opened. */
  aside?: PersistedThreadAside
  /**
   * Set until the first prompt is sent; the thread then gets this checkout. Until then it works in
   * the project's checkout. Absent once set up.
   */
  pendingSetup?: ThreadSetup
  mode: ThreadMode
  branchName: string
  worktreePath: string | null
  ownsBranch?: boolean
  ownsWorktree?: boolean
  resumeSessionId: string | null
  createdAt: string
  lastActivityAt: string
}

export interface PersistedThreadAside {
  sessionId: string
  /**
   * The last event the aside inherited from the thread's conversation; it only shows what
   * follows. Unset until the forked session first loads.
   */
  baseEventId?: string | null
  createdAt: string
}

export interface PersistedAppState {
  version: 17
  settings: PersistedSettings
  repositories: PersistedRepository[]
  threads: PersistedThread[]
  ui: {
    selectedRepositoryId: string | null
    selectedThreadId: string | null
    sidebarWidth?: number
  }
}

export interface AppSettingsSnapshot extends PersistedSettings {
  parsedTaskTags: ProjectTaskTag[]
  resolvedTerminalFontFamily: string
}

export interface ThreadSnapshot extends PersistedThread {
  projectKind: ProjectKind
  cwd: string
  executionCwd: string
  backend: RepositoryBackend
  displayBranchName: string
  /** Fallback label when no live or persisted Copilot title is available. */
  displayTitle: string
  isRunCommandRunning: boolean
  /** The phase of this thread's in-progress AI commit, or null when not committing. */
  commitPhase: ThreadCommitPhase | null
  /** The checkout setup currently running for this thread, or null when not setting up. */
  setupPhase?: ThreadSetupPhase | null
  /** The project's preview URL with this thread's branch tokens applied, or null when not opted in. */
  previewUrl: string | null
  /** Whether the AI commit action also pushes to the remote. */
  commitAutoPush: boolean
  /** Whether the thread works on the project's primary branch in the project's checkout. */
  onPrimaryBranch: boolean
  /** Whether commit and push are off because the thread is on a protected primary branch. */
  primaryBranchProtected: boolean
  /**
   * The branch the project's checkout switched to while the thread is recorded on the primary
   * branch, when no other thread claims it; the thread can adopt it. Null otherwise.
   */
  checkoutDrift: string | null
}

export interface RepositorySnapshot extends PersistedRepository {
  currentBranch: string
  faviconUrl: string | null
  /** Resolved primary branch from remote default-branch metadata, or null if none found. */
  primaryBranch: string | null
  branchOptions: RepositoryBranchOption[]
  worktreeOptions: RepositoryWorktreeOption[]
  lastActivityAt: string
  threads: ThreadSnapshot[]
}

export type ProjectTaskSnapshot = PersistedProjectTask
export type CompletedProjectTaskSnapshot = PersistedCompletedProjectTask

export interface BranchStatusSnapshot {
  ahead: number
  behind: number
  staged: number
  modified: number
  deleted: number
  untracked: number
  conflicted: number
}

export interface BranchStatusRequest {
  repositoryId?: string | null
  threadId?: string | null
}

export type ThreadDiffMode = 'working-tree' | 'range'
export const THREAD_DIFF_WORKTREE_REF = '__taskmaster_worktree__'

export type ThreadDiffFileStatus =
  | 'added'
  | 'modified'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'conflicted'
  | 'typechange'

export interface ThreadDiffQuery {
  threadId: string
  mode: ThreadDiffMode
  baseRef?: string | null
  headRef?: string | null
}

export interface ThreadDiffFileSummary {
  path: string
  previousPath: string | null
  projectRootPath: string | null
  previousProjectRootPath: string | null
  status: ThreadDiffFileStatus
  additions: number | null
  deletions: number | null
  isBinary: boolean
}

export interface ThreadDiffSummary {
  mode: ThreadDiffMode
  baseRef: string | null
  headRef: string | null
  files: ThreadDiffFileSummary[]
}

export type ThreadDiffSummaryResult =
  | {
      ok: true
      summary: ThreadDiffSummary
    }
  | {
      ok: false
      error: string
    }

export interface ThreadDiffRangeOption {
  value: string
  label: string
  description: string | null
}

export interface ThreadDiffRangeOptions {
  baseOptions: ThreadDiffRangeOption[]
  headOptions: ThreadDiffRangeOption[]
  defaultBaseRef: string
  defaultHeadRef: string
}

export type ThreadDiffRangeOptionsResult =
  | {
      ok: true
      options: ThreadDiffRangeOptions
    }
  | {
      ok: false
      error: string
    }

export interface ThreadDiffPatchRequest extends ThreadDiffQuery {
  path: string
  previousPath?: string | null
  status: ThreadDiffFileStatus
}

export type ThreadDiffPatchResult =
  | {
      ok: true
      patch: string
      isBinary: boolean
    }
  | {
      ok: false
      error: string
    }

export interface ThreadDiffFileContentRequest extends ThreadDiffQuery {
  path: string
  previousPath?: string | null
  status: ThreadDiffFileStatus
}

export type ThreadDiffFileContentResult =
  | {
      ok: true
      content: string
      revisionToken: string
    }
  | {
      ok: false
      error: string
    }

export interface ThreadDiffFileSaveRequest extends ThreadDiffQuery {
  path: string
  previousPath?: string | null
  status: ThreadDiffFileStatus
  content: string
  expectedRevisionToken: string
}

export type ThreadDiffFileSaveResult =
  | {
      ok: true
      revisionToken: string
    }
  | {
      ok: false
      error: string
    }

export interface AppSnapshot {
  repositories: RepositorySnapshot[]
  settings: AppSettingsSnapshot
  selectedRepositoryId: string | null
  selectedThreadId: string | null
  sidebarWidth: number
}

export interface MutationResult {
  ok: boolean
  snapshot?: AppSnapshot
  error?: string
  cancelled?: boolean
}

export type OpenThreadLocationResult =
  | {
      ok: true
    }
  | {
      ok: false
      error: string
    }

export type OpenThreadWorkingDirectoryResult = OpenThreadLocationResult

export type OpenThreadWorkspaceInVscodeResult = OpenThreadLocationResult

export type OpenThreadSolutionInVisualStudioResult = OpenThreadLocationResult

export interface CreateThreadInput {
  repositoryId: string
  /** Absent: the checkout is picked in the thread's composer and made with its first prompt. */
  mode?: ThreadMode
  title?: string
  branchName?: string
  /** When true, base the new branch / worktree on the repo's current HEAD instead of its primary branch. */
  useCurrentBranch?: boolean
}

export interface CopilotModelOption {
  id: string
  name: string
  supportsVision: boolean
  supportedReasoningEfforts: CopilotReasoningEffort[]
  defaultReasoningEffort: CopilotReasoningEffort | null
}

export interface CopilotAttachment {
  id: string
  type: 'file' | 'blob'
  displayName: string
  path?: string
  data?: string
  mimeType?: string
  /** Small image data URL shown in the composer; never sent to Copilot. */
  previewUrl?: string
  /** Set when this attachment is a screenshot of an element picked in the preview. */
  element?: PreviewElementReference
}

export interface PreviewRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PreviewElementReference {
  pageUrl: string
  pageTitle: string
  selector: string
  tagName: string
  role: string | null
  accessibleName: string | null
  text: string
  html: string
  /** Innermost first, e.g. ['SaveButton', 'ProfileForm']. Best effort, dev builds only. */
  components: string[]
  sourceFile: string | null
  rect: PreviewRect
  viewport: { width: number; height: number }
}

export interface PreviewCaptureRequest {
  webContentsId: number
  rect: PreviewRect
  viewport: { width: number; height: number }
}

export interface PreviewCaptureResult {
  ok: boolean
  data?: string
  mimeType?: string
  thumbnailUrl?: string
  error?: string
}

export interface PreviewApi {
  captureElement: (request: PreviewCaptureRequest) => Promise<PreviewCaptureResult>
}

export type CopilotTimelineItem =
  | {
      id: string
      type: 'user' | 'assistant' | 'reasoning'
      content: string
      timestamp: string
      streaming?: boolean
      model?: string
      attachments?: string[]
      /** Long text pasted into a user message, shown as pills instead of inline. */
      pastedTexts?: CopilotPastedText[]
      /** A user message sent into a turn that was already running. */
      steered?: boolean
    }
  | {
      id: string
      type: 'tool'
      title: string
      detail: string
      timestamp: string
      status: 'running' | 'complete' | 'failed' | 'cancelled'
    }
  | {
      id: string
      type: 'notice'
      content: string
      timestamp: string
      tone: 'info' | 'warning' | 'error'
    }
  | {
      id: string
      /** Shown when a prompt finishes: how long it ran and what it cost. */
      type: 'summary'
      timestamp: string
      durationMs: number
      /** Billed usage in nano AI credits, including sub-agents; null when none was reported. */
      nanoAiu: number | null
      /** Sub-agents started during the prompt. */
      subagents: CopilotSubagentUsage[]
    }
  | {
      id: string
      /** A skill whose instructions were loaded into the conversation. */
      type: 'skill'
      timestamp: string
      name: string
      description: string | null
      /** Whether the user asked for the skill (e.g. with /name) or Copilot chose it. */
      invokedBy: 'user' | 'copilot'
    }
  | {
      id: string
      /** A question, permission prompt or plan approval Copilot showed, and how it was answered. */
      type: 'interaction'
      timestamp: string
      title: string
      prompt: string
      answer: string
      outcome: CopilotInteractionOutcome
    }

/** `declined` covers denials, skipped questions and rejected plans. */
export type CopilotInteractionOutcome = 'answered' | 'declined'

export interface CopilotSubagentUsage {
  /** Sub-agent instance id. */
  id: string
  model: string | null
  reasoningEffort: string | null
  /** Null while running or when the runtime did not report it. */
  durationMs: number | null
  /** Billed usage in nano AI credits; null when none was reported. */
  nanoAiu: number | null
}

export interface CopilotRunningSubagent {
  /** Sub-agent instance id. */
  id: string
  /** The agent's display name, e.g. "Explore". */
  name: string
  description: string
  model: string | null
  startedAt: string
}

export type CopilotInteractionReplyMode = 'feedback' | 'steer'

export type CopilotInteraction = (
  | {
      id: string
      kind: 'permission'
      title: string
      description: string
      allowSessionApproval: boolean
    }
  | {
      id: string
      kind: 'user-input'
      title: string
      description: string
      choices: string[]
      allowFreeform: boolean
    }
  | {
      id: string
      kind: 'elicitation'
      title: string
      description: string
      mode: 'form' | 'url'
      url?: string
      /** Choice fields are only suggestions, so the user may answer in their own words. */
      allowFreeform?: boolean
      schema?: {
        properties: Record<
          string,
          {
            type: 'string' | 'number' | 'integer' | 'boolean' | 'array'
            title?: string
            description?: string
            default?: string | number | boolean | string[]
            /** `label` is the agent's readable title for the option, when it gave one. */
            options?: { value: string; label?: string }[]
          }
        >
        required: string[]
      }
    }
) & {
  /**
   * Set when the user may skip the form and reply from the composer instead.
   * `feedback` declines the request with the reply as feedback; `steer` declines it and
   * sends the reply as a steering message.
   */
  replyMode?: CopilotInteractionReplyMode
}

/** Latest inherited message from the parent thread shown as the aside's starting anchor. */
export interface CopilotAsideContext {
  /** How many earlier visible messages in the thread precede `lastMessage` in context. */
  earlierMessageCount: number
  lastMessage: {
    id: string
    role: 'assistant' | 'user'
    content: string
    timestamp: string
    model?: string
  }
}

export interface CopilotSessionSnapshot {
  threadId: string
  sessionId: string | null
  title: string | null
  phase: 'disconnected' | 'connecting' | 'idle' | 'running' | 'error'
  model: string | null
  reasoningEffort: CopilotReasoningEffort | null
  nextModelSelection: CopilotModelSelection | null
  agentMode: CopilotAgentMode
  models: CopilotModelOption[]
  timeline: CopilotTimelineItem[]
  /** Where an aside forked from its thread, when the thread had history; null otherwise. */
  asideContext?: CopilotAsideContext | null
  pendingInteraction: CopilotInteraction | null
  /** Servers needing browser sign-in or manual retry, excluding silent automatic sign-ins. */
  mcpServersNeedingAuth: string[]
  mcpServersSigningIn: string[]
  /** Messages waiting to start their own turn, in the order they will run. */
  queuedMessages: CopilotQueuedMessage[]
  /** Steering messages not yet picked up by the running turn. */
  steeringMessages: string[]
  /** When Copilot started working on the current prompt; null when idle. */
  workingSince?: string | null
  /** Sub-agents running now, oldest first. Background ones may outlive the agent's turn. */
  runningSubagents?: CopilotRunningSubagent[]
  /**
   * Attached shell commands still running in the background. Copilot is notified when they
   * finish, so after its turn it is watching them rather than done.
   */
  backgroundShells?: number
  /** Latest known token count in the session's context window, or null when unknown. */
  contextTokens?: number | null
  /** Latest known context window token limit for the active model, or null when unknown. */
  contextTokenLimit?: number | null
  /** Latest known prompt-cache expiration timestamp (ISO) for the active model, or null. */
  cacheExpiresAt?: string | null
  /** True while conversation history compaction is in progress. */
  compacting?: boolean
  error: string | null
}

export interface CopilotQueuedMessage {
  id: string
  text: string
}

/** How a message sent while Copilot is working is delivered. */
export type CopilotSendDelivery = 'steer' | 'queue'

export interface CopilotSdkStatus {
  bundledVersion: string
  installedVersion: string
  latestVersion: string | null
  source: 'bundled' | 'managed'
  updateAvailable: boolean
  updateState: 'idle' | 'checking' | 'installing' | 'error'
  updateError: string | null
  authenticated: boolean | null
  authLabel: string | null
  runtimeVersion: string | null
  blockingThreads: CopilotSdkUpdateBlocker[]
}

export interface CopilotSdkUpdateBlocker {
  threadId: string
  title: string
}

export interface CopilotStartResult {
  ok: boolean
  snapshot?: CopilotSessionSnapshot
  error?: string
  /** The user cancelled the action, e.g. at a confirmation prompt. */
  cancelled?: boolean
}

/** A Copilot message in a thread's conversation, by timeline item id. */
export interface CopilotMessageActionInput {
  threadId: string
  messageId: string
}

export interface CopilotForkThreadInput {
  threadId: string
  /** Forks the conversation up to the end of this message's turn; otherwise all of it. */
  messageId?: string
}

export interface CopilotSkill {
  name: string
  commandName: string
  description: string
  source: string
  argumentHint?: string
}

export interface CopilotSkillsResult {
  skills: CopilotSkill[]
  error?: string
}

export interface CopilotSendInput {
  threadId: string
  prompt: string
  attachments: CopilotAttachment[]
  agentMode: CopilotAgentMode
  /** Used only while a turn is running; idle sessions always start a new turn. */
  delivery?: CopilotSendDelivery
  /** Replies to this pending interaction instead of answering its form. */
  replyToInteractionId?: string
  /** Long pasted text included in `prompt`, in the order it appears. */
  pastedTexts?: CopilotPastedText[]
  /** Opts out of stale-cache auto-compaction for this message only. */
  skipAutoCompact?: boolean
}

/** Long text pasted into a message; the message content includes it in full. */
export interface CopilotPastedText {
  name: string
  text: string
}

export interface CopilotCancelQueuedInput {
  threadId: string
  queuedId: string
}

export interface CopilotSetModelInput {
  threadId: string
  model: string
  reasoningEffort: CopilotReasoningEffort | null
}

export interface CopilotMcpAuthInput {
  threadId: string
  serverName: string
}

export interface CopilotInteractionResponse {
  threadId: string
  interactionId: string
  action: 'approve-once' | 'approve-session' | 'reject' | 'accept' | 'decline' | 'cancel'
  value?: string
  values?: Record<string, string | number | boolean | string[]>
  wasFreeform?: boolean
  /** The user's own words when declining or rejecting the request. */
  feedback?: string
}

export interface CopilotPickAttachmentsResult {
  ok: boolean
  attachments?: CopilotAttachment[]
  cancelled?: boolean
  error?: string
}

export interface CopilotSessionEvent {
  snapshot: CopilotSessionSnapshot
}

export interface CopilotSessionItemsEvent {
  threadId: string
  sessionId: string | null
  items: CopilotTimelineItem[]
}

export interface ModelPerformanceSample {
  id: string
  model: string
  timestamp: string
  outputTokens: number
  durationMs: number
  timeToFirstTokenMs: number | null
  /** Billed usage for the call; absent on samples recorded before usage was tracked. */
  nanoAiu?: number | null
}

export interface UsdDkkRate {
  dkkPerUsd: number
  /** `live` once the startup lookup succeeded; otherwise the built-in fallback rate. */
  source: 'live' | 'fallback'
  /** When the live rate was published by the provider (ISO), if known. */
  updatedAt: string | null
}

export interface ModelPerformanceSampleEvent {
  sample: ModelPerformanceSample
}

export interface CopilotSdkStatusEvent {
  status: CopilotSdkStatus
}

export interface CopilotSetModelFavoriteInput {
  model: string
  favorite: boolean
}

export interface CopilotFavoriteModelsEvent {
  models: string[]
}

export interface CopilotListModelsResult {
  models: CopilotModelOption[]
  error?: string
}

export interface CopilotApi {
  getSdkStatus: () => Promise<CopilotSdkStatus>
  updateSdk: () => Promise<CopilotSdkStatus>
  start: (threadId: string) => Promise<CopilotStartResult>
  getSession: (threadId: string) => Promise<CopilotSessionSnapshot | null>
  getPerformanceSamples: () => Promise<ModelPerformanceSample[]>
  getUsdDkkRate: () => Promise<UsdDkkRate>
  onPerformanceSample: (callback: (payload: ModelPerformanceSampleEvent) => void) => () => void
  listSkills: (threadId: string) => Promise<CopilotSkillsResult>
  send: (input: CopilotSendInput) => Promise<CopilotStartResult>
  cancelQueued: (input: CopilotCancelQueuedInput) => Promise<CopilotStartResult>
  resetToMessage: (input: CopilotMessageActionInput) => Promise<CopilotStartResult>
  forkThread: (input: CopilotForkThreadInput) => Promise<MutationResult>
  resetAside: (threadId: string) => Promise<CopilotStartResult>
  abort: (threadId: string) => Promise<boolean>
  setModel: (input: CopilotSetModelInput) => Promise<CopilotStartResult>
  getFavoriteModels: () => Promise<string[]>
  setModelFavorite: (input: CopilotSetModelFavoriteInput) => Promise<string[]>
  onFavoriteModels: (callback: (payload: CopilotFavoriteModelsEvent) => void) => () => void
  respond: (input: CopilotInteractionResponse) => Promise<boolean>
  authenticateMcpServer: (input: CopilotMcpAuthInput) => Promise<CopilotStartResult>
  pickAttachments: () => Promise<CopilotPickAttachmentsResult>
  listModels: () => Promise<CopilotListModelsResult>
  getPathForFile: (file: unknown) => string
  onSession: (callback: (payload: CopilotSessionEvent) => void) => () => void
  onSessionItems: (callback: (payload: CopilotSessionItemsEvent) => void) => () => void
  onSdkStatus: (callback: (payload: CopilotSdkStatusEvent) => void) => () => void
}

export interface UpdateSettingsInput {
  yoloEnabled: boolean
  terminalFontFamilyInput: string
  taskTagsInput: string
  /** Left unchanged when omitted. */
  legacyCopilotModels?: string[]
  /** Left unchanged when omitted. */
  theme?: ThemeId
  /** Left unchanged when omitted. */
  showAgentModePicker?: boolean
  /** Left unchanged when omitted. */
  disabledTaskmasterTools?: TaskmasterToolName[]
  /** Left unchanged when omitted. */
  threadSetupMode?: ThreadSetupMode
  /** Left unchanged when omitted. */
  autoUpdateCopilot?: boolean
  /** Left unchanged when omitted. Pass `null` to disable auto-compaction. */
  autoCompactThresholdTokens?: number | null
}

export interface UpdateRepositoryInput {
  /** Only honored for the general project. */
  name?: string
  icon?: string
  iconColor?: string
  repositoryId: string
  faviconPath: string | null
  runCommand: string | null
  solutionFilePath: string | null
  newWorktreeSetupCommand: string | null
  postWorktreeRemoveCommand: string | null
  previewUrl?: string | null
  taskTagsInput?: string
  /** Null restores the default commit message model. */
  commitMessageModel?: CopilotModelSelection | null
  autoPushAfterCommit?: boolean
  primaryBranchProtected?: boolean
  /** Left unchanged when omitted; an empty object makes every tool follow the app setting. */
  taskmasterToolOverrides?: TaskmasterToolOverrides
  /** Left unchanged when omitted; null follows the app setting. */
  threadSetupMode?: ThreadSetupMode | null
}

export interface SetRepositoryFavoriteInput {
  repositoryId: string
  favorite: boolean
}

/** A git worktree of a project, as shown in the project settings' worktree overview. */
export interface RepositoryWorktreeStatus {
  path: string
  /** Null when the worktree has a detached HEAD. */
  branchName: string | null
  /** The repository's own checkout, which can never be cleaned up. */
  isMain: boolean
  hasLocalBranch: boolean
  /** The branch has a remote-tracking counterpart or a configured upstream. */
  hasRemoteBranch: boolean
  /** Null when the status could not be read. */
  hasLocalChanges: boolean | null
  locked: boolean
  /** The worktree directory no longer exists; git reports it as prunable. */
  missing: boolean
  /** Titles of the threads working in this worktree. */
  threadTitles: string[]
}

export type ListRepositoryWorktreesResult =
  { ok: true; worktrees: RepositoryWorktreeStatus[] } | { ok: false; error: string }

export interface CleanupRepositoryWorktreeInput {
  repositoryId: string
  path: string
}

export type ThreadCommitPhase = 'generating' | 'hook' | 'committing' | 'pushing'

export interface ThreadCommitProgressEvent {
  threadId: string
  phase: ThreadCommitPhase
}

export interface ThreadCommitResult {
  ok: boolean
  error?: string
  /** True once the commit exists, even if a later push failed. */
  committed?: boolean
  pushed?: boolean
  message?: string
}

export interface CreateRepositoryTaskInput {
  repositoryId: string
  title: string
  description: string
  tags: ProjectTaskTag[]
  /** GitHub issue URL or `owner/repo#123`; empty or omitted for none. */
  githubIssue?: string
  /** New files or pasted data to attach. */
  attachments?: ProjectTaskAttachmentInput[]
}

export interface CompleteRepositoryTaskInput {
  repositoryId: string
  taskId: string
}

export interface ReopenRepositoryTaskInput {
  repositoryId: string
  taskId: string
}

export interface ReorderRepositoryTasksInput {
  repositoryId: string
  taskIds: string[]
}

export interface UpdateRepositoryTaskInput {
  repositoryId: string
  taskId: string
  title: string
  description: string
  tags: ProjectTaskTag[]
  /** GitHub issue URL or `owner/repo#123`; "" clears the link, omitted keeps it. */
  githubIssue?: string
  /** The complete new list of attachments; omitted keeps the current ones. */
  attachments?: ProjectTaskAttachmentInput[]
}

export interface ThreadRunStateEvent {
  threadId: string
}

export interface UpdateThreadInput {
  threadId: string
  customTitle?: string | null
  settled?: boolean
  suspended?: boolean
  /** Enables or disables settling the thread once all linked work items and tasks complete. */
  autoSettle?: boolean
  /** Snoozes the thread until this ISO time; null wakes it without marking it awakened. */
  snoozedUntil?: string | null
  /** Clears the awakened state of a thread that returned from a snooze. */
  dismissAwakened?: boolean
  /** Pins or unpins one Copilot message, identified by its timeline item id. */
  pinnedMessage?: { messageId: string; pinned: boolean }
  /** Changes the checkout options of a thread whose first prompt hasn't been sent. */
  setup?: ThreadSetup
}

export interface UpdateUiInput {
  sidebarWidth?: number
}

export interface UpdateThreadCopilotTitleInput {
  threadId: string
  title: string
}

export interface UpdateThreadResumeSessionInput {
  threadId: string
  sessionId: string
  source: 'resume' | 'new'
}

export interface UpdateThreadLastUserMessageInput {
  threadId: string
  message: string | null
  /** The model the message was sent to; left unchanged when omitted. */
  model?: ThreadModel | null
}

export type PickRepositoryFaviconResult =
  | {
      ok: true
      path: string
    }
  | {
      ok: false
      cancelled: true
    }
  | {
      ok: false
      error: string
    }

export type PickRepositorySolutionFileResult = PickRepositoryFaviconResult

export const SIDEBAR_WIDTH_DEFAULT = 268
export const SIDEBAR_WIDTH_MIN = 220
export const SIDEBAR_WIDTH_MAX = 560
