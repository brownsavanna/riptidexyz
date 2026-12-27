"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { usd } from "@/lib/format";

const HEIGHT = 260;
const PLOT = { left: 52, right: 14, top: 14, bottom: 30 };
const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;

const dayLabel = (daysAgo: number) => (daysAgo === 0 ? "Today" : daysAgo === 1 ? "Yesterday" : `${daysAgo} days ago`);

/** One line with a crosshair readout. The scale starts near the lowest price, so the axis labels show the range. */
export function PriceChart({ prices, label }: { prices: number[]; label: string }) {
  const chart = useRef<SVGSVGElement>(null);
  /** Drawn at its real width, so labels stay readable on a phone. */
  const [width, setWidth] = useState(760);
  useEffect(() => {
    if (!chart.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, []);
  const plotWidth = width - PLOT.left - PLOT.right;
  const last = prices.length - 1;
  const [active, setActive] = useState<number | null>(null);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const pad = (high - low) * 0.2 || high * 0.05;
  const [floor, ceiling] = [low - pad, high + pad];
  const x = (index: number) => PLOT.left + (index / last) * plotWidth;
  const y = (price: number) => PLOT.top + ((ceiling - price) / (ceiling - floor)) * plotHeight;
  const line = prices.map((price, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(price).toFixed(1)}`).join("");
  const shown = active ?? last;
  const shownPrice = prices[shown] ?? 0;
  const gridlines = [0.1, 0.5, 0.9].map((share) => floor + (ceiling - floor) * share);

  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * width;
    setActive(Math.min(last, Math.max(0, Math.round(((position - PLOT.left) / plotWidth) * last))));
  };
  const step = (event: KeyboardEvent) => {
    const change = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!change) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, shown + change)));
  };

  return (
    <div>
      <p className="mb-2 min-h-6 text-muted" aria-live="polite">
        {dayLabel(last - shown)}: <strong className="text-ink">{usd(shownPrice)} per hour</strong>
      </p>
      <svg
        ref={chart}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        height={HEIGHT}
        className="block w-full touch-pan-y"
        role="img"
        aria-label={`${label}. From ${usd(prices[0] ?? 0)} to ${usd(prices[last] ?? 0)} per hour. Use the left and right arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={() => setActive(null)}
        onKeyDown={step}
        onBlur={() => setActive(null)}
      >
        {gridlines.map((price) => (
          <g key={price}>
            <line x1={PLOT.left} x2={width - PLOT.right} y1={y(price)} y2={y(price)} className="stroke-line" />
            <text x={PLOT.left - 8} y={y(price) + 5} textAnchor="end" className="fill-muted text-[14px]">
              {usd(price)}
            </text>
          </g>
        ))}
        <text x={PLOT.left} y={HEIGHT - 6} className="fill-muted text-[14px]">30 days ago</text>
        <text x={width - PLOT.right} y={HEIGHT - 6} textAnchor="end" className="fill-muted text-[14px]">Today</text>
        {active !== null && <line x1={x(active)} x2={x(active)} y1={PLOT.top} y2={PLOT.top + plotHeight} className="stroke-control" />}
        <path d={line} fill="none" className="stroke-accent" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(shown)} cy={y(shownPrice)} r="6" className="fill-accent stroke-surface" strokeWidth="2" />
      </svg>
      <details className="mt-3">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">See the prices as a list</summary>
        <ol className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
          {prices.map((price, index) => (
            <li key={index} className="flex justify-between gap-2 border-b border-line py-1 text-sm">
              <span className="text-muted">{dayLabel(last - index)}</span>
              <span className="font-semibold">{usd(price)}</span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
