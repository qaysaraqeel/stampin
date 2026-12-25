import { dayOf } from './stats'

/** Quoted for spreadsheets. A leading apostrophe stops a name such as "=1+1" from running as a formula. */
export function csvCell(value: unknown) {
  const text = String(value ?? '')
  return `"${(/^\s*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`
}
export const toCsv = (rows: unknown[][]) => '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')

export function downloadCsv(name: string, csv: string, day = dayOf(Date.now())) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a')
  link.href = url
  link.download = `stampin-${name}-${day}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
