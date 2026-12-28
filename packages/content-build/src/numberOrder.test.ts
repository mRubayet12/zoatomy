import { describe, expect, it } from "vitest";
import { compareNames } from "./numberOrder";

const sorted = (names: string[]) => [...names].sort(compareNames);

describe("number order (owner review 12)", () => {
  it("orders ordinal words by number", () => {
    expect(
      sorted(["Eleventh rib", "First rib", "Second rib", "Twelfth rib", "Third rib", "Tenth rib"]),
    ).toEqual(["First rib", "Second rib", "Third rib", "Tenth rib", "Eleventh rib", "Twelfth rib"]);
  });

  it("orders numbers by value and spinal levels from the head down", () => {
    expect(sorted(["Vertebra T10", "Vertebra T2", "Vertebra T1"])).toEqual([
      "Vertebra T1",
      "Vertebra T2",
      "Vertebra T10",
    ]);
    expect(
      sorted([
        "Intervertebral disc (L1–L2)",
        "Intervertebral disc (T12–L1)",
        "Intervertebral disc (C7–T1)",
        "Intervertebral disc (T1–T2)",
        "Intervertebral disc (C2–C3)",
      ]),
    ).toEqual([
      "Intervertebral disc (C2–C3)",
      "Intervertebral disc (C7–T1)",
      "Intervertebral disc (T1–T2)",
      "Intervertebral disc (T12–L1)",
      "Intervertebral disc (L1–L2)",
    ]);
  });

  it("leaves other names alphabetical", () => {
    expect(sorted(["Ulna", "Humerus", "Radius"])).toEqual(["Humerus", "Radius", "Ulna"]);
  });

  it("puts the great toe first and the little toe last", () => {
    expect(sorted(["Little toe", "Second toe", "Great toe", "Fourth toe", "Third toe"])).toEqual([
      "Great toe",
      "Second toe",
      "Third toe",
      "Fourth toe",
      "Little toe",
    ]);
  });
});
