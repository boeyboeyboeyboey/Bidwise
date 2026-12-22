// In-page course outline viewer (pdf.js). Loaded after the outline page itself, because pdf.js is large.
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

/** Shows the PDF at `url` in `frame` (an OutlineDoc .frame). Rejects if it can't be loaded. */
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
  // The size until the reader zooms: 90%, or fit width where that is smaller.
  let zoomed = false;
  const autoSize = () => {
    zoomed = false;
    fitWidth();
    if (viewer.currentScale > START) viewer.currentScale = START;
  };
  // First size: needs the pages ready and the frame on screen (the reader may have switched section while it loaded).
  let ready = false;
  let sized = false;
  const firstSize = () => {
    if (sized || !ready || !container.clientWidth) return;
    sized = true;
    autoSize();
    fit.disabled = false;
    frame.querySelector('[data-wait]')?.remove();
  };
  eventBus.on('pagesinit', () => {
    ready = true;
    firstSize();
  });
  // A phone starts near 45%, so each tap goes further there, and zooming out ends at fit width instead of MIN.
  const narrow = () => container.clientWidth < 600;
  const fits = () => viewer.getPageView(0).width <= container.clientWidth + 1; // 1: rounding
  const limits = () => {
    out.disabled = narrow() ? fits() : viewer.currentScale <= MIN;
    into.disabled = viewer.currentScale >= MAX;
  };
  eventBus.on('scalechanging', ({ scale }: { scale: number }) => {
    level.textContent = `${Math.round(scale * 100)}%`;
    limits();
  });
  out.addEventListener('click', () => {
    zoomed = true;
    viewer.decreaseScale({ steps: narrow() ? 3 : 1 });
    if (narrow() && fits()) autoSize();
  });
  into.addEventListener('click', () => {
    zoomed = true;
    viewer.increaseScale({ steps: narrow() ? 3 : 1 });
  });
  fit.addEventListener('click', () => {
    zoomed = true;
    fitWidth();
  });
  let width = 0;
  new ResizeObserver(() => {
    if (!container.clientWidth) return;
    firstSize();
    if (sized && container.clientWidth !== width) {
      width = container.clientWidth;
      if (!zoomed) autoSize();
      else if (viewer.currentScaleValue === 'page-width') fitWidth();
      limits();
    }
    viewer.update();
  }).observe(container);

  viewer.setDocument(pdf);
  linkService.setDocument(pdf);
}
