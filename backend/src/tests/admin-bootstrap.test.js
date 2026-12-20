import { describe, expect, it, vi } from 'vitest'
import { ensureBootstrapAdmin } from '../services/adminBootstrap.service.js'
import { rolePermissions } from '../security/rolePermissions.js'

describe('SUPER_ADMIN bootstrap', () => {
  it('creates one administrator with a password hash and SUPER_ADMIN role', async () => {
    const create = vi.fn(async ({ data }) => ({ id: 'admin-id', ...data }))
    const prisma = {
      role: { findUniqueOrThrow: vi.fn(async () => ({ id: 'super-role' })) },
      user: { findUnique: vi.fn(async () => null), create },
      userRole: { upsert: vi.fn() },
    }

    const user = await ensureBootstrapAdmin(prisma, { email: ' Admin@Example.com ', password: 'secure-bootstrap-pass-123' })

    expect(user.email).toBe('admin@example.com')
    expect(user.passwordHash).not.toBe('secure-bootstrap-pass-123')
    expect(user.passwordHash).toMatch(/^\$argon2/)
    expect(create.mock.calls[0][0].data.userRoles.create.roleId).toBe('super-role')
    expect(prisma.userRole.upsert).not.toHaveBeenCalled()
    expect(rolePermissions.SUPER_ADMIN).toEqual(expect.arrayContaining(['catalog:write', 'tmdb:import', 'media:upload', 'roles:manage']))
  })

  it('promotes an existing email idempotently without creating another account or replacing its password', async () => {
    const existing = { id: 'existing-id', email: 'admin@example.com', passwordHash: 'existing-password-hash' }
    const create = vi.fn()
    const upsert = vi.fn(async () => ({}))
    const prisma = {
      role: { findUniqueOrThrow: vi.fn(async () => ({ id: 'super-role' })) },
      user: { findUnique: vi.fn(async () => existing), create },
      userRole: { upsert },
    }

    await expect(ensureBootstrapAdmin(prisma, { email: 'ADMIN@example.com', password: 'secure-bootstrap-pass-123' })).resolves.toBe(existing)
    expect(create).not.toHaveBeenCalled()
    expect(upsert).toHaveBeenCalledWith({
      where: { userId_roleId: { userId: 'existing-id', roleId: 'super-role' } },
      update: {},
      create: { userId: 'existing-id', roleId: 'super-role' },
    })
    expect(existing.passwordHash).toBe('existing-password-hash')
  })

  it('does not create an account when bootstrap settings are absent and rejects weak bootstrap passwords', async () => {
    const findUniqueOrThrow = vi.fn()
    const prisma = { role: { findUniqueOrThrow }, user: { findUnique: vi.fn(), create: vi.fn() }, userRole: { upsert: vi.fn() } }
    await expect(ensureBootstrapAdmin(prisma, {})).resolves.toBeNull()
    expect(findUniqueOrThrow).not.toHaveBeenCalled()
    await expect(ensureBootstrapAdmin(prisma, { email: 'admin@example.com', password: 'short' })).rejects.toThrow(/at least 12 characters/)
  })
})
