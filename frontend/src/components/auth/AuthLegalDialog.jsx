import { useEffect, useRef } from 'react'
import { legal } from './legalContent'

export function AuthLegalDialog({ page, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
  }, [])
  const copy = legal[page]
  return <dialog ref={ref} className="auth-legal-dialog" onClose={onClose} aria-label={page === 'terms' ? 'Terms' : 'Privacy Policy'}>
    <h2>{page === 'terms' ? 'Terms' : 'Privacy Policy'}</h2>
    <p>{copy.intro}</p>
    {copy.sections.map(([heading, body]) => <section key={heading}><h3>{heading}</h3><p>{body}</p></section>)}
    <button type="button" className="button button-secondary" onClick={() => ref.current.close()}>Close</button>
  </dialog>
}

