// The graph settings panel's stored values: defaults, ranges and groups.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, HUES, MAX_GROUPS, nextHue, RANGES, sanitiseSettings } from "./settings";

describe("the graph settings", () => {
  it("falls back to the defaults for anything missing or of the wrong type", () => {
    expect(sanitiseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitiseSettings("nonsense")).toEqual(DEFAULT_SETTINGS);
    expect(sanitiseSettings({ issues: "yes", nodeSize: "big", search: 4 })).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps stored values, holding numbers inside their ranges", () => {
    const s = sanitiseSettings({ issues: false, arrows: true, search: "path:meetings", nodeSize: 99, repel: -4, linkDistance: 120 });
    expect(s).toMatchObject({ issues: false, arrows: true, search: "path:meetings", nodeSize: RANGES.nodeSize.max, repel: RANGES.repel.min, linkDistance: 120 });
    expect(sanitiseSettings({ centre: Number.NaN }).centre).toBe(DEFAULT_SETTINGS.centre);
  });

  it("colours by cluster unless told otherwise, and reads the old Colour by folder switch (DEC-126)", () => {
    expect(DEFAULT_SETTINGS.colourBy).toBe("cluster");
    expect(sanitiseSettings({ colourBy: "folder" }).colourBy).toBe("folder");
    expect(sanitiseSettings({ colourBy: "rainbow" }).colourBy).toBe("cluster");
    expect(sanitiseSettings({ folderColours: false }).colourBy).toBe("kind");
    expect(sanitiseSettings({ folderColours: true }).colourBy).toBe("cluster");
    expect(sanitiseSettings({ folderColours: false, colourBy: "folder" }).colourBy).toBe("folder");
  });

  it("keeps well-formed colour groups, up to the limit", () => {
    const groups = [{ query: "path:meetings", hue: "rose" }, { query: "x", hue: "purple" }, { hue: "teal" }, null];
    expect(sanitiseSettings({ groups }).groups).toEqual([{ query: "path:meetings", hue: "rose" }]);
    const many = Array.from({ length: 30 }, (_, i) => ({ query: `q${i}`, hue: "iris" }));
    expect(sanitiseSettings({ groups: many }).groups).toHaveLength(MAX_GROUPS);
  });

  it("gives a new group the first colour not in use", () => {
    expect(nextHue([])).toBe(HUES[0]);
    expect(nextHue([{ query: "", hue: "iris" }, { query: "", hue: "teal" }])).toBe("rose");
    expect(nextHue(HUES.map((hue) => ({ query: "", hue })))).toBe(HUES[0]);
  });
});
