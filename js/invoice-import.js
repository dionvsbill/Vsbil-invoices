const PDFJS_VERSION = "4.10.38";

export function parseQuantity(value, separateUnit = "") {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!match) return { qty: 1, qty_unit: String(separateUnit || raw).trim() };
  const qty = Number(match[1].replace(",", "."));
  const embeddedUnit = match[2].trim().replace(/^\((.*)\)$/, "$1");
  return {
    qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
    qty_unit: String(separateUnit || embeddedUnit).trim()
  };
}

function parseMoney(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw === "-" || raw === "—" || raw.toLowerCase() === "n/a") return 0;
  const normalized = raw.replace(/[^0-9,.-]/g, "").replace(/,(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function parsePastedItems(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const result = [];
  for (const line of lines) {
    if (/^(item|description)\s+(qty|quantity)/i.test(line)) continue;
    const columns = line.split(/\t+|\s{2,}/).map(value => value.trim()).filter(Boolean);
    let description = "", quantity = "", price = "";
    if (columns.length >= 3) {
      description = columns.slice(0, -2).join(" ");
      quantity = columns[columns.length - 2];
      price = columns[columns.length - 1];
    } else {
      const match = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?\s*(?:\([^)]*\)|[A-Za-z]+)?)\s+(-|—|(?:GHS\s*)?[\d,]+(?:\.\d{1,2})?)$/i);
      if (!match) continue;
      [, description, quantity, price] = match;
    }
    if (!description || !quantity) continue;
    result.push({ item: description, ...parseQuantity(quantity), price: parseMoney(price) });
  }
  return result;
}
function normalizeHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function parseCSV(text) {
  const sample = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = sample.split(/\r?\n/, 1)[0] || "";
  const delimiters = [",", ";", "\t"];
  const delimiter = delimiters.sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"' && quoted && sample[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && sample[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some(value => value !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(value => value !== "")) rows.push(row);
  if (rows.length < 2) throw new Error("The CSV file has no item rows. Include a header row and at least one item.");

  const headers = rows[0].map(normalizeHeader);
  const find = names => headers.findIndex(header => names.includes(header));
  const itemIndex = find(["item", "description", "itemdescription", "product", "productname", "name"]);
  const qtyIndex = find(["qty", "quantity", "quantityordered"]);
  const unitIndex = find(["unit", "units", "quantityunit", "uom"]);
  const priceIndex = find(["unitprice", "price", "rate", "cost", "unitcost", "sellingprice"]);
  const amountIndex = find(["amount", "lineamount", "linetotal", "extendedprice", "totalprice"]);
  const hasHeaders = itemIndex >= 0 || qtyIndex >= 0 || priceIndex >= 0 || amountIndex >= 0;
  if (hasHeaders && priceIndex < 0) {
    throw new Error("The CSV needs a Unit Price or Price column. The Amount column is a line total, not a unit price.");
  }
  const indexes = hasHeaders
    ? { item: itemIndex >= 0 ? itemIndex : 0, qty: qtyIndex, unit: unitIndex, price: priceIndex, amount: amountIndex }
    : { item: 0, qty: 1, unit: rows[0].length >= 4 ? 2 : -1, price: rows[0].length >= 4 ? 3 : 2, amount: rows[0].length >= 5 ? 4 : -1 };
  const dataRows = hasHeaders ? rows.slice(1) : rows;
  const result = [];
  for (const values of dataRows) {
    const item = String(values[indexes.item] || "").trim();
    if (!item || /^(?:subtotal|total|discount|tax|vat|workmanship|balance due)$/i.test(item)) continue;
    const priceText = values[indexes.price];
    if (priceText === undefined || String(priceText).trim() === "") continue;
    const price = parseMoney(priceText);
    if (!Number.isFinite(price)) continue;
    let quantity = indexes.qty >= 0 && String(values[indexes.qty] || "").trim()
      ? parseQuantity(values[indexes.qty], indexes.unit >= 0 ? values[indexes.unit] : "")
      : null;
    if (!quantity && indexes.amount >= 0 && price > 0) {
      const lineAmount = parseMoney(values[indexes.amount]);
      const inferred = lineAmount / price;
      if (lineAmount > 0 && inferred > 0 && inferred <= 1000000) {
        quantity = { qty: Number(inferred.toFixed(3)), qty_unit: indexes.unit >= 0 ? String(values[indexes.unit] || "").trim() : "" };
      }
    }
    if (!quantity || !Number.isFinite(quantity.qty) || quantity.qty <= 0) continue;
    result.push({ item, ...quantity, price });
  }
  if (!result.length) throw new Error("No valid invoice items were found. Check that your CSV has Description, Quantity and Unit Price columns.");
  return result;
}

function parseArithmeticRow(raw) {
  // OCR can scramble visual column positions, but a printed line amount
  // provides a strong check: quantity × unit price must equal the amount.
  const matches = [...String(raw || "").matchAll(/(?:GHS|GH₵|₵|USD|\\$)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/gi)];
  if (matches.length < 3) return null;
  for (let start = matches.length - 3; start >= 0; start--) {
    const qtyText = matches[start][1];
    const priceText = matches[start + 1][1];
    const amountText = matches[start + 2][1];
    const qty = parseMoney(qtyText);
    const price = parseMoney(priceText);
    const amount = parseMoney(amountText);
    if (!(qty > 0) || !(price > 0) || !(amount > 0)) continue;
    if (Math.abs(qty * price - amount) > Math.max(0.03, amount * 0.003)) continue;
    const description = String(raw).slice(0, matches[start].index).trim().replace(/[|:–-]+$/, "").trim();
    if (!description) continue;
    return { item: description, quantity: qtyText, price: priceText, amount: amountText };
  }
  return null;
}

function lineText(items) {
  const sorted = items.sort((a, b) => a.x - b.x);
  let output = "";
  let previousX = null;
  for (const item of sorted) {
    const gap = previousX === null ? 0 : item.x - previousX;
    output += (output ? (gap > 22 ? "  " : " ") : "") + item.str;
    previousX = item.x;
  }
  return output.trim();
}

