import { StoreGate } from "@/components/layout/StoreGate";

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return <StoreGate purpose="la caisse">{children}</StoreGate>;
}
