import type { Metadata } from "next";
import AdminDashboard from "@/components/AdminDashboard";

export const metadata: Metadata = { title: "Admin" };

// The dashboard loads real data from GET /api/admin (Admin-only) and
// shows an honest restricted state on 401/403. Middleware only checks
// that a session cookie exists; the API route is the real role check.
export default function AdminPage() {
  return <AdminDashboard />;
}
