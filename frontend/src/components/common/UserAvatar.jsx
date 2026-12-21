import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { apiBaseUrl } from '../../services/api/apiClient'

export function avatarImageUrl(user) {
  if (!user?.avatarKey || !apiBaseUrl) return ''
  return apiBaseUrl.replace(/\/$/, '') + '/users/me/avatar/image?v=' + encodeURIComponent(user.avatarKey.split('/').at(-1))
}

export function UserAvatar({ user }) {
  const [failed, setFailed] = useState('')
  const src = avatarImageUrl(user)
  return <span className="avatar-small">{src && failed !== src ? <img src={src} alt="" onError={() => setFailed(src)} /> :
    (user?.name || user?.displayName)?.slice(0, 1).toUpperCase() || <UserRound size={15} />}</span>
}
