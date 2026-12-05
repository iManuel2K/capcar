import { test, expect } from "vitest";
import {
  catalogQuerySchema,
  filterCatalogRecords,
  lookupPartCatalog,
} from "./part-catalog";
const record = {
  matchedNumber: "3611 7842178",
  matchedManufacturer: "BMW",
  number: "36117842200",
  manufacturer: "BMW",
  relation: "supersession",
  title: "Replacement wheel",
  sourceUrl: "https://catalog.example/item",
  note: "Check application",
};
test("keeps only exact source number/manufacturer and unique reference, without inferring fitment", () => {
  const input = catalogQuerySchema.parse({
    partNumber: "36117842178",
    manufacturer: "BMW",
  });
  expect(
    filterCatalogRecords(input, {
      records: [
        record,
        record,
        { ...record, matchedNumber: "36117842179" },
        { ...record, matchedManufacturer: "OTHER" },
      ],
    }),
  ).toEqual([record]);
  expect(() =>
    filterCatalogRecords(input, {
      records: [{ ...record, sourceUrl: "http://localhost" }],
    }),
  ).toThrow();
  expect(
    catalogQuerySchema.safeParse({ partNumber: "WBA12345678901234" }).success,
  ).toBe(false);
});
test("unconfigured catalog never returns invented references", async () => {
  expect(
    await lookupPartCatalog(
      catalogQuerySchema.parse({ partNumber: "36117842178" }),
      {},
    ),
  ).toEqual({
    status: "unconfigured",
    records: [],
    provider: null,
    checkedAt: null,
  });
});
