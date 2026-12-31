import { useGuideMotion } from "../guideMotion";
import { LocateIcon } from "./Icons";

const discoveryRoute = "M72 225l53-31c17-10 13-46 33-57l69-24c26-10 22-40 47-49l25-8";

export type IntroArtworkKind = "discover" | "location";

export function IntroArtwork({ kind }: { kind: IntroArtworkKind }) {
  const { enabled } = useGuideMotion();
  return <div className={`onboarding-art onboarding-art--${kind}`} data-animated={enabled} aria-hidden="true">
    {kind === "discover" && <svg viewBox="0 0 400 300" fill="none">
      <defs>
        <pattern id="intro-city-blocks" width="64" height="58" patternTransform="rotate(-18)" patternUnits="userSpaceOnUse">
          <rect x="7" y="7" width="50" height="44" rx="10" fill="currentColor" opacity=".08" />
        </pattern>
        <clipPath id="intro-map-edge"><rect x="30" y="26" width="340" height="248" rx="60" /></clipPath>
        <mask id="intro-fog">
          <rect width="400" height="300" fill="white" />
          <path className="intro-discovery-route" pathLength="1" d={discoveryRoute} stroke="black" strokeWidth="106" strokeLinecap="round" />
        </mask>
        <pattern id="intro-contours" width="172" height="145" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
          {[0.5, 0.8, 1, 1.3].map(scale => <path key={scale} transform={`translate(86 72) scale(${scale})`}
            d="M-51 8C-47-21-19-52 7-41S65 12 41 24S-59 60-51 8Z" stroke="currentColor" opacity=".14" />)}
        </pattern>
        <radialGradient id="intro-discovery-glow"><stop stopColor="var(--lime)" stopOpacity=".35" /><stop offset="1" stopColor="var(--lime)" stopOpacity="0" /></radialGradient>
      </defs>
      <g clipPath="url(#intro-map-edge)">
        <rect x="30" y="26" width="340" height="248" fill="currentColor" opacity=".035" />
        <rect x="30" y="26" width="340" height="248" fill="url(#intro-city-blocks)" />
        <path d="M290 12c-65 64 85 105 27 169s-19 90 20 114" stroke="#79b9c2" strokeWidth="36" opacity=".3" />
        <path d="m12 227 85-35 33-77 118-37 139 39M78 10l36 79 81 87 42 114" stroke="var(--paper)" strokeWidth="13" strokeLinejoin="round" />
        <circle cx="205" cy="145" r="120" fill="url(#intro-discovery-glow)" />
        <path d={discoveryRoute} stroke="var(--paper)" strokeWidth="23" strokeLinecap="round" />
        <path className="intro-discovery-route" pathLength="1" d={discoveryRoute} stroke="var(--theme-text-accent, #78933b)" strokeWidth="8" strokeLinecap="round" />
        <g fill="var(--forest)" opacity=".6"><circle cx="63" cy="91" r="11" /><circle cx="78" cy="79" r="14" /><circle cx="89" cy="94" r="10" /><circle cx="249" cy="222" r="13" /><circle cx="267" cy="213" r="16" /></g>
        <g mask="url(#intro-fog)">
          <rect width="400" height="300" fill="var(--theme-surface-alt, #e5e9d8)" opacity=".94" />
          <rect width="400" height="300" fill="url(#intro-contours)" />
        </g>
      </g>
      <g className="intro-location" style={{ offsetPath: `path("${discoveryRoute}")` }}>
        <circle r="22" fill="var(--lime)" opacity=".3" />
        <circle r="12" fill="var(--lime)" stroke="var(--paper)" strokeWidth="4" />
        <circle r="7" fill="#183c2f" />
      </g>
      <g className="intro-destination">
        <circle cx="299" cy="56" r="33" fill="var(--lime)" opacity=".15" />
        <path d="M299 83s21-19 21-34a21 21 0 0 0-42 0c0 15 21 34 21 34Z" fill="var(--lime)" stroke="#183c2f" strokeWidth="2" />
        <path d="m299 37 3.5 7 7.5 1-5.5 5.5 1.5 7.5-7-3.5-7 3.5 1.5-7.5L288 45l7.5-1Z" fill="#183c2f" />
      </g>
      <g className="intro-map-compass" transform="translate(335 225) rotate(12)">
        <rect x="-29" y="-29" width="58" height="58" rx="20" fill="var(--paper)" stroke="currentColor" strokeOpacity=".12" />
        <circle r="17" stroke="currentColor" strokeWidth="2" /><path d="m8-8-5 11-11 5 5-11Z" fill="currentColor" />
      </g>
    </svg>}
    {kind === "location" && <><svg viewBox="0 0 400 300" fill="none">
      <circle cx="200" cy="150" r="120" stroke="currentColor" opacity=".08" strokeWidth="2" />
      <circle cx="200" cy="150" r="83" stroke="currentColor" opacity=".12" strokeWidth="2" />
      <path d="M40 150h320M200 15v270" stroke="currentColor" opacity=".1" strokeWidth="2" strokeDasharray="5 9" />
      <circle cx="200" cy="150" r="48" fill="var(--lime)" /><circle cx="200" cy="150" r="13" fill="#183c2f" />
      <path d="M112 248h49m78-196h49" stroke="currentColor" strokeWidth="10" strokeLinecap="round" opacity=".15" />
      <g transform="translate(300 60) rotate(8)"><rect x="-30" y="-30" width="60" height="60" rx="20" fill="var(--paper)" /><svg x="-18" y="-18" width="36" height="36"><LocateIcon size={36} /></svg></g>
    </svg></>}
  </div>;
}
