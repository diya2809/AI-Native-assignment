import { describe, expect, it } from "vitest";
import { suggestablePeople, upsertShare, type ShareEntry } from "./people";

const alice = { id: "a", email: "alice@ajaia.test", name: "Alice" };
const bob = { id: "b", email: "bob@ajaia.test", name: "Bob" };
const carol = { id: "c", email: "carol@ajaia.test", name: "Carol" };
const share = (p: typeof alice, role: ShareEntry["role"]): ShareEntry => ({ userId: p.id, email: p.email, name: p.name, role });

describe("suggestablePeople", () => {
  it("leaves out the owner and people who already have access", () => {
    expect(suggestablePeople([alice, bob, carol], [share(bob, "editor")], "a")).toEqual([carol]);
  });

  it("still works before the owner is known", () => {
    expect(suggestablePeople([alice, bob], [], null)).toEqual([alice, bob]);
  });
});

describe("upsertShare", () => {
  it("replaces an existing person's role in place", () => {
    const result = upsertShare([share(bob, "editor"), share(carol, "viewer")], share(bob, "viewer"));
    expect(result).toEqual([share(bob, "viewer"), share(carol, "viewer")]);
  });

  it("adds a new person in name order", () => {
    const result = upsertShare([share(alice, "viewer"), share(carol, "editor")], share(bob, "editor"));
    expect(result.map((s) => s.name)).toEqual(["Alice", "Bob", "Carol"]);
  });
});
