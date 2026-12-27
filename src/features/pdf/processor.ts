/// <reference types="vite/client" />
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem, TextStyle } from "pdfjs-dist/types/src/display/api";
import type { PageViewport } from "pdfjs-dist/types/src/display/page_viewport";
import type { Worker as OcrWorker, Page as OcrPage } from "tesseract.js";
import { storagePageText } from "../../domain/pdf-text";
import { installPdfStreamCompatibility } from "./runtime-compat.mjs";

import {
  clamp, order, textLines, pageKind, findAnchors,
  type PageTextItem, type PreparedPage, type Region,
} from "../../../packages/question-layout/layout";
export * from "../../../packages/question-layout/index";

export type PageProgress = (progress: number, message?: string) => void;
const PAGE_PIXELS = 14_000_000;

function asset(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  return new URL(
    `${base.endsWith("/") ? base : `${base}/`}${path}`,
    document.baseURI,
  ).href;
}

export async function openPdf(
  source: Blob | Uint8Array | string,
): Promise<PDFDocumentProxy> {
  installPdfStreamCompatibility();
  // Mozilla supports Safari through its translated/polyfilled legacy bundle.
  // Keep the worker on the same build so it also has the required polyfills.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `${asset("pdfjs/pdf.worker.legacy.min.mjs")}?v=6.4.299-stream-iterator-v1`;
  const input =
    typeof source === "string"
      ? { url: source }
      : {
          data:
            source instanceof Uint8Array
              ? source.slice()
              : new Uint8Array(await source.arrayBuffer()),
        };
  return pdfjs.getDocument({
    ...input,
    cMapUrl: asset("pdfjs/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: asset("pdfjs/standard_fonts/"),
    wasmUrl: asset("pdfjs/wasm/"),
    iccUrl: asset("pdfjs/iccs/"),
    enableXfa: false,
  }).promise;
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("원본 PNG 이미지를 저장하지 못했습니다.")),
      "image/png",
    ),
  );
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  if (!canvas.getContext("2d"))
    throw new Error("이 브라우저에서 PDF 이미지를 만들 수 없습니다.");
  return canvas;
}

function pageScale(page: PDFPageProxy, preferred: number): number {
  const view = page.getViewport({ scale: 1 });
  return Math.min(
    preferred,
    Math.sqrt(PAGE_PIXELS / (view.width * view.height)),
    12000 / Math.max(view.width, view.height),
  );
}

function nativeItem(
  item: TextItem,
  viewport: PageViewport,
  styles: Record<string, TextStyle>,
): PageTextItem | undefined {
  if (!item.str.trim()) return;
  const [a, b, c, d, e, f] = viewport.transform;
  const t = item.transform;
  const m = [
    a * t[0] + c * t[1],
    b * t[0] + d * t[1],
    a * t[2] + c * t[3],
    b * t[2] + d * t[3],
    a * t[4] + c * t[5] + e,
    b * t[4] + d * t[5] + f,
  ];
  const fontHeight = Math.hypot(m[2], m[3]) || item.height * viewport.scale;
  const advance = Math.hypot(m[0], m[1]) || 1;
  const ux = m[0] / advance,
    uy = m[1] / advance;
  const ascent =
    styles[item.fontName]?.ascent ??
    1 + (styles[item.fontName]?.descent ?? -0.2);
  const vx = Math.hypot(m[2], m[3]) ? m[2] : -uy * fontHeight;
  const vy = Math.hypot(m[2], m[3]) ? m[3] : ux * fontHeight;
  const width = item.width * viewport.scale;
  const corners = [
    [m[4] + vx * ascent, m[5] + vy * ascent],
    [m[4] + ux * width + vx * ascent, m[5] + uy * width + vy * ascent],
    [m[4] + vx * (ascent - 1), m[5] + vy * (ascent - 1)],
    [
      m[4] + ux * width + vx * (ascent - 1),
      m[5] + uy * width + vy * (ascent - 1),
    ],
  ];
  const x = clamp(Math.min(...corners.map((p) => p[0])) / viewport.width);
  const y = clamp(Math.min(...corners.map((p) => p[1])) / viewport.height);
  const x1 = clamp(Math.max(...corners.map((p) => p[0])) / viewport.width);
  const y1 = clamp(Math.max(...corners.map((p) => p[1])) / viewport.height);
  if (x1 <= x || y1 <= y) return;
  return { text: item.str, x, y, width: x1 - x, height: y1 - y,fontName:item.fontName,fontSize:fontHeight/viewport.height };
}

