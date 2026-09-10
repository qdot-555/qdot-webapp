/**
 * Reading a stored description as text.
 *
 * Descriptions are typed into the catalogue form and kept in the browser as
 * HTML. Nothing sanitizes them on the way in, so the shop renders the words
 * rather than the markup — a buyer loses nothing, and no stored string ever
 * reaches the page as HTML.
 */

/** The words out of a stored description, with the tags and entities gone. */
export function plainText(html: string | undefined): string {
  return (
    (html ?? "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      // Last, so a description that escaped its own ampersands reads back as it
      // was written: "&amp;lt;" is the text "&lt;", not a tag someone typed.
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * The same words split where the writer broke their paragraphs, so a long
 * description on the product page reads the way it was written instead of as one
 * block.
 */
export function descriptionParagraphs(html: string | undefined): string[] {
  return (html ?? "")
    // Block ends are where a paragraph break belongs.
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((line) => plainText(line))
    .filter(Boolean);
}
