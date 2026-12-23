import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, parseQuantity, parsePdfTextLines } from "../js/invoice-import.js";

test("parses a quantity and unit from one CSV field", () => {
  assert.deepEqual(parseQuantity("7 Lengths"), { qty: 7, qty_unit: "Lengths" });
  assert.deepEqual(parseQuantity("3 (doubles)"), { qty: 3, qty_unit: "doubles" });
  assert.deepEqual(parseQuantity("16"), { qty: 16, qty_unit: "" });
});

test("parses quoted CSV item rows and currency values", () => {
  const csv = 'ITEM,QTY,PRICE\n"20mm PVC Conduit (3m)","7 Lengths","GHS 12.50"\n"Ceiling Junction Box",1,-';
  assert.deepEqual(parseCSV(csv), [
    { item: "20mm PVC Conduit (3m)", qty: 7, qty_unit: "Lengths", price: 12.5 },
    { item: "Ceiling Junction Box", qty: 1, qty_unit: "", price: 0 }
  ]);
});

test("supports CSV files with a separate unit column", () => {
  const csv = "Description,Quantity,Unit,Unit Price\nSaddles clips,25,Pieces,0.50";
  assert.deepEqual(parseCSV(csv), [
    { item: "Saddles clips", qty: 25, qty_unit: "Pieces", price: 0.5 }
  ]);
});

test("maps PDF item, quantity and price columns into editable invoice rows", () => {
  const rows = parsePdfTextLines([
    { text: "ITEM  QTY  PRICE" },
    {
      text: "20mm PVC Conduit (3m)  7 Lengths  -",
      columns: {
        item: "20mm PVC Conduit (3m)",
        qty: "7 Lengths",
        price: "-"
      }
    }
  ]);
  assert.deepEqual(rows, [
    { item: "20mm PVC Conduit (3m)", qty: 7, qty_unit: "Lengths", price: 0 }
  ]);
});


test("extracts Vsbil PDF rows containing both unit price and line amount", () => {
  const rows = parsePdfTextLines([
    { text: "Invoice for Kofi Mensah" },
    { text: "Description Qty Unit Price Amount" },
    { text: "Cement 2 Bags GHS 95.00 GHS 190.00" },
    { text: "Subtotal GHS 190.00" },
    { text: "Thank you for your business" }
  ]);
  assert.deepEqual(rows, [
    { item: "Cement", qty: 2, qty_unit: "Bags", price: 95 }
  ]);
});


test("uses explicit PDF table columns and ignores the extended line amount", () => {
  const rows = parsePdfTextLines([
    { text: "Description Qty Unit Price Amount" },
    {
      text: "Wood 100 150.00 15000.00",
      columns: { item: "Wood", qty: "100", price: "150.00", amount: "15000.00" }
    },
    {
      text: "2*4 100 95.00 9500.00",
      columns: { item: "2*4", qty: "100", price: "95.00", amount: "9500.00" }
    }
  ]);
  assert.deepEqual(rows, [
    { item: "Wood", qty: 100, qty_unit: "", price: 150 },
    { item: "2*4", qty: 100, qty_unit: "", price: 95 }
  ]);
});

test("infers a missing quantity from unit price and line amount", () => {
  const rows = parsePdfTextLines([
    { text: "Description Qty Unit Price Amount" },
    { text: "Nails 3 inches 85.00 595.00" }
  ]);
  assert.deepEqual(rows, [
    { item: "Nails 3 inches", qty: 7, qty_unit: "", price: 85 }
  ]);
});
