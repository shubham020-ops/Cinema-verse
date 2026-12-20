import nodemailer from 'nodemailer'
import { engagementEmail } from './engagementEmail.template.js'
import { createResendClient } from './resendEmail.service.js'

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

export function createEmailSender(config) {
  const smtp = createSmtpEmailSender(config)
  const resend = config.RESEND_API_KEY ? createResendClient(config) : null
  const transport = !resend && config.EMAIL_HOST && config.EMAIL_USER && config.EMAIL_PASSWORD
    ? nodemailer.createTransport({
      host: config.EMAIL_HOST, port: config.EMAIL_PORT, secure: config.EMAIL_PORT === 465,
      auth: { user: config.EMAIL_USER, pass: config.EMAIL_PASSWORD },
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
    }) : null
  return async (data, options = {}) => {
    if (!['welcome', 'update'].includes(data.type)) return smtp(data)
    const message = { to: data.to, ...engagementEmail(data, config.FRONTEND_URL) }
    if (resend) return resend.send(message, options.jobKey || 'cineverse-' + data.type + '-' + crypto.randomUUID())
    if (!transport) throw new Error('Email delivery is not configured')
    await transport.sendMail({ from: config.EMAIL_FROM, ...message })
    return { provider: 'smtp' }
  }
}

function createSmtpEmailSender(config) {
  if (!config.EMAIL_HOST || !config.EMAIL_USER || !config.EMAIL_PASSWORD) {
    return async () => { throw new Error('SMTP is not configured for email delivery') }
  }
  const transport = nodemailer.createTransport({
    host: config.EMAIL_HOST,
    port: config.EMAIL_PORT,
    secure: config.EMAIL_PORT === 465,
    auth: { user: config.EMAIL_USER, pass: config.EMAIL_PASSWORD },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  })

  return async ({ type, to, name, token, subject, text, html, replyTo, returning = false }) => {
    const safeName = escapeHtml(name || 'there')
    if (type === 'contact') {
      const safeMessage = escapeHtml(text || '').replace(/\n/g, '<br>')
      await transport.sendMail({ from: config.EMAIL_FROM, to, replyTo, subject: subject || 'Cineverse contact message', text: text || '', html: `<p>New Cineverse contact message</p><p>${safeMessage}</p>` })
      return
    }
    const actionPath = type === 'password-reset' ? '/reset-password' : '/verify-email'
    const actionUrl = new URL(actionPath, config.FRONTEND_URL.split(',')[0].trim())
    actionUrl.searchParams.set('token', token)
    const action = type === 'password-reset' ? 'reset your password' : 'verify your email'
    await transport.sendMail({
      from: config.EMAIL_FROM,
      to,
      ...(replyTo ? { replyTo } : {}),
      subject: subject || (type === 'password-reset' ? 'Reset your Cineverse password' : 'Verify your Cineverse email'),
      text: text || `Hello ${name || 'there'}, use this one-time link to ${action}: ${actionUrl.href}\nThe link expires shortly. If you did not request this, ignore this email.`,
      html: html || `<p>Hello ${safeName},</p><p><a href="${escapeHtml(actionUrl.href)}">Continue to ${action}</a>.</p><p>If you did not request this, ignore this email.</p>`,
    })
  }
}
