"use server";
import { session } from "../lib/session";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { addNote } from "../lib/notes";
export async function login(_: string, form: FormData) {
  const db = await session(true);
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email")).trim(),
    password: String(form.get("password")),
  });
  if (error) return "Sign-in failed. Check your credentials.";
  redirect("/dashboard");
}
export async function logout() {
  const db = await session(true);
  await db.auth.signOut({ scope: "local" });
  redirect("/");
}
export async function save(_: string, form: FormData) {
  const message = await addNote(await session(true), form.get("title"));
  revalidatePath("/dashboard");
  return message;
}
