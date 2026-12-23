import { expect, it } from "vitest";
import { title } from "../lib/notes";
it("normalizes titles and checks boundaries", () => {
  expect(title.parse("  draft ")).toBe("draft");
  expect(title.safeParse(" ").success).toBe(false);
  expect(title.safeParse("x".repeat(100)).success).toBe(true);
  expect(title.safeParse("x".repeat(101)).success).toBe(false);
});
