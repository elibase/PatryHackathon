import { expect, test } from "vitest";
import { checkSelection } from "./file-selection";

test("accepts a single Excel filename regardless of case", () => {
  expect(checkSelection([{ name: "register.XLSX" }])).toBe("");
});
test("rejects missing, multiple or unsupported files", () => {
  const file = { name: "register.xlsx" };
  expect(checkSelection([])).toBeTruthy();
  expect(checkSelection([file, file])).toBeTruthy();
  expect(checkSelection([{ name: "register.xlsx.csv" }])).toBeTruthy();
});
