import { createContext, ReactNode, useContext, useEffect, useState } from 'react'
import { MotionConfig } from 'framer-motion'

const KEY = 'cg_reduce_motion'
const Ctx = createContext<{ reduceMotion: boolean; setReduceMotion: (v: boolean) => void }>({ reduceMotion: false, setReduceMotion: () => {} })

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [reduceMotion, set] = useState(() => localStorage.getItem(KEY) === '1')
  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', reduceMotion) }, [reduceMotion])
  const setReduceMotion = (v: boolean) => { set(v); v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY) }
  return (
    <Ctx.Provider value={{ reduceMotion, setReduceMotion }}>
      <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>{children}</MotionConfig>
    </Ctx.Provider>
  )
}
export const usePrefs = () => useContext(Ctx)
