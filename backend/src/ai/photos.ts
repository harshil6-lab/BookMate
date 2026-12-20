import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { maxImageBytes, normalizeImage, ownedUpload } from '../marketplace/images.ts'
import { HttpError } from '../utils/http.ts'
import type { Photo } from './bedrock.ts'
import type { VisionSlot } from './contracts.ts'

export const photoDenied = () => new HttpError(403, 'AI_FORBIDDEN', 'This photograph or rental is unavailable to your account.')
export function listingPhoto(actor: string, slot: VisionSlot, key: string) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(actor)) throw photoDenied()
  const result = ownedUpload(actor, slot, key)
  return { key, type: result.type }
}

export function rentalPhoto(id: string, lender: string, phase: 'before' | 'after', key: string) {
  const prefix = `images/rentals/${id}/${lender}/${phase}/`
  if (!key.startsWith(prefix) || !/^[a-f0-9-]{36}\.(jpg|png)$/.test(key.slice(prefix.length))) throw photoDenied()
  return { key, type: key.endsWith('.jpg') ? 'image/jpeg' as const : 'image/png' as const }
}
export type Source = ReturnType<typeof rentalPhoto>
export function createAiPhotos(bucket: string, s3 = new S3Client({ maxAttempts: 2 })) {
  return async ({ key, type }: Source): Promise<Photo> => {
    const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${maxImageBytes}` }))
      .catch(() => { throw new HttpError(422, 'AI_PHOTO_UNAVAILABLE', 'Upload a valid photograph before analysis.') })
    const size = result.ContentRange ? Number(result.ContentRange.split('/').at(-1)) : result.ContentLength
    if (!size || size > maxImageBytes || !result.Body || result.ContentType !== type) {
      await result.Body?.transformToWebStream().cancel()
      throw new HttpError(422, 'AI_PHOTO_UNAVAILABLE', 'The photograph is invalid or too large.')
    }
    const bytes = normalizeImage(await result.Body.transformToByteArray(), type)
    return { bytes, format: type === 'image/jpeg' ? 'jpeg' : 'png' }
  }
}
