import { cn } from "@/lib/utils";

type ProgressBarProps = {
  /** 0–100+ (over 100 still fills full width). */
  percent: number;
  tone?: "default" | "budget" | "utilization";
  className?: string;
};

/** Budget tone: green < 80%, amber 80–100%, red > 100%. */
function budgetToneClass(percent: number): string {
  if (percent > 100) return "bg-red-500";
  if (percent >= 80) return "bg-amber-500";
  return "bg-emerald-500";
}

/** Card utilization: green < 30%, amber 30–50%, red > 50%. */
function utilizationToneClass(percent: number): string {
  if (percent > 50) return "bg-red-500";
  if (percent >= 30) return "bg-amber-500";
  return "bg-emerald-500";
}

export function ProgressBar({
  percent,
  tone = "default",
  className,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillClass =
    tone === "budget"
      ? budgetToneClass(percent)
      : tone === "utilization"
        ? utilizationToneClass(percent)
        : "bg-foreground";

  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width]", fillClass)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
