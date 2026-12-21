import { Card } from "../components/ui/card";
import { Form } from "./forms";
export default function Page() {
  return (
    <Card className="mx-auto max-w-sm px-6">
      <h1>Sign in</h1>
      <Form />
    </Card>
  );
}
