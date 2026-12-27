import type { ReactNode } from "react";
import { CREDITS } from "@/data/mockData";
import { WAVES } from "./Logo";

/** Isometric drawing: x runs down to the right, y down to the left, z up. */
const point = (x: number, y: number, z: number) => `${((x - y) * 0.866).toFixed(1)} ${((x + y) * 0.5 - z).toFixed(1)}`;
const face = (...corners: [number, number, number][]) => `M${corners.map((corner) => point(...corner)).join("L")}Z`;

/** Puts flat drawings on the side facing left, so circles and letters follow the angle of the block. */
function OnLeftSide({ x, y, z, children }: { x: number; y: number; z: number; children: ReactNode }) {
  return <g transform={`matrix(0.866 0.5 0 1 ${point(x, y, z)})`}>{children}</g>;
}

interface BlockProps {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  /** Fill classes for the top, left and right sides. */
  sides?: readonly [string, string, string];
  className?: string;
}

function Block({ x, y, z = 0, w, d, h, sides = ["fill-surface", "fill-raised", "fill-sunken"], className = "stroke-ink" }: BlockProps) {
  const [right, front, top] = [x + w, y + d, z + h];
  return (
    <g className={className} strokeWidth="1.5" strokeLinejoin="round">
      <path className={sides[1]} d={face([x, front, z], [right, front, z], [right, front, top], [x, front, top])} />
      <path className={sides[2]} d={face([right, y, z], [right, front, z], [right, front, top], [right, y, top])} />
      <path className={sides[0]} d={face([x, y, top], [right, y, top], [right, front, top], [x, front, top])} />
    </g>
  );
}

function Server({ x }: { x: number }) {
  return (
    <g>
      <Block x={x} y={20} w={54} d={50} h={46} />
      <OnLeftSide x={x} y={70} z={46}>
        <path className="stroke-muted" strokeWidth="1.5" strokeLinecap="round" d="M9 13H34M9 23H34M9 33H34" />
        <circle className="fill-petal" cx="44" cy="13" r="2.5" />
      </OnLeftSide>
    </g>
  );
}

const PINK = ["fill-blush", "fill-petal/35", "fill-petal/60"] as const;

function Credit({ x, label }: { x: number; label: string }) {
  return (
    <g>
      <Block x={x} y={15} w={70} d={60} h={52} sides={["fill-surface", "fill-surface", "fill-surface"]} className="stroke-brand" />
      <Block x={x} y={15} w={70} d={60} h={52} sides={PINK} className="stroke-brand" />
      <OnLeftSide x={x} y={75} z={52}>
        <text className="fill-ink text-[21px] font-bold" x="35" y="33" textAnchor="middle">{label}</text>
      </OnLeftSide>
    </g>
  );
}

/** Hardware goes along a track into the Vault and comes out as GPU credits. */
export function PipelineArt({ className }: { className?: string }) {
  return (
    <svg viewBox="-92 -46 556 380" className={className} fill="none" role="img" aria-label={`Hardware blocks move along a track into the Vault and come out as ${CREDITS.SURGE.gpu} and ${CREDITS.CREST.gpu} credits.`}>
      <Block x={0} y={0} z={-12} w={530} d={90} h={12} className="stroke-muted" />
      <path className="anim-conveyor stroke-petal" strokeWidth="1.5" strokeDasharray="14 14" d={`M${point(4, 9, 0)}L${point(526, 9, 0)}M${point(4, 81, 0)}L${point(526, 81, 0)}`} />
      <Server x={16} />
      <Server x={100} />

      <Block x={196} y={-20} w={134} d={130} h={84} />
      <path className="fill-brand/90" d={face([330, 8, 0], [330, 82, 0], [330, 82, 62], [330, 8, 62])} />
      <OnLeftSide x={196} y={110} z={84}>
        <circle className="fill-surface stroke-ink" strokeWidth="1.5" cx="42" cy="43" r="25" />
        <circle className="stroke-line" strokeWidth="5" cx="42" cy="43" r="17" />
        <path className="stroke-brand" strokeWidth="5" strokeLinecap="round" d="M25 43A17 17 0 0 1 54 31" />
        <path className="stroke-ink" strokeWidth="2" strokeLinecap="round" d="M42 43L51 34" />
        <path className="stroke-muted" strokeWidth="1.5" strokeLinecap="round" d="M84 30H118M84 42H118M84 54H104" />
        <circle className="anim-breathe fill-brand" cx="87" cy="67" r="3.5" />
        <circle className="anim-breathe fill-petal [animation-delay:-1.4s]" cx="99" cy="67" r="3.5" />
      </OnLeftSide>
      <Block x={204} y={-12} z={84} w={118} d={114} h={24} sides={["fill-petal/15", "fill-petal/25", "fill-petal/35"]} className="stroke-brand" />
      <g transform={`matrix(0.866 0.5 -0.866 0.5 ${point(223, 5, 108)}) scale(1.25)`} strokeWidth="9" strokeLinecap="round">
        <path className="stroke-petal" d={WAVES.top} />
        <path className="stroke-brand" d={WAVES.bottom} />
      </g>

      <Credit x={350} label={CREDITS.SURGE.gpu} />
      <g className="anim-hover">
        <Credit x={446} label={CREDITS.CREST.gpu} />
      </g>
    </svg>
  );
}
