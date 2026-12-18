import { ArrowLeft, ArrowRight, BookOpen, Eye, EyeOff, LoaderCircle, Mail, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { authService, demoCredentials, emailValid, passwordValid, type Reader, type ReaderProfile } from './authService'
import { categories, cities } from './catalog'
import { EditorialPhoto } from './Landing'
import { Action, ActionLink, Field, pageWidth, routeHref, SectionHeading, withNext } from './publicUi'
import { ErrorState, IconButton } from './ui'

export const authPaths = ['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/onboarding'] as const
export type AuthPath = typeof authPaths[number]
const content: Record<AuthPath, { title: string; description: string; tag: string }> = {
  '/signin': { title: 'Welcome back', description: 'Sign in to borrow, lend, and pick up where you left off.', tag: 'Your BookLoop account' },
  '/signup': { title: 'Start your next chapter', description: 'Create one account to borrow books and lend from your own shelf.', tag: 'Join BookLoop' },
  '/forgot-password': { title: 'Forgot your password?', description: 'Enter your account email to request a password reset code.', tag: 'Account recovery' },
  '/reset-password': { title: 'Choose a new password', description: 'Enter your six-digit recovery code and set a new password.', tag: 'Account recovery' },
  '/verify-email': { title: 'Verify your email', description: 'Enter the six-digit code to finish setting up your account.', tag: 'Account verification' },
  '/onboarding': { title: 'Make it your bookshelf', description: 'Tell other readers a little about yourself and choose what you like to read.', tag: 'Your reader profile' },
}
const blankProfile: ReaderProfile = { name: '', photo: '', city: '', institution: '', interests: '', categories: [] }
const photoTypes = ['image/jpeg', 'image/png', 'image/webp']

function PasswordField({ id, label, value, onChange, error, current, hint }: { id: string; label: string; value: string; onChange: (value: string) => void; error?: string; current?: boolean; hint?: string }) {
  const [visible, setVisible] = useState(false)
  return <Field id={id} label={label} type={visible ? 'text' : 'password'} value={value} onChange={event => onChange(event.target.value)} error={error} hint={hint} autoComplete={current ? 'current-password' : 'new-password'} required
    trailing={<IconButton label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</IconButton>}/>
}

function AuthFrame({ path, children }: { path: AuthPath; children: ReactNode }) {
  return <div className={`${pageWidth} py-7 sm:py-11`}>
    <div className="grid overflow-hidden rounded-xl border border-rule bg-white/70 lg:grid-cols-[1fr_.82fr]">
      <div className="w-full min-w-0 max-w-xl justify-self-center px-5 py-7 sm:px-9 sm:py-9 lg:py-12">
        <ActionLink href={routeHref('/')} className="mb-3"><ArrowLeft size={17}/> Back to BookLoop</ActionLink>
        <SectionHeading as="h1" tag={content[path].tag} title={content[path].title} description={content[path].description}/>
        <div className="mt-6">{children}</div>
      </div>
      <aside className="relative isolate hidden min-h-96 overflow-hidden bg-forest text-paper lg:block">
        <EditorialPhoto src="/images/reading-room.webp" alt="Clothbound books stacked in afternoon light" className="absolute inset-x-0 top-0 -z-10 h-[68%]"/>
        <div className="absolute inset-x-0 bottom-0 bg-forest p-8 xl:p-10"><BookOpen size={25} className="text-gold"/><p className="mt-3 font-editorial text-3xl font-semibold">Good stories go around.</p><p className="mt-2 text-sm leading-relaxed text-paper">Knowledge never stops circulating.</p></div>
      </aside>
    </div>
  </div>
}

export default function AuthPages({ path, reader, next, resetComplete, navigate, onSession }: { path: AuthPath; reader: Reader | null; next: string; resetComplete: boolean; navigate: (path: string) => void; onSession: (reader: Reader | null) => void }) {
  const signIn = path === '/signin'
  const signUp = path === '/signup'
  const forgot = path === '/forgot-password'
  const verify = path === '/verify-email'
  const reset = path === '/reset-password'
  const onboarding = path === '/onboarding'
  const kind = verify ? 'verify' : 'reset'
  const [challenge, setChallenge] = useState(() => authService.getChallenge(kind))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [code, setCode] = useState('')
  const [profile, setProfile] = useState(() => reader?.profile ?? blankProfile)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [notice, setNotice] = useState(resetComplete ? 'Password updated. Sign in with your new password.' : '')
  const mounted = useRef(true)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const to = (route: string) => `${route}?next=${encodeURIComponent(next)}`
  const finish = (user: Reader) => { onSession(user); navigate(user.profile ? next : to('/onboarding')) }
  const run = async (label: string, operation: () => Promise<void>) => {
    if (busy) return
    setBusy(label); setError(''); setNotice('')
    try { await operation() } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
    } finally { if (mounted.current) setBusy('') }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    const errors: Record<string, string> = {}
    if ((signIn || signUp || forgot) && !emailValid(email)) errors.email = 'Enter a valid email address.'
    if (signIn && !password) errors.password = 'Enter your password.'
    if ((signUp || reset) && !passwordValid(password)) errors.password = 'Use at least 8 characters, including a letter and a number.'
    if ((signUp || reset) && confirmation !== password) errors.confirmation = 'The passwords don’t match.'
    if ((verify || reset) && !/^\d{6}$/.test(code.trim())) errors.code = 'Enter the six-digit code.'
    if (onboarding) {
      if (profile.name.trim().length < 2) errors.name = 'Enter your name.'
      if (profile.city.trim().length < 2) errors.city = 'Enter your city.'
      if (!profile.interests.trim()) errors.interests = 'Add at least one reading interest.'
      if (!profile.categories.length) errors.categories = 'Select at least one category.'
    }
    setFields(errors)
    if (Object.keys(errors).length) {
      const first = Object.keys(errors)[0]
      window.requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`#${first}`)?.focus())
      return
    }
    void run('Please wait…', async () => {
      if (signIn) {
        const result = await authService.signIn(email, password)
        if (!mounted.current) return
        if (result.status === 'needs-verification') navigate(to('/verify-email'))
        else finish(result.reader)
      } else if (signUp) {
        await authService.signUp(email, password)
        if (mounted.current) navigate(to('/verify-email'))
      } else if (forgot) {
        await authService.requestReset(email)
        if (mounted.current) navigate(to('/reset-password'))
      } else if (verify) {
        const user = await authService.verifyEmail(code)
        if (mounted.current) finish(user)
      } else if (reset) {
        await authService.resetPassword(code, password)
        if (!mounted.current) return
        await authService.signOut()
        onSession(null)
        navigate(`${to('/signin')}&reset=success`)
      } else if (onboarding && reader) {
        const user = await authService.saveProfile(reader.email, { ...profile, name: profile.name.trim(), city: profile.city.trim(), interests: profile.interests.trim(), institution: profile.institution.trim() })
        if (mounted.current) { onSession(user); navigate(next) }
      }
    })
  }
  const update = <K extends keyof ReaderProfile>(key: K, value: ReaderProfile[K]) => setProfile(current => ({ ...current, [key]: value }))
  const selectPhoto = (file?: File) => {
    if (!file) return
    if (file.size > 2 * 1024 * 1024 || !photoTypes.includes(file.type)) {
      setFields(current => ({ ...current, photo: 'Choose a JPG, PNG or WebP image no larger than 2 MB.' }))
      return
    }
    setFields(current => ({ ...current, photo: '' })); setPhotoBusy(true)
    const reader = new FileReader()
    reader.onload = () => { if (mounted.current) { update('photo', String(reader.result)); setPhotoBusy(false) } }
    reader.onerror = () => { if (mounted.current) { setFields(current => ({ ...current, photo: 'Could not read this image.' })); setPhotoBusy(false) } }
    reader.readAsDataURL(file)
  }
  const submitLabel = signIn ? 'Sign in' : signUp ? 'Create account' : forgot ? 'Request reset code' : reset ? 'Reset password' : verify ? 'Verify email' : 'Save profile'
  return <AuthFrame path={path}>
    {(verify || reset) && !challenge ? <div className="space-y-4"><ErrorState message={verify ? 'There’s no pending verification in this session.' : 'There’s no pending password reset in this session.'}/><ActionLink variant="primary" href={withNext(verify ? '/signin' : '/forgot-password', next)}>{verify ? 'Go to sign in' : 'Request a reset code'}</ActionLink></div> :
    onboarding && !reader ? <div className="space-y-4"><p className="text-sm text-muted">Sign in or create an account to complete your profile.</p><ActionLink variant="primary" href={withNext('/signin', next)}>Sign in <ArrowRight size={16}/></ActionLink></div> :
    <form ref={form} className="space-y-4" noValidate onSubmit={submit} aria-busy={Boolean(busy) || photoBusy}>
      {error && <ErrorState message={error}/>}
      {notice && <p role="status" className="rounded-md bg-mosswash p-3 text-sm font-medium text-forest">{notice}</p>}
      {(signIn || signUp || forgot) && <Field id="email" label="Email address" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} error={fields.email} placeholder="you@example.com" required/>}
      {(verify || reset) && <div className="space-y-4 rounded-md bg-mosswash p-3 sm:p-4">
        <div className="flex items-start gap-2.5 text-sm leading-relaxed text-forest"><Mail size={19} className="mt-0.5 shrink-0"/><div><strong className="block">Mock email delivery</strong><p className="break-all">{challenge?.email}</p>{challenge?.code ? <p>Your demo code is <strong className="tracking-wider">{challenge.code}</strong>. No email was sent.</p> : <p>No code is shown here for that address. Use an account created in this session or the demo reader account.</p>}</div></div>
        <Field id="code" label="Verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={event => setCode(event.target.value)} error={fields.code} required/>
      </div>}
      {(signIn || signUp || reset) && <PasswordField id="password" label={reset ? 'New password' : 'Password'} current={signIn} value={password} onChange={setPassword} error={fields.password} hint={signIn ? undefined : 'At least 8 characters, including a letter and a number.'}/>}
      {(signUp || reset) && <PasswordField id="confirmation" label="Confirm password" value={confirmation} onChange={setConfirmation} error={fields.confirmation}/>}
      {signIn && <div className="flex justify-end"><ActionLink href={withNext('/forgot-password', next)}>Forgot password?</ActionLink></div>}
      {onboarding && <>
        <div className="rounded-lg border border-rule p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-mosswash text-forest">{profile.photo ? <img alt="Your profile preview" src={profile.photo} className="size-full object-cover" onError={() => { update('photo', ''); setFields(current => ({ ...current, photo: 'This image could not be displayed.' })) }}/> : <Upload size={21}/>}</span>
            <Field id="photo" className="min-w-0 flex-1" label="Profile image (optional)" type="file" accept={photoTypes.join(',')} onChange={event => { selectPhoto(event.target.files?.[0]); event.target.value = '' }} hint="JPG, PNG or WebP, up to 2 MB." error={fields.photo}/>
          </div>{profile.photo && <Action variant="quiet" onClick={() => update('photo', '')}>Remove image</Action>}
        </div>
        <Field id="name" label="Full name" autoComplete="name" value={profile.name} onChange={event => update('name', event.target.value)} error={fields.name} maxLength={80} required/>
        <Field id="city" label="City" autoComplete="address-level2" list="reader-cities" value={profile.city} onChange={event => update('city', event.target.value)} error={fields.city} maxLength={70} required/>
        <datalist id="reader-cities">{cities.slice(1).map(city => <option key={city} value={city}/>)}</datalist>
        <Field id="institution" label="University or institution (optional)" autoComplete="organization" value={profile.institution} onChange={event => update('institution', event.target.value)} maxLength={100}/>
        <Field id="interests" label="Reading interests" placeholder="e.g. Indian fiction, memoirs, poetry" value={profile.interests} onChange={event => update('interests', event.target.value)} error={fields.interests} maxLength={160} required/>
        <fieldset aria-describedby={fields.categories ? 'categories-error' : undefined}><legend className="mb-2 text-sm font-semibold text-forest">Preferred categories</legend>
          <div className="flex flex-wrap gap-2">{categories.map(category => category !== 'All books' && <Action key={category} id={category === 'Fiction' ? 'categories' : undefined} variant={profile.categories.includes(category) ? 'primary' : 'secondary'} aria-pressed={profile.categories.includes(category)} onClick={() => update('categories', profile.categories.includes(category) ? profile.categories.filter(item => item !== category) : [...profile.categories, category])}>{category}</Action>)}</div>
          {fields.categories && <p id="categories-error" className="mt-2 text-sm text-red-800">{fields.categories}</p>}
        </fieldset>
      </>}
      <Action type="submit" disabled={Boolean(busy) || photoBusy} className="w-full">{busy ? <><LoaderCircle size={18} className="motion-safe:animate-spin"/>{busy}</> : <>{submitLabel}<ArrowRight size={17}/></>}</Action>
      {verify && <Action variant="quiet" disabled={Boolean(busy)} onClick={() => void run('Resending…', async () => { await authService.resendVerification(); if (mounted.current) { setChallenge(authService.getChallenge('verify')); setCode(''); setNotice('A new demo verification code is ready.') } })}>Resend verification code</Action>}
    </form>}
    {signIn && <div className="mt-5 border-t border-rule pt-3"><p className="text-sm text-muted">New to BookLoop? <ActionLink href={withNext('/signup', next)}>Create an account</ActionLink></p><Action variant="secondary" disabled={Boolean(busy)} onClick={() => void run('Signing in…', async () => {
      const result = await authService.signIn(demoCredentials.email, demoCredentials.password)
      if (mounted.current && result.status === 'signed-in') finish(result.reader)
    })}>Try the demo reader account</Action></div>}
    {(signUp || forgot || reset || verify) && <p className="mt-3 text-sm text-muted">{signUp ? 'Already have an account? ' : ''}<ActionLink href={withNext(reset ? '/forgot-password' : '/signin', next)}>{reset ? 'Request a different reset code' : 'Back to sign in'}</ActionLink></p>}
    <p className="mt-5 text-sm leading-relaxed text-muted">Demo only. Use sample details. Accounts and profile information are cleared when you reload the page.</p>
  </AuthFrame>
}
