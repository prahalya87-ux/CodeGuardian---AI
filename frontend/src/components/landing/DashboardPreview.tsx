import { Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'

// Illustrative demo data only — not from any real scan.
const debt = [
  { m: 'Jan', v: 62 }, { m: 'Feb', v: 71 }, { m: 'Mar', v: 66 }, { m: 'Apr', v: 80 },
  { m: 'May', v: 74 }, { m: 'Jun', v: 55 }, { m: 'Jul', v: 41 }, { m: 'Aug', v: 33 },
]
const dist = [
  { n: 'Critical', v: 4, c: '#EF4444' }, { n: 'High', v: 9, c: '#F59E0B' },
  { n: 'Medium', v: 14, c: '#F59E0B' }, { n: 'Low', v: 7, c: '#22C55E' },
]

export default function DashboardPreview() {
  return (
    <section id="product" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20">
      <div className="eyebrow mb-3">Product preview</div>
      <h2 className="max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">One place to see risk, history and progress</h2>

      <div className="card mt-10 overflow-hidden shadow-glow">
        <div className="flex items-center justify-between border-b border-line bg-bg2 px-4 py-3">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" /><span className="h-2.5 w-2.5 rounded-full bg-slate-600" /><span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
          </div>
          <span className="rounded border border-line px-2 py-0.5 font-mono text-[10px] text-mute">DEMO DATA</span>
        </div>
        <div className="grid gap-4 p-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="rounded-lg border border-line bg-bg2 p-4">
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-sm text-mute">Security debt over time</span>
              <span className="font-mono text-xs text-ok">↓ 47% since May</span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={debt}>
                  <defs>
                    <linearGradient id="dg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F28C45" stopOpacity={0.5} /><stop offset="100%" stopColor="#F28C45" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="m" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: '#242D26', border: '1px solid rgba(148,163,184,.2)', borderRadius: 8, fontSize: 12 }} />
                  <Area type="monotone" dataKey="v" name="Debt" stroke="#F28C45" strokeWidth={2} fill="url(#dg)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="rounded-lg border border-line bg-bg2 p-4">
            <div className="mb-2 text-sm text-mute">Vulnerability distribution</div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={dist} dataKey="v" nameKey="n" innerRadius={48} outerRadius={70} paddingAngle={3} stroke="none">
                    {dist.map((d) => <Cell key={d.n} fill={d.c} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: '#242D26', border: '1px solid rgba(148,163,184,.2)', borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {dist.map((d) => (
                <div key={d.n} className="flex items-center gap-2 text-mute">
                  <span className="h-2 w-2 rounded-full" style={{ background: d.c }} />{d.n} <span className="ml-auto font-mono text-ink">{d.v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
