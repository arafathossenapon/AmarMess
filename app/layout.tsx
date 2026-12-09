import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = { title: "AmarMess", description: "Meals and expenses for your mess", icons: { icon: { url: "/amarmess-32.png", sizes: "32x32", type: "image/png" }, apple: "/amarmess-192.png" } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
