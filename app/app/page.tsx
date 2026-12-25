import { redirect } from "next/navigation";

// The old /app workspace was a hard-coded demo with fake people and numbers.
// The real product lives on /feed, /explore, /network, /messages and /profile.
export default function AppPage() {
  redirect("/feed");
}
