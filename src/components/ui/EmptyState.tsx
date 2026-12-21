import { PackageOpen } from "lucide-react";

export function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
      <span className="icon-glow mx-auto flex h-14 w-14 items-center justify-center text-sky-500">
        <PackageOpen className="h-9 w-9" />
      </span>
      <p className="mt-4 font-display text-lg font-bold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
