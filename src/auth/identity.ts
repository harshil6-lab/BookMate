import type { ReaderProfile } from '../authService.ts'

export type AuthenticatedReader = { id: string; email: string; profile: ReaderProfile | null; profileVersion: number; roles: ('reader' | 'admin')[] }
export const strongPassword = (password: string) => password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) && /[^a-zA-Z0-9\s]/.test(password)

export function verifiedIdentity(value: unknown, claims: { sub?: unknown; email?: unknown; emailVerified?: unknown }) {
  if (!value || typeof value !== 'object' || !('sub' in value) || !('roles' in value)
    || typeof value.sub !== 'string' || !value.sub || value.sub !== claims.sub || !Array.isArray(value.roles)
    || !value.roles.includes('reader') || typeof claims.email !== 'string' || !claims.email || claims.emailVerified !== true) {
    throw new Error('Could not verify your account identity.')
  }
  const roles: AuthenticatedReader['roles'] = ['reader']
  if (value.roles.includes('admin')) roles.push('admin')
  return { id: value.sub, email: claims.email, roles }
}
