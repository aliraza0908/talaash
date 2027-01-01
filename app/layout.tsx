import type { Metadata } from "next";
import "./globals.css";
import RouteTransition from "@/components/RouteTransition";
import OfflineBanner from "@/components/OfflineBanner";

export const metadata: Metadata = { metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"), title: { default: "Talash | Find your next opportunity", template: "%s | Talash" }, description: "A place for Pakistani students and fresh graduates to learn, earn, and get discovered.", openGraph: { title: "Talash | Learn. Earn. Get discovered.", description: "Pakistan's student-powered professional network.", type: "website" }, twitter: { card: "summary_large_image", title: "Talash", description: "Pakistan's student-powered professional network." }, other: { "sideprojectors-verification": "d1aafc0eac5a085f5ce337e4a9c3c9bc" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><OfflineBanner /><RouteTransition />{children}</body></html>; }