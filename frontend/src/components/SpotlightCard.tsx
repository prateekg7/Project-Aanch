import type {PropsWithChildren, PointerEvent} from 'react'

// Uses the pointer-relative radial spotlight pattern from HextaUI's Spotlight Card on 21st.
export default function SpotlightCard({label, children}:PropsWithChildren<{label:string}>) {
  function move(event:PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse') return
    const card = event.currentTarget
    const bounds = card.getBoundingClientRect()
    card.style.setProperty('--spot-x', (event.clientX - bounds.left) + 'px')
    card.style.setProperty('--spot-y', (event.clientY - bounds.top) + 'px')
  }
  return <section className="priorities spotlight-grid" aria-label={label} onPointerMove={move}>{children}</section>
}
