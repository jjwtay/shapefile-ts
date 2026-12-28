/** Answers range requests for files in memory, as a static file server does. */
import type { IncomingMessage, ServerResponse } from "node:http";

/** A handler for these files, by their path. Others go to `next`. */
export function serveRanges(files: ReadonlyMap<string, Uint8Array>) {
  return (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
    const bytes = files.get(request.url ?? "");
    if (bytes === undefined) {
      next();
      return;
    }
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? "") ?? [];
    if (first === undefined || last === undefined) {
      response.writeHead(200).end(bytes);
    } else if (Number(first) >= bytes.length) {
      response.writeHead(416, { "Content-Range": `bytes */${bytes.length}` }).end();
    } else {
      const part = bytes.subarray(Number(first), Number(last) + 1);
      const end = Number(first) + part.length - 1;
      response
        .writeHead(206, { "Content-Range": `bytes ${first}-${end}/${bytes.length}` })
        .end(part);
    }
  };
}
