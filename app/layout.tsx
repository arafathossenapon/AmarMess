import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = { title: "AmarMess", description: "Meals and expenses for your mess", icons: { apple: "/amarmess-192.png" } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
