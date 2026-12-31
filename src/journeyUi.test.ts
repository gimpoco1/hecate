import { describe, expect, it } from "vitest";
import { isInSystemGestureZone, releaseDetent } from "./journeyUi";

const heights = { collapsed: 108, half: 460, full: 760 };

describe("journey drawer gesture", () => {
  it("uses the nearest stop after slow drags in either direction", () => {
    expect(releaseDetent(heights, "collapsed", 230, 0.1)).toBe("collapsed");
    expect(releaseDetent(heights, "collapsed", 390, 0)).toBe("half");
    expect(releaseDetent(heights, "full", 500, -0.2)).toBe("half");
    expect(releaseDetent(heights, "half", 665, 0.2)).toBe("full");
  });

  it("responds to short flicks and clamps overscroll", () => {
    expect(releaseDetent(heights, "collapsed", 150, 0.9)).toBe("half");
    expect(releaseDetent(heights, "half", 420, -0.7)).toBe("collapsed");
    expect(releaseDetent(heights, "half", 525, 1)).toBe("full");
    expect(releaseDetent(heights, "full", 790, 1)).toBe("full");
  });

  it("reserves the native home indicator", () => {
    expect(isInSystemGestureZone(844, 796)).toBe(true);
    expect(isInSystemGestureZone(844, 795)).toBe(false);
  });
});
