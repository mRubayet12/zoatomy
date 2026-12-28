import { describe, expect, it } from "vitest";
import { encodeUrlState, parseUrlState } from "./urlState";

describe("URL state", () => {
  it("round-trips the camera pose (rounded to mm)", () => {
    const q = encodeUrlState({
      selected: [],
      isolate: false,
      camera: { position: [0.12345, 1, 2], target: [0, 0.9, 0] },
    });
    expect(q).toContain("cam=0.123,1,2,0,0.9,0");
    expect(parseUrlState(q).camera).toEqual({ position: [0.123, 1, 2], target: [0, 0.9, 0] });
    expect(parseUrlState("?cam=1,2,3").camera).toBeUndefined();
    expect(parseUrlState("?cam=1,2,3,a,5,6").camera).toBeUndefined();
  });

  it("round-trips", () => {
    const s = {
      speciesId: "fixture-species",
      selected: ["fx.frame.core", "fx.shell.dome"],
      systems: [
        { id: "fx-frame", opacity: 1 },
        { id: "fx-shell", opacity: 0.4 },
      ],
      isolate: true,
    };
    const q = encodeUrlState(s);
    expect(q).toBe(
      "?v=1&sp=fixture-species&sel=fx.frame.core,fx.shell.dome&sys=fx-frame,fx-shell:0.4&iso=1",
    );
    expect(parseUrlState(q)).toEqual(s);
  });

  it("is tolerant of junk", () => {
    const s = parseUrlState("?sp=BAD SPECIES&sel=ok.id,NOT OK,,x&sys=a:zz,b:2,c:-1,&iso=yes");
    expect(s.speciesId).toBeUndefined();
    expect(s.selected).toEqual(["ok.id", "x"]);
    expect(s.systems).toEqual([
      { id: "b", opacity: 1 },
      { id: "c", opacity: 0 },
    ]);
    expect(s.isolate).toBe(false);
  });

  it("distinguishes 'no systems visible' from 'not specified'", () => {
    expect(parseUrlState("?sys=").systems).toEqual([]);
    expect(parseUrlState("?v=1").systems).toBeUndefined();
  });
});

describe("labels in the URL (ADR 0034)", () => {
  it("round-trips lb and la", () => {
    const q = encodeUrlState({ selected: [], isolate: false, labels: true, latin: true });
    expect(q).toContain("lb=1");
    expect(q).toContain("la=1");
    const s = parseUrlState(q);
    expect(s.labels).toBe(true);
    expect(s.latin).toBe(true);
    expect(parseUrlState("?v=1").labels).toBeUndefined();
  });
  it("round-trips the exploded view (owner review 8)", () => {
    const q = encodeUrlState({
      selected: [],
      isolate: false,
      explode: { amount: 0.7, scope: "selection" },
    });
    expect(q).toContain("ex=70:s");
    expect(parseUrlState(q).explode).toEqual({ amount: 0.7, scope: "selection" });
    expect(parseUrlState("?ex=40").explode).toEqual({ amount: 0.4, scope: "all" });
    expect(parseUrlState("?ex=abc").explode).toBeUndefined();
  });
});
