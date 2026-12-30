import type { ReactNode } from "react";
import type { Avatar } from "./model";

// A specialist's face: one coloured body shape and a small expression drawn
// on a 32-unit grid. Unknown shape or expression names fall back to defaults,
// so a record saved by another version still draws.
const ink = "#17171c";
const bodies: Record<string, { body: ReactNode; cy: number }> = {
  round: { body: <circle cx="16" cy="16" r="14" />, cy: 16 },
  squircle: {
    body: <rect x="2.5" y="2.5" width="27" height="27" rx="9.5" />,
    cy: 16,
  },
  hexagon: {
    body: (
      <polygon
        points="16,3 27.5,9.5 27.5,22.5 16,29 4.5,22.5 4.5,9.5"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    ),
    cy: 16,
  },
  capsule: {
    body: <rect x="1.5" y="6.5" width="29" height="19" rx="9.5" />,
    cy: 16,
  },
  droplet: {
    body: (
      <path d="M16 2.5C16 2.5 27.5 13 27.5 19.5a11.5 11.5 0 0 1-23 0C4.5 13 16 2.5 16 2.5Z" />
    ),
    cy: 19.5,
  },
  cloud: {
    body: (
      <path d="M9.5 27a6.5 6.5 0 0 1-1.6-12.8 8.6 8.6 0 0 1 16.3-2.4A7.6 7.6 0 0 1 23 27Z" />
    ),
    cy: 18.5,
  },
  blob: {
    body: (
      <path d="M16.5 2.6c8-.9 13.4 5.6 12.8 13.6-.6 8.2-6.800 13.600-14.400 12.800C7.200 28.200 2 22.400 2.800 14.800 3.500 8 9.200 3.400 16.500 2.600Z" />
    ),
    cy: 16,
  },
  triangle: {
    body: (
      <polygon
        points="16,5 28,26.500 4,26.500"
        strokeWidth="4"
        strokeLinejoin="round"
      />
    ),
    cy: 20,
  },
};
const dot = (x: number, y: number, r = 1.35) => (
  <circle key={"d" + x} cx={x} cy={y} r={r} fill={ink} stroke="none" />
);
const line = (d: string, key: string) => <path key={key} d={d} />;
// Each expression is drawn around (16, 0); the body's own centre moves it.
const faces: Record<string, ReactNode[]> = {
  happy: [dot(11.5, -2), dot(20.5, -2), line("M12 2.600q4 3.600 8 0", "m")],
  neutral: [dot(11.5, -2), dot(20.5, -2), line("M12.500 3.400h7", "m")],
  curious: [
    dot(11.5, -2),
    dot(20.5, -2.6, 1.9),
    line("M18.500 -6.400q2.200-1.400 4.400 0", "b"),
    <circle key="m" cx="16.6" cy="3.6" r="1.25" />,
  ],
  focused: [
    line("M9.500 -2h4", "l"),
    line("M18.500 -2h4", "r"),
    line("M13.500 3.400h5", "m"),
  ],
  excited: [
    line("M9.500 -1.200q2-3 4 0", "l"),
    line("M18.500 -1.200q2-3 4 0", "r"),
    <path
      key="m"
      d="M11.500 2.200h9a4.500 4.500 0 0 1-9 0Z"
      fill={ink}
      stroke="none"
    />,
  ],
  suspicious: [
    line("M9.500 -2.600l4 1.200", "l"),
    line("M18.500 -1.800h4", "r"),
    dot(12.2, -0.6, 0.9),
    dot(20.5, -0.4, 0.9),
    line("M13 4l6-1.200", "m"),
  ],
  sleepy: [
    line("M9.500 -2.200q2 1.800 4 0", "l"),
    line("M18.500 -2.200q2 1.800 4 0", "r"),
    <circle key="m" cx="16" cy="3.6" r="1" />,
  ],
  surprised: [
    dot(11.5, -2.2, 1.9),
    dot(20.5, -2.2, 1.9),
    <ellipse key="m" cx="16" cy="4" rx="1.6" ry="2" />,
  ],
  wink: [
    dot(11.5, -2),
    line("M18.500 -2q2-1.800 4 0", "r"),
    line("M12 2.600q4 3.600 8 0", "m"),
  ],
  calm: [
    line("M9.500 -2q2-1.800 4 0", "l"),
    line("M18.500 -2q2-1.800 4 0", "r"),
    line("M13 3q3 2 6 0", "m"),
  ],
  grumpy: [
    line("M9.500 -4.200l4 1.600", "bl"),
    line("M22.500 -4.200l-4 1.600", "br"),
    dot(11.5, -1.2),
    dot(20.5, -1.2),
    line("M12.500 4.600q3.500-2.600 7 0", "m"),
  ],
  proud: [
    line("M9.500 -1.600q2-2.600 4 0", "l"),
    line("M18.500 -1.600q2-2.600 4 0", "r"),
    line("M11 2.400q5 4.400 10 0", "m"),
  ],
};

export function Face({
  avatar,
  size = 24,
  label,
}: {
  avatar: Avatar;
  size?: number;
  label?: string;
}) {
  const shape = bodies[avatar.shape] ?? bodies.round;
  const face = faces[avatar.expression] ?? faces.neutral;
  return (
    <svg
      className={
        "ft-face" + (avatar.motion === "bouncy" ? " ft-face-bouncy" : "")
      }
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ flex: "none" }}
    >
      <g fill={avatar.color} stroke={avatar.color}>
        {shape.body}
      </g>
      <g
        transform={`translate(0 ${shape.cy})`}
        fill="none"
        stroke={ink}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {face}
      </g>
    </svg>
  );
}
