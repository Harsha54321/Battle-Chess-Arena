import { useId } from "react";
import { getPortrait } from "../data/avatars";
import "../styles/avatar.css";

function clamp8(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Lighten (amount > 0) or darken (amount < 0) a #rrggbb colour. */
export function shade(hex, amount) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift) => {
    const base = (value >> shift) & 255;
    return clamp8(amount >= 0 ? base + (255 - base) * amount : base * (1 + amount));
  };
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, "0")).join("")}`;
}

const BACKGROUND = {
  men: ["#27506f", "#0f2433"],
  women: ["#6a3a63", "#26142a"],
  boys: ["#2c6a56", "#10281f"],
  girls: ["#6a4a86", "#251635"],
  ai: ["#3b4049", "#14171c"],
};

function HairBack({ look, hair }) {
  switch (look.hairStyle) {
    case "long":
      return <path d="M28 40 C23 68 25 88 34 94 L66 94 C75 88 77 68 72 40 Z" fill={hair} />;
    case "bob":
      return <path d="M28.5 42 C24 60 27 68 34 70 L66 70 C73 68 76 60 71.5 42 Z" fill={hair} />;
    case "pony":
      return <path d="M66 34 C82 38 85 60 75 74 C75 60 71 50 65 44 Z" fill={hair} />;
    case "pigtails":
      return (
        <>
          <ellipse cx="26.5" cy="58" rx="5.5" ry="12" fill={hair} />
          <ellipse cx="73.5" cy="58" rx="5.5" ry="12" fill={hair} />
        </>
      );
    case "bun":
      return <circle cx="50" cy="15.5" r="8" fill={hair} />;
    default:
      return null;
  }
}

function HairFront({ look, hair }) {
  const highlight = shade(hair, 0.18);
  switch (look.hairStyle) {
    case "short":
      return <path d="M31.5 42 C29.5 23 40 16.5 50 16.5 C60 16.5 70.5 23 68.5 42 C66.5 34 62 29 50 29 C38 29 33.5 34 31.5 42 Z" fill={hair} />;
    case "side":
      return (
        <>
          <path d="M31.5 42 C29 23 40 15.5 52 15.5 C63 16.5 71 25 68.5 42 C65.5 33 58 27 43 31 C37 33 34 37 31.5 42 Z" fill={hair} />
          <path d="M40 22 C48 18 58 19 64 25" stroke={highlight} strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.6" />
        </>
      );
    case "quiff":
      return (
        <>
          <path d="M32.5 40 C29.5 21 38 11 52 11 C65 11 71 21 67.5 40 C64.5 32 58 26.5 50 26.5 C42 26.5 36 32 32.5 40 Z" fill={hair} />
          <path d="M40 17 C48 12.5 58 13 64 19" stroke={highlight} strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.6" />
        </>
      );
    case "curly":
      return (
        <>
          {[[36, 29, 6.5], [43, 22.5, 7.5], [51, 20.5, 7.5], [59, 22.5, 7.5], [65.5, 29, 6.5], [32.5, 37, 4.5], [67.5, 37, 4.5], [48, 28, 5], [56, 28, 5]].map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={hair} />
          ))}
        </>
      );
    default: {
      const bangs = look.fringe;
      const edge = bangs ? 32.5 : 28.5;
      return (
        <>
          <path d={`M31 45 C27.5 23 40 14.5 50 14.5 C60 14.5 72.5 23 69 45 C66 ${edge + 3.5} 60 ${edge - 0.5} 50 ${edge - 0.5} C40 ${edge - 0.5} 34 ${edge + 3.5} 31 45 Z`} fill={hair} />
          <path d="M38 20 C46 15.5 58 16 64 22" stroke={highlight} strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.55" />
        </>
      );
    }
  }
}

/** Pointed anime bangs over the forehead and spikes on top. */
function Bangs({ look, hair }) {
  const style = look.hairStyle;
  const spiky = style === "short" || style === "quiff" || style === "side";
  const tall = style === "quiff" ? 1.7 : 1;
  const edge = look.fringe ? 41 : 37.5;
  return (
    <g fill={hair}>
      {style !== "curly" && (
        <path d={`M31 30 L31 ${edge - 3} L35 ${edge + 1} L38.5 ${edge - 4} L43 ${edge + 2.5} L47 ${edge - 3} L50.5 ${edge + 3} L54 ${edge - 3} L58 ${edge + 2} L62 ${edge - 4} L65.5 ${edge + 1} L69 ${edge - 3} L69 30 Z`} />
      )}
      {spiky && (
        <path d={`M33 24 L31 ${14 - 6 * tall} L40 18 L41 ${8 - 6 * tall} L48 15 L52 ${6 - 6 * tall} L57 15 L62 ${9 - 6 * tall} L65 19 L70 ${14 - 6 * tall} L68 25 Z`} />
      )}
    </g>
  );
}

function Outfit({ look }) {
  const dark = shade(look.shirt, -0.28);
  const light = shade(look.shirt, 0.16);
  return (
    <g>
      <path d="M6 101 C8 83 27 76 50 76 C73 76 92 83 94 101 Z" fill={look.shirt} />
      <path d="M6 101 C8 83 27 76 50 76 C73 76 92 83 94 101 Z" fill={`url(#${look.__shade})`} />
      {look.outfit === "hoodie" && <path d="M31 80 Q50 69 69 80" stroke={dark} strokeWidth="5" fill="none" strokeLinecap="round" />}
      {look.outfit === "hoodie" && <path d="M45 82 L45 92 M55 82 L55 92" stroke={light} strokeWidth="1" strokeLinecap="round" opacity="0.7" />}
      {(look.outfit === "blazer" || look.outfit === "suit") && (
        <>
          <path d="M43.5 76 L50 91 L56.5 76 Z" fill={look.collar} />
          <path d="M50 84 L38 101 M50 84 L62 101" stroke={dark} strokeWidth="1.6" fill="none" />
        </>
      )}
      {look.outfit === "shirt" && <path d="M42 76 L50 88 L58 76 L54 74 L50 78 L46 74 Z" fill={look.collar} />}
      {look.outfit === "blouse" && <path d="M42 77 Q50 90 58 77 Q50 80 42 77 Z" fill={dark} opacity="0.55" />}
      {look.outfit === "sweater" && <path d="M40 78 Q50 74 60 78" stroke={dark} strokeWidth="3.5" fill="none" strokeLinecap="round" />}
      {look.tie && <path d="M50 78 L47.2 83 L50 97 L52.8 83 Z" fill={look.tie} />}
    </g>
  );
}

