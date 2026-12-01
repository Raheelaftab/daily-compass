import { redirect } from "next/navigation";

/** Money dashboard arrives in Session 4 — send users to transactions for now. */
export default function MoneyIndexPage() {
  redirect("/money/transactions");
}