export function parsePdfTextLines(lines) {
  const parsed = [];
  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const isSummary = value => /^(?:sub\s*total|grand\s*total|total|workmanship|discount|balance\s*due|amount\s*due|vat|tax|thank\s*you|terms|conditions|payment\s*details|bank\s*details|page\s*\d+)/i.test(clean(value));
  const header = lines.find(line => {
    const text = clean(line.text);
    return /(?:item|description|product|service)/i.test(text) &&
      /(?:qty|quantity)/i.test(text) &&
      /(?:unit\s*price|price|rate|cost)/i.test(text);
  });

  // Use the actual x-positions of the table headings where available. This
  // prevents customer details, invoice numbers and totals elsewhere on a page
  // from being mistaken for invoice item rows.
  let bounds = null;
  if (header?.items?.length) {
    const entries = [...header.items].sort((a, b) => a.x - b.x);
    const findX = patterns => entries.find(item => patterns.test(item.str))?.x;
    const itemX = findX(/item|description|product|service/i);
    const qtyX = findX(/qty|quantity/i);
    const priceX = findX(/unit\s*price|price|rate|cost/i);
    const amountX = findX(/amount|line\s*total|total/i);
    if ([itemX, qtyX, priceX].every(Number.isFinite)) {
      bounds = {
        itemEnd: (itemX + qtyX) / 2,
        qtyEnd: (qtyX + priceX) / 2,
        priceEnd: Number.isFinite(amountX) && amountX > priceX ? (priceX + amountX) / 2 : Infinity,
        headerY: header.y
      };
    }
  }

  const positionedLines = lines.filter(line => Number.isFinite(line.y));
  const coordinatesIncreaseDownward = positionedLines.length > 1 &&
    positionedLines[0].y < positionedLines[positionedLines.length - 1].y;
  let inTable = Boolean(header);
  let seenHeader = !header;
  let pendingDescription = "";
  for (const line of lines) {
    const raw = clean(line.text);
    if (!raw) continue;
    if (line === header) { seenHeader = true; continue; }
    if (header && !seenHeader) continue;
    if (inTable && isSummary(raw)) break;
    const compactHeader = raw.toLowerCase().replace(/[^a-z]/g, "");
    if (["item", "description", "product", "service", "qty", "quantity", "unit", "price", "amount", "itemqtyunit", "descriptionqtyunit", "priceamount", "unitpriceamount", "qtyunitpriceamount"].includes(compactHeader)) {
      pendingDescription = "";
      continue;
    }
    if (header && Number.isFinite(line.y) && Number.isFinite(bounds?.headerY)) {
      if (coordinatesIncreaseDownward && line.y < bounds.headerY - 2) continue;
      if (!coordinatesIncreaseDownward && line.y > bounds.headerY + 2) continue;
    }

    let item = "", quantity = "", price = "", amount = "";
    // Prefer the final quantity / unit-price / line-amount values in the
    // flattened row. Header-centre midpoint estimates can drift when a PDF
    // has a separate Unit column or right-aligned numeric cells.
    const trailingRow = raw.match(/^(.+?)\s+(\d+(?:[.,]\d+)?(?:\s+[A-Za-z²³]+)?)\s+((?:GHS|GH₵|₵|USD|\$)?\s*[\d,]+(?:\.\d{1,2})?)\s+((?:GHS|GH₵|₵|USD|\$)?\s*[\d,]+(?:\.\d{1,2})?)$/i);
    // Prefer arithmetic-validated values over guessed OCR column positions.
    const arithmeticRow = parseArithmeticRow(raw);
    const reliableRow = arithmeticRow || trailingRow;
    if (reliableRow) {
      item = reliableRow.item || reliableRow[1].trim();
      quantity = reliableRow.quantity || reliableRow[2].trim();
      price = reliableRow.price || reliableRow[3].trim();
      amount = reliableRow.amount || reliableRow[4].trim();
    }
    if (!reliableRow && line.columns) {
      item = clean(line.columns.item);
      quantity = clean(line.columns.qty);
      price = clean(line.columns.price);
      amount = clean(line.columns.amount);
    }
    if (!reliableRow && bounds && Array.isArray(line.items)) {
      const columns = { item: [], qty: [], price: [], amount: [] };
      for (const entry of line.items) {
        const value = clean(entry.str);
        if (!value) continue;
        if (entry.x < bounds.itemEnd) columns.item.push(value);
        else if (entry.x < bounds.qtyEnd) columns.qty.push(value);
        else if (entry.x < bounds.priceEnd) columns.price.push(value);
        else columns.amount.push(value);
      }
      item = columns.item.join(" ").trim();
      quantity = columns.qty.join(" ").trim();
      price = columns.price.join(" ").trim();
      amount = columns.amount.join(" ").trim();
    }
    const money = "((?:GHS|GH₵|₵|USD|\\$)?\\s*[\\d,]+(?:\\.\\d{1,2})?)";
    if (!item || !price) {
      const tableMatch = raw.match(new RegExp("^(.+?)\\s+(\\d+(?:[.,]\\d+)?(?:\\s+[A-Za-z²³]+)?)\\s+" + money + "\\s+" + money + "$", "i"));
      const simpleMatch = raw.match(new RegExp("^(.+?)\\s+(\\d+(?:[.,]\\d+)?(?:\\s*\\([^)]*\\)|\\s+[A-Za-z²³]+)?)\\s+" + money + "$", "i"));
      const missingQtyMatch = raw.match(new RegExp("^(.+?)\\s+" + money + "\\s+" + money + "$", "i"));
      const match = tableMatch || simpleMatch;
      if (match) {
        item = match[1].trim();
        quantity = match[2].trim();
        price = match[3].trim();
        if (tableMatch) amount = match[4].trim();
      } else if (missingQtyMatch) {
        item = missingQtyMatch[1].trim();
        price = missingQtyMatch[2].trim();
        amount = missingQtyMatch[3].trim();
      }
    }
    if (!item || !price) {
      const continuation = item || (!price && !/\\d+[.,]\\d{2}/.test(raw) ? raw : "");
      if (continuation && !quantity && !price && !isSummary(continuation) && !/^(?:invoice|date|customer|client|item|description|qty|quantity|unit|price|amount)$/i.test(continuation)) {
        pendingDescription = [pendingDescription, continuation].filter(Boolean).join(" ").trim();
      }
      continue;
    }
    if (pendingDescription) {
      item = (pendingDescription + " " + item).trim();
      pendingDescription = "";
    }
    if (isSummary(item)) { pendingDescription = ""; continue; }
    if (/^(?:invoice|date|customer|client|bill\\s*to|ship\\s*to|phone|email|address|description|item|quantity|qty|unit\\s*price|price|rate|amount)$/i.test(item)) continue;
    const unitPrice = parseMoney(price);
    if (!Number.isFinite(unitPrice)) continue;
    // OCR can mistake a measurement at the end of a description (for
    // example "Nails 3 inches") for the quantity column. When that supposed
    // quantity does not reconcile with the printed line amount, keep it with
    // the description and infer the actual quantity from amount / unit price.
    if (quantity && amount && /[A-Za-z²³]/.test(quantity)) {
      const candidate = parseQuantity(quantity);
      const lineAmount = parseMoney(amount);
      const expected = candidate.qty * unitPrice;
      if (lineAmount > 0 && Math.abs(expected - lineAmount) > Math.max(0.02, lineAmount * 0.002)) {
        item = (item + " " + quantity).trim();
        quantity = "";
      }
    }
    let qty = quantity ? parseQuantity(quantity) : null;
    if (amount && unitPrice > 0) {
      const lineAmount = parseMoney(amount);
      const enteredQty = qty?.qty;
      const reconciles = Number.isFinite(enteredQty) && enteredQty > 0 &&
        Math.abs(enteredQty * unitPrice - lineAmount) <= Math.max(0.03, lineAmount * 0.003);
      if (!reconciles && lineAmount > 0) {
        const inferred = lineAmount / unitPrice;
        if (inferred > 0 && inferred <= 1000000) {
          qty = { qty: Number(inferred.toFixed(3)), qty_unit: "" };
        } else continue;
      }
    }
    if (!qty || !Number.isFinite(qty.qty) || qty.qty <= 0) continue;
    parsed.push({ item: item.trim(), ...qty, price: unitPrice });
  }
  return parsed;
}

let tesseractPromise = null;
async function loadTesseract() {
  if (window.Tesseract?.recognize) return window.Tesseract;
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-vsbil-tesseract]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.Tesseract), { once: true });
        existing.addEventListener('error', () => reject(new Error('OCR could not load. Check your internet connection and try again.')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      script.dataset.vsbilTesseract = 'true';
      script.onload = () => window.Tesseract?.recognize
        ? resolve(window.Tesseract)
        : reject(new Error('OCR engine loaded but is unavailable.'));
      script.onerror = () => reject(new Error('OCR could not load. Check your internet connection and try again.'));
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

async function prepareImageForAI(file) {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = sourceUrl;
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("The photo could not be opened. Try saving it as JPG or PNG."));
    });
    const maxEdge = 1800;
    const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not prepare the photo for handwriting recognition.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    return { mime_type: "image/jpeg", data: dataUrl.split(",")[1] || "" };
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

