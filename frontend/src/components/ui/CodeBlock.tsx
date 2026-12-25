import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export default function CodeBlock({ code, label, copyable = false }: { code: string; label?: string; copyable?: boolean }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard unavailable */ }
  }
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-bg">
      {(label || copyable) && (
        <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
          <span className="font-mono text-[11px] text-mute">{label}</span>
          {copyable && (
            <button onClick={copy} className="flex items-center gap-1 text-[11px] text-mute hover:text-ink">
              {copied ? <Check size={12} className="text-ok" /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      )}
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-slate-300">{code}</pre>
    </div>
  )
}
