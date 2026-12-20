function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

export function engagementEmail({ type, name, returning, titles = [] }, frontendUrl) {
  const origin = new URL(frontendUrl.split(',')[0].trim())
  const home = new URL('/', origin).href
  const logo = new URL('/cineverse-email-mark.png', origin).href
  const list = new URL('/my-list', origin).href
  const update = type === 'update'
  const heading = update ? 'Your Cineverse updates' : returning ? 'Welcome back to Cineverse' : 'Welcome to Cineverse'
  const intro = update ? 'Here is what changed in your saved collection.' :
    returning ? 'Your Cineverse session has started.' : 'Your Cineverse account is ready.'
  const detail = update ? 'Open My List to explore the latest changes.' : 'Explore movies and TV shows, save titles to My List, and pick up where you left off.'
  const entries = update ? titles.slice(0, 12).map((item) => ({
    title: String(item.title || 'Saved title').slice(0, 240),
    description: String(item.description || '').slice(0, 180),
  })) : []
  const target = update ? list : home
  const text = [`Hello ${name || 'there'},`, intro, detail,
    ...entries.map((item) => `• ${item.title}${item.description ? ' — ' + item.description : ''}`),
    `Visit Cineverse: ${target}`].join('\n\n')
  const cards = entries.map((item) => `<tr><td style="padding:12px 0;border-bottom:1px solid #34343e"><strong style="color:#fff">${escapeHtml(item.title)}</strong><br><span style="color:#c1c1ca;font-size:14px">${escapeHtml(item.description)}</span></td></tr>`).join('')
  const html = `<!doctype html><html><body style="margin:0;background:#101116;font-family:Arial,sans-serif;color:#fff">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#20212a;border-radius:12px"><tr><td style="padding:28px">
      <table role="presentation" cellspacing="0" cellpadding="0"><tr><td><img src="${escapeHtml(logo)}" width="38" height="38" alt="Cineverse" style="display:block;border:0"></td>
      <td style="padding-left:10px;font-weight:bold;letter-spacing:2px;color:#fff">CINE<span style="color:#ff4560">VERSE</span></td></tr></table>
      <h1 style="font-size:26px;line-height:1.25;color:#fff;margin:26px 0 16px">${escapeHtml(heading)}</h1>
      <p style="color:#e1e1e8;line-height:1.6">Hello ${escapeHtml(name || 'there')},</p>
      <p style="color:#e1e1e8;line-height:1.6">${escapeHtml(intro)} ${escapeHtml(detail)}</p>
      ${cards ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${cards}</table>` : ''}
      <p style="margin:24px 0"><a href="${escapeHtml(target)}" style="background:#e50924;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${update ? 'Open My List' : 'Visit Cineverse'}</a></p>
      ${update ? '<p style="color:#aaaab5;font-size:12px;line-height:1.5">Manage release updates in your Cineverse profile preferences.</p>' : ''}
    </td></tr></table></td></tr></table></body></html>`
  return { subject: heading, text, html }
}
