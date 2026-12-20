import { readdir, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const contentTypes = { '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.jpg': 'image/jpeg' }

async function listMediaFiles(directory, relative = '') {
  const entries = await readdir(path.join(directory, relative), { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const name = path.join(relative, entry.name)
    if (entry.isDirectory()) files.push(...await listMediaFiles(directory, name))
    else if (entry.isFile() && contentTypes[path.extname(name).toLowerCase()]) files.push(name)
  }
  return files
}

export async function publishHls({ master, config, client }) {
  if (!config.STORAGE_BUCKET || !config.STORAGE_ENDPOINT || !config.STORAGE_ACCESS_KEY || !config.STORAGE_SECRET_KEY || !config.MEDIA_CDN_BASE_URL) {
    throw new Error('Object storage and a media CDN base URL must be configured')
  }
  const directory = path.dirname(master)
  const masterName = path.basename(master)
  const files = await listMediaFiles(directory)
  if (!files.includes(masterName)) throw new Error('Master playlist is missing')
  const storage = client || new S3Client({
    endpoint: config.STORAGE_ENDPOINT, region: config.STORAGE_REGION, forcePathStyle: true,
    credentials: { accessKeyId: config.STORAGE_ACCESS_KEY, secretAccessKey: config.STORAGE_SECRET_KEY },
  })
  const prefix = 'media/processed/' + randomUUID() + '/'
  const ordered = [...files.filter((file) => file !== masterName), masterName]
  try {
    for (const file of ordered) {
      const key = prefix + file.split(path.sep).join('/')
      const localFile = path.join(directory, file)
      const { size } = await stat(localFile)
      await storage.send(new PutObjectCommand({
        Bucket: config.STORAGE_BUCKET, Key: key, Body: createReadStream(localFile), ContentLength: size,
        ContentType: contentTypes[path.extname(file).toLowerCase()],
        CacheControl: 'public, max-age=31536000, immutable',
      }))
    }
  } finally {
    if (!client) storage.destroy()
  }
  return { prefix, url: config.MEDIA_CDN_BASE_URL.replace(/\/$/, '') + '/' + prefix + encodeURIComponent(masterName) }
}
