import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { isLoopbackRequest, localSigninEnabled } from "./app/lib/localSignin";

const parseEmails = (raw: string | undefined): string[] =>
  (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

const allowed = parseEmails(process.env.ALLOWED_EMAILS);
const admins = parseEmails(process.env.ADMIN_EMAILS);

export type Role = "admin" | "user";

// no password: see app/lib/localSignin.ts
const local = Credentials({
  id: "local",
  name: "Local admin",
  credentials: {},
  authorize(_credentials, request) {
    const id = process.env.LOCAL_SIGNIN_USER_ID;
    if (!id || !localSigninEnabled()) return null;
    if (!isLoopbackRequest(request.headers)) return null;
    return { id, name: "Local admin" };
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: localSigninEnabled() ? [Google, local] : [Google],
  // else decided by Auth.js, which the empty AUTH_URL of `dev:local` turns off
  ...(localSigninEnabled() && { trustHost: true }),
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "local") return localSigninEnabled();
      if (allowed.length === 0) return true;
      const email = user.email?.toLowerCase();
      return !!email && allowed.includes(email);
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "local") {
        token.local = true;
        token.userId = user.id;
        token.role = "admin";
      }
      // a local session is worth nothing where the local sign-in is not offered
      if (token.local && !localSigninEnabled()) return null;
      if (account && profile && "sub" in profile && profile.sub) {
        token.userId = profile.sub as string;
      }
      if (account && profile && typeof profile.email === "string") {
        token.role = admins.includes(profile.email.toLowerCase())
          ? "admin"
          : "user";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.userId) {
        session.user.id = token.userId as string;
      }
      if (session.user) {
        session.user.role = (token.role as Role | undefined) ?? "user";
      }
      return session;
    },
  },
});

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: Role;
    local?: boolean;
  }
}
