import ProfilePage from "@/components/ProfilePage";

// Public profile: /u/<userId> — same page as /profile, viewing that member.
export default function PublicProfilePage({ params }: { params: { id: string } }) {
  return <ProfilePage viewedUserId={params.id} />;
}
