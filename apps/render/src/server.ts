import Fastify from "fastify";
import pdfParse from "pdf-parse";
import { chromium, type Browser, type Page } from "playwright";
import { fitDocument, type PageMeasurement } from "@vitafold/layout-engine";
import { renderResumeHtml } from "@vitafold/template-renderer";
import type { ResumeDocument } from "@vitafold/resume-schema";

const port = Number(process.env.RENDER_PORT || 4100);

const app = Fastify({ logger: { level: process.env.LOG_LEVEL || "info" }, bodyLimit: 8 * 1024 * 1024 });

let browserPromise: Promise<Browser> | undefined;

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args: ["--no-sandbox"] }).catch((error) => {
      browserPromise = undefined;
      throw new Error(`PDF 渲染器不可用，请运行 pnpm exec playwright install chromium：${error.message}`);
    });
  }
  return browserPromise;
}

async function withPage<T>(work: (page: Page) => Promise<T>): Promise<T> {
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1 });
  try {
    return await work(page);
  } finally {
    await page.close();
  }
}

async function measure(document: ResumeDocument): Promise<PageMeasurement> {
  return withPage(async (page) => {
    await page.setContent(renderResumeHtml(document), { waitUntil: "load" });
    await page.evaluate(() => window.document.fonts.ready);
    return page.evaluate(() => {
      const content = window.document.querySelector("#resume-content");
      if (!content) throw new Error("找不到简历内容区域");
      const available = content.clientHeight;
      const used = content.scrollHeight;
      return { fits: used <= available + 2, pageCount: Math.max(1, Math.ceil(used / Math.max(available, 1))), percent: Math.round((used / Math.max(available, 1)) * 100) };
    });
  });
}

function documentFrom(body: unknown): ResumeDocument {
  const document = (body as { document?: ResumeDocument } | undefined)?.document;
  if (!document || typeof document !== "object") throw Object.assign(new Error("缺少简历文档"), { statusCode: 400 });
  return document;
}

app.get("/health", async () => ({ ok: true, renderer: "playwright" }));

app.post("/measure", async (request) => measure(documentFrom(request.body)));

app.post("/fit", async (request) => fitDocument(documentFrom(request.body), measure));

app.post("/pdf", async (request, reply) => {
  const document = documentFrom(request.body);
  const pdf = await withPage(async (page) => {
    await page.setContent(renderResumeHtml(document, "multi"), { waitUntil: "load" });
    await page.evaluate(() => window.document.fonts.ready);
    return page.pdf({ printBackground: true, preferCSSPageSize: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
  });
  const info = await pdfParse(pdf);
  if (!info.numpages) throw new Error("PDF 导出页数校验失败");
  return reply.header("content-type", "application/pdf").header("x-vitafold-pages", String(info.numpages)).send(pdf);
});

app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
  const statusCode = Number(error.statusCode) >= 400 ? Number(error.statusCode) : 500;
  if (statusCode >= 500) request.log.error(error);
  return reply.code(statusCode).send({ message: statusCode === 500 ? "渲染失败" : error.message });
});

await app.listen({ port, host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    const browser = await browserPromise?.catch(() => undefined);
    await browser?.close();
    process.exit(0);
  });
}
