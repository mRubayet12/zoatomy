import { t } from "@/i18n/t";
import { OpacitySlider } from "@/ui/components/OpacitySlider";

interface NodeOpacityProps {
  name: string;
  value: number;
  canReset: boolean;
  onChange: (value: number | null) => void;
}

/** Opacity of one hierarchy node, with a reset to inherit again (FR-SYS-05, FR-NAV-02). */
export function NodeOpacity({ name, value, canReset, onChange }: NodeOpacityProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <OpacitySlider
          label={t("tree.opacity", { name })}
          value={value}
          onChange={onChange}
          testId="node-opacity"
        />
      </div>
      <button
        type="button"
        disabled={!canReset}
        onClick={() => onChange(null)}
        className="h-6 rounded-control px-1.5 text-[11px] text-fg-muted transition-colors duration-150 hover:bg-white/[0.06] hover:text-fg disabled:pointer-events-none disabled:opacity-40"
      >
        {t("tree.opacityReset")}
      </button>
    </div>
  );
}
