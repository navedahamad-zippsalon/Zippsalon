/** Quotes a value and stops spreadsheets from running visitor text as a formula. */
export const cell = (v: unknown) => { const t = Array.isArray(v) ? v.join("; ") : String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
