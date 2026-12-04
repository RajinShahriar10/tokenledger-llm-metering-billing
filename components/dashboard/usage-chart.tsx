"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatExactTokens, formatTokens, formatUsd } from "@/lib/money";
import type { SeriesPoint } from "@/lib/types";

function MeterTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: SeriesPoint }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        {point.label}
      </p>
      <div className="mt-2 space-y-1 text-xs">
        <div className="flex justify-between gap-6">
          <span className="text-[var(--muted)]">Input</span>
          <span className="num text-[var(--ink)]">{formatExactTokens(point.promptTokens)}</span>
        </div>
        <div className="flex justify-between gap-6">
          <span className="text-[var(--muted)]">Output</span>
          <span className="num text-[var(--ink)]">{formatExactTokens(point.completionTokens)}</span>
        </div>
        <div className="flex justify-between gap-6 border-t border-[var(--line)] pt-1">
          <span className="text-[var(--muted)]">Cost</span>
          <span className="num text-[var(--accent)]">{formatUsd(point.costMicros, true)}</span>
        </div>
        <div className="flex justify-between gap-6">
          <span className="text-[var(--muted)]">Requests</span>
          <span className="num text-[var(--ink)]">{point.requests}</span>
        </div>
      </div>
    </div>
  );
}

export function UsageChart({ series }: { series: SeriesPoint[] }) {
  const empty = series.every((point) => point.totalTokens === 0);
  return (
    <div className="relative h-[250px] w-full">
      {empty ? (
        <div className="absolute inset-0 z-10 grid place-items-center text-xs text-[var(--muted)]">
          No token usage in the last 72 hours yet.
        </div>
      ) : null}
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series} margin={{ top: 10, right: 6, left: -10, bottom: 0 }}>
          <defs>
            <linearGradient id="promptFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5eead4" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#5eead4" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id="completionFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a5b4fc" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#a5b4fc" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.055)" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="label"
            interval={11}
            tick={{ fill: "#77908a", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={(value: number) => formatTokens(value)}
            tick={{ fill: "#77908a", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={46}
          />
          <Tooltip content={<MeterTooltip />} cursor={{ stroke: "rgba(94,234,212,0.25)" }} />
          <Area
            type="monotone"
            dataKey="promptTokens"
            stackId="tokens"
            stroke="#5eead4"
            strokeWidth={1.6}
            fill="url(#promptFill)"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="completionTokens"
            stackId="tokens"
            stroke="#a5b4fc"
            strokeWidth={1.6}
            fill="url(#completionFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
