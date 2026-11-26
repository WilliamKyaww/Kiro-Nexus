// "Saved · edited <time>" on a note (wireframe features, Requirement 2.2).
import { describe, expect, it } from "vitest";
import { exactTime, relativeTime } from "./time";

const zone = "Europe/London";
const now = new Date("2026-11-25T14:30:00Z"); // Wednesday 25 November 2026, 14:30 in London

describe("relativeTime", () => {
  it("says just now under a minute, and for a clock slightly behind the file's", () => {
    expect(relativeTime("2026-11-25T14:29:31Z", now, zone)).toBe("just now");
    expect(relativeTime("2026-11-25T14:30:00Z", now, zone)).toBe("just now");
    expect(relativeTime("2026-11-25T14:30:20Z", now, zone)).toBe("just now");
  });

  it("counts minutes under an hour", () => {
    expect(relativeTime("2026-11-25T14:29:00Z", now, zone)).toBe("1 minute ago");
    expect(relativeTime("2026-11-25T14:20:00Z", now, zone)).toBe("10 minutes ago");
    expect(relativeTime("2026-11-25T13:30:01Z", now, zone)).toBe("59 minutes ago");
  });

  it("counts hours earlier the same day", () => {
    expect(relativeTime("2026-11-25T13:30:00Z", now, zone)).toBe("1 hour ago");
    expect(relativeTime("2026-11-25T12:10:00Z", now, zone)).toBe("2 hours ago");
    expect(relativeTime("2026-11-25T00:00:00Z", now, zone)).toBe("14 hours ago");
  });

  it("says yesterday for the day before, even under 24 hours ago, then gives the date", () => {
    expect(relativeTime("2026-11-24T23:50:00Z", now, zone)).toBe("yesterday");
    expect(relativeTime("2026-11-24T08:00:00Z", now, zone)).toBe("yesterday");
    expect(relativeTime("2026-11-23T09:00:00Z", now, zone)).toBe("23 Nov");
    expect(relativeTime("2025-11-23T09:00:00Z", now, zone)).toBe("23 Nov 2025");
  });

  it("places days in the zone it is given", () => {
    // 00:30 in Tokyo on the 26th is 15:30 on the 25th in London.
    const late = new Date("2026-11-25T15:30:00Z");
    expect(relativeTime("2026-11-25T13:00:00Z", late, "Europe/London")).toBe("2 hours ago");
    expect(relativeTime("2026-11-25T13:00:00Z", late, "Asia/Tokyo")).toBe("yesterday");
  });

  it("says nothing for a time it cannot read", () => {
    expect(relativeTime("not a time", now, zone)).toBe("");
  });
});

describe("exactTime", () => {
  it("gives the full date and time in British English", () => {
    expect(exactTime("2026-11-25T14:03:00Z", zone)).toBe("Wednesday 25 November 2026 at 14:03");
  });
});
