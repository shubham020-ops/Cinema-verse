
import argon2 from 'argon2'

export async function ensureBootstrapAdmin(prisma, { email = '', password = '' } = {}) {
  const normalizedEmail = String(email).trim().toLowerCase()

  if (!normalizedEmail || !password) return null

  if (password.length < 12) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD must contain at least 12 characters')
  }

  const role = await prisma.role.findUniqueOrThrow({
    where: { name: 'SUPER_ADMIN' },
  })

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  })

  if (!existingUser) {
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 64 * 1024,
      timeCost: 3,
      parallelism: 1,
    })

    return prisma.user.create({
      data: {
        email: normalizedEmail,
        name: 'Cineverse Administrator',
        passwordHash,
        emailVerifiedAt: new Date(),
        userRoles: {
          create: { roleId: role.id },
        },
      },
    })
  }

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: existingUser.id,
        roleId: role.id,
      },
    },
    update: {},
    create: {
      userId: existingUser.id,
      roleId: role.id,
    },
  })

  return existingUser
}

