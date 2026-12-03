// Prepares a photo in the browser before it is uploaded through POST /api/media (Marketplace Admin image controls).
// - Accepts JPG, PNG and WebP (phones convert HEIC to JPG when the picker asks for these types).
// - Turns the photo upright (EXIF orientation), scales it down to `maxWidth`, re-encodes it as WebP (JPEG where the
//   browser can't write WebP) and drops EXIF metadata such as GPS location.
// - Makes the smaller copies a slot asks for (`srcSet`), so phones download less.
// The API still checks every file itself (type from its first bytes, size limit, pixel size); this only saves bytes.
import { api } from '../api'

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ACCEPT_ATTR = ACCEPTED_TYPES.join(',')
const UPLOAD_LIMIT = 10 * 1024 * 1024 // The API's limit per image.
const INPUT_LIMIT = 40 * 1024 * 1024  // Larger originals are fine: they are scaled down here first.

export class ImageCheckError extends Error {}

export type PreparedImage = {
  main: Blob
  width: number
  height: number
  variants: { blob: Blob; width: number }[]
  /** Local object URL for the preview. Call `release` when it is no longer shown. */
  previewUrl: string
  release: () => void
}

export type UploadedImage = { url: string; width: number; height: number; variants: { url: string; width: number }[] }

type Options = { minWidth?: number; maxWidth?: number; variantWidths?: number[]; quality?: number }

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { /* fall back to <img> below */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally { URL.revokeObjectURL(url) }
}

const sizeOf = (src: ImageBitmap | HTMLImageElement) => 'naturalWidth' in src ? { width: src.naturalWidth, height: src.naturalHeight } : { width: src.width, height: src.height }

function encode(src: ImageBitmap | HTMLImageElement, width: number, height: number, quality: number, keepAlpha: boolean): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new ImageCheckError('This browser can’t prepare images. Try another browser.'))
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, width, height)
  const toBlob = (type: string, q?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q))
  return (async () => {
    const webp = await toBlob('image/webp', quality)
    if (webp && webp.type === 'image/webp') return webp
    // Older Safari writes PNG when asked for WebP. Keep transparency as PNG, otherwise use JPEG.
    const fallback = keepAlpha ? await toBlob('image/png') : await toBlob('image/jpeg', Math.min(0.92, quality + 0.04))
    if (!fallback) throw new ImageCheckError('This image could not be prepared. Try another file.')
    return fallback
  })()
}

/** Checks and optimizes a picked file. Throws ImageCheckError with a message an admin can act on. */
export async function prepareImage(file: File, { minWidth = 0, maxWidth = 2400, variantWidths = [], quality = 0.86 }: Options = {}): Promise<PreparedImage> {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new ImageCheckError('Use a JPG, PNG or WebP image.')
  if (file.size > INPUT_LIMIT) throw new ImageCheckError('This file is larger than 40 MB. Choose a smaller image.')
  let src: ImageBitmap | HTMLImageElement
  try { src = await decode(file) } catch { throw new ImageCheckError('This image could not be opened. Save it again as JPG, PNG or WebP and retry.') }
  try {
    const { width: w0, height: h0 } = sizeOf(src)
    if (!w0 || !h0) throw new ImageCheckError('This image could not be opened.')
    if (w0 < minWidth) throw new ImageCheckError(`This image is ${w0} px wide. Use one at least ${minWidth} px wide so it stays sharp on large screens.`)
    const scale = Math.min(1, maxWidth / w0)
    const width = Math.round(w0 * scale), height = Math.round(h0 * scale)
    const keepAlpha = file.type === 'image/png'
    let main = await encode(src, width, height, quality, keepAlpha)
    // Already small and in a web format: keep the original when re-encoding would not help.
    if (scale === 1 && file.size <= main.size && file.size <= UPLOAD_LIMIT && file.type !== 'image/jpeg') main = file
    if (main.size > UPLOAD_LIMIT) throw new ImageCheckError('This image is still larger than 10 MB after optimizing. Choose a smaller image.')
    const variants: PreparedImage['variants'] = []
    for (const vw of [...new Set(variantWidths)].filter((x) => x < width).sort((a, b) => a - b))
      variants.push({ blob: await encode(src, vw, Math.round(height * (vw / width)), quality, keepAlpha), width: vw })
    const previewUrl = URL.createObjectURL(main)
    return { main, width, height, variants, previewUrl, release: () => URL.revokeObjectURL(previewUrl) }
  } finally { if ('close' in src) src.close() }
}

const asFile = (blob: Blob, name: string) => blob instanceof File ? blob : new File([blob], name, { type: blob.type })

/** Uploads the optimized image and its smaller copies. The pixel size the API measured wins over the browser's. */
export async function uploadPrepared(p: PreparedImage): Promise<UploadedImage> {
  const main = await api.media.upload(asFile(p.main, 'image'))
  const variants = []
  for (const v of p.variants) variants.push({ url: (await api.media.upload(asFile(v.blob, `image-${v.width}`))).url as string, width: v.width })
  return { url: main.url, width: main.width || p.width, height: main.height || p.height, variants }
}
