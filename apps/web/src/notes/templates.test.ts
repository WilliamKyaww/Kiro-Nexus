import { describe, expect, it } from "vitest";
import { dailyTemplate, fillTemplate, templateName, templatePaths, templateValues } from "./templates";

describe("note templates", () => {
  const paths = ["meetings/kickoff.md", "templates/Meeting.md", "Templates/daily.md", "templates/notes.txt", "templates/a/Retro.md", "templatesx/no.md"];

  it("lists notes under templates/ and names them", () => {
    expect(templatePaths(paths)).toEqual(["templates/a/Retro.md", "Templates/daily.md", "templates/Meeting.md"]);
    expect(templateName("templates/Meeting notes.md")).toBe("Meeting notes");
    expect(dailyTemplate(paths)).toBe("Templates/daily.md");
    expect(dailyTemplate(["templates/Daily note.md"])).toBe("templates/Daily note.md");
    expect(dailyTemplate(["templates/Meeting.md"])).toBeNull();
  });

  it("fills values in the workspace zone", () => {
    // 23:30 UTC on 1 December is already 2 December in Auckland and still 1 December in London.
    const at = new Date("2026-12-01T23:30:00.000Z");
    expect(templateValues("Retro", "Europe/London", at)).toEqual({ title: "Retro", date: "2026-12-01", time: "23:30", weekday: "Tuesday" });
    expect(templateValues("Retro", "Pacific/Auckland", at).date).toBe("2026-12-02");
  });

  it("replaces known placeholders, keeps unknown ones and adds a heading when there is none", () => {
    const values = { title: "Retro", date: "2026-12-01", time: "09:00", weekday: "Tuesday" };
    expect(fillTemplate("# {{ Title }}\n\n{{date}} {{TIME}} ({{weekday}}) {{owner}}", values))
      .toBe("# Retro\n\n2026-12-01 09:00 (Tuesday) {{owner}}");
    expect(fillTemplate("## Agenda\n\n- ", values)).toBe("# Retro\n\n## Agenda\n\n- ");
  });
});
