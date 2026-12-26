/** Closed gold eyelids over the medallion while the cabinet is asleep. */
const EYES = [
  { cx: 59.9, cy: 66.5, hw: 7.05, up: 3.8, lo: 3.6, tilt: -9 },
  { cx: 90.2, cy: 66.7, hw: 7.05, up: 3.8, lo: 3.6, tilt: 9 },
] as const;

function eyePaths(eye: (typeof EYES)[number]) {
  const { cx, cy, hw, up, lo } = eye;
  const left = cx - hw;
  const right = cx + hw;
  return {
    almond: `M ${left} ${cy + 0.3} C ${left + hw * 0.4} ${cy - up * 1.2}, ${right - hw * 0.4} ${cy - up * 1.25}, ${right} ${cy - 0.5} C ${right - hw * 0.4} ${cy + lo * 1.15}, ${left + hw * 0.4} ${cy + lo * 1.15}, ${left} ${cy + 0.3} Z`,
    seamHi: `M ${left + 0.5} ${cy - 0.1} C ${left + hw * 0.5} ${cy + 0.85}, ${right - hw * 0.5} ${cy + 0.7}, ${right - 0.5} ${cy - 0.9}`,
    crease: `M ${left + 1.0} ${cy - 1.45} C ${left + hw * 0.6} ${cy - 2.75}, ${right - hw * 0.6} ${cy - 2.8}, ${right - 1.0} ${cy - 1.8}`,
    lowerCrease: `M ${left + 1.1} ${cy + 1.7} C ${left + hw * 0.6} ${cy + 2.5}, ${right - hw * 0.6} ${cy + 2.45}, ${right - 1.1} ${cy + 1.35}`,
    lash: `M ${left + 0.2} ${cy + 0.2} C ${left + hw * 0.5} ${cy + 1.55}, ${right - hw * 0.5} ${cy + 1.4}, ${right - 0.1} ${cy - 0.6}`,
    lower: `M ${left - 1} ${cy + 0.95} C ${left + hw * 0.5} ${cy + 1.95}, ${right - hw * 0.5} ${cy + 1.8}, ${right + 1} ${cy + 0.1} L ${right + 1} ${cy + 6} L ${left - 1} ${cy + 6} Z`,
    left,
    right,
  };
}

export function BullLionLids({ awake }: { awake: boolean }) {
  return (
    <span className={`hp-logo-lids${awake ? " is-awake" : ""}`} data-awake={awake ? "1" : "0"} aria-hidden="true">
      <svg className="hp-logo-lids-svg" viewBox="0 0 150 150" focusable="false">
        <defs>
          <linearGradient id="bullLidG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6e4510" />
            <stop offset="0.22" stopColor="#a8741f" />
            <stop offset="0.5" stopColor="#d9a43c" />
            <stop offset="0.72" stopColor="#f0c862" />
            <stop offset="0.9" stopColor="#b07c22" />
            <stop offset="1" stopColor="#6a4010" />
          </linearGradient>
          <linearGradient id="bullLidLowG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7a4e12" />
            <stop offset="0.5" stopColor="#c8922f" />
            <stop offset="1" stopColor="#efc766" />
          </linearGradient>
          <radialGradient id="bullLidHi" cx="0.42" cy="0.62" r="0.6">
            <stop offset="0" stopColor="rgba(255,236,170,.55)" />
            <stop offset="1" stopColor="rgba(255,236,170,0)" />
          </radialGradient>
          <linearGradient id="bullBrowSh" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(50,26,4,0)" />
            <stop offset="1" stopColor="rgba(50,26,4,.5)" />
          </linearGradient>
        </defs>
        {EYES.map((eye, index) => {
          const paths = eyePaths(eye);
          return (
            <g key={eye.cx} transform={`rotate(${eye.tilt} ${eye.cx} ${eye.cy})`}>
              <clipPath id={`bullEyeClip${index}`}>
                <path d={paths.almond} />
              </clipPath>
              <g clipPath={`url(#bullEyeClip${index})`}>
                <path d={paths.almond} fill="url(#bullLidG)" />
                <ellipse cx={eye.cx - eye.hw * 0.1} cy={eye.cy - 0.6} rx={eye.hw * 0.7} ry="1.3" fill="url(#bullLidHi)" />
                <rect x={paths.left - 1} y={eye.cy - 5} width={eye.hw * 2 + 2} height="3.2" fill="url(#bullBrowSh)" />
                <path d={paths.crease} fill="none" stroke="rgba(70,38,6,.6)" strokeWidth="0.5" />
                <path d={paths.crease} fill="none" stroke="rgba(255,226,150,.5)" strokeWidth="0.3" transform="translate(0 0.5)" />
                <path d={paths.lower} fill="url(#bullLidLowG)" />
                <path d={paths.lowerCrease} fill="none" stroke="rgba(80,44,8,.45)" strokeWidth="0.35" />
                <path d={paths.lowerCrease} fill="none" stroke="rgba(255,232,160,.35)" strokeWidth="0.25" transform="translate(0 0.4)" />
                <path d={paths.lash} fill="none" stroke="rgba(38,20,3,.9)" strokeWidth="0.6" strokeLinecap="round" />
                <path d={paths.seamHi} fill="none" stroke="rgba(255,232,165,.45)" strokeWidth="0.3" strokeLinecap="round" />
              </g>
              <path d={paths.almond} fill="none" stroke="rgba(60,32,5,.45)" strokeWidth="0.35" />
            </g>
          );
        })}
      </svg>
    </span>
  );
}
