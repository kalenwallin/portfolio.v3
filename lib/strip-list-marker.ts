/**
 * Removes a leading list marker typed into a Notion table cell. Notion turns
 * "- " at the start of a line into "  • ", so cells can contain either form.
 */
export function stripListMarker(line: string): string {
  return line.replace(/^\s*[-•]\s+/, '')
}
