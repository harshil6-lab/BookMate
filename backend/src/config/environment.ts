export const application = 'BookMate'
export const apiVersion = '1.0.0'

export function readConfig(env: NodeJS.ProcessEnv) {
  const allowedOrigins = new Set<string>()
  for (const entry of env.ALLOWED_ORIGINS?.split(',') ?? []) {
    const value = entry.trim()
    const parsed = URL.parse(value)
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value) {
      throw new Error('Invalid ALLOWED_ORIGINS configuration')
    }
    allowedOrigins.add(value)
  }
  return { allowedOrigins }
}
