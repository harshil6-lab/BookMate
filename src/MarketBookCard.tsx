import { Eye, Heart, MapPin, Star } from 'lucide-react'
import type { CSSProperties } from 'react'
import { inr, type Book } from './catalog'
import { listingPath } from './listingDetails'
import { routeHref } from './publicUi'
import { Badge, IconButton } from './ui'

export type MarketActions = { saved: Set<string>; toggle: (book: Book) => void; open: (book: Book) => void }

function CoverMark({ design }: { design: number }) {
  return <svg viewBox="0 0 80 46" fill="none" stroke="currentColor" strokeWidth="1" className="h-10 w-4/5" aria-hidden="true">
    {design === 0 ? <><circle cx="40" cy="23" r="19"/><circle cx="40" cy="23" r="15"/><path d="M40 10v26m6-20c-8-5-16 5-6 7s4 12-7 7M16 23h-8m64 0h-8"/></> :
      design === 1 ? <><path d="M9 32 28 13l23 20 18-22M8 15l9 13 22-8 28 15"/><path d="M28 9v8m-4-4h8m19 16v8m-4-4h8m12-27v10m-5-5h10M14 8l2 2m20 29 2 2m32-20 2 2"/></> :
      design === 2 ? <><path d="M11 35h58M20 30V20l9-9 9 9v10m4 0V16l9-9 9 9v14M26 30v-7h6v7m16-9h6m-6 5h6"/><path d="M10 13h8M14 9v8m49 7h8m-4-4v8"/></> :
      design === 3 ? <><path d="M40 40V6m0 32C22 33 20 25 20 21c9-1 18 7 20 15m0-5C55 28 60 20 60 15c-10 1-16 7-20 15m0-9C29 18 29 13 29 9c7 1 10 5 11 11m1-4c7-1 10-6 10-10-5 0-9 5-10 10"/><path d="M11 40h58"/></> :
      <><path d="M14 33 27 12l13 21 13-21 13 21H14Zm13 0 13-21 13 21M10 38h60"/><circle cx="40" cy="7" r="3"/></>}
  </svg>
}

export function CssBook({ book }: { book: Book }) {
  const style = { '--cover': book.cover, '--cover-ink': book.coverInk } as CSSProperties
  const longestWord = Math.max(...book.title.split(/\s+/).map(word => word.length))
  const coverTitleSize = longestWord >= 14 ? '0.66rem' : longestWord >= 10 || book.title.length >= 33 ? '0.74rem' : '0.91rem'
  return <div aria-hidden="true" className="grid h-full w-full place-items-center [perspective:650px]">
    <div style={style} className="relative h-[78%] max-h-43 min-h-22 w-auto aspect-[.67] rounded-r-sm bg-(--cover) text-(--cover-ink) shadow-[7px_14px_22px_#21190b44] [transform:rotateY(-24deg)_rotateZ(-5deg)] [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:[transform:rotateY(-10deg)_rotateZ(-2deg)_translateY(-3px)]">
      <div className="absolute inset-y-[2px] right-0 w-3 origin-right rounded-r-xs border-r-2 border-black/20 bg-[repeating-linear-gradient(90deg,#f5ebd5_0px,#f5ebd5_2px,#c6b89b_3px)] [transform:rotateY(-90deg)]"/>
      <div className="absolute inset-x-[2px] top-0 h-3 origin-top rounded-r-xs bg-[repeating-linear-gradient(0deg,#f5ebd5_0px,#f5ebd5_2px,#c6b89b_3px)] [transform:rotateX(-90deg)]"/>
      <div className="absolute inset-0 flex flex-col items-center justify-between overflow-hidden rounded-r-sm border border-black/20 bg-(--cover) px-2 py-[10%] text-center [backface-visibility:hidden]">
        <span className="absolute inset-y-0 left-0 w-[7%] border-r border-black/15 bg-black/12"/>
        <span className="absolute inset-[6%] rounded-r-xs border border-current opacity-30"/>
        <span className="relative z-10 mt-1 max-w-full px-0.5 text-balance font-editorial font-bold leading-[1.02] [overflow-wrap:anywhere]" style={{ fontSize: coverTitleSize }}>{book.title}</span>
        <CoverMark design={book.design}/>
        <span className="relative z-10 max-w-full px-1 text-[0.65rem] leading-tight [overflow-wrap:anywhere]">{book.author}</span>
        {book.inspection?.front && <img loading="lazy" decoding="async" key={book.inspection.front} src={book.inspection.front} alt="" className="absolute inset-0 z-20 size-full object-cover"
          onError={event => { event.currentTarget.hidden = true }}/>}
      </div>
    </div>
  </div>
}

