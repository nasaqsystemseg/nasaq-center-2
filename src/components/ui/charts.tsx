import { useId } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';

const COLORS = ['#2563EB', '#10B981', '#F59E0B', '#DC2626', '#7C3AED', '#64748B'];

export function Sparkline({ values, color = '#10B981', height = 32 }: { values: number[]; color?: string; height?: number }) {
  const data = values.map((value, index) => ({ index, value }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`spark-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.7} fill={`url(#spark-${color.replace('#', '')})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DonutChart({ data, height = 220, innerRadius = 55, outerRadius = 85 }: { data: { name: string; value: number }[]; height?: number; innerRadius?: number; outerRadius?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={innerRadius} outerRadius={outerRadius} paddingAngle={2} isAnimationActive={false}>
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => Number(v).toLocaleString('en-US')} contentStyle={{ direction: 'rtl', fontFamily: 'inherit' }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function LineChartBox({ data, xKey, lines, height = 240 }: { data: Record<string, unknown>[]; xKey: string; lines: { key: string; name: string; color?: string }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} orientation="right" width={40} />
        <Tooltip contentStyle={{ direction: 'rtl', fontFamily: 'inherit', borderRadius: 10 }} />
        {lines.map((line, i) => (
          <Line key={line.key} type="monotone" dataKey={line.key} name={line.name} stroke={line.color ?? COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function BarChartBox({ data, xKey, bars, height = 240 }: { data: Record<string, unknown>[]; xKey: string; bars: { key: string; name: string; color?: string }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} orientation="right" width={40} />
        <Tooltip contentStyle={{ direction: 'rtl', fontFamily: 'inherit', borderRadius: 10 }} />
        {bars.map((bar, i) => (
          <Bar key={bar.key} dataKey={bar.key} name={bar.name} fill={bar.color ?? COLORS[i % COLORS.length]} radius={[6, 6, 0, 0]} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ScatterChartBox({ data, height = 260 }: { data: { attendance: number; degree: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis type="number" dataKey="attendance" name="الحضور" unit="%" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} domain={[0, 100]} />
        <YAxis type="number" dataKey="degree" name="الدرجات" unit="%" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} orientation="right" width={40} domain={[0, 100]} />
        <Tooltip contentStyle={{ direction: 'rtl', fontFamily: 'inherit', borderRadius: 10 }} />
        <Scatter data={data} fill="#2563EB" isAnimationActive={false} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

import { Line as TrendLine } from 'recharts';

export function TinyTrend({ values, color = '#10B981' }: { values: number[]; color?: string }) {
  const data = values.map((value, index) => ({ index, value }));
  return (
    <ResponsiveContainer width={54} height={22}>
      <LineChart data={data} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
        <TrendLine type="monotone" dataKey="value" stroke={color} strokeWidth={1.6} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function useChartId(): string {
  return useId().replace(/:/g, '');
}
