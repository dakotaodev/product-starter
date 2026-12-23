import { session } from "../../lib/session";
import { redirect } from "next/navigation";
import { logout } from "../actions";
import { Form } from "../forms";
import { Card } from "../../components/ui/card";
export default async function Dashboard() {
  const db = await session();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/");
  const { data, error } = await db
    .from("notes")
    .select("id,title")
    .order("created_at", { ascending: false })
    .limit(50);
  return (
    <div className="grid gap-6">
      <header className="flex items-center justify-between">
        <h1>Workspace</h1>
        <form action={logout}>
          <button>Sign out</button>
        </form>
      </header>
      <Card className="px-6">
        <Form note />
      </Card>
      <h2 className="font-semibold">Recent notes</h2>
      {error ? (
        <p role="alert">Could not load notes.</p>
      ) : !data?.length ? (
        <p>No notes yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {data.map((row) => (
            <li className="py-3 break-words" key={row.id}>
              {row.title}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
