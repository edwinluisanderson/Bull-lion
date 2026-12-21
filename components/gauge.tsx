import { COUNTS } from "@/lib/metals";
import { freeSpinDisplayAngle, type ReelSpinFrame } from "@/lib/gauge-spin";
import { WEIGHT_DIAL_MIN_DEG, WEIGHT_DIAL_SWEEP_DEG } from "@/lib/weight-dial";
import { RoundGaugeRestyle } from "@/components/gauge-restyle";

export function Gauge({ label, fraction = 0, stops, index = 0, segments, needle, face, stackBand, rampPos, rampTone, spin = null }: { label: string; fraction?: number; stops?: number; index?: number; segments?: { mark: string; fill: string }[]; needle?: 1 | 2 | 3 | 4 | "4b" | 5 | "5b" | 6; face?: 1 | 2 | 3 | 4; stackBand?: "a" | "b"; rampPos?: "inner" | "mid"; rampTone?: "blue" | "green"; spin?: ReelSpinFrame | null }) {
  const counted = stops != null && stops > 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  // Same sweep as the Weight dial: 332° clockwise, 28° gap at the bottom.
  const n = counted ? stops : COUNTS.length; // Stack: one tick per count stop
  const ticks = Array.from({ length: n }, (_, i) => WEIGHT_DIAL_MIN_DEG + (i / (n - 1)) * WEIGHT_DIAL_SWEEP_DEG);
  const f = counted ? Math.min(n - 1, Math.max(0, index)) / (n - 1) : clamped;
  // Segmented selector (mockup): needle points at the centre of the selected segment.
  const settled = segments && segments.length
    ? WEIGHT_DIAL_MIN_DEG + ((Math.min(segments.length - 1, Math.max(0, index)) + 0.5) / segments.length) * WEIGHT_DIAL_SWEEP_DEG
    : WEIGHT_DIAL_MIN_DEG + f * WEIGHT_DIAL_SWEEP_DEG;
  const spinning = Boolean(spin?.active && spin.count > 1);
  const angle = spinning
    ? freeSpinDisplayAngle(spin!.position, spin!.count, segments && segments.length ? "segment" : "index")
    : settled;
  return (
    <RoundGaugeRestyle label={label} angle={angle} tracking={spinning} tickAngles={ticks} scaleStart={WEIGHT_DIAL_MIN_DEG} scaleSweep={WEIGHT_DIAL_SWEEP_DEG} className="weight-dial gauge--round-b" segments={segments} needle={needle} face={face} faceKind="stack" stackBand={stackBand} rampPos={rampPos} rampTone={rampTone} />
  );
}
