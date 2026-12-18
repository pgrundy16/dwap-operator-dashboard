import type { IncomingHttpHeaders } from "node:http";

export interface Request extends AsyncIterable<Uint8Array> {
  method: string;
  headers: IncomingHttpHeaders;
}
export interface Response {
  setHeader(name: string, value: string | string[]): void;
  status(code: number): Response;
  end(body?: string): void;
  json(body: { ok: boolean; [field: string]: unknown }): void;
}
