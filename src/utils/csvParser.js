const normalizeHeader = (header) =>
  String(header || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase();

const detectDelimiter = (text) => {
  const sample = text.replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, '');
  let inQuotes = false;
  let commaCount = 0;
  let semicolonCount = 0;

  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commaCount++;
      else if (ch === ';') semicolonCount++;
      else if (ch === '\n' || ch === '\r') break;
    }
  }

  return semicolonCount > commaCount ? ';' : ',';
};

const parseCsvRows = (text, delimiter) => {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;
  let currentLine = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        currentField += '\n';
        currentLine++;
      } else if (ch === '\n') {
        currentField += '\n';
        currentLine++;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      currentRow.push(currentField);
      currentField = '';
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push({ lineNumber: rowStartLine, values: currentRow });
      }
      currentRow = [];
      currentLine++;
      rowStartLine = currentLine;
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Format CSV tidak valid: terdapat tanda kutip ganda (") yang tidak ditutup.');
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push({ lineNumber: rowStartLine, values: currentRow });
    }
  }

  return rows;
};

/**
 * Mengubah teks CSV menjadi daftar baris terstruktur dengan pelacakan nomor baris asli.
 */
const parseCsv = (rawText, requiredHeaders = []) => {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '');
  if (cleanText.trim() === '') {
    throw new Error('File CSV kosong atau tidak memiliki header.');
  }

  const delimiter = detectDelimiter(cleanText);
  const rawRows = parseCsvRows(cleanText, delimiter);
  if (rawRows.length === 0) {
    throw new Error('File CSV kosong atau tidak memiliki header.');
  }

  const headers = rawRows[0].values.map(normalizeHeader);
  while (headers.length > 0 && headers[headers.length - 1] === '') {
    headers.pop();
  }

  const seen = new Set();
  const duplicates = [];
  for (const header of headers) {
    if (!header) continue;
    if (seen.has(header)) duplicates.push(header);
    seen.add(header);
  }
  if (duplicates.length > 0) {
    throw new Error(`Terdapat nama kolom duplikat pada header CSV: ${[...new Set(duplicates)].join(', ')}.`);
  }

  const normalizedRequired = requiredHeaders.map(normalizeHeader);
  const missingHeaders = normalizedRequired.filter((col) => !headers.includes(col));
  if (missingHeaders.length > 0) {
    throw new Error(
      `Header kolom CSV tidak lengkap. Kolom yang kurang: ${missingHeaders.join(', ')}.`
    );
  }

  const records = rawRows.slice(1).map((row) => {
    const data = {};
    headers.forEach((header, idx) => {
      if (!header) return;
      data[header] = row.values[idx] !== undefined ? row.values[idx] : '';
    });
    const hasExtraColumns = row.values
      .slice(headers.length)
      .some((cell) => cell.trim() !== '');

    return {
      lineNumber: row.lineNumber,
      data,
      hasExtraColumns,
    };
  });

  return {
    delimiter,
    headers,
    records,
  };
};

module.exports = { parseCsv };