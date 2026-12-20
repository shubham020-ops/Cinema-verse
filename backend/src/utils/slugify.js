export function slugify(value) {
  return String(value).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 160)
}

export function titleSlug(value, suffix) {
  const base = slugify(value) || 'title'
  return `${base}-${suffix}`.slice(0, 180)
}
