import { redirect } from "next/navigation";

export default function ApplicationsRedirect() {
  redirect("/jobs?ansicht=Speichern");
}
