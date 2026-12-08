import Link from "next/link";
import { SetPasswordForm } from "@/components/admin/AuthForms";
import { findToken } from "@/lib/server/admins";

export const metadata = { title: "Set your password" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const t = token ? await findToken(token) : null;
  if (!t) {
    return (
      <>
        <h1 className="text-body font-semibold">This link is not valid any more</h1>
        <p className="mt-2 text-small text-muted-foreground">Links work once and expire after 48 hours. Ask the owner for a new one.</p>
        <Link href="/bodhidesk/login" className="mt-6 inline-block text-small text-primary underline underline-offset-4">
          Go to sign in
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-body font-semibold">{t.purpose === "invite" ? `Welcome, ${t.name}` : "Choose a new password"}</h1>
      <p className="mt-1 mb-6 text-small text-muted-foreground">
        Set a password for <span className="text-foreground">{t.email}</span>.
      </p>
      <SetPasswordForm token={token} email={t.email} />
    </>
  );
}