/** PDF.js 6 records each painted image as three normalized parallelogram corners. */
function imageCoverage(
  coordinates: ArrayLike<number> | null | undefined,
): number {
  let largest = 0;
  if (!coordinates) return largest;
  const gridSize = 32,
    covered = new Uint8Array(gridSize * gridSize);
  for (let i = 0; i + 5 < coordinates.length; i += 6) {
    const ax = coordinates[i + 2] - coordinates[i],
      ay = coordinates[i + 3] - coordinates[i + 1];
    const bx = coordinates[i + 4] - coordinates[i],
      by = coordinates[i + 5] - coordinates[i + 1];
    const determinant = ax * by - ay * bx;
    largest = Math.max(largest, Math.abs(determinant));
    if (Math.abs(determinant) < 1e-10) continue;
    const x0 = coordinates[i],
      y0 = coordinates[i + 1];
    const xs = [x0, x0 + ax, x0 + bx, x0 + ax + bx],
      ys = [y0, y0 + ay, y0 + by, y0 + ay + by];
    for (
      let y = Math.floor(clamp(Math.min(...ys)) * gridSize);
      y < Math.ceil(clamp(Math.max(...ys)) * gridSize);
      y++
    ) {
      for (
        let x = Math.floor(clamp(Math.min(...xs)) * gridSize);
        x < Math.ceil(clamp(Math.max(...xs)) * gridSize);
        x++
      ) {
        const dx = (x + 0.5) / gridSize - x0,
          dy = (y + 0.5) / gridSize - y0;
        const u = (dx * by - dy * bx) / determinant,
          v = (ax * dy - ay * dx) / determinant;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) covered[y * gridSize + x] = 1;
      }
    }
  }
  // Union coverage catches tiled scans without double-counting repeated logos.
  return Math.max(
    largest,
    covered.reduce((total, value) => total + value, 0) / covered.length,
  );
}

let ocrWorker: OcrWorker | undefined;
let ocrWorkerPromise: Promise<OcrWorker> | undefined;
let ocrController = new AbortController();
let ocrQueue: Promise<unknown> = Promise.resolve();
let ocrProgress: PageProgress | undefined;

function aborted(): DOMException {
  return new DOMException("PDF OCR 작업을 중단했습니다.", "AbortError");
}
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise((resolve, reject) => {
    const cancel = () => reject(aborted());
    signal.addEventListener("abort", cancel, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", cancel));
  });
}

