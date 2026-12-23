"use client";
import { useActionState } from "react";
import { login, save } from "./actions";
import { Input } from "../components/ui/input";
export function Form({ note = false }: { note?: boolean }) {
  const [message, action, pending] = useActionState(note ? save : login, "");
  return (
    <form action={action}>
      {note ? (
        <label>
          Note title
          <Input name="title" required maxLength={100} />
        </label>
      ) : (
        <>
          <label>
            Email
            <Input type="email" autoComplete="email" name="email" required />
          </label>
          <label>
            Password
            <Input
              type="password"
              autoComplete="current-password"
              name="password"
              required
            />
          </label>
        </>
      )}
      <button disabled={pending}>
        {pending ? "Working…" : note ? "Add note" : "Sign in"}
      </button>
      <span role="status">{message}</span>
    </form>
  );
}