async function parseImageWithAI(file) {
  const client = window.supabase;
  if (!client?.functions?.invoke) throw new Error("The secure handwriting-aware image reader is not ready.");
  const image = await prepareImageForAI(file);
  const { data, error } = await client.functions.invoke("invoice-assistant", {
    body: { mode: "image_ocr", image }
  });
  if (error) {
    let detail = data?.error || "";
    const response = error.context instanceof Response ? error.context : null;
    if (!detail && response) {
      try { const payload = await response.clone().json(); detail = payload?.error || payload?.message || ""; } catch (_) {}
    }
    throw new Error(detail || error.message || "Handwriting-aware image reading failed.");
  }
  if (!data || data.error) throw new Error(data?.error || "The image reader returned no result.");
  const rows = Array.isArray(data.invoice?.items) ? data.invoice.items : [];
  if (!rows.length) throw new Error(data.question || "No invoice item rows were found in the photo.");
  const parsedRows = rows.map(row => ({
    item: String(row.item || "").trim(),
    qty: Number(row.qty || 0),
    qty_unit: String(row.qty_unit || "").trim(),
    meter: Number(row.meter ?? 1),
    price: Number(row.price || 0)
  })).filter(row => row.item && row.qty > 0 && Number.isFinite(row.price) && row.price >= 0);
  parsedRows.showMeterSquare = data.invoice.show_meter_square === true;
  return parsedRows;
}

async function parseImageWithOCR(file) {
  // Multimodal recognition is better suited to handwritten pen entries.
  // Fall back to browser OCR when the secure AI service is unavailable.
  let fallbackWarning = "";
  try {
    const aiRows = await parseImageWithAI(file);
    if (aiRows.length) return aiRows;
  } catch (aiError) {
    console.warn("AI handwriting recognition unavailable; trying local OCR.", aiError);
    fallbackWarning = "Handwriting-aware AI reading was unavailable, so standard OCR was used. Please check every handwritten description, quantity and price carefully.";
  }
  const tesseract = await loadTesseract();
  const result = await tesseract.recognize(file, 'eng', {
    logger: message => {
      if (message.status === 'recognizing text') {
        document.dispatchEvent(new CustomEvent('vsbil:invoice-import-progress', {
          detail: { source: 'image', progress: Math.round((message.progress || 0) * 100) }
        }));
      }
    }
  });

  // Keep word coordinates so the parser can isolate the item table columns.
  const words = result?.data?.words || [];
  const positioned = [];
  if (words.length) {
    const groups = new Map();
    for (const word of words) {
      const text = String(word.text || '').trim();
      if (!text) continue;
      const box = word.bbox || {};
      const x = Number(box.x0) || 0;
      const y = Number(box.y0) || 0;
      const key = Math.round(y / 12) * 12;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ str: text, x });
    }
    for (const [y, items] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      positioned.push({ y, items, text: lineText([...items]) });
    }
  }
  const fallbackLines = (result?.data?.lines || []).map(line => ({ text: line.text || '' }));
  const rows = parsePdfTextLines(positioned.length ? positioned : fallbackLines);
  if (!rows.length) {
    throw new Error('The image was read, but no clear item table was found. Use a sharp, straight photo showing the table headings and the item rows (description, quantity and unit price).');
  }
  if (fallbackWarning) rows.importWarning = fallbackWarning;
  return rows;
}

let pdfjsPromise = null;
async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const sources = [
        `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`,
        `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`
      ];
      let lastError;
      for (const source of sources) {
        try {
          const module = await import(source);
          if (module?.getDocument) return module;
          lastError = new Error("The PDF reader module did not initialize.");
        } catch (error) { lastError = error; }
      }
      throw new Error("The PDF reader could not load. Check your internet connection, then try again.");
    })();
  }
  return pdfjsPromise;
}

export async function parsePDF(file) {
  if (!file || file.type && file.type !== "application/pdf" && !/\\.pdf$/i.test(file.name || "")) {
    throw new Error("Please choose a valid PDF invoice.");
  }
  const pdfjs = await loadPdfJs();
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;
  const buffer = await file.arrayBuffer();
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: buffer, isEvalSupported: false, useWorkerFetch: false }).promise;
  } catch (firstError) {
    try {
      // iOS Safari and privacy-focused browsers can block module workers.
      // Retry without worker fetch so the reader can use its compatibility path.
      pdf = await pdfjs.getDocument({ data: buffer, isEvalSupported: false, useWorkerFetch: false, disableFontFace: true }).promise;
    } catch (_) {
      throw new Error("This PDF could not be opened. It may be password-protected, damaged, or blocked by the browser. Try exporting it again or importing a clear photo.");
    }
  }
  const allLines = [];
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    const groups = new Map();
    for (const item of content.items) {
      if (!item.str || !item.str.trim()) continue;
      const x = item.transform?.[4] || 0;
      const y = item.transform?.[5] || 0;
      const key = Math.round(y / 2) * 2;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ str: item.str.trim(), x });
    }
    const pageLines = [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([y, items]) => ({ y, items, text: lineText([...items]) }));
    const header = pageLines.find(line => /item|description/i.test(line.text) && /qty|quantity/i.test(line.text) && /price|rate/i.test(line.text));
    if (header) {
      const headerItems = header.items;
      const findX = pattern => headerItems.find(item => pattern.test(item.str))?.x;
      const itemX = findX(/item|description/i);
      const qtyX = findX(/qty|quantity/i);
      const priceX = findX(/price|rate/i);
      if ([itemX, qtyX, priceX].every(value => Number.isFinite(value))) {
        const amountX = headerItems.find(item => /amount|line\s*total|total/i.test(item.str))?.x;
        const first = (itemX + qtyX) / 2, second = (qtyX + priceX) / 2;
        const third = Number.isFinite(amountX) && amountX > priceX ? (priceX + amountX) / 2 : Infinity;
        for (const line of pageLines) {
          if (line === header) continue;
          const columns = { item: [], qty: [], price: [], amount: [] };
          for (const entry of line.items) {
            const key = entry.x < first ? "item" : entry.x < second ? "qty" : entry.x < third ? "price" : "amount";
            columns[key].push(entry.str);
          }
          line.columns = Object.fromEntries(Object.entries(columns).map(([key, values]) => [key, values.join(" ").trim()]));
        }
      }
    }
    allLines.push(...pageLines);
  }
  let result = parsePdfTextLines(allLines);
  // Vsbil's own exported PDF is a single-page image to preserve its exact
  // visual layout. OCR is therefore required to import that PDF back into rows.
  if (!result.length) {
    const tesseract = await loadTesseract();
    const ocrLines = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1.2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Could not prepare the PDF page for OCR.');
      await page.render({ canvasContext: context, viewport }).promise;
      // OCR tall, single-page Vsbil PDFs in smaller vertical bands to avoid
      // exhausting browser memory on iPhone and other mobile devices.
      const bandHeight = 2000;
      for (let top = 0; top < canvas.height; top += bandHeight) {
        const crop = document.createElement('canvas');
        crop.width = canvas.width;
        crop.height = Math.min(bandHeight, canvas.height - top);
        const cropContext = crop.getContext('2d', { willReadFrequently: true });
        if (!cropContext) throw new Error('Could not prepare an invoice section for OCR.');
        cropContext.drawImage(canvas, 0, top, canvas.width, crop.height, 0, 0, canvas.width, crop.height);
        const recognized = await tesseract.recognize(crop, 'eng');
        const words = recognized?.data?.words || [];
        if (words.length) {
          const groups = new Map();
          for (const word of words) {
            const value = String(word.text || '').trim();
            if (!value) continue;
            const box = word.bbox || {};
            const x = Number(box.x0) || 0;
            const y = Number(box.y0) || 0;
            const key = Math.round(y / 12) * 12;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push({ str: value, x });
          }
          for (const [y, items] of groups) ocrLines.push({ y, items, text: lineText([...items]) });
        } else {
          ocrLines.push(...(recognized?.data?.lines || []).map(line => ({ text: line.text || '' })));
        }
        crop.width = 0;
        crop.height = 0;
      }
      canvas.width = 0;
      canvas.height = 0;
    }
    result = parsePdfTextLines(ocrLines);
  }
  if (!result.length) {
    throw new Error("No readable item table was found. Make sure the PDF or image clearly shows item descriptions, quantities and unit prices.");
  }
  return result;
}

