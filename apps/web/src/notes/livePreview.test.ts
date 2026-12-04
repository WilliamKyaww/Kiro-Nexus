import { expect, it } from "vitest";
import { tableAligns, tableCells } from "./livePreview";

it("reads a table row's cells as GitHub does (DEC-123)", () => {
  expect(tableCells("| Tide | Height (m) |")).toEqual(["Tide", "Height (m)"]);
  expect(tableCells("Tide | Height")).toEqual(["Tide", "Height"]);
  expect(tableCells(String.raw`| a \| b | ${"`c`"} |`)).toEqual(["a | b", "`c`"]);
  expect(tableCells("| one | |")).toEqual(["one", ""]);
});

it("reads each column's alignment from the delimiter row", () => {
  expect(tableAligns("| :--- | :---: | ---: | --- |")).toEqual(["left", "center", "right", null]);
});
