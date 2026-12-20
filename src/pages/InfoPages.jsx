import { legal } from '../components/auth/legalContent'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, CircleHelp, MessageCircle, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import { useWatchlist } from '../context/WatchlistContext'
import { notificationsRepository } from '../services/repositories/notificationsRepository'
import { contactRepository } from '../services/repositories/contactRepository'
import { Loader } from '../components/common/Loader'

const faqItems = [
  ['What is Cineverse?', 'Cineverse is a streaming frontend that loads its catalog and title metadata from the configured backend API.'],
  ['Do I need an account to browse?', 'Catalog browsing is public. Sign in when you want to use account features such as your saved list.'],
  ['Can I watch the full titles?', 'Playback is available when a title record includes a valid stream URL from the backend.'],
  ['How does My List work?', 'Use the plus button on a title to save it to the watchlist attached to your account.'],
  ['How do I change captions or quality?', 'Open the player settings. Available quality and subtitle tracks depend on metadata returned by the backend.'],
  ['How do I request support?', 'Use the contact form to send a message to the configured Cineverse API.'],
]

function PageIntro({ kicker, title, sub }) { return <div className="page-heading"><span className="eyebrow">{kicker}</span><h1>{title}</h1>{sub && <p>{sub}</p>}</div> }

function Notifications() {
  const { items } = useWatchlist()
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { let alive = true; notificationsRepository.getAll().then((response) => { if (!alive) return; if (response.success) setList(Array.isArray(response.data) ? response.data : response.data?.items || []); else setError(response.message) }); return () => { alive = false } }, [])
  if (!list && !error) return <Loader full label="Loading updates…" />
  const markRead = async (item) => { if (item.read || !item.id) return; const response = await notificationsRepository.markRead(item.id); if (response.success) setList((current) => current.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry)) }
  return <div className="page-top section-shell notifications-page"><PageIntro kicker="A little note from Cineverse" title={<>The latest<br /><em>and greatest.</em></>} sub="Updates from the worlds you follow." />{items.length > 0 && <div className="notification-personal"><span className="notification-dot" /><span><strong>Your list is growing.</strong><small>{items.length} {items.length === 1 ? 'title is' : 'titles are'} saved for later.</small></span><Link to="/my-list">Open your list <ArrowRight size={14} /></Link></div>}{error ? <div className="inline-error" role="alert">{error}</div> : <div className="notification-list">{list.length ? list.map((item, index) => <button key={item.id || `${item.title}-${index}`} className={`notification-item ${item.read ? 'read' : ''}`} onClick={() => markRead(item)}><span className="notification-date">{item.createdAt ? new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'}</span><span className={`notification-marker marker-${index % 3}`} /><span className="notification-content"><strong>{item.title}</strong><small>{item.description || item.message}</small><span>{item.category || 'UPDATE'}</span></span><ArrowRight size={17} /></button>) : <div className="empty-state"><h2>No updates yet</h2><p>New account and catalog updates will appear here.</p></div>}</div>}<p className="page-footnote">Updates are loaded from your Cineverse account.</p></div>
}

function About() {
  return <div className="about-page"><section className="about-hero section-shell"><span className="eyebrow">For the love of the story</span><h1>Enter the world<br /><em>of cinema.</em></h1><p>Cineverse is a place to slow down, find a story, and stay with it a little longer.</p><Link to="/movies" className="button button-primary">Find your next watch <ArrowRight size={16} /></Link><div className="about-orbit"><span>PLAY</span></div></section><section className="about-manifesto section-shell"><span className="eyebrow">Our point of view</span><h2>There’s a whole universe<br />in every story.</h2><div className="manifesto-grid"><p>We believe a good film can make a room feel bigger. A series can feel like coming home. And the right story always finds us at the right time.</p><p>Cineverse brings discovery, account features, and playback together in one cinematic streaming experience.</p></div></section><section className="about-values section-shell"><div><span>01</span><strong>Stories first</strong><p>Thoughtful picks make discovery feel personal.</p></div><div><span>02</span><strong>Room for everyone</strong><p>Different worlds, voices, and ways to watch.</p></div><div><span>03</span><strong>Made with care</strong><p>Every detail should make room for the story.</p></div></section><section className="about-bottom section-shell"><h2>Let’s find what moves you.</h2><Link to="/genres" className="text-link">Explore every genre <ArrowRight size={16} /></Link></section></div>
}

function Contact() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' })
  const [submitted, setSubmitted] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const update = (key) => (e) => { setForm((old) => ({ ...old, [key]: e.target.value })); setErrors((old) => ({ ...old, [key]: '' })) }
  const submit = async (e) => { e.preventDefault(); const next = {}; if (form.name.trim().length < 2) next.name = 'Please enter your name.'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) next.email = 'Please enter a valid email.'; if (!form.subject) next.subject = 'Choose a subject.'; if (form.message.trim().length < 12) next.message = 'Tell us a little more (at least 12 characters).'; setErrors(next); if (Object.keys(next).length) return; setSubmitting(true); setSubmitError(''); const response = await contactRepository.submit({ ...form, name: form.name.trim(), email: form.email.trim(), message: form.message.trim() }); setSubmitting(false); if (!response.success) { setSubmitError(response.message); return } setSubmitted(true); toast.success('Your message was sent.') }
  return <div className="page-top section-shell contact-page"><div className="contact-intro"><PageIntro kicker="We're all ears" title={<>Say hello.<br /><em>We’re listening.</em></>} sub="A question, a thought, or just a favorite story to share." /><div className="contact-aside"><span className="contact-icon"><MessageCircle size={20} /></span><strong>Right here, for now.</strong><p>Send your question or feedback to the Cineverse support team.</p><Link to="/faq">Visit the FAQ <ArrowRight size={15} /></Link></div></div>{submitted ? <div className="contact-success"><span>✓</span><h2>Thanks for reaching out.</h2><p>Your message has been sent to the Cineverse team.</p><button className="button button-secondary" onClick={() => { setSubmitted(false); setForm({ name: '', email: '', subject: '', message: '' }) }}>Write another message</button></div> : <form className="contact-form" onSubmit={submit} noValidate><div className="form-row"><label>Your name<input value={form.name} onChange={update('name')} aria-invalid={!!errors.name} />{errors.name && <small className="field-error">{errors.name}</small>}</label><label>Email address<input type="email" value={form.email} onChange={update('email')} aria-invalid={!!errors.email} />{errors.email && <small className="field-error">{errors.email}</small>}</label></div><label>What’s on your mind?<select value={form.subject} onChange={update('subject')} aria-invalid={!!errors.subject}><option value="">Choose a subject</option><option>Something about the catalog</option><option>My list or profile</option><option>Accessibility feedback</option><option>Something else</option></select>{errors.subject && <small className="field-error">{errors.subject}</small>}</label><label>Your message<textarea rows="5" maxLength="800" value={form.message} onChange={update('message')} aria-invalid={!!errors.message} placeholder="We’re here for the thoughtful details..." />{errors.message && <small className="field-error">{errors.message}</small>}<small className="character-count">{form.message.length}/800</small></label>{submitError && <small className="field-error" role="alert">{submitError}</small>}<button className="button button-primary" type="submit" disabled={submitting}>{submitting ? 'Sending…' : 'Send message'} <Send size={15} /></button></form>}</div>
}

function Help() {
  const [query, setQuery] = useState('')
  const matches = useMemo(() => faqItems.filter(([question, answer]) => `${question} ${answer}`.toLowerCase().includes(query.toLowerCase())), [query])
  return <div className="page-top section-shell help-page"><PageIntro kicker="Here when you need us" title={<>A little<br /><em>help?</em></>} sub="Find a quick answer, then get back to the good part." /><label className="help-search"><CircleHelp size={19} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="What can we help with?" aria-label="Search help topics" /></label><div className="help-topics"><Link to="/my-list"><strong>Saving titles</strong><span>Adding, removing, and finding saved stories.</span><ArrowRight size={16} /></Link><Link to="/profile"><strong>Profile settings</strong><span>Language, autoplay, and preferences.</span><ArrowRight size={16} /></Link><Link to="/contact"><strong>Get in touch</strong><span>Send the team a note.</span><ArrowRight size={16} /></Link></div><div className="faq-list">{matches.length ? matches.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={17} /></summary><p>{answer}</p></details>) : <p className="empty-inline">No help topics matched. Try “account” or “video”.</p>}</div></div>
}

