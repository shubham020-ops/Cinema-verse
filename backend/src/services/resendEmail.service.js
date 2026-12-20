export function createResendClient(config, request = fetch) {
  async function call(path, options = {}) {
    const response = await request('https://api.resend.com' + path, {
      ...options,
      headers: { Authorization: 'Bearer ' + config.RESEND_API_KEY, 'Content-Type': 'application/json', ...options.headers },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      const error = new Error('Resend request failed with HTTP ' + response.status)
      error.permanent = response.status >= 400 && response.status < 500 && response.status !== 429
      throw error
    }
    return response.json()
  }
  return {
    async send(message, jobKey) {
      const result = await call('/emails', {
        method: 'POST',
        headers: { 'Idempotency-Key': jobKey },
        body: JSON.stringify({ from: config.RESEND_FROM || config.EMAIL_FROM, to: [message.to],
          subject: message.subject, html: message.html, text: message.text }),
      })
      if (!result.id) throw new Error('Resend did not return an email ID')
      return { provider: 'resend', id: result.id }
    },
    async status(id) {
      const result = await call('/emails/' + encodeURIComponent(id))
      return result.last_event || 'sent'
    },
  }
}

export function deliveryStatus(event) {
  if (['delivered', 'opened', 'clicked'].includes(event)) return 'delivered'
  if (['bounced', 'complained', 'suppressed', 'failed', 'delivery_delayed'].includes(event)) return event
  return 'sent'
}
