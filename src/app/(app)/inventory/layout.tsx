import { StoreGate } from "@/components/layout/StoreGate";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return <StoreGate purpose="le stock">{children}</StoreGate>;
}
