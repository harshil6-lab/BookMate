import { Amplify } from 'aws-amplify'
import { confirmResetPassword, confirmSignUp, fetchAuthSession, resendSignUpCode, resetPassword, signIn, signOut, signUp } from 'aws-amplify/auth'
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito'
import { sessionStorage as amplifySessionStorage } from 'aws-amplify/utils'
import type { ChallengeKind, ReaderProfile } from '../authService'
import { ApiError, createAuthenticatedClient } from './apiClient'
import { verifiedIdentity, type AuthenticatedReader } from './identity'
import { prepareJpeg, uploadImage } from '../marketplace/upload'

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

export const requestForSubject = (subject?: string) => createAuthenticatedClient(baseUrl, async refresh => {
  configure()
  const token = (await fetchAuthSession({ forceRefresh: refresh })).tokens?.accessToken
  return token?.payload.token_use === 'access' && (subject === undefined || token.payload.sub === subject) ? token.toString() : undefined
})

export const authenticatedRequest = requestForSubject()

const challengeKey = (kind: ChallengeKind) => `bookmate:cognito:${clientId}:${kind}`
const challengeEmail = (kind: ChallengeKind) => sessionStorage.getItem(challengeKey(kind))
const normalize = (email: string) => email.trim().toLowerCase()

function identityWithProfile(value: unknown, claims: { sub?: unknown; email?: unknown; emailVerified?: unknown }): AuthenticatedReader {
  const reader = verifiedIdentity(value, claims)
  const { profile, profileVersion } = value as { profile: Partial<ReaderProfile> | null; profileVersion: number }
  if (!Number.isInteger(profileVersion) || profileVersion < 1 || profile === undefined) throw new Error('The account API has not been updated for persistent profiles.')
  if (profile && (typeof profile.name !== 'string' || typeof profile.city !== 'string' || !Array.isArray(profile.categories))) throw new Error('The account API returned an invalid profile.')
  return { ...reader, profileVersion, profile: profile ? {
    name: profile.name!, city: profile.city!, categories: profile.categories!, photo: profile.photo ?? '',
    institution: profile.institution ?? '', interests: profile.interests ?? '',
  } : null }
}

async function currentIdentity(value: unknown) {
  const claims = (await fetchAuthSession()).tokens?.idToken?.payload
  return identityWithProfile(value, { sub: claims?.sub, email: claims?.email, emailVerified: claims?.email_verified })
}

async function restoreSession(forceRefresh = false): Promise<AuthenticatedReader | null> {
  if (!configured) return null
  configure()
  try {
    const { tokens } = await fetchAuthSession({ forceRefresh })
    if (!tokens?.accessToken) return null
    const identity = await authenticatedRequest('/me')
    // The request can force a refresh on HTTP 401. Read the matching current ID claims.
    return await currentIdentity(identity)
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
  async saveProfile(sub: string, profile: ReaderProfile, version: number, previousPhoto: string) {
    const reader = await restoreSession()
    if (reader?.id !== sub) throw new Error('Sign in again before saving your profile.')
    const { photo, ...data } = profile
    const upload = photo === previousPhoto ? undefined : photo ? await uploadImage(authenticatedRequest, 'avatar', await prepareJpeg(photo)) : null
    const result = await authenticatedRequest('/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, profile: data, upload }) })
    return currentIdentity(result)
  },
  async signOut() {
    configure()
    await signOut()
    sessionStorage.removeItem(challengeKey('verify'))
    sessionStorage.removeItem(challengeKey('reset'))
  },
}
