import "./globals.css";
export const metadata = { title: "Workspace" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main className="mx-auto max-w-xl px-6 py-20">{children}</main>
      </body>
    </html>
  );
}
