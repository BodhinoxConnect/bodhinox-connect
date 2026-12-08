import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/AuthForms";
import { getAdmin } from "@/lib/server/auth";

export const metadata = { title: "Sign in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ set?: string }> }) {
  if (await getAdmin()) redirect("/bodhidesk");
  const { set } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-body font-semibold">Sign in to the hiring panel</h1>
      <LoginForm notice={set ? "Your password is set. Sign in with it now." : undefined} />
    </>
  );
}