function FAQ() { const [open, setOpen] = useState(0); return <div className="page-top section-shell faq-page"><PageIntro kicker="Good questions" title={<>The things<br /><em>you wonder.</em></>} sub="A few answers to help you feel right at home." /><div className="faq-list">{faqItems.map(([question, answer], i) => <div className={`faq-item ${open === i ? 'open' : ''}`} key={question}><button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}><span><small>0{i + 1}</small>{question}</span><ChevronDown size={17} /></button>{open === i && <p>{answer}</p>}</div>)}</div></div> }

function Legal({ page }) { const copy = legal[page]; return <div className="page-top section-shell legal-page"><PageIntro kicker={copy.kicker} title={copy.title} sub={copy.intro} /><p className="legal-updated">CINEVERSE · LAST UPDATED DECEMBER 2026</p><div className="legal-sections">{copy.sections.map(([heading, body], i) => <section key={heading}><span>0{i + 1}</span><div><h2>{heading}</h2><p>{body}</p></div></section>)}</div><div className="legal-help">Have a question? <Link to="/contact">Get in touch <ArrowRight size={14} /></Link></div></div> }

export default function InfoPages({ page }) {
  if (page === 'notifications') return <Notifications />
  if (page === 'about') return <About />
  if (page === 'contact') return <Contact />
  if (page === 'help') return <Help />
  if (page === 'faq') return <FAQ />
  return <Legal page={page} />
}