async function worker(signal: AbortSignal): Promise<OcrWorker> {
  if (!ocrWorkerPromise) {
    let rejectInitialization!: (reason: Error) => void;
    const initializationError = new Promise<never>((_, reject) => {
      rejectInitialization = reject;
    });
    const creating = import("tesseract.js")
      .then(({ createWorker }) =>
        createWorker(["kor", "eng"], 1, {
          workerPath: asset("ocr/worker.min.js"),
          corePath: asset("ocr/core/"),
          langPath: asset("ocr/lang/"),
          workerBlobURL: false,
          gzip: true,
          logger: ({ progress, status }) => {
            if (!signal.aborted)
              ocrProgress?.(
                0.3 + clamp(progress) * 0.65,
                status === "recognizing text"
                  ? "문자와 문제 번호를 읽고 있어요."
                  : "한국어·영어 OCR을 준비하고 있어요.",
              );
          },
          // Tesseract 7 does not reject its creation promise for every language-load
          // failure. Race that callback so a missing local language remains retryable.
          errorHandler: () =>
            rejectInitialization(
              new Error("로컬 OCR 초기화 또는 인식에 실패했습니다."),
            ),
        }),
      )
      .then(async (created) => {
        if (signal.aborted) {
          await created.terminate();
          throw aborted();
        }
        await created.setParameters({
          tessedit_pageseg_mode: "3" as import("tesseract.js").PSM,
          preserve_interword_spaces: "1",
          user_defined_dpi: "216",
        });
        if (signal.aborted) {
          await created.terminate();
          throw aborted();
        }
        ocrWorker = created;
        return created;
      });
    const pending = Promise.race([creating, initializationError]);
    ocrWorkerPromise = pending;
    void pending.catch(() => {
      if (ocrWorkerPromise === pending) {
        ocrWorkerPromise = undefined;
        ocrWorker = undefined;
      }
    });
  }
  return abortable(ocrWorkerPromise, signal);
}

function ocrItems(
  data: OcrPage,
  width: number,
  height: number,
): { items: PageTextItem[]; words: PageTextItem[]; text: string } {
  // Tesseract 7's JSON includes non-text/image blocks with no paragraphs.
  // Check the message boundary once; never assume worker collections iterable.
  const collection = (value: unknown, name: string): any[] => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new Error(`OCR 결과의 ${name} 배열 형식이 올바르지 않습니다.`);
    return value;
  };
  if (!data || typeof data.text !== "string") throw new Error("OCR 결과의 text 형식이 올바르지 않습니다.");
  const item = (value: any): PageTextItem | undefined => {
    if (!value || typeof value.text !== "string" || !value.text.trim() || !Number.isFinite(value.confidence) || value.confidence < 30) return;
    const box = value.bbox;
    if (!box || ![box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) return;
    const x = clamp(box.x0 / width), y = clamp(box.y0 / height), x1 = clamp(box.x1 / width), y1 = clamp(box.y1 / height);
    if (x1 <= x || y1 <= y) return;
    return { text: value.text.trim(), x, y, width: x1 - x, height: y1 - y, confidence: clamp(value.confidence / 100) };
  };
  const items: PageTextItem[] = [], words: PageTextItem[] = [];
  for (const block of collection(data.blocks, "blocks"))
    for (const paragraph of collection(block?.paragraphs, "paragraphs"))
      for (const line of collection(paragraph?.lines, "lines")) {
        const parsed = item(line);
        if (parsed) items.push(parsed);
        for (const word of collection(line?.words, "words")) {
          const parsedWord = item(word);
          if (parsedWord) words.push(parsedWord);
        }
      }
  return { items, words, text: data.text.trim() };
}

async function recognize(
  canvas: HTMLCanvasElement,
  onProgress: PageProgress | undefined,
  signal: AbortSignal,
  numeric = false,
): Promise<{ items: PageTextItem[]; words:PageTextItem[];text: string }> {
  const run = ocrQueue.then(async () => {
    if (signal.aborted) throw aborted();
    ocrProgress = onProgress;
    try {
      const current = await worker(signal);
      await current.setParameters({tessedit_pageseg_mode:(numeric?'11':'3') as import('tesseract.js').PSM,tessedit_char_whitelist:numeric?'0123456789':''});
      const result = await abortable(
        current.recognize(canvas, {}, { text: true, blocks: true }),
        signal,
      );
      return ocrItems(result.data, canvas.width, canvas.height);
    } finally {
      ocrProgress = undefined;
    }
  });
  ocrQueue = run.catch(() => undefined);
  return abortable(run, signal);
}

