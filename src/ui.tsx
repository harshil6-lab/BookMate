import { ArrowLeft, ArrowRight, BookOpen, LibraryBig, X } from 'lucide-react'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors'
export const buttonClass = {
  primary: `${base} bg-forest text-white hover:bg-[#245548]`,
  secondary: `${base} border border-forest/35 text-forest hover:bg-forest/8`,
  quiet: `${base} text-forest hover:bg-forest/8`,
}
export const fieldClass = 'min-h-11 w-full rounded-md border border-rule bg-white px-3 text-sm text-ink focus:border-forest'
export const iconClass = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-forest transition-colors hover:bg-forest/8'

export function IconButton({ label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={`${iconClass} ${className}`} {...props} />
}

export function Avatar() {
  return <span className="grid size-8 place-items-center rounded-full bg-[#e9e1d0] text-xs font-bold tracking-wide text-forest" aria-hidden="true">AS</span>
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-flex w-fit items-center rounded-full bg-mosswash px-2.5 py-1 text-xs font-semibold text-forest">{children}</span>
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-rule bg-white/40 p-7 text-center">
    <LibraryBig size={25} className="text-forest" /><h3 className="font-editorial text-2xl font-semibold">{title}</h3><div className="max-w-sm text-sm leading-6 text-muted">{children}</div>
  </div>
}

export function Skeleton({ label = 'Loading content' }: { label?: string }) {
  return <div role="status" className="space-y-3 rounded-lg border border-rule p-5 motion-safe:animate-pulse"><span className="sr-only">{label}</span><div className="h-22 rounded bg-mosswash" /><div className="h-4 w-1/2 rounded bg-mosswash" /><div className="h-4 w-1/3 rounded bg-mosswash" /></div>
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="rounded-lg border border-[#d6b6a7] bg-[#fbede7] p-5 text-sm text-[#6e3526]">{message}{onRetry && <button type="button" onClick={onRetry} className={`${buttonClass.quiet} ml-2`}>Try again</button>}</div>
}

export function Dialog({ title, children, onClose, drawer = false }: { title: string; children: ReactNode; onClose: () => void; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current
    const trigger = document.activeElement
    node?.showModal()
    return () => {
      node?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}
    className={drawer ? 'fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[380px] bg-paper text-ink shadow-2xl backdrop:bg-ink/45' : 'fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-[590px] rounded-xl border border-rule bg-paper text-ink shadow-2xl backdrop:bg-ink/45'}>
    <div className="p-5 sm:p-7"><div className="mb-4 flex items-center justify-between gap-4"><h2 className="font-editorial text-2xl font-semibold text-forest">{title}</h2><IconButton label="Close dialog" onClick={onClose}><X size={20}/></IconButton></div>{children}</div>
  </dialog>
}

export function Confirmation({ title, message, confirmLabel, onClose, onConfirm }: { title: string; message: string; confirmLabel: string; onClose: () => void; onConfirm: () => void }) {
  return <Dialog title={title} onClose={onClose}><p className="text-sm leading-6 text-muted">{message}</p><div className="mt-5 flex flex-wrap justify-end gap-2"><button className={buttonClass.secondary} onClick={onClose}>Cancel</button><button className={buttonClass.primary} onClick={onConfirm}>{confirmLabel}</button></div></Dialog>
}

export function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  if (total <= 1) return null
  return <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3 text-sm">
    <IconButton label="Previous page" onClick={() => onChange(page - 1)} disabled={page <= 1} className="disabled:opacity-40"><ArrowLeft size={18}/></IconButton>
    <span aria-live="polite">Page {page} of {total}</span>
    <IconButton label="Next page" onClick={() => onChange(page + 1)} disabled={page >= total} className="disabled:opacity-40"><ArrowRight size={18}/></IconButton>
  </nav>
}

export function DataTable({ caption, columns, rows, compact = false }: { caption: string; columns: string[]; rows: ReactNode[][]; compact?: boolean }) {
  return <div className="overflow-x-auto rounded-lg border border-rule"><table role={compact ? 'table' : undefined} className={`w-full text-left text-sm ${compact ? 'block lg:table' : 'min-w-72'}`}>
    <caption className="sr-only">{caption}</caption>
    <thead role={compact ? 'rowgroup' : undefined} className={`bg-mosswash text-forest ${compact ? 'sr-only lg:not-sr-only lg:table-header-group' : ''}`}><tr role={compact ? 'row' : undefined}>{columns.map(column => <th role={compact ? 'columnheader' : undefined} scope="col" className="px-4 py-3" key={column}>{column}</th>)}</tr></thead>
    <tbody role={compact ? 'rowgroup' : undefined} className={`divide-y divide-rule bg-white ${compact ? 'block lg:table-row-group' : ''}`}>{rows.map((row, index) => <tr role={compact ? 'row' : undefined} key={index} className={compact ? 'grid grid-cols-2 gap-x-3 p-3 lg:table-row lg:p-0' : undefined}>{row.map((value, column) => <td role={compact ? 'cell' : undefined} className={compact ? `block min-w-0 py-1 [overflow-wrap:anywhere] lg:table-cell lg:px-4 lg:py-3 ${column === 0 || (column === row.length - 1 && row.length > 3) ? 'col-span-2' : ''}` : 'px-4 py-3'} key={columns[column]}>{compact && column > 0 && <span aria-hidden="true" className="mb-0.5 block font-semibold text-muted lg:hidden">{columns[column]}</span>}{value}</td>)}</tr>)}</tbody>
  </table></div>
}

export function CoverFallback({ title }: { title: string }) {
  return <span className="flex h-[76%] w-[37%] min-w-22 flex-col items-center justify-center gap-2 rounded-r-sm border-l-4 border-white/20 bg-forest px-2 text-center font-editorial text-sm leading-tight text-paper shadow-lg"><BookOpen size={19} />{title}</span>
}
