import { execFileSync } from 'child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi, type Mock } from 'vitest'
import type { PersistedRepository, ThreadCommitPhase } from '../../../shared/app-types'
import { tryGitAsync } from '../../backends/git-client'
import {
  cleanCommitMessage,
  createThreadCommitService,
  type CommitMessageRequest
} from './thread-commit-service'

const directories: string[] = []
let templateRepository: string

beforeAll(() => {
  templateRepository = mkdtempSync(join(tmpdir(), 'taskmaster-commit-template-'))
  git(templateRepository, 'init', '-q', '-b', 'main')
  git(templateRepository, 'config', 'user.email', 'test@example.com')
  git(templateRepository, 'config', 'user.name', 'Test')
  git(templateRepository, 'config', 'commit.gpgsign', 'false')
  // Keep the user's global hooks out of the test repository.
  git(templateRepository, 'config', 'core.hooksPath', '.git/hooks')
  writeFileSync(join(templateRepository, 'readme.md'), 'hello\n')
  git(templateRepository, 'add', '-A')
  git(templateRepository, 'commit', '-q', '-m', 'Initial commit')
})

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
})

afterAll(() => {
  if (templateRepository)
    rmSync(templateRepository, { recursive: true, force: true, maxRetries: 3 })
})

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()
}

function bareGit(gitDir: string, ...args: string[]): string {
  return execFileSync('git', ['--git-dir', gitDir, ...args], {
    encoding: 'utf8',
    stdio: 'pipe'
  }).trim()
}

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'taskmaster-commit-'))
  directories.push(directory)
  return directory
}

function createRepository(): string {
  const cwd = tempDirectory()
  cpSync(templateRepository, cwd, { recursive: true })
  return cwd
}

function setup(
  cwd: string,
  options: {
    repository?: Partial<PersistedRepository>
    working?: string[]
    generate?: (request: CommitMessageRequest) => Promise<string>
    protectedBranch?: string
  } = {}
): {
  service: ReturnType<typeof createThreadCommitService>
  phases: ThreadCommitPhase[]
  generateCommitMessage: Mock<(request: CommitMessageRequest) => Promise<string>>
  onFinished: Mock<(threadId: string, cwd: string) => void>
} {
  const phases: ThreadCommitPhase[] = []
  const generateCommitMessage = vi.fn<(request: CommitMessageRequest) => Promise<string>>(
    options.generate ?? (async () => 'Update readme')
  )
  const onFinished = vi.fn<(threadId: string, cwd: string) => void>()
  const repository = {
    id: 'repo',
    name: 'Repo',
    path: cwd,
    backend: { kind: 'native' },
    addedAt: '2026-01-01',
    tasks: [],
    ...options.repository
  } as PersistedRepository
  const service = createThreadCommitService({
    resolveThreadContext: (threadId) =>
      threadId === 'missing'
        ? { ok: false, error: 'Thread not found.' }
        : { ok: true, cwd, repository, thread: { id: threadId } as never },
    getThreadIdsSharingCwd: (threadId) => [threadId, 'sibling'],
    isThreadWorking: (threadId) => options.working?.includes(threadId) ?? false,
    generateCommitMessage,
    runGit: tryGitAsync,
    onProgress: (_threadId, phase) => phases.push(phase),
    onFinished,
    getProtectedBranch: () => options.protectedBranch ?? null
  })
  return { service, phases, generateCommitMessage, onFinished }
}

