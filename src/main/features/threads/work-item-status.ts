import { execFile } from 'child_process'
import type { ThreadWorkItem } from '../../../shared/app-types'

const COMMAND_TIMEOUT_MS = 15_000
const FETCH_TIMEOUT_MS = 15_000
const ADO_RESOURCE_ID = '499b84ac-1321-427f-aa17-267ca6975798'
const ADO_TOKEN_BUFFER_MS = 60_000
const ADO_TOKEN_FALLBACK_TTL_MS = 5 * 60_000
const ADO_STATES_CACHE_TTL_MS = 60 * 60_000
const COMPLETED_ADO_CATEGORIES = new Set(['resolved', 'completed', 'removed'])
const COMPLETED_ADO_STATES = new Set(['resolved', 'closed', 'done', 'completed', 'removed'])
const SAFE_ADO_ORG_PATTERN = /^[A-Za-z0-9._-]+$/u
const SAFE_ADO_TENANT_PATTERN = /^[A-Za-z0-9.-]+$/u
const IGNORED_ADO_TENANTS = new Set(['common', 'organizations', 'consumers'])
const WWW_AUTH_TENANT_PATTERN =
  /authorization_uri=https:\/\/login\.(?:microsoftonline|windows)\.(?:com|net|us|cn)\/([A-Za-z0-9.-]+)/iu

export type CommandOutput = {
  ok: boolean
  stdout: string
  errorCode?: string
}

export type WorkItemStatusDependencies = {
  runCommand?: (
    file: string,
    args: string[],
    options?: { shell?: boolean; timeoutMs?: number }
  ) => Promise<CommandOutput>
  fetch?: typeof fetch
  env?: NodeJS.ProcessEnv
  now?: () => number
  platform?: NodeJS.Platform
}

function defaultRunCommand(
  file: string,
  args: string[],
  options: { shell?: boolean; timeoutMs?: number } = {}
): Promise<CommandOutput> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        encoding: 'utf8',
        windowsHide: true,
        shell: options.shell === true,
        timeout: options.timeoutMs ?? COMMAND_TIMEOUT_MS,
        maxBuffer: 2 * 1024 * 1024
      },
      (error, stdout) => {
        if (error) {
          const code = (error as NodeJS.ErrnoException).code
          resolve({ ok: false, stdout: typeof stdout === 'string' ? stdout : '', errorCode: code })
          return
        }
        resolve({ ok: true, stdout: typeof stdout === 'string' ? stdout : '' })
      }
    )
  })
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function parseGitHubCompleted(body: unknown): boolean | null {
  if (!body || typeof body !== 'object') return null
  const state = (body as { state?: unknown }).state
  if (typeof state !== 'string' || !state.trim()) return null
  return state.trim().toLowerCase() === 'closed'
}

function parseAdoWorkItemFields(
  body: unknown
): { state: string; workItemType: string | null } | null {
  if (!body || typeof body !== 'object') return null
  const fields = (body as { fields?: unknown }).fields
  if (!fields || typeof fields !== 'object') return null
  const record = fields as Record<string, unknown>
  const state = typeof record['System.State'] === 'string' ? record['System.State'].trim() : ''
  if (!state) return null
  const workItemType =
    typeof record['System.WorkItemType'] === 'string' && record['System.WorkItemType'].trim()
      ? record['System.WorkItemType'].trim()
      : null
  return { state, workItemType }
}

function isCompletedAdoStateName(state: string): boolean {
  return COMPLETED_ADO_STATES.has(state.trim().toLowerCase())
}

function normalizeAdoTenantId(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed || !SAFE_ADO_TENANT_PATTERN.test(trimmed)) return null
  if (IGNORED_ADO_TENANTS.has(trimmed.toLowerCase())) return null
  return trimmed
}

function extractAdoTenantId(headers: Headers): string | null {
  const resourceTenant = normalizeAdoTenantId(headers.get('x-vss-resourcetenant'))
  if (resourceTenant) return resourceTenant
  const wwwAuth = headers.get('www-authenticate')
  if (!wwwAuth) return null
  const match = WWW_AUTH_TENANT_PATTERN.exec(wwwAuth)
  return normalizeAdoTenantId(match?.[1])
}

function adoRequestHeaders(authHeader?: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'X-TFS-FedAuthRedirect': 'Suppress',
    ...(authHeader ? { Authorization: authHeader } : {})
  }
}

function parseAdoTokenExpiry(body: Record<string, unknown>, nowMs: number): number {
  const epochSeconds = Number(body.expires_on)
  if (Number.isFinite(epochSeconds) && epochSeconds > 0) return epochSeconds * 1000
  if (typeof body.expiresOn === 'string') {
    const parsed = Date.parse(body.expiresOn)
    if (Number.isFinite(parsed)) return parsed
  }
  return nowMs + ADO_TOKEN_FALLBACK_TTL_MS
}

