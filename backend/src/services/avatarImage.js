import sharp from 'sharp'

const formats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'heif' }
export const avatarMimeTypes = Object.keys(formats)
export const avatarMaxBytes = 5 * 1024 * 1024

export async function prepareAvatar(bytes, contentType) {
  const invalid = () => Object.assign(new Error('Choose a valid JPEG, PNG, WebP or AVIF image.'), { status: 422, code: 'AVATAR_INVALID' })
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > avatarMaxBytes || !formats[contentType]) throw invalid()
  try {
    const image = sharp(bytes, { limitInputPixels: 25000000, failOn: 'error', animated: false })
    const metadata = await image.metadata()
    if (metadata.format !== formats[contentType] || (contentType === 'image/avif' && metadata.compression !== 'av1') || (metadata.pages || 1) > 1) throw invalid()
    return await image.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
  } catch { throw invalid() }
}
