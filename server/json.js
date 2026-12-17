// @ts-check
/** @typedef {{ headers: import("node:http").IncomingHttpHeaders, body?: unknown, [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array> }} Request */
/** @param {Request} req @param {number} limit */
export async function readJson(req, limit) {
  const type = req.headers["content-type"];
  if (!type || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type)) return { status: 415 };
  if (Number(req.headers["content-length"]) > limit) return { status: 413 };
  try {
    const stream = req[Symbol.asyncIterator]?.();
    if (stream) {
      const chunks = [];
      let size = 0;
      while (true) {
        const item = await stream.next();
        if (item.done) break;
        size += item.value.byteLength;
        if (size > limit) return { status: 413 };
        chunks.push(item.value);
      }
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
      /** @type {unknown} */
      const value = JSON.parse(raw);
      return { status: 200, value };
    }
    // Already-decoded adapters still need a measured bound even if the caller declares less.
    if (Buffer.byteLength(JSON.stringify(req.body)) > limit) return { status: 413 };
    return { status: 200, value: req.body };
  } catch {
    return { status: 400 };
  }
}
