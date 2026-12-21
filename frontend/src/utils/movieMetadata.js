const DISPLAY_FIELDS = ['name', 'label', 'title', 'text', 'description', 'slug', 'value']

export function displayText(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''

  for (const field of DISPLAY_FIELDS) {
    const candidate = value[field]
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate)
  }
  return ''
}

export function displayLabels(value) {
  const values = Array.isArray(value) ? value : value == null ? [] : [value]
  return values.map(displayText).filter(Boolean)
}

export function genreLabels(item) {
  const candidates = [item?.genres, item?.genre, item?.categories, item?.category]
  return [...new Set(candidates.flatMap(displayLabels))]
}

export function genreText(item) {
  return genreLabels(item).join(', ')
}
