import { describe, expect, it } from "vitest";
import {
  APPLICATION_STATUSES,
  boardMoveLabel,
  boardMoveTargets,
} from "@/lib/application-status";

describe("board move arrows follow column order", () => {
  it("Wishlist only points right", () => {
    const labels = boardMoveTargets("WISHLIST").map((to) =>
      boardMoveLabel("WISHLIST", to)
    );
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every((label) => label.startsWith("→ "))).toBe(true);
    expect(labels).toContain("→ Applied");
    expect(labels).toContain("→ Reject");
  });

  it("Rejected only points left", () => {
    const targets = boardMoveTargets("REJECTED");
    expect(targets).toEqual(["WISHLIST", "APPLIED", "INTERVIEW", "OFFER"]);
    const labels = targets.map((to) => boardMoveLabel("REJECTED", to));
    expect(labels).toEqual([
      "← Wishlist",
      "← Applied",
      "← Interview",
      "← Offer",
    ]);
  });

  it("middle columns point left to earlier columns and right to later ones", () => {
    expect(boardMoveLabel("APPLIED", "WISHLIST")).toBe("← Wishlist");
    expect(boardMoveLabel("APPLIED", "INTERVIEW")).toBe("→ Interview");
    expect(boardMoveLabel("APPLIED", "REJECTED")).toBe("→ Reject");
    expect(boardMoveLabel("INTERVIEW", "APPLIED")).toBe("← Applied");
    expect(boardMoveLabel("INTERVIEW", "OFFER")).toBe("→ Offer");
    expect(boardMoveLabel("OFFER", "INTERVIEW")).toBe("← Interview");
    expect(boardMoveLabel("OFFER", "REJECTED")).toBe("→ Reject");
  });

  it("every column’s arrows match left/right on the board", () => {
    for (const from of APPLICATION_STATUSES) {
      const fromIdx = APPLICATION_STATUSES.indexOf(from);
      for (const to of boardMoveTargets(from)) {
        const toIdx = APPLICATION_STATUSES.indexOf(to);
        const label = boardMoveLabel(from, to);
        if (toIdx < fromIdx) {
          expect(label.startsWith("← ")).toBe(true);
        } else {
          expect(label.startsWith("→ ")).toBe(true);
        }
      }
    }
  });
});
