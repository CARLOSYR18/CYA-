import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 })

export default function ActivityChart({ data, format, title }) {
  return (
    <div className="module-chart" aria-label={title}>
      <ResponsiveContainer width="100%" height={155}>
        <BarChart data={data} accessibilityLayer margin={{ left: 0, right: 4, top: 6 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={9}
            tick={{ fontSize: 11, fill: 'var(--muted)' }} />
          <YAxis axisLine={false} tickLine={false} tickCount={4} width={42} tickFormatter={n => compact.format(n)}
            tick={{ fontSize: 11, fill: 'var(--muted)' }} />
          <Tooltip formatter={v => format(v)} cursor={{ fill: 'var(--soft)' }}
            contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 9, fontSize: 12 }} />
          <Bar dataKey="value" name={title} fill="var(--curve)" maxBarSize={38} radius={[5, 5, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
