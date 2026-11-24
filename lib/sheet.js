// Turns cells read from an Excel file into plain text (dates become YYYY-MM-DD)
export const toRows = (data) => data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c === null || c === undefined ? '' : String(c))));
