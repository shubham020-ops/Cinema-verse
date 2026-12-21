import { useCallback, useEffect, useRef, useState } from 'react'

export function uniqueTitles(items, seen = new Set()) {
  return items.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function usePagedCatalog(loadPage, sessionKey, { randomize = false, enabled = true } = {}) {
  const session = useRef(null)
  const [state, setState] = useState({ items: [], loading: false, hasMore: false, error: '' })
  const load = useCallback(async () => {
    const s = session.current
    if (!s || s.busy || s.done) return
    s.busy = true
    setState((old) => ({ ...old, loading: true, error: '', errorCode: undefined }))
    const page = s.next
    try {
      const response = await s.load(page, s.controller.signal)
      if (session.current !== s || s.controller.signal.aborted) return
      if (!response.success) throw Object.assign(new Error(response.message || 'Unable to load titles.'), { code: response.code })
      const data = response.data || {}
      const total = Math.min(500, Math.max(0, Number(data.totalPages) || 0))
      s.visited.add(page)
      const fresh = uniqueTitles(Array.isArray(data.items) ? data.items : [], s.seen)
      const remaining = Array.from({ length: total }, (_, index) => index + 1).filter((n) => !s.visited.has(n))
      const preferred = s.randomize ? remaining.filter((n) => n <= 20) : []
      s.next = preferred.length ? preferred[Math.floor(Math.random() * preferred.length)] : remaining[0]
      s.done = !s.next
      setState((old) => ({ items: [...old.items, ...(s.randomize ? shuffle(fresh) : fresh)], loading: false, hasMore: !s.done, error: '' }))
    } catch (error) {
      if (session.current === s && !s.controller.signal.aborted) setState((old) => ({ ...old, loading: false, hasMore: true, error: error.message || 'Unable to load titles.', errorCode: error.code }))
    } finally { s.busy = false }
  }, [])
  useEffect(() => {
    const s = { load: loadPage, controller: new window.AbortController(), seen: new Set(), visited: new Set(), next: 1, busy: false, done: !enabled, randomize }
    session.current = s
    setState({ items: [], loading: false, hasMore: false, error: '' })
    if (enabled) load()
    return () => { s.controller.abort(); if (session.current === s) session.current = null }
    // The session key identifies the request parameters used by loadPage.
  }, [sessionKey, enabled, randomize, load])
  return { ...state, load }
}

export function useLoadSentinel(load, enabled) {
  const ref = useRef(null)
  useEffect(() => {
    if (!enabled || !ref.current || typeof window.IntersectionObserver === 'undefined') return undefined
    const observer = new window.IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) load() }, { rootMargin: '250px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [load, enabled])
  return ref
}

