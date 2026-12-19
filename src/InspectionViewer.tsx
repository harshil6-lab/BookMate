import { BookOpen, Expand, Hand, ImageOff, Minus, Plus, RotateCcw, Scan, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import type { Book } from './catalog'
import { getMedia, isSample } from './listingDetails'
import { Action } from './publicUi'
import { IconButton } from './ui'

export function DetailPhoto({ src, label, className = '' }: { src: string; label: string; className?: string }) {
  const [failed, setFailed] = useState<string>()
  return failed === src ? <span role="img" aria-label={`${label}: image unavailable`} className={`${className} grid place-items-center bg-mosswash text-forest`}><ImageOff size={25}/></span>
    : <img src={src} alt={label} draggable={false} onError={() => setFailed(src)} className={className}/>
}

const views = [['Front', -18, -7], ['Back', 164, -7], ['Spine', 75, -6], ['Page edges', -76, -11]] as const
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const is3d = () => typeof CSS !== 'undefined' && CSS.supports('transform-style', 'preserve-3d') && CSS.supports('perspective', '700px')
const coverFace = 'absolute inset-0 overflow-hidden rounded-sm border border-black/25 bg-(--cover) text-(--cover-ink) [backface-visibility:hidden]'
const paper = 'bg-[repeating-linear-gradient(90deg,#f5ecda_0px,#f5ecda_2px,#c9baa0_3px)]'

function FullViewport({ children, close }: { children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog?.showModal()
    return () => { dialog?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus() }
  }, [])
  return <dialog ref={ref} aria-label="Fullscreen inspection" onCancel={event => { event.preventDefault(); close() }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-auto bg-paper px-3 pb-4 text-forest sm:px-6">
    <div className="flex min-h-13 items-center justify-between"><h2 className="font-editorial text-xl font-semibold">Fullscreen inspection</h2><IconButton label="Exit fullscreen" onClick={close}><X size={19}/></IconButton></div>{children}
  </dialog>
}

export default function InspectionViewer({ book }: { book: Book }) {
  const media = getMedia(book)
  const [pose, setPose] = useState({ yaw: -18, pitch: -7, zoom: 1 })
  const [active, setActive] = useState<string>('Front')
  const [large, setLarge] = useState(false)
  const [native, setNative] = useState(false)
  const [dragging, setDragging] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const points = useRef(new Map<number, { x: number; y: number }>())
  const support = is3d()
  const paperback = book.binding === 'Paperback'
  const setView = (view: typeof views[number]) => { setActive(view[0]); setPose(p => ({ ...p, yaw: view[1], pitch: view[2] })) }
  const zoom = (amount: number) => setPose(p => ({ ...p, zoom: clamp(p.zoom + amount, .72, 1.62) }))
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); setDragging(true)
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = points.current.get(event.pointerId)
    if (!current) return
    const previous = [...points.current.values()]
    const next = { x: event.clientX, y: event.clientY }
    points.current.set(event.pointerId, next)
    const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
    if (previous.length === 2) {
      const [a, b] = [...points.current.values()]
      const ratio = distance(a, b) / Math.max(1, distance(previous[0], previous[1]))
      setPose(p => ({ ...p, zoom: clamp(p.zoom * ratio, .72, 1.62) }))
    } else if (previous.length === 1) {
      setActive('')
      setPose(p => ({ ...p, yaw: (p.yaw + (next.x - current.x) * .62) % 360, pitch: clamp(p.pitch - (next.y - current.y) * .32, -45, 45) }))
    }
  }
  const endPointer = (event: PointerEvent<HTMLDivElement>) => { points.current.delete(event.pointerId); if (!points.current.size) setDragging(false) }
  const proportions = book.dimensions
  const depth = (paperback ? 1.35 : 1.9) * (media?.thickness ?? 1)
  const physicalDepth = proportions ? `clamp(.2rem, ${proportions.depthCm / proportions.heightCm * 79}cqh, 6rem)` : `${depth}rem`
  const attrs = { '--cover': book.cover, '--cover-ink': book.coverInk, '--depth': physicalDepth, '--half': 'calc(var(--depth) / 2)',
    aspectRatio: proportions ? clamp(proportions.widthCm / proportions.heightCm, .25, 1.6) : .68 } as CSSProperties
  async function fullscreen() {
    if (document.fullscreenElement) { await document.exitFullscreen(); setNative(false); return }
    const host = stage.current
    if (host?.requestFullscreen) {
      try { await host.requestFullscreen(); setNative(true); host.addEventListener('fullscreenchange', () => { if (document.fullscreenElement !== host) setNative(false) }, { once: true }); return } catch { /* embedded browsers may deny native fullscreen */ }
    }
    setLarge(true)
  }
  const renderStage = (expanded = false) => <div ref={expanded ? undefined : stage} className={`relative isolate overflow-hidden rounded-xl border border-rule bg-[#eee7d8] text-forest fullscreen:rounded-none ${expanded ? 'h-[max(17rem,calc(100dvh_-_8rem))]' : native ? 'h-dvh' : 'h-80 sm:h-[26rem] lg:h-[28rem]'}`}>
    <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_46%_30%,#f9f5e8,transparent_75%)]"/>
    <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-md border border-rule bg-paper px-3 py-2 text-xs font-bold uppercase tracking-wider"><Scan size={15}/>{support ? '3D inspection' : 'Cover preview'}</div>
    {!expanded && <IconButton className="absolute top-2 right-2 z-10 bg-paper shadow-sm" label={native ? 'Exit fullscreen' : 'Fullscreen inspection'} onClick={() => void fullscreen()}>{native ? <X size={19}/> : <Expand size={18}/>}</IconButton>}
    <div role="group" aria-label="Interactive book model" aria-describedby={expanded ? 'inspect-expanded-help' : 'inspect-help'} tabIndex={0} onPointerDown={support ? pointerDown : undefined} onPointerMove={pointerMove} onPointerUp={endPointer} onPointerCancel={endPointer} onLostPointerCapture={endPointer}
      onKeyDown={event => {
        if (!support || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', '=', 'Home'].includes(event.key)) return
        event.preventDefault()
        if (event.key === 'Home') { setView(views[0]); setPose(p => ({ ...p, zoom: 1 })); return }
        if (['+', '=', '-'].includes(event.key)) { zoom(event.key === '-' ? -.15 : .15); return }
        setActive(''); setPose(p => ({ ...p, yaw: (p.yaw + (event.key === 'ArrowLeft' ? -15 : event.key === 'ArrowRight' ? 15 : 0)) % 360, pitch: clamp(p.pitch + (event.key === 'ArrowUp' ? -6 : event.key === 'ArrowDown' ? 6 : 0), -45, 45) }))
      }}
      className={`absolute inset-x-0 top-12 bottom-16 grid select-none place-items-center [container-type:size] focus-visible:-outline-offset-4 ${support ? `touch-none [perspective:950px] ${dragging ? 'cursor-grabbing' : 'cursor-grab'}` : ''}`}>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-[9%] h-6 w-[34%] rounded-[50%] bg-[#332718]/35 blur-lg"/>
      {!support ? <div className="grid h-[76%] w-40 place-items-center overflow-hidden rounded-md bg-forest text-paper">{media?.front ? <DetailPhoto src={media.front} label="Front cover" className="size-full object-cover"/> : <span className="px-4 text-center font-editorial">{book.title}</span>}</div> :
        <div aria-hidden="true" style={{ ...attrs, transform: `rotateX(${pose.pitch}deg) rotateY(${pose.yaw}deg) scale(${pose.zoom})` }} className={`relative h-[79%] max-h-[27rem] max-w-[85%] [transform-style:preserve-3d] ${dragging ? '' : 'motion-safe:transition-transform motion-safe:duration-300'}`}>
          <div className={`${coverFace} [transform:translateZ(var(--half))] ${paperback ? 'shadow-[inset_3px_0_5px_#0003]' : 'border-2'}`}>
            {media?.front ? <DetailPhoto src={media.front} label="Front cover texture" className="size-full object-fill"/> : <div className="m-[6%] flex h-[91%] flex-col items-center justify-around border border-current px-2 text-center"><p className="font-editorial text-lg leading-tight font-bold [overflow-wrap:anywhere] sm:text-2xl">{book.title}</p><BookOpen size={32}/><p className="text-sm font-medium">{book.author}</p></div>}
          </div>
          <div className={`${coverFace} [transform:rotateY(180deg)_translateZ(var(--half))]`}>
            {media?.back ? <DetailPhoto src={media.back} label="Back cover texture" className="size-full object-fill"/> : <div className="m-[7%] space-y-3 border border-current p-2 font-editorial"><p className="font-semibold">{book.title}</p><p className="text-sm leading-snug">Back cover image not provided</p></div>}
          </div>
          <div className="absolute inset-y-0 right-full grid w-(--depth) origin-right place-items-center overflow-hidden border border-black/25 bg-(--cover) text-(--cover-ink) [transform:translateZ(var(--half))_rotateY(-90deg)]">
            {media?.spine ? <DetailPhoto src={media.spine} label="Spine texture" className="size-full object-fill"/> : <span className="line-clamp-1 max-h-[85%] font-editorial text-xs font-bold [writing-mode:vertical-rl]">{book.title}</span>}
          </div>
          <div className={`absolute left-full w-(--depth) origin-left overflow-hidden border-x border-black/15 [transform:translateZ(var(--half))_rotateY(90deg)] ${paper} ${paperback ? 'inset-y-px' : 'inset-y-1'}`}>{media?.edges && <DetailPhoto src={media.edges} label="Page edge texture" className="size-full object-fill"/>}</div>
          <div className={`absolute inset-x-px top-0 h-(--depth) origin-top [transform:translateZ(var(--half))_rotateX(-90deg)] ${paper}`}/>
          <div className={`absolute inset-x-px bottom-0 h-(--depth) origin-bottom [transform:translateZ(var(--half))_rotateX(90deg)] ${paper}`}/>
        </div>}
    </div>
    <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-center justify-between gap-1 sm:inset-x-3 sm:bottom-3">
      <p id={expanded ? 'inspect-expanded-help' : 'inspect-help'} className="flex items-center gap-1.5 rounded-md bg-paper px-2 py-1 text-sm text-forest"><Hand size={15}/>{support ? 'Drag to rotate' : '3D not supported'}<span className="sr-only">. Use arrow keys to rotate, plus or minus to zoom, and Home to reset. Pinch to zoom on touch screens.</span></p>
      <div className="flex rounded-lg border border-rule bg-paper" aria-label="Inspection controls">
        <IconButton label="Zoom out" disabled={!support || pose.zoom <= .72} className="disabled:opacity-40" onClick={() => zoom(-.15)}><Minus size={17}/></IconButton>
        <IconButton label="Zoom in" disabled={!support || pose.zoom >= 1.62} className="disabled:opacity-40" onClick={() => zoom(.15)}><Plus size={17}/></IconButton>
        <IconButton label="Reset view" disabled={!support} onClick={() => { setPose({ yaw: -18, pitch: -7, zoom: 1 }); setActive('Front') }}><RotateCcw size={17}/></IconButton>
      </div>
    </div>
    {native && <div className="absolute inset-x-0 top-14 flex justify-center"><div className="flex flex-wrap gap-1 rounded-lg bg-paper p-1">{presets()}</div></div>}
  </div>
  const presets = () => views.map(view => <Action key={view[0]} variant={active === view[0] ? 'primary' : 'secondary'} aria-pressed={active === view[0]} disabled={!support} className="flex-1 whitespace-nowrap px-2.5" onClick={() => setView(view)}>{view[0]}</Action>)
  return <>
    {renderStage()}
    <div role="group" aria-label="Book sides" className="mt-2.5 flex flex-wrap gap-2">{presets()}</div>
    <p className="mt-2 text-sm text-muted">{isSample(book) ? 'Illustrative sample textures. See the separate condition gallery below.' : media?.front ? 'Uploaded photographs are used where available; unphotographed surfaces are illustrative.' : 'Illustrative model. No cover photographs were supplied for this copy.'}</p>
    {large && <FullViewport close={() => setLarge(false)}>{renderStage(true)}<div className="mt-3 flex flex-wrap gap-2">{presets()}</div></FullViewport>}
  </>
}
