import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TokenLedger — LLM metering & billing",
  description:
    "A multi-tenant LLM gateway with token metering, hard quotas, idempotent requests and Stripe billing.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