describe('thread commit service', { timeout: 30_000 }, () => {
  it('stages everything and commits with the generated message', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'hello world\n')
    writeFileSync(join(cwd, 'notes.txt'), 'new file\n')
    const { service, phases, generateCommitMessage, onFinished } = setup(cwd, {
      generate: async () => '```\nUpdate readme and add notes\n\nExplain why.\n```'
    })

    const result = await service.commitThreadChanges('thread')

    expect(result).toEqual({
      ok: true,
      committed: true,
      pushed: false,
      message: 'Update readme and add notes\n\nExplain why.'
    })
    expect(phases).toEqual(['generating', 'committing'])
    expect(onFinished).toHaveBeenCalledWith('thread', cwd)
    const request = generateCommitMessage.mock.calls[0][0]
    expect(request).toMatchObject({ cwd, model: 'gpt-6-luna', reasoningEffort: 'medium' })
    expect(request.prompt).toContain('Branch: main')
    expect(request.prompt).toContain('- Initial commit')
    expect(request.prompt).toContain('notes.txt')
    expect(request.prompt).toContain('+hello world')
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    expect(git(cwd, 'log', '-1', '--format=%B')).toBe('Update readme and add notes\n\nExplain why.')
  })

  it('reports the in-progress phase per thread until the commit finishes', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    let release!: (message: string) => void
    let markStarted!: () => void
    const started = new Promise<void>((resolve) => (markStarted = resolve))
    const { service } = setup(cwd, {
      generate: () =>
        new Promise<string>((resolve) => {
          release = resolve
          markStarted()
        })
    })

    const pending = service.commitThreadChanges('thread')
    await Promise.race([started, pending])
    expect(release).toBeTypeOf('function')
    expect(service.getCommitPhases().get('thread')).toBe('generating')
    release('Update readme')
    expect((await pending).ok).toBe(true)
    expect(service.getCommitPhases().size).toBe(0)
  })

  it('uses the project commit model', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service, generateCommitMessage } = setup(cwd, {
      repository: { commitMessageModel: { model: 'fast-model', reasoningEffort: null } }
    })

    expect((await service.commitThreadChanges('thread')).ok).toBe(true)
    expect(generateCommitMessage.mock.calls[0][0]).toMatchObject({
      model: 'fast-model',
      reasoningEffort: null
    })
  })

  it('reports the pre-commit hook phase and its failures', async () => {
    const cwd = createRepository()
    const hook = join(cwd, '.git', 'hooks', 'pre-commit')
    writeFileSync(hook, '#!/bin/sh\necho "lint failed" >&2\nexit 1\n', { mode: 0o755 })
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service, phases } = setup(cwd)

    const result = await service.commitThreadChanges('thread')

    expect(phases).toEqual(['generating', 'hook'])
    expect(result.ok).toBe(false)
    expect(result.committed).toBeUndefined()
    expect(result.error).toMatch(/^Commit failed: .*lint failed/s)
    expect(git(cwd, 'diff', '--cached', '--name-only')).toBe('readme.md')
    expect(git(cwd, 'log', '-1', '--format=%s')).toBe('Initial commit')
  })

  it('strips ANSI escape sequences and separates multi-line hook output', async () => {
    const cwd = createRepository()
    const hook = join(cwd, '.git', 'hooks', 'pre-commit')
    writeFileSync(
      hook,
      '#!/bin/sh\nprintf "\\033[31mFAIL\\033[39m src/a.test.ts\\r\\n\\033[2mTimed out\\033[22m\\r\\n" >&2\nexit 1\n',
      { mode: 0o755 }
    )
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service } = setup(cwd)

    const result = await service.commitThreadChanges('thread')

    expect(result.ok).toBe(false)
    expect(result.error).toBe('Commit failed:\nFAIL src/a.test.ts\nTimed out')
  })

  it('refuses while a session in the checkout works or nothing changed', async () => {
    const cwd = createRepository()
    const idle = setup(cwd)
    expect(await idle.service.commitThreadChanges('thread')).toEqual({
      ok: false,
      error: 'There are no changes to commit.'
    })
    expect(await idle.service.commitThreadChanges('missing')).toEqual({
      ok: false,
      error: 'Thread not found.'
    })

    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const busy = setup(cwd, { working: ['sibling'] })
    expect(await busy.service.commitThreadChanges('thread')).toEqual({
      ok: false,
      error: 'Wait for Copilot to finish before committing.'
    })
    expect(busy.generateCommitMessage).not.toHaveBeenCalled()
    expect(git(cwd, 'diff', '--cached', '--name-only')).toBe('')
  })

  it('refuses to commit or push on a protected branch', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service, generateCommitMessage } = setup(cwd, { protectedBranch: 'main' })
    const error = '"main" is protected. Move the thread to a branch or worktree first.'

    expect(await service.commitThreadChanges('thread')).toEqual({ ok: false, error })
    expect(await service.pushThreadChanges('thread')).toEqual({ ok: false, error })
    expect(generateCommitMessage).not.toHaveBeenCalled()

    git(cwd, 'switch', '-q', '-c', 'feature')
    expect((await service.commitThreadChanges('thread')).ok).toBe(true)
  })

  it('rejects overlapping commits in the same checkout', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    let release!: (message: string) => void
    let markStarted!: () => void
    const started = new Promise<void>((resolve) => (markStarted = resolve))
    const { service } = setup(cwd, {
      generate: () =>
        new Promise<string>((resolve) => {
          release = resolve
          markStarted()
        })
    })

    const first = service.commitThreadChanges('thread')
    expect(await service.commitThreadChanges('sibling')).toEqual({
      ok: false,
      error: 'A commit is already in progress.'
    })
    await Promise.race([started, first])
    expect(release).toBeTypeOf('function')
    release('Change readme')
    expect((await first).ok).toBe(true)
  })

  it('keeps changes staged when the message cannot be written', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service } = setup(cwd, {
      generate: async () => {
        throw new Error('model unavailable')
      }
    })

    expect(await service.commitThreadChanges('thread')).toEqual({
      ok: false,
      error: 'Could not write a commit message: model unavailable'
    })
    expect(git(cwd, 'diff', '--cached', '--name-only')).toBe('readme.md')
  })

  it('pushes after committing when enabled, setting the upstream when missing', async () => {
    const remote = tempDirectory()
    execFileSync('git', ['init', '-q', '--bare', remote], { stdio: 'pipe' })
    const cwd = createRepository()
    git(cwd, 'remote', 'add', 'origin', remote)
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service, phases } = setup(cwd, { repository: { autoPushAfterCommit: true } })

    const result = await service.commitThreadChanges('thread')

    expect(result).toMatchObject({ ok: true, committed: true, pushed: true })
    expect(phases).toEqual(['generating', 'committing', 'pushing'])
    expect(bareGit(remote, 'log', '-1', '--format=%s', 'main')).toBe('Update readme')
    expect(git(cwd, 'rev-parse', '--abbrev-ref', '@{u}')).toBe('origin/main')

    writeFileSync(join(cwd, 'readme.md'), 'changed again\n')
    expect(await service.commitThreadChanges('thread')).toMatchObject({ ok: true, pushed: true })
    expect(bareGit(remote, 'rev-parse', 'main')).toBe(git(cwd, 'rev-parse', 'HEAD'))
  })

  it('reports a push failure after a successful commit', async () => {
    const cwd = createRepository()
    writeFileSync(join(cwd, 'readme.md'), 'changed\n')
    const { service } = setup(cwd, { repository: { autoPushAfterCommit: true } })

    expect(await service.commitThreadChanges('thread')).toEqual({
      ok: false,
      committed: true,
      pushed: false,
      message: 'Update readme',
      error: 'Committed, but push failed: This repository has no remote.'
    })
    expect(git(cwd, 'log', '-1', '--format=%s')).toBe('Update readme')
  })

  it('pushes existing commits without committing', async () => {
    const remote = tempDirectory()
    execFileSync('git', ['init', '-q', '--bare', remote], { stdio: 'pipe' })
    const cwd = createRepository()
    git(cwd, 'remote', 'add', 'origin', remote)
    writeFileSync(join(cwd, 'notes.txt'), 'uncommitted\n')
    const { service, phases, generateCommitMessage, onFinished } = setup(cwd)

    expect(await service.pushThreadChanges('thread')).toEqual({ ok: true, pushed: true })
    expect(phases).toEqual(['pushing'])
    expect(generateCommitMessage).not.toHaveBeenCalled()
    expect(onFinished).toHaveBeenCalledWith('thread', cwd)
    expect(bareGit(remote, 'rev-parse', 'main')).toBe(git(cwd, 'rev-parse', 'HEAD'))
    expect(git(cwd, 'status', '--porcelain')).toBe('?? notes.txt')
    expect(service.getCommitPhases().size).toBe(0)
  })

  it('reports push failures', async () => {
    const cwd = createRepository()
    const { service } = setup(cwd)

    expect(await service.pushThreadChanges('thread')).toEqual({
      ok: false,
      pushed: false,
      error: 'Push failed: This repository has no remote.'
    })
    expect(await service.pushThreadChanges('missing')).toEqual({
      ok: false,
      error: 'Thread not found.'
    })
  })
})

describe('cleanCommitMessage', () => {
  it('strips fences, trailing spaces, and extra blank lines', () => {
    expect(cleanCommitMessage('```text\nSubject  \n\n\n\nBody\n```')).toBe('Subject\n\nBody')
    expect(cleanCommitMessage('  Plain subject \n')).toBe('Plain subject')
  })
})