export const NUMBER_LAYER_VERSION='color-digits-2026-11-02-v1';
async function numberLayer(canvas:HTMLCanvasElement,signal:AbortSignal):Promise<PageTextItem[]>{
  const context=canvas.getContext('2d')!,pixels=context.getImageData(0,0,canvas.width,canvas.height);let ink=0;
  for(let i=0;i<pixels.data.length;i+=4){const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),colored=hi-lo>45&&(hi-lo)/Math.max(1,hi)>.25&&lo<170;const v=colored?0:255;if(colored)ink++;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;pixels.data[i+3]=255;
    if(i>0&&i%(canvas.width*4*96)===0){await new Promise(resolve=>setTimeout(resolve,0));if(signal.aborted)throw aborted();}}
  if(ink<6)return[];
  context.putImageData(pixels,0,0);
  const recognized=await recognize(canvas,undefined,signal,true);
  return recognized.items.filter(i=>/^\d{1,4}$/.test(i.text.trim())&&Number(i.text)>0&&(i.confidence??0)>=.55).map(i=>({...i,text:i.text.trim()}));
}
/** A cached scan can repair only its colored number layer without repeating body OCR. */
export async function prepareNumberMarkers(pdf:PDFDocumentProxy,pageNumber:number):Promise<PageTextItem[]>{
  validatePage(pdf,pageNumber);const signal=ocrController.signal,page=await pdf.getPage(pageNumber),view=page.getViewport({scale:pageScale(page,3)}),canvas=makeCanvas(view.width,view.height),render=page.render({canvas,viewport:view,annotationMode:0,background:'white'});
  const cancel=()=>render.cancel();signal.addEventListener('abort',cancel,{once:true});
  try{await abortable(render.promise,signal);return await numberLayer(canvas,signal);}finally{signal.removeEventListener('abort',cancel);canvas.width=canvas.height=0;}
}

/** Stops in-flight/queued OCR; the next page starts a fresh local worker. */
export async function closeOcr(): Promise<void> {
  const active = ocrWorker;
  ocrController.abort();
  ocrController = new AbortController();
  ocrWorker = undefined;
  ocrWorkerPromise = undefined;
  ocrProgress = undefined;
  ocrQueue = Promise.resolve();
  if (active) await active.terminate();
}

