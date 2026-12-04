import type { LucideIcon } from "lucide-react";
import {
  CreditCard,
  KeyRound,
  LayoutDashboard,
  ScrollText,
  TerminalSquare,
} from "lucide-react";

export type View = "overview" | "requests" | "keys" | "billing" | "playground";

export interface NavItem {
  id: View;
  label: string;
  icon: LucideIcon;
  hint: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, hint: "Usage, quota and invoice" },
  { id: "requests", label: "Requests", icon: ScrollText, hint: "Per-call metering ledger" },
  { id: "keys", label: "API keys", icon: KeyRound, hint: "Tenant credentials" },
  { id: "billing", label: "Billing", icon: CreditCard, hint: "Plans, Stripe, reconciliation" },
  { id: "playground", label: "Playground", icon: TerminalSquare, hint: "Metered live requests" },
];

export const VIEW_TITLES: Record<View, string> = {
  overview: "Overview",
  requests: "Request ledger",
  keys: "API keys",
  billing: "Billing & plans",
  playground: "Playground",
};
