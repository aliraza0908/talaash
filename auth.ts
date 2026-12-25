import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { ensureAdmin } from "@/lib/server/admin";
import { emailError } from "@/lib/limits";

// Auth.js (NextAuth v5) credentials auth on MongoDB.
// A user can only sign in after email OTP verification (emailVerified set).
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/auth" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const email = String(credentials?.email || "").toLowerCase();
        const password = String(credentials?.password || "");
        if (!email || !password || emailError(email)) return null;
        await connectDb();
        const user = await User.findOne({ email });
        if (!user || user.banned) return null;
        if (!user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;
        // ADMIN_EMAIL match -> admin, no manual database edit needed.
        await ensureAdmin(user);
        return { id: String(user._id), name: user.name, email: user.email, image: user.avatarUrl || null, role: user.role };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) { token.id = user.id; token.role = (user as { role?: string }).role; return token; }
      // A deleted (or banned) account's token dies immediately, even if
      // the browser still holds the cookie after permanent deletion.
      if (token.id) {
        await connectDb();
        const alive = await User.exists({ _id: token.id, banned: { $ne: true } });
        if (!alive) return null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) { session.user.id = String(token.id || ""); (session.user as { role?: string }).role = token.role as string; }
      return session;
    },
  },
});
