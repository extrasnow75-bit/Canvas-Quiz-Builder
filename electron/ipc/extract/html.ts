/**
 * The small part of the Extractor Tools' HTML helpers (blueprintFormat.ts and cleanFormat.ts) that
 * its quiz extraction uses. Copied, not shared, so this folder can be kept in step with the
 * Extractor by copying its quiz files over: they import from './html' instead of
 * './blueprintFormat', and nothing else changes.
 */

/** Canvas tool labels and build-note tags, as the Template Quiz writes them. */
export const RED = '#ff0000'
const BLACK = '#000000'
export const FONT = 'Arial'

const NO_INDENT = 'margin-left:0;text-indent:0;padding-left:0;'
const BODY_RUN = `font-family:${FONT};font-size:11pt;color:${BLACK};`

/** Escape plain text (titles, labels) for safe HTML embedding. Never use on Canvas HTML bodies. */
export function escapeHtml(s: string): string {
  // A missing title from Canvas must not end the whole extraction.
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Wrap body parts in a complete HTML document, ready for Google Drive to turn into a Google Doc. */
export function htmlDocument(title: string, bodyParts: string[]): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    '</head>',
    `<body style="${BODY_RUN}${NO_INDENT}">`,
    ...bodyParts,
    '</body>',
    '</html>',
  ].join('\n')
}

/** "Extracted May 4, 2026 at 8:45 PM MDT", in the time zone of the computer doing the extraction. */
export function extractionStampText(when: Date = new Date(), timeZone?: string): string {
  const text = when.toLocaleString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  })
  return `Extracted ${text}`
}
