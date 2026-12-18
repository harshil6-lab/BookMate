import type { Category } from './catalog'
import { demoReaderEmail } from './demoIdentity'

export type ReaderProfile = {
  name: string
  photo: string
  city: string
  institution: string
  interests: string
  categories: Exclude<Category, 'All books'>[]
}
export type Reader = { email: string; profile: ReaderProfile | null }
export type ChallengeKind = 'verify' | 'reset'
export type DemoChallenge = { email: string; code?: string; expiresAt: number }
type SignInResult = { status: 'signed-in'; reader: Reader } | { status: 'needs-verification' }

// Historical test fixture. The browser signs in through auth/cognito.
export interface AuthService {
  signUp(email: string, password: string): Promise<void>
  signIn(email: string, password: string): Promise<SignInResult>
  signOut(): Promise<void>
  getChallenge(kind: ChallengeKind): DemoChallenge | null
  resendVerification(): Promise<void>
  verifyEmail(code: string): Promise<Reader>
  requestReset(email: string): Promise<void>
  resetPassword(code: string, password: string): Promise<void>
  saveProfile(email: string, profile: ReaderProfile): Promise<Reader>
}

type MockAccount = Reader & { digest: string; verified: boolean; lastSeen?: string }
export const demoCredentials = { email: demoReaderEmail, password: 'BookLoop123!' }
export const emailValid = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
export const passwordValid = (password: string) => password.length >= 8 && /[a-z]/i.test(password) && /\d/.test(password)
const wait = () => new Promise<void>(resolve => window.setTimeout(resolve, 430))
const normalise = (email: string) => email.trim().toLowerCase()
const records = new Map<string, MockAccount>()
const challenges: Partial<Record<ChallengeKind, DemoChallenge>> = {}
const suspended = new Set<string>()
let registrationOpen = true
export type AdminAccountRecord = { email: string; name: string; verified: boolean; suspended: boolean; lastSeen?: string }
// This adapter deliberately projects no password digests, OTPs, or recovery data.
export const mockAccountAdministration = {
  list(): AdminAccountRecord[] {
    return [...(records.has(demoCredentials.email) ? [] : [{ email: demoCredentials.email, name: 'Aanya Sharma', verified: true, suspended: suspended.has(demoCredentials.email) }]),
      ...Array.from(records.values(), record => ({ email: record.email, name: record.profile?.name ?? 'Reader without a profile', verified: record.verified, suspended: suspended.has(record.email), lastSeen: record.lastSeen }))]
  },
  suspend(email: string, value: boolean) {
    if (email !== demoCredentials.email && !records.has(email)) return false
    if (value) suspended.add(email)
    else suspended.delete(email)
    return true
  },
  registration(open: boolean) { registrationOpen = open },
}

async function digest(email: string, password: string) {
  const input = new TextEncoder().encode(`${email}\0${password}`)
  const bytes = await crypto.subtle.digest('SHA-256', input)
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function lookup(email: string) {
  if (email === demoCredentials.email && !records.has(email)) {
    records.set(email, {
      email, digest: await digest(email, demoCredentials.password), verified: true,
      profile: { name: 'Aanya Sharma', photo: '', city: 'Bengaluru', institution: 'IISc Bengaluru', interests: 'Indian literature and speculative fiction', categories: ['Fiction', 'Literature'] },
    })
  }
  return records.get(email)
}

function createChallenge(kind: ChallengeKind, email: string, delivered = true) {
  const code = delivered ? String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000) : undefined
  challenges[kind] = { email, code, expiresAt: Date.now() + 10 * 60_000 }
}

function check(kind: ChallengeKind, code: string) {
  const challenge = challenges[kind]
  if (!challenge || challenge.expiresAt <= Date.now()) throw new Error('That code has expired. Request a new code and try again.')
  if (!challenge.code || challenge.code !== code.trim()) throw new Error('That code doesn’t match. Check the six digits and try again.')
  return challenge.email
}

export const authService: AuthService = {
  async signUp(input, password) {
    await wait()
    if (!registrationOpen) throw new Error('New sign-ups are temporarily paused in this demo.')
    const email = normalise(input)
    if (!emailValid(email) || !passwordValid(password)) throw new Error('Enter a valid email and a stronger password.')
    if (await lookup(email)) throw new Error('There’s already an account with that email. Sign in instead.')
    records.set(email, { email, digest: await digest(email, password), verified: false, profile: null })
    createChallenge('verify', email)
  },
  async signIn(input, password) {
    await wait()
    const email = normalise(input)
    const record = await lookup(email)
    if (!record || record.digest !== await digest(email, password)) throw new Error('That email and password don’t match.')
    if (suspended.has(email)) throw new Error('This demo account is suspended.')
    if (!record.verified) {
      createChallenge('verify', email)
      return { status: 'needs-verification' }
    }
    record.lastSeen = new Date().toISOString()
    return { status: 'signed-in', reader: { email, profile: record.profile } }
  },
  async signOut() {
    delete challenges.verify
    delete challenges.reset
  },
  getChallenge(kind) { return challenges[kind] ?? null },
  async resendVerification() {
    await wait()
    const email = challenges.verify?.email
    if (!email) throw new Error('Start by signing in to your unverified account.')
    createChallenge('verify', email)
  },
  async verifyEmail(code) {
    await wait()
    const email = check('verify', code)
    const record = await lookup(email)
    if (!record || suspended.has(email)) throw new Error('That account is no longer available in this demo.')
    record.verified = true
    record.lastSeen = new Date().toISOString()
    delete challenges.verify
    return { email, profile: record.profile }
  },
  async requestReset(input) {
    await wait()
    const email = normalise(input)
    if (!emailValid(email)) throw new Error('Enter a valid email address.')
    createChallenge('reset', email, Boolean(await lookup(email)))
  },
  async resetPassword(code, password) {
    await wait()
    const email = check('reset', code)
    const record = await lookup(email)
    if (!record || !passwordValid(password)) throw new Error('Use at least 8 characters, including a letter and a number.')
    record.digest = await digest(email, password)
    delete challenges.reset
  },
  async saveProfile(email, profile) {
    await wait()
    const record = await lookup(email)
    if (!record?.verified) throw new Error('Sign in and verify your email before saving your profile.')
    record.profile = profile
    return { email, profile }
  },
}
