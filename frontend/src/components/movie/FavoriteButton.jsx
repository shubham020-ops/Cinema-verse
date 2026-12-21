import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { favoritesRepository } from '../../services/repositories/activityRepository'

export function FavoriteButton({ id }) {
  const user = useAuth()?.user
  const [favorite, setFavorite] = useState(false)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (!user?.id) return undefined
    let alive = true
    favoritesRepository.get(id).then((response) => { if (alive && response.success) setFavorite(response.data.favorite) })
    return () => { alive = false }
  }, [id, user?.id])
  if (!user) return null
  const toggle = async () => {
    if (pending) return
    setPending(true)
    const response = favorite ? await favoritesRepository.remove(id) : await favoritesRepository.add(id)
    if (response.success) setFavorite(!favorite)
    else toast.error(response.message || 'Favorites could not be updated.')
    setPending(false)
  }
  return <button type="button" className="button button-glass" aria-pressed={favorite} disabled={pending} onClick={toggle}>
    <Heart size={17} fill={favorite ? 'currentColor' : 'none'} /> {favorite ? 'Favorited' : 'Favorite'}
  </button>
}
