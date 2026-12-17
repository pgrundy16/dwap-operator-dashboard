import type { IncomingHttpHeaders } from "node:http";

export interface Request extends AsyncIterable<Uint8Array> {
  method: string;
  headers: IncomingHttpHeaders;
}
export interface Response {
  setHeader(name: string, value: string): void;
  status(code: number): Response;
  json(body: { ok: boolean; [field: string]: unknown }): void;
}
