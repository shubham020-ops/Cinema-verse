import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { watchlistRepository } from '../services/repositories/watchlistRepository'
import { useAuth } from './AuthContext'

const WatchlistContext = createContext(null)
function readList(response) {
  return Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.items) ? response.data.items : []
}

export function WatchlistProvider({ children }) {
  const auth = useAuth()
  const userId = auth?.user?.id
  const authLoading = auth?.loading ?? false
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const itemsRef = useRef([])
  const pending = useRef(new Set())
  const generation = useRef(0)
  const replaceItems = useCallback((next) => {
    itemsRef.current = next
    setItems(next)
  }, [])

  useEffect(() => {
    const current = ++generation.current
    if (authLoading) return undefined
    replaceItems([])
    pending.current = new Set()
    if (!userId) {
      setLoading(false)
      return undefined
    }
    setLoading(true)
    watchlistRepository.getAll().then((response) => {
      if (generation.current !== current) return
      replaceItems(response.success ? readList(response) : [])
      setLoading(false)
    }).catch(() => {
      if (generation.current === current) setLoading(false)
    })
    return () => { generation.current += 1 }
  }, [authLoading, userId, replaceItems])

  const change = useCallback(async (title, removeOnly = false) => {
    if (!userId) {
      const response = { success: false, data: null, status: 401, message: 'Sign in to manage your watchlist.' }
      toast.error(response.message)
      return response
    }
    const id = title.id
    if (!id || loading || pending.current.has(id)) return { success: false, message: 'Please wait for your list to finish updating.' }
    const existing = itemsRef.current.find((item) => item.id === id)
    if (removeOnly && !existing) return { success: true, data: null }
    const current = generation.current
    pending.current.add(id)
    replaceItems(existing ? itemsRef.current.filter((item) => item.id !== id) : [...itemsRef.current, title])
    let response
    try {
      response = existing ? await watchlistRepository.remove(id) : await watchlistRepository.add(id)
    } catch {
      response = { success: false, message: 'Unable to update your watchlist.' }
    }
    if (generation.current === current) {
      pending.current.delete(id)
      if (!response.success) {
        replaceItems(existing
          ? (itemsRef.current.some((item) => item.id === id) ? itemsRef.current : [...itemsRef.current, existing])
          : itemsRef.current.filter((item) => item.id !== id))
        toast.error(response.message || 'Unable to update your watchlist.')
      }
    }
    return response
  }, [userId, loading, replaceItems])

  const toggle = useCallback((title) => change(title), [change])
  const remove = useCallback((id) => change({ id }, true), [change])
  const value = useMemo(() => ({ items, loading, toggle, remove, has: (id) => items.some((item) => item.id === id) }), [items, loading, toggle, remove])
  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>
}

export const useWatchlist = () => useContext(WatchlistContext)
