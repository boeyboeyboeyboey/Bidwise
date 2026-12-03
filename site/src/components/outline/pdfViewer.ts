// In-page course outline viewer (pdf.js). Loaded only when someone opens an outline, because pdf.js is large.
// The legacy build also runs in browsers a few years old.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import cssHref from 'pdfjs-dist/legacy/web/pdf_viewer.css?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const START = 0.9;
const MIN = 0.5;
const MAX = 3;

/** Adds the viewer's stylesheet once. A plain import would put it on every outline page. */
let styles: Promise<void> | undefined;
const loadStyles = () => (styles ??= new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssHref;
  link.onload = () => resolve();
  link.onerror = () => reject(new Error('PDF viewer stylesheet failed to load'));
  document.head.append(link);
}));

/** Shows the PDF at `url` in `frame` (an OutlineDoc .frame, already visible). Rejects if it can't be loaded. */
export async function openPdf(frame: HTMLElement, url: string): Promise<void> {
  // The viewer module reads the pdf.js library from a global that the import above sets.
  const { EventBus, PDFLinkService, PDFViewer } = await import('pdfjs-dist/legacy/web/pdf_viewer.mjs');
  const [pdf] = await Promise.all([pdfjs.getDocument({ url }).promise, loadStyles()]);

  const container = frame.querySelector<HTMLDivElement>('.scroll')!;
  const pages = container.querySelector<HTMLDivElement>('.pdfViewer')!;
  const [out, fit, into] = ['out', 'fit', 'in'].map((z) => frame.querySelector<HTMLButtonElement>(`[data-zoom="${z}"]`)!);
  const level = frame.querySelector<HTMLElement>('[data-level]')!;

  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2 }); // 2: open links in a new tab
  const viewer = new PDFViewer({ container, viewer: pages, eventBus, linkService, removePageBorders: true });
  linkService.setViewer(viewer);

  const fitWidth = () => { viewer.currentScaleValue = 'page-width'; };
  eventBus.on('pagesinit', () => {
    fitWidth();
    if (viewer.currentScale > START) viewer.currentScale = START;
  });
  eventBus.on('scalechanging', ({ scale }: { scale: number }) => {
    level.textContent = `${Math.round(scale * 100)}%`;
    out.disabled = scale <= MIN;
    into.disabled = scale >= MAX;
  });
  out.addEventListener('click', () => viewer.decreaseScale());
  into.addEventListener('click', () => viewer.increaseScale());
  fit.addEventListener('click', fitWidth);
  new ResizeObserver(() => {
    if (!container.clientWidth) return;
    if (viewer.currentScaleValue === 'page-width') fitWidth();
    viewer.update();
  }).observe(container);

  viewer.setDocument(pdf);
  linkService.setDocument(pdf);
}
