import { chromium, Browser, Page, BrowserContext } from 'playwright';

export interface BrowserOptions {
  headless?: boolean;
  timeout?: number;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private options: BrowserOptions;

  constructor(options: BrowserOptions = {}) {
    this.options = {
      headless: options.headless ?? true,
      timeout: options.timeout ?? 30000,
    };
  }

  async launch(): Promise<void> {
    this.browser = await chromium.launch({
      headless: this.options.headless,
    });
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 720 },
    });
    this.context.setDefaultTimeout(this.options.timeout!);
  }

  async newPage(): Promise<Page> {
    if (!this.context) {
      await this.launch();
    }
    return this.context!.newPage();
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
    }
  }
}

export async function withBrowser<T>(
  fn: (page: Page) => Promise<T>,
  options?: BrowserOptions
): Promise<T> {
  const manager = new BrowserManager(options);
  try {
    const page = await manager.newPage();
    return await fn(page);
  } finally {
    await manager.close();
  }
}
