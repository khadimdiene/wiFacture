import { PackageOpen } from "lucide-react";

export function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
      <PackageOpen className="mx-auto h-10 w-10 text-gray-300" />
      <p className="mt-3 font-display text-lg font-bold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
