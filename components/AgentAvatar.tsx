"use client";

import { useId } from "react";

/* Deterministic soft-shape agent character.
   Shape + hue derive from the slug hash, so an agent always keeps the
   same character. Eyes encode presence; no emoji, no stock art. */

const PALETTE: [string, string][] = [
  ["#c7f45b", "#4a7c0e"], // cyber lime
  ["#5eead4", "#0f766e"], // teal ocean
  ["#c4b5fd", "#6d28d9"], // amethyst
  ["#fda4af", "#be123c"], // coral rose
  ["#fcd34d", "#b45309"], // amber
  ["#7dd3fc", "#0369a1"], // sky
];

const SHAPES = [
  <polygon key="p" points="50,6 92,38 76,90 24,90 8,38" />,
  <polygon key="h" points="50,4 90,27 90,73 50,96 10,73 10,27" />,
  <polygon key="d" points="50,6 94,50 50,94 6,50" />,
  <rect key="s" x="12" y="12" width="76" height="76" rx="24" />,
  <ellipse key="e" cx="50" cy="50" rx="34" ry="44" />,
  <path
    key="b"
    d="M50 8c22 0 40 16 42 38 2 24-14 46-38 46S10 72 9 48C8 26 28 8 50 8Z"
  />,
  <polygon key="t" points="50,10 92,86 8,86" />,
];

function hashSlug(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) {
    h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return h;
}

export type AvatarStatus =
  | "standby"
  | "busy"
  | "waiting_approval"
  | "offline"
  | "inactive"
  | string;

export default function AgentAvatar({
  slug,
  status = "standby",
  size = 56,
  floatDelay,
}: {
  slug: string;
  status?: AvatarStatus;
  size?: number;
  floatDelay?: number;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const h = hashSlug(slug || "agent");
  const [light, deep] = PALETTE[h % PALETTE.length];
  const shape = SHAPES[Math.floor(h / PALETTE.length) % SHAPES.length];
  const offline = status === "offline" || status === "inactive";
  const idle = status === "busy";

  return (
    <span
      className="agent-avatar"
      style={{
        width: size,
        height: size,
        animationDelay:
          floatDelay !== undefined ? `${floatDelay}s` : undefined,
        opacity: offline ? 0.45 : 1,
      }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 100 100">
        <defs>
          <radialGradient id={`ag-${gid}`} cx="38%" cy="28%">
            <stop offset="0%" stopColor={light} />
            <stop offset="100%" stopColor={deep} />
          </radialGradient>
        </defs>
        <g fill={`url(#ag-${gid})`}>{shape}</g>
        {offline ? (
          <g stroke="#0a0a0b" strokeWidth="5" strokeLinecap="round">
            <path d="M30 52h16" />
            <path d="M54 52h16" />
          </g>
        ) : idle ? (
          <g
            stroke="#0a0a0b"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          >
            <path d="M30 54q8-7 16 0" />
            <path d="M54 54q8-7 16 0" />
          </g>
        ) : (
          <g fill="#0a0a0b">
            <circle cx="38" cy="52" r="5" />
            <circle cx="62" cy="52" r="5" />
          </g>
        )}
        {status === "waiting_approval" ? (
          <circle
            cx="82"
            cy="18"
            r="8"
            fill="#f59e0b"
            stroke="#101012"
            strokeWidth="3"
          />
        ) : null}
      </svg>
    </span>
  );
}