export function attachInvoiceImport(app) {
  // setupUI and DOMContentLoaded can both call this module during startup.
  // Bind the invoice controls once so one tap never fires duplicate AI requests.
  if (document.documentElement.dataset.invoiceImportAttached === "true") return;
  document.documentElement.dataset.invoiceImportAttached = "true";

  const revealModal = id => {
    const modal = document.getElementById(id);
    if (!modal) throw new Error(`The ${id} window is missing. Refresh the page and try again.`);
    // Move dialogs to the document root so transformed/overflow-hidden app
    // containers cannot trap them underneath other page content.
    if (modal.parentElement !== document.body) document.body.appendChild(modal);
    modal.classList.remove("hidden");
    modal.classList.add("show");
    modal.style.setProperty("display", "flex", "important");
    modal.style.setProperty("position", "fixed", "important");
    modal.style.setProperty("inset", "0", "important");
    modal.style.setProperty("z-index", "2147483000", "important");
    // Explicit opaque surfaces: the dialog was previously inheriting transparent
    // styles from page-level utility/theme rules after being moved to <body>.
    const panel = modal.querySelector(".modal-content");
    if (panel) {
      panel.style.setProperty("background", "#ffffff", "important");
      panel.style.setProperty("background-color", "#ffffff", "important");
      panel.style.setProperty("color", "#172b3a", "important");
      panel.style.setProperty("opacity", "1", "important");
      panel.style.setProperty("visibility", "visible", "important");
      panel.style.setProperty("isolation", "isolate", "important");
      panel.querySelectorAll("input, select, textarea").forEach(field => {
        field.style.setProperty("background-color", "#ffffff", "important");
        field.style.setProperty("color", "#172b3a", "important");
        field.style.setProperty("border-color", "#cbd5e1", "important");
        field.style.setProperty("opacity", "1", "important");
      });
    }
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("role", "dialog");
    document.body.style.overflow = "hidden";
    modal.querySelector(".modal-content")?.scrollTo(0, 0);
    return modal;
  };

  const concealModal = id => {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove("show");
    modal.classList.add("hidden");
    modal.style.removeProperty("display");
    modal.style.removeProperty("position");
    modal.style.removeProperty("inset");
    modal.style.removeProperty("z-index");
    modal.removeAttribute("aria-modal");
    if (!document.querySelector(".modal.show:not(.hidden)")) document.body.style.overflow = "";
  };

  const openChoice = event => {
    event?.preventDefault();
    try {
      revealModal("invoiceCreationChoice");
    } catch (error) {
      app.showToast(error.message || "Could not open invoice creation.", "error");
    }
  };

  // Attach at module startup so both dashboard entry points work even if
  // the async profile/statistics initialization is still completing.
  document.getElementById("newInvoiceBtn")?.addEventListener("click", openChoice);
  document.getElementById("hnewInvoiceBtn")?.addEventListener("click", openChoice);

  const manual = document.getElementById("createInvoiceManually");
  const aiButton = document.getElementById("createInvoiceWithAiBtn");
  const aiComposer = document.getElementById("aiInvoiceComposer");
  const aiInstructions = document.getElementById("aiInvoiceInstructions");
  const aiGenerateButton = document.getElementById("generateAiInvoiceBtn");
  const aiCancelButton = document.getElementById("cancelAiInvoiceBtn");
  const aiFeedback = document.getElementById("aiInvoiceFeedback");
  const csvButton = document.getElementById("importInvoiceCsvBtn");
  const pdfButton = document.getElementById("importInvoicePdfBtn");
  const csvInput = document.getElementById("invoiceCsvFile");
  const pdfInput = document.getElementById("invoicePdfFile");
  const imageInput = document.getElementById("invoiceImageFile");
  const imageButton = document.getElementById("importInvoiceImageBtn");
  const pastedItems = document.getElementById("bulkInvoiceItems");
  const populatePasted = document.getElementById("populatePastedInvoiceItems");

  const openManual = () => {
    try {
      const form = document.getElementById("invoiceForm");
      const rows = document.getElementById("itemRows");
      if (!form || !rows) throw new Error("The invoice form is incomplete. Please refresh the page.");
      app.resetInvoiceForm();
      concealModal("invoiceCreationChoice");
      revealModal("invoiceFormSection");
      document.getElementById("customerName")?.focus({ preventScroll: true });
    } catch (error) {
      app.showToast(error.message || "Could not open the invoice form.", "error");
    }
  };
  const openFile = input => {
    input?.click();
  };
  let importProgressTimer = null;
  const importProgress = document.getElementById("invoiceImportProgress");
  const importProgressTitle = document.getElementById("invoiceImportProgressTitle");
  const importProgressMessage = document.getElementById("invoiceImportProgressMessage");
  const importProgressActions = document.getElementById("invoiceImportProgressActions");
  const closeImportProgress = () => {
    if (!importProgress) return;
    importProgress.classList.remove("open");
    if (!document.querySelector(".modal.show:not(.hidden)")) document.body.style.overflow = "";
  };
  document.getElementById("invoiceImportProgressClose")?.addEventListener("click", closeImportProgress);
  const setImportStatus = (kind, message) => {
    if (!importProgress) return;
    clearTimeout(importProgressTimer);
    importProgress.dataset.state = kind;
    importProgressTitle.textContent = kind === "working" ? "Reading your file" : kind === "success" ? "Import successful" : "Import needs attention";
    importProgressMessage.textContent = message;
    importProgressActions.hidden = kind !== "error";
    importProgress.classList.add("open");
    document.body.style.overflow = "hidden";
    if (kind === "success") importProgressTimer = setTimeout(closeImportProgress, 1150);
  };
  const populate = (items, source = "File") => {
    if (!items.length) throw new Error("No invoice item rows were found in that file.");
    app.resetInvoiceForm();
    const body = document.getElementById("itemRows");
    if (body) body.innerHTML = "";
    items.forEach(item => app.addItemRow(item));
    if (typeof items.showMeterSquare === "boolean") {
      const meterToggle = document.getElementById("msToggle");
      if (meterToggle) meterToggle.value = items.showMeterSquare ? "yes" : "no";
      app.meterPreference = items.showMeterSquare;
      app.toggleMeterSquare?.(items.showMeterSquare);
    }
    app.updateAmounts();
    concealModal("invoiceCreationChoice");
    revealModal("invoiceFormSection");
    const importWarning = items.importWarning || "";
    setImportStatus("success", importWarning ? ("Imported with a note: " + importWarning) : ("Success: " + items.length + " item rows imported from your " + source + ". Review every description, quantity and price before saving."));
    app.showToast(importWarning || ("Success: " + items.length + " item rows imported from your " + source + ". Review before saving."), importWarning ? "info" : "success");
  };

  manual?.addEventListener("click", openManual);
  populatePasted?.addEventListener("click", () => {
    try {
      const rows = parsePastedItems(pastedItems?.value || "");
      if (!rows.length) throw new Error("No item rows detected. Use separate columns for description, quantity and price.");
      const body = document.getElementById("itemRows");
      if (!body) throw new Error("The invoice item table is not available.");
      body.replaceChildren();
      rows.forEach(item => app.addItemRow(item));
      app.updateAmounts();
      revealModal("invoiceFormSection");
      app.showToast(rows.length + " pasted items added. Review each unit price before saving.", "success");
    } catch (error) {
      app.showToast(error.message || "Could not read the pasted item list.", "error");
    }
  });
  const aiProgress = document.getElementById("aiInvoiceProgress");
  const aiProgressTitle = document.getElementById("aiInvoiceProgressTitle");
  const aiProgressMessage = document.getElementById("aiInvoiceProgressMessage");
  const aiProgressSpinner = aiProgress?.querySelector(".ai-invoice-progress-spinner");
  const aiProgressCheck = aiProgress?.querySelector(".ai-invoice-progress-check");
  let aiProgressTimer = null;
  const showAIProgress = (title, message, success = false) => {
    if (!aiProgress) return;
    clearTimeout(aiProgressTimer);
    aiProgressTitle.textContent = title;
    aiProgressMessage.textContent = message;
    if (aiProgressSpinner) aiProgressSpinner.hidden = success;
    if (aiProgressCheck) aiProgressCheck.hidden = !success;
    aiProgress.classList.add("open");
    aiProgress.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  };
  const hideAIProgress = () => {
    if (!aiProgress) return;
    clearTimeout(aiProgressTimer);
    aiProgress.classList.remove("open");
    aiProgress.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal.show:not(.hidden)")) document.body.style.overflow = "";
  };
  const openAICreator = event => {
    event?.preventDefault();
    concealModal("invoiceCreationChoice");
    if (aiFeedback) aiFeedback.textContent = "";
    if (aiInstructions) aiInstructions.value = "";
    revealModal("aiInvoiceComposer");
    aiInstructions?.focus({ preventScroll: true });
  };
  aiButton?.addEventListener("click", openAICreator);
  const closeAICreator = () => {
    concealModal("aiInvoiceComposer");
    if (aiFeedback) aiFeedback.textContent = "";
  };
  aiCancelButton?.addEventListener("click", closeAICreator);
  document.getElementById("cancelAiInvoiceFooterBtn")?.addEventListener("click", closeAICreator);
  aiComposer?.classList.add("hidden");
  aiGenerateButton?.addEventListener("click", async () => {
    unlockAIAudio();
    const instructions = aiInstructions?.value?.trim() || "";
    if (instructions.length < 8) {
      if (aiFeedback) aiFeedback.textContent = "Please describe the customer and the work or items to invoice.";
      aiInstructions?.focus();
      return;
    }
    if (instructions.length > 4000) {
      if (aiFeedback) aiFeedback.textContent = "Please keep the instructions under 4,000 characters.";
      return;
    }

    const originalLabel = aiGenerateButton.innerHTML;
    aiGenerateButton.disabled = true;
    aiGenerateButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Preparing invoice…';
    if (aiFeedback) aiFeedback.textContent = "";
    showAIProgress("Preparing your invoice", "Vsbil AI is checking the customer, item descriptions, quantities and prices. Please wait.");
    app.showToast("AI is preparing your invoice…", "info");

    try {
      const client = window.supabase;
      if (!client?.functions?.invoke) throw new Error("The secure invoice service is not ready. Refresh the page and try again.");
      const { data, error } = await client.functions.invoke("invoice-assistant", {
        body: { instructions }
      });
      if (error) {
        let detail = data?.error || "";
        const response = error.context instanceof Response ? error.context : null;
        if (!detail && response) {
          try {
            const payload = await response.clone().json();
            detail = payload?.error || payload?.message || "";
          } catch (_) {}
        }
        throw new Error(detail || error.message || "The AI invoice service is unavailable.");
      }
      if (!data || data.error) throw new Error(data?.error || "The AI could not prepare this invoice.");

      if (!data.ready) {
        hideAIProgress();
        if (aiFeedback) aiFeedback.textContent = data.question || "Please add the missing customer, quantity or price details and try again.";
        return;
      }

      const invoice = data.invoice || {};
      const items = Array.isArray(invoice.items) ? invoice.items : [];
      if (!invoice.customer_name || !items.length) throw new Error("The AI response did not include a customer and invoice items.");

      app.resetInvoiceForm();
      const setValue = (id, value) => {
        const field = document.getElementById(id);
        if (field && value !== undefined && value !== null) field.value = String(value);
      };
      setValue("customerName", invoice.customer_name);
      setValue("customerAddress", invoice.customer_address || "");
      setValue("invoiceDate", invoice.invoice_date || "");
      setValue("workmanship", Number(invoice.workmanship || 0));
      setValue("discount", Number(invoice.discount || 0));
      setValue("discountType", invoice.discount_type === "fixed" ? "fixed" : "percentage");

      const rows = document.getElementById("itemRows");
      if (rows) rows.innerHTML = "";
      items.forEach(item => app.addItemRow({
        item: item.item,
        qty: item.qty,
        qty_unit: item.qty_unit || "",
        price: item.price
      }));
      app.updateAmounts();

      showAIProgress("Invoice ready", "Your invoice has been prepared. Opening the editable invoice form…", true);
      await new Promise(resolve => setTimeout(resolve, 650));
      hideAIProgress();
      concealModal("aiInvoiceComposer");
      concealModal("invoiceCreationChoice");
      revealModal("invoiceFormSection");
      if (aiInstructions) aiInstructions.value = "";
      if (aiFeedback) aiFeedback.textContent = "";
      const provider = data.provider_used?.provider
        ? " via " + data.provider_used.provider + (data.provider_used.model ? " (" + data.provider_used.model + ")" : "")
        : "";
      const remaining = data.unlimited ? " · Unlimited superadmin access" : (Number.isFinite(data.remaining) ? " · " + data.remaining + " free AI requests left today" : "");
      app.showToast("AI prepared your invoice" + provider + ". Check every detail and total before saving." + remaining, "success");
      playAIStatusTone(true);
    } catch (error) {
      hideAIProgress();
      console.error("AI invoice creation failed:", error);
      if (aiFeedback) aiFeedback.textContent = error.message || "Could not prepare the invoice. Please try again.";
      app.showToast(error.message || "Could not prepare the invoice. Please try again.", "error");
      playAIStatusTone(false);
    } finally {
      aiGenerateButton.disabled = false;
      aiGenerateButton.innerHTML = originalLabel;
    }
  });

  const launchInvoiceFromSupport = detail => {
    const instructions = String(detail?.instructions || "").trim().slice(0, 4000);
    if (instructions.length < 8) {
      app.showToast("The invoice request needs a little more detail. Please describe the customer and items.", "warning");
      return;
    }
    openAICreator();
    if (aiInstructions) aiInstructions.value = instructions;
    if (aiFeedback) aiFeedback.textContent = "Request received from Vsbil Live Support. Preparing your invoice…";
    if (detail?.autoGenerate !== false) {
      window.setTimeout(() => {
        if (aiGenerateButton && !aiGenerateButton.disabled) aiGenerateButton.click();
      }, 180);
    }
  };

  window.addEventListener("vsbil:open-ai-invoice", event => {
    launchInvoiceFromSupport(event.detail || {});
  });

  // A request originating from the dedicated Support page is carried to the
  // dashboard, where the existing secure invoice-assistant flow prepares it.
  const supportInvoiceParams = new URLSearchParams(window.location.search);
  if (supportInvoiceParams.get("vsbilCreateInvoice") === "1") {
    const instructions = supportInvoiceParams.get("instructions") || "";
    supportInvoiceParams.delete("vsbilCreateInvoice");
    supportInvoiceParams.delete("instructions");
    const cleanSearch = supportInvoiceParams.toString();
    window.history.replaceState({}, document.title,
      window.location.pathname + (cleanSearch ? "?" + cleanSearch : "") + window.location.hash);
    window.setTimeout(() => launchInvoiceFromSupport({ instructions, autoGenerate: true }), 350);
  }

  window.addEventListener("vsbil:ai-invoice-ready", event => {
    const invoice = event.detail || {};
    const items = Array.isArray(invoice.items) ? invoice.items : [];
    if (!invoice.customer_name || !items.length) {
      app.showToast("The AI invoice details are incomplete. Continue the chat and provide the missing information.", "error");
      return;
    }
    app.resetInvoiceForm();
    const setValue = (id, value) => {
      const field = document.getElementById(id);
      if (field && value !== undefined && value !== null) field.value = String(value);
    };
    setValue("customerName", invoice.customer_name);
    setValue("customerAddress", invoice.customer_address || "");
    setValue("invoiceDate", invoice.invoice_date || "");
    setValue("workmanship", Number(invoice.workmanship || 0));
    setValue("discount", Number(invoice.discount || 0));
    setValue("discountType", invoice.discount_type === "fixed" ? "fixed" : "percentage");
    const rows = document.getElementById("itemRows");
    if (rows) rows.replaceChildren();
    items.forEach(item => app.addItemRow({ item: item.item, qty: item.qty, qty_unit: item.qty_unit || "", price: item.price, meter: item.meter }));
    const meterToggle = document.getElementById("msToggle");
    if (meterToggle) meterToggle.value = invoice.show_meter_square === true ? "yes" : "no";
    app.meterPreference = invoice.show_meter_square === true;
    app.toggleMeterSquare?.(app.meterPreference);
    app.updateAmounts();
    concealModal("invoiceCreationChoice");
    revealModal("invoiceFormSection");
    app.showToast("AI invoice prepared. Review every item and the calculated totals before saving.", "success");
    playAIStatusTone(true);
  });

  const reviewButton = document.getElementById("aiReviewInvoiceBtn");
  const reviewResult = document.getElementById("aiInvoiceReviewResult");
  let latestReviewSuggestions = [];
  let latestReviewCalculation = null;

  // AI edit controls are added to the existing invoice form so the original
  // scrollable invoice/PDF design and saved invoice markup remain untouched.
  const editPanel = document.createElement("div");
  editPanel.id = "aiLiveEditPanel";
  editPanel.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(10,24,38,.62);backdrop-filter:blur(5px)";
  editPanel.setAttribute("role", "dialog");
  editPanel.setAttribute("aria-modal", "true");
  editPanel.setAttribute("aria-labelledby", "aiLiveEditTitle");
  editPanel.innerHTML = `
    <div style="width:min(560px,100%);max-height:min(82vh,760px);overflow:auto;padding:22px;border-radius:18px;background:#fff;color:#17364a;box-shadow:0 24px 80px rgba(0,0,0,.28)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px">
        <div><h3 id="aiLiveEditTitle" style="margin:0;font-size:19px">Edit invoice with AI</h3><p style="margin:5px 0 0;color:#64748b;font-size:13px">Describe only the changes you want. Your invoice will not be saved until you press Save Invoice.</p></div>
        <button type="button" id="closeAiLiveEditModalBtn" class="btn-secondary" aria-label="Close AI editor">✕</button>
      </div>
      <label for="aiLiveEditInstructions" style="display:block;font-weight:600;margin-bottom:7px">Your edit instructions</label>
      <textarea id="aiLiveEditInstructions" rows="4" maxlength="4000" style="width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:10px;resize:vertical;background:#fff;color:#172b3a" placeholder="Example: Change only the quantity of the second item to 4 and leave all other details unchanged."></textarea>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px">
        <button type="button" id="aiLiveEditButton" class="btn-primary"><i class="fas fa-wand-magic-sparkles"></i> Apply AI changes</button>
        <button type="button" id="aiUndoLastEditButton" class="btn-secondary" hidden><i class="fas fa-rotate-left"></i> Undo last AI change</button>
      </div>
      <p id="aiLiveEditStatus" aria-live="polite" style="font-size:12px;color:#64748b;margin:12px 0 0">Your existing invoice stays unchanged until you save.</p>
    </div>`;
  document.body.appendChild(editPanel);
  const openEditModalButton = document.getElementById("openAiLiveEditModalBtn");
  const closeEditModalButton = document.getElementById("closeAiLiveEditModalBtn");
  const closeEditModal = () => { editPanel.style.display = "none"; };
  openEditModalButton?.addEventListener("click", () => {
    unlockAIAudio();
    editPanel.style.display = "flex";
    editInstructions?.focus();
  });
  closeEditModalButton?.addEventListener("click", closeEditModal);
  editPanel.addEventListener("click", event => { if (event.target === editPanel) closeEditModal(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && editPanel.style.display !== "none") closeEditModal(); });
  const editButton = document.getElementById("aiLiveEditButton");
  const undoEditButton = document.getElementById("aiUndoLastEditButton");
  const editInstructions = document.getElementById("aiLiveEditInstructions");
  const editStatus = document.getElementById("aiLiveEditStatus");
  let invoiceBeforeLastAIEdit = null;

  let aiAudioContext = null;
  const unlockAIAudio = () => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass && !aiAudioContext) aiAudioContext = new AudioContextClass();
      if (aiAudioContext?.state === "suspended") aiAudioContext.resume();
    } catch (_) {}
  };
  const playAIStatusTone = success => {
    try {
      if (!aiAudioContext) return;
      const oscillator = aiAudioContext.createOscillator();
      const gain = aiAudioContext.createGain();
      const now = aiAudioContext.currentTime;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(success ? 880 : 260, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      oscillator.connect(gain);
      gain.connect(aiAudioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.24);
    } catch (_) {}
  };
  const applyAIInvoiceToForm = invoice => {
    const setValue = (id, value) => {
      const field = document.getElementById(id);
      if (field && value !== undefined && value !== null) field.value = String(value);
    };
    setValue("customerName", invoice.customer_name);
    setValue("customerAddress", invoice.customer_address || "");
    setValue("invoiceDate", invoice.invoice_date || "");
    setValue("workmanship", Number(invoice.workmanship || 0));
    setValue("discount", Number(invoice.discount || 0));
    setValue("discountType", invoice.discount_type === "fixed" ? "fixed" : "percentage");
    if (invoice.show_meter_square !== undefined) {
      setValue("msToggle", invoice.show_meter_square ? "yes" : "no");
      app.meterPreference = invoice.show_meter_square === true;
      app.toggleMeterSquare?.(app.meterPreference);
    }
    const rows = document.getElementById("itemRows");
    if (rows) rows.replaceChildren();
    (Array.isArray(invoice.items) ? invoice.items : []).forEach(item => app.addItemRow({
      item: item.item, qty: item.qty, qty_unit: item.qty_unit || "", price: item.price, meter: item.meter || 1
    }));
    app.updateAmounts();
  };
  const getCurrentInvoiceFromForm = () => ({
    customer_name: document.getElementById("customerName")?.value?.trim() || "",
    customer_address: document.getElementById("customerAddress")?.value?.trim() || "",
    invoice_date: document.getElementById("invoiceDate")?.value || "",
    workmanship: Number(document.getElementById("workmanship")?.value || 0),
    discount: Number(document.getElementById("discount")?.value || 0),
    discount_type: document.getElementById("discountType")?.value === "fixed" ? "fixed" : "percentage",
    show_meter_square: document.getElementById("msToggle")?.value === "yes",
    items: app.collectInvoiceItems().map(item => ({
      item: item.item, qty: item.qty, qty_unit: item.qty_unit || "", price: item.price, meter: item.meter || 1
    }))
  });
  undoEditButton?.addEventListener("click", () => {
    if (!invoiceBeforeLastAIEdit) return;
    applyAIInvoiceToForm(invoiceBeforeLastAIEdit);
    invoiceBeforeLastAIEdit = null;
    undoEditButton.hidden = true;
    if (editStatus) editStatus.textContent = "The previous invoice values were restored. You can continue editing.";
    app.showToast("Last AI change undone. Previous invoice values restored.", "success");
    playAIStatusTone(true);
  });
  editButton?.addEventListener("click", async () => {
    unlockAIAudio();
    const instructions = editInstructions?.value?.trim() || "";
    if (instructions.length < 8) {
      const message = "Please describe the exact invoice change you want (at least 8 characters).";
      if (editStatus) editStatus.textContent = message;
      app.showToast(message, "error");
      playAIStatusTone(false);
      editInstructions?.focus();
      return;
    }
    const currentInvoice = getCurrentInvoiceFromForm();
    if (!currentInvoice.customer_name || !currentInvoice.items.length) {
      app.showToast("Add a customer and at least one complete item before asking AI to edit.", "error");
      playAIStatusTone(false);
      return;
    }
    const original = editButton.innerHTML;
    editButton.disabled = true;
    editButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Updating invoice…';
    if (editStatus) editStatus.textContent = "AI is applying only the changes you requested…";
    app.showToast("AI is updating your open invoice…", "info");
    try {
      const client = window.supabase;
      if (!client?.functions?.invoke) throw new Error("The secure invoice AI service is not ready. Refresh and try again.");
      const { data, error } = await client.functions.invoke("invoice-assistant", {
        body: { mode: "edit", instructions, invoice: currentInvoice }
      });
      if (error) {
        let detail = data?.error || "";
        const response = error.context instanceof Response ? error.context : null;
        if (!detail && response) {
          try { const payload = await response.clone().json(); detail = payload?.error || payload?.message || ""; } catch (_) {}
        }
        throw new Error(detail || error.message || "AI could not edit this invoice.");
      }
      if (!data || data.error) throw new Error(data?.error || "AI could not edit this invoice.");
      if (!data.ready) {
        const question = data.question || "AI needs one more detail before editing.";
        if (editStatus) editStatus.textContent = question;
        app.showToast(question, "warning");
        playAIStatusTone(false);
        return;
      }
      const updated = data.invoice || {};
      if (!updated.customer_name || !Array.isArray(updated.items)) {
        throw new Error("AI returned incomplete invoice details. Your current form has not been changed.");
      }
      // For add-item requests, tolerate providers that return only the new
      // rows instead of the full invoice. Keep every existing row and append
      // only genuinely new rows; other edit types remain full replacements.
      const hasAddIntent = /\b(add|include|insert|append|also put|new item|another item)\b/i.test(instructions);
      const hasOtherEditIntent = /\b(change|update|modify|rename|replace|correct|adjust|set|remove|delete|reduce|increase|change the|edit)\b/i.test(instructions);
      // Preserve the existing rows only for add-only instructions. For mixed
      // instructions, the AI's complete invoice is applied so edits and new
      // rows can be committed together in one pass.
      const isAddOnlyRequest = hasAddIntent && !hasOtherEditIntent;
      if (isAddOnlyRequest) {
        const signature = item => [
          String(item.item || "").trim().toLowerCase().replace(/\s+/g, " "),
          Number(item.qty || 0),
          String(item.qty_unit || "").trim().toLowerCase(),
          Number(item.price || 0),
          Number(item.meter || 1)
        ].join("|");
        const existing = currentInvoice.items.slice();
        const seen = new Set(existing.map(signature));
        const additions = updated.items.filter(item => {
          const key = signature(item);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        updated.items = [...existing, ...additions];
        if (!additions.length) {
          throw new Error("AI did not return a new item. Please include the item description, quantity and unit price in your instruction.");
        }
      }
      const explicitlyRemovesItems = /\b(remove|delete)\b/i.test(instructions);
      if (!explicitlyRemovesItems && updated.items.length < currentInvoice.items.length) {
        throw new Error("AI omitted one or more existing invoice rows. Nothing was changed. Please try again with a more specific instruction.");
      }
      if (!updated.items.length) {
        throw new Error("AI returned no invoice items. Your current form has not been changed.");
      }
      invoiceBeforeLastAIEdit = currentInvoice;
      applyAIInvoiceToForm(updated);
      if (undoEditButton) undoEditButton.hidden = false;
      const provider = data.provider_used?.provider
        ? " via " + data.provider_used.provider + (data.provider_used.model ? " (" + data.provider_used.model + ")" : "")
        : "";
      const remaining = Number.isFinite(Number(data.remaining)) ? " · " + data.remaining + " free AI requests left today" : "";
      if (editStatus) editStatus.textContent = "Updated" + provider + ". Review every field, then save the invoice.";
      app.showToast("AI updated the open invoice" + provider + ". Review before saving." + remaining, "success");
      playAIStatusTone(true);
    } catch (error) {
      console.error("AI live invoice edit failed:", error);
      if (editStatus) editStatus.textContent = error.message || "AI could not edit the invoice.";
      app.showToast(error.message || "AI could not edit the invoice.", "error");
      playAIStatusTone(false);
    } finally {
      editPanel.style.display = "none";
      editButton.disabled = false;
      editButton.innerHTML = original;
    }
  });

  const renderReview = review => {
    latestReviewCalculation = review.calculation || null;
    if (!reviewResult) return;
    reviewResult.hidden = false;
    reviewResult.replaceChildren();

    const heading = document.createElement("strong");
    heading.textContent = review.calculation?.matches
      ? "Calculation check passed"
      : "Calculation differences found";
    reviewResult.appendChild(heading);

    const totals = review.calculation || {};
    const summary = document.createElement("p");
    summary.style.margin = "6px 0";
    summary.textContent = `Verified total: GHS ${Number(totals.calculated_total || 0).toFixed(2)} · App total: GHS ${Number(totals.displayed_total || 0).toFixed(2)}`;
    reviewResult.appendChild(summary);

    if (Array.isArray(totals.lines)) {
      const list = document.createElement("ul");
      list.style.paddingLeft = "20px";
      totals.lines.forEach((line, index) => {
        const item = document.createElement("li");
        item.textContent = `${line.description || `Item ${index + 1}`}: checked amount GHS ${Number(line.calculated_amount || 0).toFixed(2)}`;
        list.appendChild(item);
      });
      reviewResult.appendChild(list);
    }

    if (review.proofreading_message) {
      const proofMessage = document.createElement("p");
      proofMessage.style.color = "#b45309";
      proofMessage.textContent = review.proofreading_message;
      reviewResult.appendChild(proofMessage);
    }

    const applyTotals = document.createElement("button");
    applyTotals.type = "button";
    applyTotals.className = "btn-secondary";
    applyTotals.dataset.applyCheckedTotals = "true";
    applyTotals.textContent = "Apply independently checked calculations";
    applyTotals.style.marginTop = "8px";
    reviewResult.appendChild(applyTotals);

    if (Array.isArray(totals.issues) && totals.issues.length) {
      const issues = document.createElement("ul");
      issues.style.color = "#b45309";
      issues.style.paddingLeft = "20px";
      totals.issues.forEach(issue => {
        const li = document.createElement("li");
        li.textContent = issue;
        issues.appendChild(li);
      });
      reviewResult.appendChild(issues);
    }

    const proofreadingTitle = document.createElement("h4");
    proofreadingTitle.textContent = "Spelling and wording";
    proofreadingTitle.style.margin = "12px 0 6px";
    reviewResult.appendChild(proofreadingTitle);

    latestReviewSuggestions = Array.isArray(review.corrections) ? review.corrections : [];
    if (!latestReviewSuggestions.length) {
      const clean = document.createElement("p");
      clean.textContent = "No clear spelling or wording corrections suggested.";
      reviewResult.appendChild(clean);
      return;
    }

    latestReviewSuggestions.forEach((suggestion, index) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border-color)";
      const detail = document.createElement("span");
      detail.textContent = `“${suggestion.original}” → “${suggestion.correction}”${suggestion.reason ? ` · ${suggestion.reason}` : ""}`;
      const apply = document.createElement("button");
      apply.type = "button";
      apply.className = "btn-secondary";
      apply.dataset.reviewCorrection = String(index);
      apply.textContent = "Apply";
      row.append(detail, apply);
      reviewResult.appendChild(row);
    });

    const applyAll = document.createElement("button");
    applyAll.type = "button";
    applyAll.className = "btn-primary";
    applyAll.style.marginTop = "10px";
    applyAll.dataset.applyAllCorrections = "true";
    applyAll.textContent = "Apply all text corrections";
    reviewResult.appendChild(applyAll);
  };

  const applyCorrection = index => {
    const suggestion = latestReviewSuggestions[index];
    if (!suggestion) return;
    const row = document.querySelectorAll("#itemRows tr")[Number(suggestion.index)];
    const input = row?.querySelector(".item");
    if (!input) return;
    input.value = suggestion.correction;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    app.showToast("Description correction applied.", "success");
  };

  reviewResult?.addEventListener("click", event => {
    if (event.target.closest("[data-apply-checked-totals]")) {
      const totals = latestReviewCalculation;
      if (!totals) return;
      totals.lines?.forEach(line => {
        const row = document.querySelectorAll("#itemRows tr")[Number(line.index)];
        const amount = row?.querySelector(".amount");
        if (amount) {
          amount.textContent = Number(line.calculated_amount || 0).toFixed(2);
          amount.dataset.amount = String(Number(line.calculated_amount || 0));
        }
      });
      app.currentSubtotal = Number(totals.subtotal || 0);
      app.currentWorkmanship = Number(totals.workmanship || 0);
      app.currentDiscountAmount = Number(totals.discount_amount || 0);
      app.currentTotalBeforeDiscount = Number(totals.subtotal || 0) + Number(totals.workmanship || 0);
      app.currentTotal = Number(totals.calculated_total || 0);
      const setText = (id, value) => {
        const element = document.getElementById(id);
        if (element) element.textContent = Number(value || 0).toFixed(2);
      };
      setText("subtotalDisplay", totals.subtotal);
      setText("workmanshipDisplay", totals.workmanship);
      setText("discountDisplay", totals.discount_amount);
      setText("totalBeforeDiscountDisplay", app.currentTotalBeforeDiscount);
      const grandTotal = document.getElementById("grandTotalDisplay");
      if (grandTotal) grandTotal.textContent = `GHS ${app.currentTotal.toFixed(2)}`;
      app.showToast("Independently checked calculations applied. Review the invoice before saving.", "success");
      return;
    }
    const applyButton = event.target.closest("[data-review-correction]");
    if (applyButton) {
      applyCorrection(Number(applyButton.dataset.reviewCorrection));
      applyButton.disabled = true;
      applyButton.textContent = "Applied";
      return;
    }
    if (event.target.closest("[data-apply-all-corrections]")) {
      latestReviewSuggestions.forEach((_, index) => applyCorrection(index));
      reviewResult.querySelectorAll("[data-review-correction]").forEach(button => {
        button.disabled = true;
        button.textContent = "Applied";
      });
      app.showToast("Suggested text corrections applied. Review them before saving.", "success");
    }
  });

  reviewButton?.addEventListener("click", async () => {
    const originalLabel = reviewButton.innerHTML;
    reviewButton.disabled = true;
    reviewButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking invoice…';
    if (reviewResult) {
      reviewResult.hidden = false;
      reviewResult.textContent = "Checking item arithmetic, discounts and spelling…";
    }
    try {
      app.updateAmounts();
      const rows = Array.from(document.querySelectorAll("#itemRows tr")).map(row => ({
        description: row.querySelector(".item")?.value?.trim() || "",
        qty: Number(row.querySelector(".qty")?.value || 0),
        qty_unit: row.querySelector(".qty-unit")?.value?.trim() || "",
        unit_price: Number(row.querySelector(".price")?.value || 0),
        meter: Number(row.querySelector(".meter")?.value || 1),
        displayed_amount: Number(row.querySelector(".amount")?.dataset.amount ?? row.querySelector(".amount")?.textContent ?? 0)
      }));
      if (!rows.length || rows.some(row => !row.description || !(row.qty > 0) || !(row.unit_price >= 0))) {
        throw new Error("Complete each item description, quantity and unit price before running the second check.");
      }

      const client = window.supabase;
      if (!client?.functions?.invoke) throw new Error("The secure invoice checker is not ready. Refresh the page and try again.");
      const furniture = app.activeUser?.furniture === true || app.currentUser?.furniture === true;
      const payload = {
        mode: "review",
        invoice: {
          customer_name: document.getElementById("customerName")?.value?.trim() || "",
          items: rows,
          meter_enabled: !!app.meterPreference,
          furniture,
          workmanship: Number(document.getElementById("workmanship")?.value || 0),
          discount: Number(document.getElementById("discount")?.value || 0),
          discount_type: document.getElementById("discountType")?.value || "percentage",
          displayed_total: Number(app.currentTotal ?? 0)
        }
      };
      const { data, error } = await client.functions.invoke("invoice-assistant", { body: payload });
      if (error) throw new Error(data?.error || error.message || "The invoice check failed.");
      if (!data || data.error) throw new Error(data?.error || "The invoice check returned no result.");
      renderReview(data);
    } catch (error) {
      console.error("AI invoice second check failed:", error);
      if (reviewResult) reviewResult.textContent = error.message || "Could not check this invoice.";
    } finally {
      reviewButton.disabled = false;
      reviewButton.innerHTML = originalLabel;
    }
  });

  csvButton?.addEventListener("click", () => openFile(csvInput));
  pdfButton?.addEventListener("click", () => openFile(pdfInput));
  imageButton?.addEventListener("click", () => openFile(imageInput));

  imageInput?.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error("Images must be smaller than 15 MB.");
      const imageMime = String(file.type || "").toLowerCase();
      const imageName = String(file.name || "").toLowerCase();
      if (!imageMime.startsWith("image/") && !/\.(?:jpe?g|png|webp|heic|heif|avif)$/i.test(imageName)) throw new Error("Please choose a supported photo (JPG, PNG, WebP or iPhone HEIC).");
      setImportStatus("working", "Reading the photo, including handwritten pen entries. Keep this window open…");
      app.showToast("Reading the photo and handwriting…", "info");
      const rows = await parseImageWithOCR(file);
      populate(rows, "photo");
    } catch (error) {
      setImportStatus("error", "Photo import failed: " + (error.message || "Could not read this image."));
      app.showToast("Photo import failed: " + (error.message || "Could not read this image."), "error");
    } finally {
      event.target.value = "";
    }
  });

  csvInput?.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("CSV files must be smaller than 10 MB.");
      setImportStatus("working", "Reading CSV item columns…");
      const rows = parseCSV(await file.text());
      populate(rows, "CSV file");
    } catch (error) {
      setImportStatus("error", "CSV import failed: " + (error.message || "Could not read this CSV file."));
      app.showToast("CSV import failed: " + (error.message || "Could not read this CSV file."), "error");
    } finally {
      event.target.value = "";
    }
  });

  pdfInput?.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("PDF files must be smaller than 20 MB.");
      setImportStatus("working", "Opening the PDF and extracting its item table. Scanned pages may take a moment…");
      app.showToast("Reading PDF invoice…", "info");
      const rows = await parsePDF(file);
      populate(rows, "PDF");
    } catch (error) {
      setImportStatus("error", "PDF import failed: " + (error.message || "Could not read this PDF file."));
      app.showToast("PDF import failed: " + (error.message || "Could not read this PDF file."), "error");
    } finally {
      event.target.value = "";
    }
  });
}
