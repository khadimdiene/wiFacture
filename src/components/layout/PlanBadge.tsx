"use client";

import Link from "next/link";
import { useOrg } from "@/lib/org-context";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export function PlanBadge({ className }: { className?: string }) {
  const { plan, org } = useOrg();
  const { t } = useT();
  if (!plan || !org) return null;
  const label = org.is_trial && org.effective_plan === org.plan ? t("plan.trialBadge", { plan: plan.name }) : plan.name;
  return (
    <Link
      href="/settings?tab=billing"
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        plan.code === "entreprise" ? "bg-wax text-ink" : plan.code === "pro" ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-700",
        className,
      )}
    >
      {label}
    </Link>
  );
}
