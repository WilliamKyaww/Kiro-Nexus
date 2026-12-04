import { expect, it } from "vitest";
import { githubLabel } from "./github";

it("names GitHub addresses as Manuscript does (DEC-123)", () => {
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey")).toBe("harbour-survey");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/tree/main")).toBe("harbour-survey (main)");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/tree/main/raw/tides")).toBe("tides · harbour-survey");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/blob/main/docs/read%20me.md")).toBe("read me.md · harbour-survey");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/issues/12")).toBe("harbour-survey#12");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/pull/7#discussion")).toBe("harbour-survey#7");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/commit/0123456789abcdef")).toBe("harbour-survey@0123456");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/releases/tag/v1.2")).toBe("harbour-survey v1.2");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey/wiki")).toBe("harbour-survey · wiki");
  expect(githubLabel("https://github.com/fictional-lab/harbour-survey.git")).toBe("harbour-survey");
  expect(githubLabel("https://www.github.com/fictional-lab")).toBe("fictional-lab");
  expect(githubLabel("https://github.com/")).toBe("GitHub");
});

it("leaves other addresses alone", () => {
  for (const href of ["https://gitlab.com/fictional-lab/harbour", "https://github.com.example.org/a/b", "ftp://github.com/a/b", "not a url", "/notes/a.md"]) {
    expect(githubLabel(href)).toBeNull();
  }
});
