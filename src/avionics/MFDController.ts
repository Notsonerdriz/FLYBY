import { MFD_PAGES, type MfdPage } from './DisplayState';

export type MfdPageListener = (page: MfdPage) => void;

/**
 * Pure state controller for the 5-page Multifunction Display (MFD).
 */
export class MFDController {
  private page: MfdPage;
  private readonly listeners = new Set<MfdPageListener>();

  constructor(initialPage: MfdPage = 'RADAR') {
    this.page = initialPage;
  }

  get activePage(): MfdPage {
    return this.page;
  }

  setPage(page: MfdPage): void {
    if (this.page === page) return;
    this.page = page;
    for (const listener of this.listeners) {
      listener(page);
    }
  }

  setPageByNumber(pageNumber: number): boolean {
    const index = Math.floor(pageNumber) - 1;
    if (index < 0 || index >= MFD_PAGES.length) return false;
    this.setPage(MFD_PAGES[index]);
    return true;
  }

  nextPage(): MfdPage {
    const idx = MFD_PAGES.indexOf(this.page);
    const next = MFD_PAGES[(idx + 1) % MFD_PAGES.length];
    this.setPage(next);
    return next;
  }

  previousPage(): MfdPage {
    const idx = MFD_PAGES.indexOf(this.page);
    const prev = MFD_PAGES[(idx - 1 + MFD_PAGES.length) % MFD_PAGES.length];
    this.setPage(prev);
    return prev;
  }

  subscribe(listener: MfdPageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
