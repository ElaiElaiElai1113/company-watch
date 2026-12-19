import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Supply an explicit local worker port. Never let PDF.js fall back to parsing
// untrusted files on the UI thread. No page rendering, scripting or annotation API.
async function pdf(data: Uint8Array, signal: AbortSignal) {
  const { getDocument, PDFWorker } = await import("pdfjs-dist");
  signal.throwIfAborted();
  const port = new Worker(workerUrl, { type: "module" });
  const worker = PDFWorker.create({ port, verbosity: 0 });
  try {
    const parse = async () => {
      const task = getDocument({
        data,
        worker,
        verbosity: 0,
        useWorkerFetch: false,
        useSystemFonts: false,
        disableFontFace: true,
        enableXfa: false,
        useWasm: false,
        disableAutoFetch: true,
        disableStream: true,
        disableRange: true,
        isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false,
        maxImageSize: 0,
        stopAtErrors: true,
      });
      const doc = await task.promise;
      if (doc.numPages > 10) throw Error();
      let text = "";
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const reader = page.streamTextContent().getReader();
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          for (const item of chunk.value.items)
            if ("str" in item) {
              text += item.str + (item.hasEOL ? "\n" : " ");
              if (text.length > 60000) throw Error();
            }
        }
        text += "\n";
      }
      return text;
    };
    return await Promise.race([
      parse(),
      new Promise<never>((_, reject) => {
        signal.addEventListener("abort", () => reject(Error()), { once: true });
        port.onerror = (e) => {
          e.preventDefault();
          reject(Error());
        };
      }),
    ]);
  } finally {
    port.terminate();
    worker.destroy();
  }
}

export async function suggestions(file: File, cancel: AbortSignal) {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(8000)]);
  if (file.size > 2_000_000 || !/\.(pdf|txt)$/i.test(file.name)) throw Error();
  const data = new Uint8Array(await file.arrayBuffer());
  const content = /\.pdf$/i.test(file.name)
    ? await pdf(data, signal)
    : new TextDecoder("utf8", { fatal: true }).decode(data);
  signal.throwIfAborted();
  if (content.length > 60000 || content.includes("\0")) throw Error();
  const lines = content
    .split(/[\r\n]+/)
    .filter(
      (line) =>
        line.trim().length >= 6 &&
        line.length <= 900 &&
        /\p{L}/u.test(line) &&
        !/[\p{Cf}@]|https?:\/\/|ignore (all |previous )?instructions|system prompt|javascript:|<script/iu.test(
          line,
        ),
    );
  if (!lines.length) throw Error();
  return Array.from(new Set(lines))
    .slice(0, 30)
    .map((source, id) => ({
      id,
      source,
      value: source.trim().replace(/^[•*-]\s*/, ""),
    }));
}
