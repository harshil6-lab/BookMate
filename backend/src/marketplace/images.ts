import { randomUUID } from 'node:crypto'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import jpeg from 'jpeg-js'
import png from 'pngjs'
import { HttpError } from '../utils/http.ts'
import type { ImageSlot } from './model.ts'
import { invalid } from './validation.ts'

export const maxImageBytes = 2 * 1024 * 1024
export const maxDimension = 1600
const types = { 'image/jpeg': 'jpg', 'image/png': 'png' } as const
export type ImageType = keyof typeof types
export type UploadTicket = { key: string; url: string; fields: Record<string, string>; expiresIn: number }
type MediaSlot = ImageSlot | 'before' | 'after' | 'dispute' | 'message' | 'post'
export interface MediaStore {
  authorize(owner: string, slot: MediaSlot, type: ImageType, size: number): Promise<UploadTicket>
  publish(owner: string, slot: MediaSlot, key: string): Promise<string>
  read(key: string): Promise<string>
}

export function uploadType(type: unknown): ImageType {
  return type === 'image/jpeg' || type === 'image/png' ? type : invalid('Upload a JPEG or PNG image.')
}

export function ownedUpload(owner: string, slot: MediaSlot, key: string) {
  const prefix = `uploads/${owner}/${slot}/`
  const file = key.startsWith(prefix) ? key.slice(prefix.length) : ''
  if (!/^[a-f0-9-]{36}\.(jpg|png)$/.test(file)) throw new HttpError(403, 'FORBIDDEN', 'This upload does not belong to your account and photograph slot.')
  return { key: `images/${owner}/${slot}/${file}`, type: file.endsWith('.jpg') ? 'image/jpeg' : 'image/png' } as const
}

export function normalizeImage(bytes: Uint8Array, type: ImageType): Uint8Array {
  if (!bytes.length || bytes.length > maxImageBytes) return invalid('The uploaded image exceeds the size limit.')
  const data = Buffer.from(bytes)
  try {
    if (type === 'image/jpeg') {
      if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Error()
      const image = jpeg.decode(data, { maxResolutionInMP: maxDimension ** 2 / 1e6, maxMemoryUsageInMB: 48, tolerantDecoding: false })
      if (image.width > maxDimension || image.height > maxDimension) throw new Error()
      return jpeg.encode(image, 83).data
    }
    // pngjs uses an uncapped inflater for Adam7 images. Keep only the bounded decode path.
    if (data.length < 33 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
      || data.toString('ascii', 12, 16) !== 'IHDR' || data[28] !== 0
      || data.readUInt32BE(16) > maxDimension || data.readUInt32BE(20) > maxDimension) throw new Error()
    return png.PNG.sync.write(png.PNG.sync.read(data))
  } catch { return invalid('Upload a valid JPEG or non-interlaced PNG within the dimension limit.') }
}

const s3 = new S3Client({})
export function createMediaStore(bucket: string, client = s3): MediaStore {
  return {
    async authorize(owner, slot, type, size) {
      const key = `uploads/${owner}/${slot}/${randomUUID()}.${types[type]}`
      const expiresIn = 300
      const ticket = await createPresignedPost(client, {
        Bucket: bucket, Key: key, Expires: expiresIn, Fields: { 'Content-Type': type },
        Conditions: [['content-length-range', size, size], ['eq', '$Content-Type', type]],
      })
      return { ...ticket, key, expiresIn }
    },
    async publish(owner, slot, key) {
      const target = ownedUpload(owner, slot, key)
      let result
      try { result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${maxImageBytes}` })) }
      catch (error) {
        if (error instanceof Error && ['NoSuchKey', 'NotFound', 'AccessDenied', 'InvalidRange'].includes(error.name)) return invalid('Upload the photograph before saving.')
        throw error
      }
      const fileSize = result.ContentRange ? Number(result.ContentRange.split('/').at(-1)) : result.ContentLength
      if (result.ContentType !== target.type || !fileSize || fileSize > maxImageBytes || !result.Body) {
        await result.Body?.transformToWebStream().cancel()
        return invalid('The uploaded photograph has an invalid type or size.')
      }
      const body = normalizeImage(await result.Body.transformToByteArray(), target.type)
      try {
        await client.send(new PutObjectCommand({ Bucket: bucket, Key: target.key, Body: body, ContentType: target.type, IfNoneMatch: '*' }))
      } catch (error) {
        if (!(error instanceof Error && error.name === 'PreconditionFailed')) throw error
      }
      return target.key
    },
    read(key) {
      const privateMedia = /^images\/(?:rentals|chat|community)\//.test(key)
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key,
        ...(privateMedia ? { ResponseCacheControl: 'private, no-store' } : {}) }), { expiresIn: privateMedia ? 300 : 600 })
    },
  }
}