function Face({ look }) {
  const hair = look.hair;
  const young = look.age === "young";
  const female = look.gender === "female";
  const brow = shade(hair, hair === "#8d9096" ? -0.3 : 0);
  const skinDark = shade(look.skin, -0.28);
  const eyeY = 47;
  const browWidth = female ? 1.1 : young ? 1.3 : 1.9;
  return (
    <g>
      {/* eyes: big and glossy */}
      {[41.5, 58.5].map((cx) => {
        const side = cx < 50 ? -1 : 1;
        const rx = young ? 5.1 : 4.7;
        const ry = young ? 5.3 : 4.9;
        return (
          <g key={cx}>
            <ellipse cx={cx} cy={eyeY} rx={rx} ry={ry} fill="#fbf8f4" />
            <ellipse cx={cx} cy={eyeY + 0.5} rx={rx * 0.7} ry={ry * 0.82} fill={look.eyes} />
            <ellipse cx={cx} cy={eyeY + 2.2} rx={rx * 0.55} ry={ry * 0.32} fill={shade(look.eyes, 0.45)} opacity="0.7" />
            <ellipse cx={cx} cy={eyeY} rx={rx * 0.32} ry={ry * 0.42} fill="#0d0b0a" />
            <ellipse cx={cx - 1.3} cy={eyeY - 1.7} rx="1.35" ry="1.45" fill="#ffffff" />
            <circle cx={cx + 1.7} cy={eyeY + 2} r="0.6" fill="#ffffff" />
            <path d={`M${cx - rx - 0.2} ${eyeY - 0.4} Q${cx} ${eyeY - ry * 1.25} ${cx + rx + 0.2} ${eyeY - 0.4}`} stroke="#150e0d" strokeWidth={female ? 1.9 : 1.6} fill="none" strokeLinecap="round" />
            <path d={`M${cx + side * (rx - 0.4)} ${eyeY - 1.2} q${side * 1.6} -0.4 ${side * 2.6} -1.6`} stroke="#150e0d" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          </g>
        );
      })}
      {/* brows */}
      <path d="M37 38.6 Q42 36 47 38" stroke={brow} strokeWidth={browWidth} fill="none" strokeLinecap="round" />
      <path d="M63 38.6 Q58 36 53 38" stroke={brow} strokeWidth={browWidth} fill="none" strokeLinecap="round" />
      {/* nose: just a hint */}
      <path d="M49.2 55 Q50.6 56.4 51.4 55.2" stroke={skinDark} strokeWidth="0.9" fill="none" strokeLinecap="round" opacity="0.8" />
      {/* cheeks */}
      <ellipse cx="37.5" cy="55" rx="4" ry="2.2" fill="#e9707a" opacity={female || young ? 0.3 : 0.14} />
      <ellipse cx="62.5" cy="55" rx="4" ry="2.2" fill="#e9707a" opacity={female || young ? 0.3 : 0.14} />
      {/* beard sits under the mouth */}
      {look.beard === "stubble" && <path d="M33 48 C34 63 42 67 50 67 C58 67 66 63 67 48 C64 57 58 61 50 61 C42 61 36 57 33 48 Z" fill={hair} opacity="0.32" />}
      {look.beard === "full" && (
        <>
          <path d="M32 46 C32 67 40 72 50 72 C60 72 68 67 68 46 C65 59 60 57 50 57 C40 57 35 59 32 46 Z" fill={hair} />
          <path d="M43 57.4 Q50 54.4 57 57.4 Q50 59.2 43 57.4 Z" fill={hair} />
        </>
      )}
      {/* mouth */}
      {female ? (
        <path d="M46.4 61 Q48.4 59.6 50 60.4 Q51.6 59.6 53.6 61 Q50 63.6 46.4 61 Z" fill={look.lips || "#b5495b"} />
      ) : (
        <path d="M46.6 61 Q50 63.4 53.4 61" stroke={look.beard === "full" ? "#2a1512" : "#7c3b3b"} strokeWidth="1.1" fill="none" strokeLinecap="round" />
      )}
      {look.glasses && (
        <g stroke="#1b1f27" strokeWidth="1" fill="rgba(210,230,255,0.10)">
          <circle cx="41.5" cy={eyeY} r="6.6" />
          <circle cx="58.5" cy={eyeY} r="6.6" />
          <path d="M48 46 Q50 44.8 52 46 M34.9 46 L31.5 45 M65.1 46 L68.5 45" fill="none" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

/**
 * A player's picture. People avatars get a flat portrait, the classic piece
 * avatars (and anything unknown) keep their glyph, and a missing avatar falls
 * back to the first letter of the name.
 */
function AvatarBadge({ avatar, name = "", size = 48, className = "", rounded = true }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const portrait = getPortrait(avatar);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.52) };
  const classes = `avatar-badge ${rounded ? "avatar-badge-round" : ""} ${className}`.trim();

  if (!portrait) {
    return <span className={`${classes} avatar-badge-glyph`} style={style} aria-hidden="true">{avatar || name.charAt(0).toUpperCase() || "?"}</span>;
  }

  const [from, to] = BACKGROUND[portrait.group] || BACKGROUND.men;
  const young = portrait.age === "young";
  const look = { ...portrait, __shade: `${uid}s` };
  const headRy = young ? 19.5 : 20.5;
  const headRx = young ? 17.5 : 17;
  return (
    <span className={`${classes} avatar-badge-portrait`} style={{ width: size, height: size }} role="img" aria-label={`${portrait.label} avatar`}>
      <svg viewBox="0 0 100 100" width="100%" height="100%" focusable="false">
        <defs>
          <linearGradient id={`${uid}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>
          <radialGradient id={`${uid}h`} cx="0.45" cy="0.35" r="0.75"><stop offset="0" stopColor={shade(portrait.skin, 0.12)} /><stop offset="0.7" stopColor={portrait.skin} /><stop offset="1" stopColor={shade(portrait.skin, -0.16)} /></radialGradient>
          <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity="0.12" /><stop offset="1" stopColor="#000000" stopOpacity="0.28" /></linearGradient>
        </defs>
        <rect width="100" height="100" fill={`url(#${uid}b)`} />
        <HairBack look={portrait} hair={portrait.hair} />
        <Outfit look={look} />
        <rect x="43.5" y="60" width="13" height="20" rx="5" fill={shade(portrait.skin, -0.12)} />
        <ellipse cx={50 - headRx - 0.6} cy="46" rx="3" ry="4.4" fill={shade(portrait.skin, -0.06)} />
        <ellipse cx={50 + headRx + 0.6} cy="46" rx="3" ry="4.4" fill={shade(portrait.skin, -0.06)} />
        <path d={`M${50 - headRx} 42 C${50 - headRx} 28 ${50 - headRx * 0.6} 23.5 50 23.5 C${50 + headRx * 0.6} 23.5 ${50 + headRx} 28 ${50 + headRx} 42 C${50 + headRx} 54 ${50 + headRx * 0.42} 63 50 67.5 C${50 - headRx * 0.42} 63 ${50 - headRx} 54 ${50 - headRx} 42 Z`} fill={`url(#${uid}h)`} />
        <Face look={portrait} />
        <HairFront look={portrait} hair={portrait.hair} />
        <Bangs look={portrait} hair={portrait.hair} />
      </svg>
    </span>
  );
}

export default AvatarBadge;
