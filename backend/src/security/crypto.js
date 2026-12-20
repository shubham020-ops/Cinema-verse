import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export function randomToken(bytes = 32) { return randomBytes(bytes).toString('base64url') }
export function sha256(value) { return createHash('sha256').update(value).digest('hex') }
export function keyedHash(value, secret) { return createHmac('sha256', secret).update(value).digest('hex') }

export function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}
