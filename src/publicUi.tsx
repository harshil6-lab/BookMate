import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { buttonClass, fieldClass } from './ui'

export const pageWidth = 'mx-auto w-full max-w-[1424px] px-5 sm:px-8 xl:px-14'
export const kicker = 'text-sm font-semibold tracking-[.15em] uppercase text-forest'
export const titleStyle = 'font-editorial text-3xl font-semibold leading-tight tracking-tight text-forest sm:text-4xl lg:text-5xl'
export const routeHref = (path: string) => `#${path}`
export const sectionHref = (id: string) => routeHref(`/?section=${id}`)
export const withNext = (path: string, next: string) => routeHref(`${path}?next=${encodeURIComponent(next)}`)

type Variant = keyof typeof buttonClass | 'text'

export function ActionLink({ variant = 'text', className = '', ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant }) {
  return <a className={`${variant === 'text' ? 'inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-forest hover:underline' : buttonClass[variant]} ${className}`} {...props} />
}

export function Action({ variant = 'primary', className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Exclude<Variant, 'text'> }) {
  return <button type={type} className={`${buttonClass[variant]} disabled:cursor-not-allowed disabled:opacity-70 ${className}`} {...props}/>
}

export function Field({ label, id, error, hint, trailing, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; error?: string; hint?: string; trailing?: ReactNode }) {
  return <div className={className}>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-forest">{label}</label>
    <div className="relative">
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} className={`${fieldClass} ${trailing ? 'pr-12' : ''} ${error ? 'border-red-700' : ''}`} {...props} />
      {trailing && <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>}
    </div>
    {error ? <p className="mt-1 text-sm text-red-800" id={`${id}-error`}>{error}</p> : hint && <p className="mt-1 text-sm text-muted" id={`${id}-hint`}>{hint}</p>}
  </div>
}

export function SectionHeading({ id, tag, title, description, as = 'h2' }: { id?: string; tag?: string; title: string; description?: string; as?: 'h1' | 'h2' }) {
  const Heading = as
  return <div>{tag && <p className={kicker}>{tag}</p>}<Heading id={id} className={`${titleStyle} ${tag ? 'mt-2' : ''}`}>{title}</Heading>{description && <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">{description}</p>}</div>
}
