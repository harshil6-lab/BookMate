import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Book } from './catalog'
import { getMedia } from './listingDetails'
import { DetailPhoto } from './InspectionViewer'
import { CoverFallback } from './ui'

export default function BookModel({ book }: { book: Book }) {
  const host = useRef<HTMLDivElement>(null)
  const renderAngle = useRef<((angle: number) => void) | null>(null)
  const [angle, setAngle] = useState(-24)
  const [unavailable, setUnavailable] = useState(false)
  const media = getMedia(book)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) } catch { setUnavailable(true); return }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.domElement.setAttribute('aria-hidden', 'true')
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50)
    camera.position.set(0, 0, 5.8)
    const canvas = document.createElement('canvas')
    canvas.width = 512; canvas.height = 720
    const ctx = canvas.getContext('2d')
    let texture: THREE.CanvasTexture | undefined
    if (ctx) {
      const light = book.id === 'habits' || book.id === 'money'
      ctx.fillStyle = book.cover; ctx.fillRect(0, 0, 512, 720)
      ctx.strokeStyle = light ? '#332619' : '#d8bf8a'
      ctx.lineWidth = 3; ctx.strokeRect(24, 24, 464, 672); ctx.strokeRect(34, 34, 444, 652)
      ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = 'center'; ctx.font = 'bold 56px Georgia'
      const lines: string[] = []
      for (const word of book.title.split(' ')) {
        const last = lines.at(-1)
        if (last && ctx.measureText(`${last} ${word}`).width < 400) lines[lines.length - 1] = `${last} ${word}`
        else lines.push(word)
      }
      lines.forEach((line, index) => ctx.fillText(line, 256, 245 + 67 * index, 400))
      ctx.font = '28px Georgia'; ctx.fillText(book.author, 256, 565, 385)
      texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace
    }
    const cover = new THREE.MeshStandardMaterial({ color: book.cover, roughness: 0.8 })
    const pages = new THREE.MeshStandardMaterial({ color: '#eee1c9', roughness: 1 })
    const front = new THREE.MeshStandardMaterial({ map: texture, color: texture ? '#ffffff' : book.cover, roughness: 0.8 })
    const geometry = new THREE.BoxGeometry(1.42, 2.03, 0.24)
    const spine = cover.clone()
    const back = cover.clone()
    const edges = pages.clone()
    const model = new THREE.Mesh(geometry, [edges, spine, pages, pages, front, back])
    model.rotation.x = 0.14
    const light = new THREE.DirectionalLight('#fff1d7', 2.2)
    light.position.set(3, 4, 5)
    scene.add(model, light, new THREE.AmbientLight('#ffffff', 1.5))
    const display = () => renderer.render(scene, camera)
    const loader = new THREE.TextureLoader()
    const textures: THREE.Texture[] = []
    let disposed = false
    for (const [src, material] of [[media?.front, front], [media?.back, back], [media?.spine, spine], [media?.edges, edges]] as const) {
      if (!src) continue
      textures.push(loader.load(src, image => {
        if (disposed) return
        image.colorSpace = THREE.SRGBColorSpace
        material.map = image
        material.color.set('#ffffff')
        material.needsUpdate = true
        display()
      }, undefined, () => { /* retain the illustrated surface if a photo fails */ }))
    }
    const loseContext = (event: Event) => { event.preventDefault(); setUnavailable(true) }
    renderer.domElement.addEventListener('webglcontextlost', loseContext)
    renderAngle.current = value => { model.rotation.y = THREE.MathUtils.degToRad(value); renderer.render(scene, camera) }
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = element
      if (!width || !height) return
      camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height)
      renderer.render(scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element); resize()
    return () => {
      observer.disconnect(); renderAngle.current = null; geometry.dispose()
      disposed = true
      renderer.domElement.removeEventListener('webglcontextlost', loseContext)
      for (const material of [cover, pages, front, spine, back, edges]) material.dispose()
      for (const image of textures) image.dispose()
      texture?.dispose(); renderer.dispose(); renderer.domElement.remove()
    }
  }, [book, media, unavailable])

  useEffect(() => { renderAngle.current?.(angle) }, [angle, book])

  if (unavailable) return <div className="text-center"><div className="grid h-50 place-items-center overflow-hidden rounded-md" style={{ backgroundColor: book.tint }}>{media?.front ? <DetailPhoto src={media.front} label="Front cover" className="h-full min-h-0 w-auto object-contain"/> : <CoverFallback title={book.title} />}</div><p className="mt-2 text-sm text-muted">3D is unavailable on this device.</p></div>
  return <div><div ref={host} className="h-54 overflow-hidden rounded-md" style={{ backgroundColor: book.tint }} />
    <label className="mt-2 flex min-h-11 items-center gap-3 text-sm font-medium text-forest">Rotate book<input className="h-11 min-w-0 flex-1 accent-forest" type="range" min={-180} max={180} value={angle} onChange={event => setAngle(Number(event.target.value))} /></label></div>
}
