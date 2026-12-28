import { describe, expect, it } from "vitest";
import { contextualGuideDismissed } from "./contextualGuides";

describe("contextual guide acknowledgement", () => {
  it("only shows requested guides until dismissed", () => {
    expect(contextualGuideDismissed(null)).toBe(true);
    expect(contextualGuideDismissed("requested")).toBe(false);
    expect(contextualGuideDismissed("dismissed")).toBe(true);
    expect(() => contextualGuideDismissed("false")).toThrow(TypeError);
  });
});
