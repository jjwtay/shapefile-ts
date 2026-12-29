import type { XmlAdapter, XmlDocument } from "@xmlez/adapter";

/** An adapter that gives a document that is already parsed, so that it is not parsed twice. */
export function parsedAdapter(document: XmlDocument, adapter: XmlAdapter): XmlAdapter {
  return { parse: () => document, serialize: (other) => adapter.serialize(other) };
}
