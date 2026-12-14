import { motion, useReducedMotion } from 'motion/react'
import type { RiPauseLine } from '@remixicon/react'

/** Both glyphs share the same center, even during a rapid reversal. */
export function ToggleIcon({ icon: Icon, visible }: { icon: typeof RiPauseLine, visible: boolean }) {
  const reduced = useReducedMotion()
  return <motion.span aria-hidden="true" className="toggle-icon" initial={false}
    animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : .25, filter: visible ? 'blur(0px)' : 'blur(4px)' }}
    transition={reduced ? { duration: 0 } : { type: 'spring', duration: .3, bounce: 0 }}>
    <Icon size={22} />
  </motion.span>
}
