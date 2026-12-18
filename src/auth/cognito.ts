import { Amplify } from 'aws-amplify'
import { confirmResetPassword, confirmSignUp, fetchAuthSession, resendSignUpCode, resetPassword, signIn, signOut, signUp } from 'aws-amplify/auth'
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito'
import { sessionStorage as amplifySessionStorage } from 'aws-amplify/utils'
import type { ChallengeKind, ReaderProfile } from '../authService'
import { ApiError, createAuthenticatedClient } from './apiClient'
import { verifiedIdentity, type AuthenticatedReader } from './identity'

const { VITE_API_BASE_URL: baseUrl, VITE_AWS_REGION: region, VITE_COGNITO_USER_POOL_ID: poolId, VITE_COGNITO_CLIENT_ID: clientId } = import.meta.env
const configured = Boolean(baseUrl && region && poolId?.startsWith(`${region}_`) && clientId)
let initialized = false

function configure() {
  if (!configured) throw new Error('Cognito authentication is not configured for this frontend.')
  if (initialized) return
  const url = new URL(baseUrl)
  if (url.username || url.password || url.search || url.hash
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('The account API URL is invalid.')
  }
  cognitoUserPoolsTokenProvider.setKeyValueStorage(amplifySessionStorage)
  Amplify.configure({ Auth: { Cognito: { userPoolId: poolId, userPoolClientId: clientId, loginWith: { email: true } } } })
  initialized = true
}

export const authenticatedRequest = createAuthenticatedClient(baseUrl, async refresh => {
  configure()
  const token = (await fetchAuthSession({ forceRefresh: refresh })).tokens?.accessToken
  return token?.payload.token_use === 'access' ? token.toString() : undefined
})

const challengeKey = (kind: ChallengeKind) => `bookmate:cognito:${clientId}:${kind}`
const challengeEmail = (kind: ChallengeKind) => sessionStorage.getItem(challengeKey(kind))
const profileKey = (sub: string) => `bookmate:reader-profile:${poolId}:${sub}`
const normalize = (email: string) => email.trim().toLowerCase()

function getProfile(sub: string): ReaderProfile | null {
  try {
    const profile = JSON.parse(localStorage.getItem(profileKey(sub)) ?? 'null') as ReaderProfile | null
    if (!profile || typeof profile.name !== 'string' || typeof profile.city !== 'string'
      || typeof profile.photo !== 'string' || typeof profile.institution !== 'string'
      || typeof profile.interests !== 'string' || !Array.isArray(profile.categories)) return null
    return profile
  } catch { return null }
}

async function restoreSession(forceRefresh = false): Promise<AuthenticatedReader | null> {
  if (!configured) return null
  configure()
  try {
    const { tokens } = await fetchAuthSession({ forceRefresh })
    if (!tokens?.accessToken) return null
    const identity = await authenticatedRequest('/me')
    // The request can force a refresh on HTTP 401. Read the matching current ID claims.
    const claims = (await fetchAuthSession()).tokens?.idToken?.payload
    const reader = verifiedIdentity(identity, { sub: claims?.sub, email: claims?.email, emailVerified: claims?.email_verified })
    return { ...reader, profile: getProfile(reader.id) }
  } catch (error) {
    if ((error instanceof ApiError && error.status === 401)
      || (error instanceof Error && ['NotAuthorizedException', 'UserUnAuthenticatedException', 'UserNotFoundException', 'UserNotConfirmedException'].includes(error.name))) return null
    throw error
  }
}

function pendingEmail(kind: ChallengeKind) {
  const email = challengeEmail(kind)
  if (!email) throw new Error('Request a new code to continue.')
  return email
}

export const authService = {
  restoreSession,
  getChallenge(kind: ChallengeKind) {
    try {
      const email = challengeEmail(kind)
      return email ? { email } : null
    } catch { return null }
  },
  async signUp(email: string, password: string) {
    configure()
    const username = normalize(email)
    await signUp({ username, password, options: { userAttributes: { email: username } } })
    sessionStorage.setItem(challengeKey('verify'), username)
  },
  async signIn(email: string, password: string) {
    configure()
    const username = normalize(email)
    const result = await signIn({ username, password, options: { authFlowType: 'USER_SRP_AUTH' } })
    if (result.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
      sessionStorage.setItem(challengeKey('verify'), username)
      return { status: 'needs-verification' } as const
    }
    if (result.nextStep.signInStep === 'RESET_PASSWORD') {
      await this.requestReset(username)
      return { status: 'needs-reset' } as const
    }
    if (!result.isSignedIn) throw new Error('This sign-in requires an unsupported account challenge.')
    try {
      const reader = await restoreSession()
      if (!reader) throw new Error('Could not verify your session. Sign in again.')
      return { status: 'signed-in', reader } as const
    } catch (error) {
      await signOut()
      throw error
    }
  },
  async resendVerification() {
    configure()
    await resendSignUpCode({ username: pendingEmail('verify') })
  },
  async verifyEmail(code: string) {
    configure()
    await confirmSignUp({ username: pendingEmail('verify'), confirmationCode: code.trim() })
    sessionStorage.removeItem(challengeKey('verify'))
  },
  async requestReset(email: string) {
    configure()
    const username = normalize(email)
    await resetPassword({ username })
    sessionStorage.setItem(challengeKey('reset'), username)
  },
  async resetPassword(code: string, password: string) {
    configure()
    await confirmResetPassword({ username: pendingEmail('reset'), confirmationCode: code.trim(), newPassword: password })
    sessionStorage.removeItem(challengeKey('reset'))
  },
  async saveProfile(sub: string, profile: ReaderProfile) {
    const reader = await restoreSession()
    if (reader?.id !== sub) throw new Error('Sign in again before saving your profile.')
    try { localStorage.setItem(profileKey(sub), JSON.stringify(profile)) }
    catch { throw new Error('Could not save your profile in this browser. Try a smaller photo or free some browser space.') }
    return { ...reader, profile }
  },
  async signOut() {
    configure()
    await signOut()
    sessionStorage.removeItem(challengeKey('verify'))
    sessionStorage.removeItem(challengeKey('reset'))
  },
}
