/**
 * The GitHub CLI calls of a pull request landing (app 2.16.0): the Integrator
 * opens a task's pull request with them after it pushed the task branch to the
 * user's fork. gh runs by its absolute path, found in the absolute PATH entries
 * only (resolveGitBin, the same rule as git: never a gh.exe the cwd plants),
 * without a shell, with prompts and the update notice off. Nothing an agent
 * wrote reaches argv: the pull request goes as a JSON file (`--input`), the
 * repo names come from the trusted definition and the branch name is main's.
 */
import { execFile as nodeExecFile } from 'child_process'
import { posix, win32 } from 'path'
import { GITHUB_REPO_RE } from '@shared/teams'
import { resolveGitBin } from '../git/gitExec'

/** A gh call's own timeout: one API request (gh retries nothing on its own). */
export const GH_TIMEOUT_MS = 60_000
/** How long the logged-in user stays cached (a logout or an account switch shows up after this). */
export const GH_USER_TTL_MS = 10 * 60_000
/** What a failed call keeps of what gh said (the end of stderr and stdout). */
const GH_TAIL_MAX = 2000

export interface GhPr { url: string; number: number; draft: boolean }
export type GhCreate = { ok: true; pr: GhPr } | { ok: false; exists: boolean; tail: string }

/** What the Integrator asks of GitHub (TeamService: createGhCli; tests a fake). */
export interface GhApi {
  /** The login gh is logged in as on github.com; null when gh is missing or logged out. */
  user(): Promise<string | null>
  /** POST repos/<repo>/pulls with the JSON file `input` (title, body, head, base, draft, maintainer_can_modify). */
  createPr(repo: string, input: string, cwd: string): Promise<GhCreate>
  /** The open pull request of `head` (`owner:branch`) on `repo`, or null. */
  findPr(repo: string, head: string, cwd: string): Promise<GhPr | null>
  /** The git credential helper that pushes with gh's login (`!"<gh>" auth git-credential`), or null when gh is missing. */
  credentialHelper(): string | null
}

type ExecFn = (
  file: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv; timeout: number; maxBuffer: number; windowsHide: boolean; encoding: 'utf8' },
  cb: (err: (Error & { code?: unknown; killed?: boolean }) | null, stdout: string, stderr: string) => void,
) => unknown

export interface GhCliDeps {
  execFile?: ExecFn
  env?: () => NodeJS.ProcessEnv
  platform?: NodeJS.Platform
  now?: () => number
  /** Fixed gh binary (tests). Default: resolveGitBin over the env's PATH, name `gh`. */
  ghBin?: string
}

/** The env of a gh call: the app's, with prompts, the update notice and colors off. */
export function ghEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...base, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', CLICOLOR: '0', GIT_TERMINAL_PROMPT: '0' }
}

function tailOf(stdout: string, stderr: string): string {
  const text = [stderr.trim(), stdout.trim()].filter(Boolean).join('\n')
  return text.length > GH_TAIL_MAX ? text.slice(-GH_TAIL_MAX) : text
}

/** A pull request of the GitHub API's JSON (html_url, number, draft); null when it is not one. */
export function prOfJson(v: unknown): GhPr | null {
  if (!v || typeof v !== 'object') return null
  const o = v as { html_url?: unknown; number?: unknown; draft?: unknown }
  if (typeof o.html_url !== 'string' || !/^https:\/\/github\.com\//.test(o.html_url)) return null
  if (typeof o.number !== 'number' || !Number.isSafeInteger(o.number) || o.number < 1) return null
  return { url: o.html_url, number: o.number, draft: o.draft === true }
}

/** `owner:branch` of a head the landing built: a GitHub login and a branch of [A-Za-z0-9._/-]. */
const HEAD_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}):[A-Za-z0-9._/-]{1,200}$/

export function createGhCli(deps: GhCliDeps = {}): GhApi {
  const exec: ExecFn = deps.execFile ?? (nodeExecFile as unknown as ExecFn)
  const envOf = deps.env ?? (() => ghEnv())
  const platform = deps.platform ?? process.platform
  const now = deps.now ?? Date.now
  let bin: string | null | undefined = deps.ghBin
  const binOf = (): string | null => {
    if (bin === undefined) bin = resolveGitBin(envOf(), platform, undefined, 'gh')
    return bin
  }
  let userCache: { login: string | null; at: number } | null = null

  const run = (args: string[], cwd: string): Promise<{ ok: boolean; stdout: string; stderr: string }> =>
    new Promise((resolve) => {
      const file = binOf()
      if (!file) {
        resolve({ ok: false, stdout: '', stderr: 'gh not found in PATH' })
        return
      }
      try {
        exec(file, args, { cwd, env: envOf(), timeout: GH_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024, windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
          resolve({ ok: !err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
        })
      } catch (e) {
        resolve({ ok: false, stdout: '', stderr: (e as Error).message })
      }
    })

  return {
    async user() {
      if (userCache && now() - userCache.at < GH_USER_TTL_MS) return userCache.login
      const res = await run(['api', 'user', '--jq', '.login'], process.cwd())
      const login = res.ok ? res.stdout.trim() : ''
      const value = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(login) ? login : null
      // A failure is not cached: the next landing asks again (gh may be logged in by then).
      if (value) userCache = { login: value, at: now() }
      return value
    },
    async createPr(repo, input, cwd) {
      if (!GITHUB_REPO_RE.test(repo)) return { ok: false, exists: false, tail: 'bad repo' }
      const res = await run(['api', `repos/${repo}/pulls`, '--method', 'POST', '--input', input], cwd)
      if (res.ok) {
        try {
          const pr = prOfJson(JSON.parse(res.stdout))
          if (pr) return { ok: true, pr }
        } catch {
          /* falls to the failure below */
        }
        return { ok: false, exists: false, tail: tailOf(res.stdout, res.stderr) }
      }
      const tail = tailOf(res.stdout, res.stderr)
      return { ok: false, exists: /pull request already exists/i.test(tail), tail }
    },
    async findPr(repo, head, cwd) {
      if (!GITHUB_REPO_RE.test(repo) || !HEAD_RE.test(head)) return null
      const res = await run(['api', `repos/${repo}/pulls?state=open&head=${encodeURIComponent(head)}`], cwd)
      if (!res.ok) return null
      try {
        const list = JSON.parse(res.stdout) as unknown
        return Array.isArray(list) ? (list.map(prOfJson).find((p) => p !== null) ?? null) : null
      } catch {
        return null
      }
    },
    credentialHelper() {
      const file = binOf()
      if (!file) return null
      // Git runs a `!` helper through its shell: forward slashes and double quotes survive both cmd paths and sh.
      const p = (platform === 'win32' ? file.split(win32.sep).join(posix.sep) : file).replace(/"/g, '')
      return `!"${p}" auth git-credential`
    },
  }
}
