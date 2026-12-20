import http from 'k6/http'
import { check, sleep } from 'k6'

const baseUrl = (__ENV.K6_BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '')
const maximum = Math.min(1000, Math.max(10, Number.parseInt(__ENV.K6_MAX_VUS || '50', 10) || 50))
const stages = [10, 50, 100, 250, 500, 1000].filter((target) => target <= maximum)
if (stages.at(-1) !== maximum) stages.push(maximum)

export const options = {
  stages: [...stages.map((target) => ({ duration: '30s', target })), { duration: '30s', target: 0 }],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
  },
}

export default function () {
  const response = http.get(`${baseUrl}/api/v1/movies?page=1&limit=24`, { tags: { endpoint: 'catalog' } })
  check(response, {
    'catalog returns HTTP 200': (result) => result.status === 200,
    'catalog response is JSON': (result) => result.headers['Content-Type']?.includes('application/json'),
  })
  sleep(1)
}
