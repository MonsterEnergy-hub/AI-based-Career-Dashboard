import { redirect } from "next/navigation";

/** Alte Adresse: Es gibt nur noch ein Karriereprofil. */
export default function LegacyWorkspaceRedirect() {
  redirect("/profil");
}
