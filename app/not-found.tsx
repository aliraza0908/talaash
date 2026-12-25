import Link from "next/link";

// Custom 404 page for the whole app.
export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "70vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "40px 20px",
        fontFamily: "inherit",
      }}
    >
      <h1 style={{ fontSize: 56, margin: "0 0 8px" }}>404</h1>
      <p style={{ color: "#6b7280", margin: "0 0 20px" }}>
        Page Not Found — the page you are looking for does not exist.
      </p>
      <Link
        href="/"
        style={{
          background: "#6d28d9",
          color: "#fff",
          padding: "12px 22px",
          borderRadius: 9,
          fontWeight: 700,
          textDecoration: "none",
        }}
      >
        Go to Home
      </Link>
    </main>
  );
}