export function createWorkItemStatusChecker(dependencies: WorkItemStatusDependencies = {}): {
  /** Returns true when completed, false when still open, or null when status couldn't be fetched. */
  isCompleted: (item: ThreadWorkItem) => Promise<boolean | null>
} {
  const runCommand = dependencies.runCommand ?? defaultRunCommand
  const fetchImpl = dependencies.fetch ?? fetch
  const env = dependencies.env ?? process.env
  const now = dependencies.now ?? Date.now
  const platform = dependencies.platform ?? process.platform

  const adoTokenCache = new Map<
    string,
    { token: string; expiresAtMs: number; tenantId: string | null }
  >()
  const adoOrgTenantCache = new Map<string, string>()
  const adoStateCategoriesCache = new Map<
    string,
    { expiresAtMs: number; categories: Map<string, string> }
  >()

  type AdoAuthResult =
    | { ok: true; header: string; fromCliToken: boolean; tenantId: string | null }
    | { ok: false; cliNotFound: boolean }

  async function checkGitHub(item: ThreadWorkItem): Promise<boolean | null> {
    const endpoint = `repos/${item.container}/issues/${item.number}`
    const cli = await runCommand('gh', ['api', endpoint])
    if (cli.ok) {
      return parseGitHubCompleted(parseJson(cli.stdout))
    }
    if (cli.errorCode !== 'ENOENT') {
      return null
    }
    try {
      const token = env.GH_TOKEN || env.GITHUB_TOKEN
      const response = await fetchImpl(`https://api.github.com/${endpoint}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (!response.ok) return null
      return parseGitHubCompleted(await response.json())
    } catch {
      return null
    }
  }

  async function getAdoAuthHeader(
    options: { tenantId?: string; forceRefresh?: boolean } = {}
  ): Promise<AdoAuthResult> {
    const pat = env.AZURE_DEVOPS_EXT_PAT || env.ADO_PAT
    if (pat) {
      return {
        ok: true,
        header: `Basic ${Buffer.from(`:${pat}`).toString('base64')}`,
        fromCliToken: false,
        tenantId: null
      }
    }
    const requestedTenant = normalizeAdoTenantId(options.tenantId)
    const cacheKey = requestedTenant?.toLowerCase() ?? ''
    if (!options.forceRefresh) {
      const cached = adoTokenCache.get(cacheKey)
      if (cached && now() < cached.expiresAtMs - ADO_TOKEN_BUFFER_MS) {
        return {
          ok: true,
          header: `Bearer ${cached.token}`,
          fromCliToken: true,
          tenantId: cached.tenantId
        }
      }
    } else {
      adoTokenCache.delete(cacheKey)
    }
    const args = ['account', 'get-access-token', '--resource', ADO_RESOURCE_ID]
    if (requestedTenant) args.push('--tenant', requestedTenant)
    args.push('--output', 'json')
    const cli = await runCommand('az', args, { shell: platform === 'win32' })
    if (!cli.ok) return { ok: false, cliNotFound: cli.errorCode === 'ENOENT' }
    const parsed = parseJson(cli.stdout)
    if (!parsed || typeof parsed !== 'object') return { ok: false, cliNotFound: false }
    const record = parsed as Record<string, unknown>
    const token = typeof record.accessToken === 'string' ? record.accessToken.trim() : ''
    if (!token) return { ok: false, cliNotFound: false }
    const resolvedTenant =
      requestedTenant ??
      (typeof record.tenant === 'string' ? normalizeAdoTenantId(record.tenant) : null)
    const entry = {
      token,
      expiresAtMs: parseAdoTokenExpiry(record, now()),
      tenantId: resolvedTenant
    }
    adoTokenCache.set(cacheKey, entry)
    if (resolvedTenant) adoTokenCache.set(resolvedTenant.toLowerCase(), entry)
    return {
      ok: true,
      header: `Bearer ${token}`,
      fromCliToken: true,
      tenantId: resolvedTenant
    }
  }

  async function getAdoStateCategories(
    organization: string,
    project: string,
    workItemType: string,
    authHeader: string
  ): Promise<Map<string, string> | null> {
    const cacheKey = `${organization.toLowerCase()}/${project.toLowerCase()}/${workItemType.toLowerCase()}`
    const cached = adoStateCategoriesCache.get(cacheKey)
    if (cached && now() < cached.expiresAtMs) return cached.categories
    try {
      const url =
        `https://dev.azure.com/${encodeURIComponent(organization)}/` +
        `${encodeURIComponent(project)}/_apis/wit/workitemtypes/` +
        `${encodeURIComponent(workItemType)}/states?api-version=7.1`
      const response = await fetchImpl(url, {
        headers: adoRequestHeaders(authHeader),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (!response.ok || response.status === 203) return null
      const body = (await response.json()) as { value?: unknown }
      if (!Array.isArray(body?.value)) return null
      const categories = new Map<string, string>()
      for (const entry of body.value) {
        if (!entry || typeof entry !== 'object') continue
        const { name, category } = entry as { name?: unknown; category?: unknown }
        if (typeof name === 'string' && typeof category === 'string') {
          categories.set(name.trim().toLowerCase(), category.trim().toLowerCase())
        }
      }
      if (categories.size === 0) return null
      adoStateCategoriesCache.set(cacheKey, {
        expiresAtMs: now() + ADO_STATES_CACHE_TTL_MS,
        categories
      })
      return categories
    } catch {
      return null
    }
  }

  async function checkAzureDevOps(item: ThreadWorkItem): Promise<boolean | null> {
    const slash = item.container.indexOf('/')
    if (slash <= 0 || slash === item.container.length - 1) return null
    const organization = item.container.slice(0, slash)
    const project = item.container.slice(slash + 1)
    const orgKey = organization.toLowerCase()
    const workItemUrl =
      `https://dev.azure.com/${encodeURIComponent(organization)}/` +
      `${encodeURIComponent(project)}/_apis/wit/workitems/${item.number}` +
      '?fields=System.State,System.WorkItemType&api-version=7.1'

    const knownTenantId = adoOrgTenantCache.get(orgKey)
    let auth = await getAdoAuthHeader({ tenantId: knownTenantId })

    // If default az token lookup failed without a known tenant, probe ADO for the org's tenant.
    if (!auth.ok && !auth.cliNotFound && !knownTenantId) {
      try {
        const probe = await fetchImpl(workItemUrl, {
          headers: adoRequestHeaders(),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
        })
        const discoveredTenant = extractAdoTenantId(probe.headers)
        if (discoveredTenant) {
          adoOrgTenantCache.set(orgKey, discoveredTenant)
          auth = await getAdoAuthHeader({ tenantId: discoveredTenant })
        }
      } catch {
        // Fall through to az boards CLI fallback.
      }
    }

    if (auth.ok) {
      try {
        let response = await fetchImpl(workItemUrl, {
          headers: adoRequestHeaders(auth.header),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
        })
        if ((response.status === 401 || response.status === 203) && auth.fromCliToken) {
          const resourceTenant = extractAdoTenantId(response.headers)
          if (resourceTenant) adoOrgTenantCache.set(orgKey, resourceTenant)
          const retryTenant = resourceTenant ?? knownTenantId
          const sameTenant =
            (retryTenant?.toLowerCase() ?? '') === (auth.tenantId?.toLowerCase() ?? '')
          const retryAuth = await getAdoAuthHeader({
            tenantId: retryTenant,
            forceRefresh: sameTenant
          })
          if (retryAuth.ok) {
            auth = retryAuth
            response = await fetchImpl(workItemUrl, {
              headers: adoRequestHeaders(auth.header),
              signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
            })
          }
        }
        if (response.ok && response.status !== 203) {
          const parsed = parseAdoWorkItemFields(await response.json())
          if (!parsed) return null
          if (parsed.workItemType) {
            const categories = await getAdoStateCategories(
              organization,
              project,
              parsed.workItemType,
              auth.header
            )
            const category = categories?.get(parsed.state.toLowerCase())
            if (category) return COMPLETED_ADO_CATEGORIES.has(category)
          }
          return isCompletedAdoStateName(parsed.state)
        }
        if (response.status !== 401 && response.status !== 203) {
          return null
        }
      } catch {
        return null
      }
    }

    // Fallback for users signed into the az devops extension without an Entra ID token.
    if (auth.ok && !auth.fromCliToken) return null
    if (!auth.ok && auth.cliNotFound) return null
    if (!SAFE_ADO_ORG_PATTERN.test(organization)) return null
    const cli = await runCommand(
      'az',
      [
        'boards',
        'work-item',
        'show',
        '--id',
        String(item.number),
        '--org',
        `https://dev.azure.com/${organization}`,
        '--output',
        'json'
      ],
      { shell: platform === 'win32' }
    )
    if (!cli.ok) return null
    const parsed = parseAdoWorkItemFields(parseJson(cli.stdout))
    return parsed ? isCompletedAdoStateName(parsed.state) : null
  }

  return {
    isCompleted: (item: ThreadWorkItem): Promise<boolean | null> => {
      if (item.provider === 'github') return checkGitHub(item)
      if (item.provider === 'azure-devops') return checkAzureDevOps(item)
      return Promise.resolve(null)
    }
  }
}
