/**
 * Prints several documents to PDF, two at a time as the renderer allows, for
 * the ZIP downloads. One bill that fails is reported and the rest carry on;
 * no browser at all stops the batch. Server only.
 */

export interface PdfBatch {
  /** In the order given; null where that document failed or was not reached. */
  pdfs: Array<Uint8Array | null>;
  /** Numbers of the documents whose PDF could not be made. */
  failed: string[];
  /** Set when no PDF can be made on this server at all. */
  unavailable: unknown;
}

export async function renderPdfBatch<T extends { number: string }>(
  docs: T[],
  render: (doc: T) => Promise<Uint8Array>,
  isUnavailable?: (e: unknown) => boolean
): Promise<PdfBatch> {
  const pdfs: Array<Uint8Array | null> = new Array(docs.length).fill(null);
  const failed: string[] = [];
  let unavailable: unknown = null;
  let next = 0;
  const worker = async () => {
    while (next < docs.length && !unavailable) {
      const i = next++;
      try {
        pdfs[i] = await render(docs[i]);
      } catch (e) {
        if (isUnavailable?.(e)) unavailable = e;
        else failed.push(docs[i].number);
      }
    }
  };
  await Promise.all([worker(), worker()]);
  return { pdfs, failed, unavailable };
}

/** Why the PDFs could not be made, for a "Read me" note. */
export function unavailableReason(e: unknown): string {
  return e instanceof Error ? e.message : "no browser";
}