export default function MarketBookCard({ book, actions, list = false, compact = false, distanceKm, promoted = false }: { book: Book; actions: MarketActions; list?: boolean; compact?: boolean; distanceKm?: number; promoted?: boolean }) {
  const wished = actions.saved.has(book.id)
  return <article className={`group relative min-w-0 overflow-hidden rounded-xl border border-rule bg-white/80 transition-shadow hover:shadow-md ${list ? 'grid sm:grid-cols-[11rem_minmax(0,1fr)]' : 'flex flex-col'}`}>
    <div className={`relative isolate overflow-hidden ${list ? 'h-40 sm:h-full sm:min-h-52' : compact ? 'h-36' : 'h-44 xl:h-48'}`} style={{ backgroundColor: book.tint }}>
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_38%_22%,#ffffff9c,transparent_75%)]"/>
      <CssBook book={book}/>
      <IconButton label={wished ? `Remove ${book.title} from wishlist` : `Save ${book.title} to wishlist`} aria-pressed={wished} onClick={() => actions.toggle(book)} className={`absolute top-2 right-2 bg-white shadow-sm hover:bg-mosswash ${wished ? 'text-forest' : 'text-muted'}`}><Heart size={18} fill={wished ? 'currentColor' : 'none'}/></IconButton>
      <span className={`absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${book.availability === 'Available' && !book.paused ? 'bg-mosswash text-forest' : 'bg-paper text-ink'}`}><span className={`size-1.5 rounded-full ${book.availability === 'Available' && !book.paused ? 'bg-forest' : 'bg-[#8a6539]'}`}/>{book.paused ? 'Paused' : book.availability}</span>
    </div>
    <div className="flex min-w-0 flex-1 flex-col px-3.5 pt-3.5 sm:px-4">
      <div className="flex flex-wrap items-center gap-1.5"><p className="text-xs font-bold tracking-[.09em] text-forest uppercase">{book.category}</p>{promoted && <Badge>Promoted listing</Badge>}</div>
      <h3 className="mt-1 font-editorial text-[1.22rem] leading-tight font-semibold text-ink [overflow-wrap:anywhere]"><a href={routeHref(listingPath(book))} className="inline-flex min-h-11 items-center hover:text-forest hover:underline">{book.title}</a></h3>
      <p className="mt-1 text-sm leading-snug text-muted [overflow-wrap:anywhere]">{book.author}</p>
      <p className="mt-2 text-sm leading-snug text-muted">{book.edition} · {book.condition}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-start gap-1.5"><MapPin size={15} className="mt-0.5 shrink-0"/>{book.area === book.city ? book.city : `${book.area}, ${book.city}`}{distanceKm !== undefined && Number.isFinite(distanceKm) ? ` · ${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km` : ''}</span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-forest" aria-label={book.rating === null ? 'New lender, not yet rated' : `Lender rating ${book.rating.toFixed(1)} out of 5`}><Star size={14} fill="currentColor" className="text-[#8a632b]"/>{book.rating === null ? 'New' : book.rating.toFixed(1)}</span>
      </div>
      <div className="mt-auto pt-3"><div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-rule py-0.5">
        <p className="whitespace-nowrap text-sm text-muted"><strong className="text-lg font-bold text-forest">{book.price ? inr.format(book.price) : 'Free'}</strong>{book.price > 0 && ' / day'}</p>
        <button type="button" aria-label={`Quick view ${book.title}`} onClick={() => actions.open(book)} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-semibold whitespace-nowrap text-forest hover:underline"><Eye size={16}/>Quick view</button>
      </div></div>
    </div>
  </article>
}
