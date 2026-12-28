import { MousePointerClick, Rotate3d, Search } from "lucide-react";
import { t } from "@/i18n/t";
import { useSettingsStore } from "@/state/settingsStore";
import { Button } from "@/ui/components/Button";

/** First-visit tips (CLAUDE.md §3.6): small, dismissible, never blocks the viewport, never returns. */
export function Onboarding() {
  const dismissed = useSettingsStore((s) => s.onboardingDismissed);
  const dismiss = useSettingsStore((s) => s.dismissOnboarding);
  if (dismissed) return null;
  const tips = [
    { icon: Rotate3d, text: t("onboarding.rotate") },
    { icon: MousePointerClick, text: t("onboarding.select") },
    { icon: Search, text: t("onboarding.search") },
  ];
  return (
    <section
      aria-labelledby="onboarding-title"
      className="glass pointer-events-auto absolute top-4 right-4 w-72 animate-enter rounded-panel p-4"
      data-testid="onboarding"
    >
      <h2 id="onboarding-title" className="mb-3 text-sm font-semibold text-fg">
        {t("onboarding.title")}
      </h2>
      <ul className="mb-4 space-y-2.5">
        {tips.map(({ icon: Icon, text }) => (
          <li key={text} className="flex gap-2.5 text-sm text-fg-muted">
            <Icon size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
      <Button variant="accent" onClick={dismiss}>
        {t("onboarding.dismiss")}
      </Button>
    </section>
  );
}
