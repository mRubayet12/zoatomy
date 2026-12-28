import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useUiStore } from "@/state/uiStore";
import { HelpDialog } from "./HelpDialog";

/**
 * Every global shortcut handled in useHotkeys is listed in the help (owner review 10: E was
 * missing), and touch gestures show on phones.
 */
describe("help dialog", () => {
  beforeEach(() => useUiStore.getState().setHelpOpen(true));

  it("lists every single-key shortcut that useHotkeys handles", () => {
    const src = readFileSync(resolve(__dirname, "../../app/useHotkeys.ts"), "utf8");
    const handled = new Set(
      [...src.matchAll(/e\.key === "([^"]+)"/g)]
        .map((m) => m[1]!.toUpperCase())
        .filter((k) => k.length === 1 && /[A-Z?/[\]]/.test(k)),
    );
    render(<HelpDialog />);
    const listed = screen
      .getAllByRole("definition")
      .map((d) => d.previousElementSibling?.textContent ?? "")
      .join(" ")
      .toUpperCase();
    for (const k of handled) expect(listed, `shortcut ${k}`).toMatch(new RegExp(`(^|\\s)\\${k}`));
  });

  it("shows touch gestures on a phone", () => {
    useUiStore.getState().setLayout("phone");
    render(<HelpDialog />);
    const touch = screen.getByTestId("help-touch");
    expect(within(touch).getByText(/^Pinch: zooms toward the point between/)).toBeInTheDocument();
    expect(within(touch).getByText("Double-tap")).toBeInTheDocument();
  });

  it("has an About tab at the top with the review notice (owner review 12)", () => {
    useUiStore.getState().setLayout("phone");
    render(<HelpDialog />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Controls", "About"]);
    // Radix tabs switch on mouse down (and keyboard), not on a plain click event.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "About" }), { button: 0 });
    expect(screen.getByTestId("about-notice")).toHaveTextContent("not medical advice");
  });
});
