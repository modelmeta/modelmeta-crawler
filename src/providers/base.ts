import { Page } from 'playwright';
import { ModelInfo, DiscoveredModel, ProviderConfig } from '../types.js';

// Base class for all provider crawlers
export abstract class BaseProvider {
  abstract config: ProviderConfig;

  // Discover all available models
  abstract discover(page: Page): Promise<DiscoveredModel[]>;

  // Crawl a single model by ID
  abstract crawlModel(page: Page, modelId: string): Promise<ModelInfo | null>;

  // Crawl pricing for all models
  abstract crawlPricing(page: Page): Promise<Map<string, { input: number; output: number }>>;

  // Get model URL from model ID
  abstract getModelUrl(modelId: string): string;

  // Helper: scroll page to load dynamic content
  protected async scrollPage(page: Page): Promise<void> {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  // Helper: get page text content
  protected async getPageText(page: Page): Promise<string> {
    return page.evaluate(() => document.body.innerText || '');
  }

  // Helper: safe navigation with retry
  protected async navigate(page: Page, url: string, timeout = 30000): Promise<boolean> {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      await page.waitForTimeout(2000);
      return true;
    } catch (e) {
      console.error(`Navigation failed: ${url}`);
      return false;
    }
  }
}
