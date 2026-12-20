import { createRequire } from 'node:module'

const require = createRequire('/app/package.json')
const { Pool } = require('pg')
const { PrismaPg } = require('@prisma/adapter-pg')
const { PrismaClient } = require('/app/src/generated/prisma/client.js')
export const Redis = require('ioredis')
export const { Queue, Worker } = require('bullmq')
export const express = require('express')

export function createDatabase() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 })
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool), log: [{ emit: 'event', level: 'query' }] })
  return { pool, prisma }
}
