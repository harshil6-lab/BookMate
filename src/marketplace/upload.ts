import type { ImageSlot } from '../../backend/src/marketplace/model'
type UploadSlot = ImageSlot | 'before' | 'after' | 'dispute'

type Request = (path: `/${string}`, init?: RequestInit) => Promise<unknown>

export async function uploadImage(request: Request, slot: UploadSlot, blob: Blob, path: `/${string}` = '/me/uploads', signal?: AbortSignal) {
  const ticket = await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot, contentType: blob.type, size: blob.size }) }) as { url: string; fields: Record<string, string>; key: string }
  const form = new FormData()
  for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value)
  form.append('file', blob)
  const result = await fetch(ticket.url, { method: 'POST', body: form, credentials: 'omit', redirect: 'error', signal })
  if (!result.ok) throw new Error('The photograph could not be uploaded. Try again.')
  return ticket.key
}

export async function prepareJpeg(source: string | File): Promise<Blob> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    const picture = new Image()
    picture.src = url
    await picture.decode()
    const scale = Math.min(1, 1000 / Math.max(picture.naturalWidth, picture.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser cannot prepare image previews.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(picture, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Could not prepare that photograph.'))
    }, 'image/jpeg', .82))
  } finally { if (typeof source !== 'string') URL.revokeObjectURL(url) }
}