/** Produces a page checkpoint without any network AI or database operations. */
export async function preparePage(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  onProgress?: PageProgress,
  options: { purpose?: "textbook" | "workbook" } = {},
): Promise<PreparedPage> {
  validatePage(pdf, pageNumber);
  const signal = ocrController.signal;
  onProgress?.(0, "원본 페이지를 준비하고 있어요.");
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  if (signal.aborted) throw aborted();
  let items = content.items.flatMap((item) => {
    if (!("str" in item)) return [];
    const parsed = nativeItem(item, viewport, content.styles);
    return parsed ? [parsed] : [];
  });
  onProgress?.(0.1, "원본 이미지를 저장하고 있어요.");
  const renderView = page.getViewport({ scale: pageScale(page, 3) });
  const canvas = makeCanvas(renderView.width, renderView.height);
  const render = page.render({
    canvas,
    viewport: renderView,
    annotationMode: 0,
    background: "white",
    recordImages: true,
  });
  const cancelRender = () => render.cancel();
  signal.addEventListener("abort", cancelRender, { once: true });
  try {
    await abortable(render.promise, signal);
    const image = await canvasBlob(canvas);
    const count = items.reduce(
      (sum, i) => sum + i.text.replace(/\s/g, "").length,
      0,
    );
    const scan = imageCoverage(page.imageCoordinates) > 0.5 && count < 220;
    let source: PreparedPage["source"] = "text",words:PageTextItem[]=[];
    const warnings: string[] = [];
    let text = [...items]
      .sort(order)
      .map((i) => i.text)
      .join("\n");
    const textbook = options.purpose === "textbook";
    if (textbook ? count === 0 || (scan && count < 12) : scan || count < 12) {
      source = "ocr";
      onProgress?.(0.3, "한국어·영어 OCR로 원본을 읽고 있어요.");
      try {
        const recognized = await recognize(canvas, onProgress, signal);
        items = recognized.items;
        words = recognized.words;
        text = recognized.text;
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof Error && error.name === "AbortError")
        )
          throw aborted();
        // No substitute text or success checkpoint: callers can retry this page.
        throw new Error(
          `${pageNumber}쪽 OCR에 실패했습니다. OCR 파일을 확인하고 이 페이지를 다시 시도하세요.`,
          { cause: error },
        );
      }
      warnings.push(textbook ? "OCR로 읽은 본문입니다. 개념·수식은 원본 이미지와 비교해 확인하세요." : "OCR 후보입니다. 문제 번호·수식·지문을 원본 이미지와 비교해 확인하세요.");
    }
    const numberMarkers=!textbook&&source==='ocr'?await numberLayer(canvas,signal):[];
    const lines = textLines([...items,...numberMarkers]);
    const fallback =
      items.reduce((sum, i) => sum + i.text.trim().length, 0) < 25
        ? "uncertain"
        : "content";
    const kind = textbook ? fallback : pageKind(lines, fallback);
    if (kind === "uncertain")
      warnings.push(
        textbook ? "읽을 수 있는 본문이 적습니다. 원본의 개념과 수식을 확인하세요." : "읽을 수 있는 글자가 적습니다. 원본을 보고 문항 영역을 직접 확인하세요.",
      );
    if (!textbook && kind !== "answers" && findAnchors(lines).length === 0)
      warnings.push(
        "확실한 문항 번호 경계를 찾지 못했습니다. 관리 화면에서 문항 영역을 지정하세요.",
      );
    onProgress?.(1, textbook ? "페이지 원본과 개념 분석용 본문을 준비했어요." : "페이지 원본과 추출 후보를 준비했어요.");
    return storagePageText({
      number: pageNumber,
      width: viewport.width,
      height: viewport.height,
      text,
      items,
      kind,
      source,
      image,
      warnings,
      words,numberMarkers,numberLayerVersion:NUMBER_LAYER_VERSION,
      preparationPurpose: textbook ? "textbook" as const : "workbook" as const,
    });
  } finally {
    signal.removeEventListener("abort", cancelRender);
    canvas.width = 0;
    canvas.height = 0;
  }
}

function validatePage(pdf: PDFDocumentProxy, page: number): void {
  if (!Number.isInteger(page) || page < 1 || page > pdf.numPages)
    throw new Error("PDF 페이지 번호가 올바르지 않습니다.");
}

/** Renders clean original PNGs, in region order, without a full-page intermediate. */
export async function renderRegions(
  pdf: PDFDocumentProxy,
  regions: Region[],
): Promise<Blob[]> {
  for (const r of regions) {
    validatePage(pdf, r.page);
    if (
      ![r.x, r.y, r.w, r.h].every(Number.isFinite) ||
      r.x < 0 ||
      r.y < 0 ||
      r.w <= 0 ||
      r.h <= 0 ||
      r.x + r.w > 1 + 1e-9 ||
      r.y + r.h > 1 + 1e-9
    )
      throw new Error("크롭 영역은 페이지 안의 정규화된 좌표여야 합니다.");
  }
  const result: Blob[] = [];
  for (const region of regions) {
    const page = await pdf.getPage(region.page);
    const original = page.getViewport({ scale: 1 });
    const scale = Math.min(
      3,
      Math.sqrt(
        PAGE_PIXELS / (original.width * region.w * original.height * region.h),
      ),
      12000 / Math.max(original.width * region.w, original.height * region.h),
    );
    const viewport = page.getViewport({ scale });
    const canvas = makeCanvas(
      viewport.width * region.w,
      viewport.height * region.h,
    );
    try {
      await page.render({
        canvas,
        viewport,
        annotationMode: 0,
        background: "white",
        transform: [
          1,
          0,
          0,
          1,
          -region.x * viewport.width,
          -region.y * viewport.height,
        ],
      }).promise;
      result.push(await canvasBlob(canvas));
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  return result;
}
