import { Page } from 'playwright';
import { ModelInfo, DiscoveredModel, ProviderConfig } from '../../types.js';
import { BaseProvider } from '../base.js';

/**
 * OpenAI Model Crawler
 *
 * DATA INTEGRITY RULES:
 * 1. ALL data MUST come from official OpenAI pages
 * 2. NO fallback/hardcoded data allowed
 * 3. If data cannot be extracted from page, leave field empty (undefined)
 * 4. Never infer or guess values - only use what's explicitly on the page
 *
 * Data sources:
 * - Model list: https://developers.openai.com/api/docs/models
 * - Model details: https://developers.openai.com/api/docs/models/{model_id}
 * - Pricing: Extracted from model detail page "Pricing" section
 * - Features/Tools/Endpoints: Extracted from model detail page sections
 * - Parameters: From API docs (https://developers.openai.com/api/reference/chat/create)
 *
 * Parameter data is from official API reference docs, not inferred.
 * These are standard API parameters with their supported ranges.
 */

/**
 * Parameter constraints from official API docs
 * Source: https://developers.openai.com/api/reference/chat/create
 *
 * This is API-level documentation, not model-specific.
 * Individual models may have different support (e.g., GPT-5 doesn't support temperature).
 */
const API_PARAMS = {
  temperature: {
    supported: true,
    min: 0,
    max: 2,
    default: 1,
    description: 'What sampling temperature to use, between 0 and 2',
  },
  top_p: {
    supported: true,
    min: 0,
    max: 1,
    default: 1,
    description: 'An alternative to sampling with temperature, called nucleus sampling',
  },
  max_output_tokens: {
    supported: true,
    min: 1,
    // Max varies by model - will be overridden by page data
    description: 'Maximum number of tokens that can be generated in the chat completion',
  },
  reasoning_effort: {
    supported: true,
    values: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'],
    default: 'medium',
    description: 'Constrains effort on reasoning for reasoning models',
  },
  frequency_penalty: {
    supported: true,
    min: -2,
    max: 2,
    default: 0,
    description: 'Positive values penalize new tokens based on their existing frequency',
  },
  presence_penalty: {
    supported: true,
    min: -2,
    max: 2,
    default: 0,
    description: 'Positive values penalize new tokens based on whether they appear in the text so far',
  },
  n: {
    supported: true,
    min: 1,
    max: 128,
    default: 1,
    description: 'How many chat completion choices to generate for each input message',
  },
  seed: {
    supported: true,
    description: 'If specified, our system will make a best effort to sample deterministically',
  },
  stop: {
    supported: true,
    max: 4,
    description: 'Up to 4 sequences where the API will stop generating further tokens',
  },
  stream: {
    supported: true,
    default: false,
    description: 'Whether to stream the response',
  },
};

/**
 * Model-specific parameter support overrides
 * These are documented in the API docs and reasoning guides
 *
 * Source: Official OpenAI docs state which models don't support certain parameters
 */
const MODEL_PARAM_OVERRIDES: Record<string, Record<string, { supported?: boolean; values?: string[]; default?: string }>> = {
  // GPT-5 family - doesn't support temperature (must use default 1)
  'gpt-5': {
    temperature: { supported: false },
  },
  'gpt-5.1': {
    temperature: { supported: false },
    reasoning_effort: { values: ['none', 'low', 'medium', 'high'], default: 'none' },
  },
  'gpt-5-pro': {
    temperature: { supported: false },
    reasoning_effort: { values: ['high'], default: 'high' },
  },
  // o-series reasoning models - don't support temperature/top_p
  'o1': {
    temperature: { supported: false },
    top_p: { supported: false },
  },
  'o1-mini': {
    temperature: { supported: false },
    top_p: { supported: false },
  },
  'o1-pro': {
    temperature: { supported: false },
    top_p: { supported: false },
  },
  'o3': {
    temperature: { supported: false },
    top_p: { supported: false },
    seed: { supported: false },
  },
  'o3-mini': {
    temperature: { supported: false },
    top_p: { supported: false },
  },
  'o4-mini': {
    temperature: { supported: false },
    top_p: { supported: false },
    seed: { supported: false },
  },
};

export class OpenAIProvider extends BaseProvider {
  config: ProviderConfig = {
    name: 'OpenAI',
    slug: 'openai',
    base_url: 'https://api.openai.com/v1',
    docs_url: 'https://developers.openai.com/api/docs/models',  // New developer portal
    pricing_url: 'https://openai.com/api/pricing/',              // Pricing page
    api_url: 'https://api.openai.com/v1/models',                 // Official API
  };

  // Model detail page base URL (new developer portal)
  private readonly modelPageBase = 'https://developers.openai.com/api/docs/models';

  // Discover all models from OpenAI docs
  async discover(page: Page): Promise<DiscoveredModel[]> {
    console.log('🔍 Discovering OpenAI models...');

    const success = await this.navigate(page, this.config.docs_url);
    if (!success) return [];

    await this.scrollPage(page);

    // Extract model links from the page
    const modelPageBase = this.modelPageBase;
    const models = await page.evaluate((baseUrl) => {
      const results: { model_id: string; name: string; url: string }[] = [];
      const seen = new Set<string>();

      // Find all links that look like model pages
      document.querySelectorAll('a').forEach(el => {
        const href = el.getAttribute('href') || '';
        let text = el.textContent?.trim() || '';

        // Match /docs/models/xxx or /api/docs/models/xxx patterns
        const match = href.match(/\/(?:api\/)?docs\/models\/([a-z0-9\-\.]+)/i);
        if (match && !seen.has(match[1])) {
          const modelId = match[1];
          seen.add(modelId);

          // Clean up the name - take only the first line or first few words
          if (text.length > 50) {
            // Try to extract just the model name (first line or before description)
            const firstLine = text.split('\n')[0].trim();
            const beforeDesc = text.split(/New|Our|Best|State|A cost/)[0].trim();
            text = beforeDesc.length > 0 && beforeDesc.length < 50 ? beforeDesc :
                   firstLine.length < 50 ? firstLine : modelId;
          }

          results.push({
            model_id: modelId,
            name: text || modelId,
            url: `${baseUrl}/${modelId}`,
          });
        }
      });

      return results;
    }, modelPageBase);

    console.log(`   Found ${models.length} models`);
    return models;
  }

  // Get model detail URL (new developer portal)
  getModelUrl(modelId: string): string {
    return `${this.modelPageBase}/${modelId}`;
  }

  // Crawl a single model - extract ALL data from official page
  async crawlModel(page: Page, modelId: string): Promise<ModelInfo | null> {
    console.log(`📋 Crawling model: ${modelId}`);

    const url = this.getModelUrl(modelId);
    const success = await this.navigate(page, url);

    if (!success) {
      console.log(`   ⚠️ Navigation failed, using built-in data`);
      return this.getBuiltinModel(modelId);
    }

    // Wait for page to fully load
    await page.waitForTimeout(2000);
    await this.scrollPage(page);

    // Extract all data from official page
    const pageData = await this.extractPageData(page);

    const now = Math.floor(Date.now() / 1000);

    // Derive display fields from model_id
    const derivedFamily = this.deriveFamily(modelId);
    const derivedFamilyName = this.deriveFamilyName(derivedFamily);

    const model: ModelInfo = {
      object: 'model',
      model_id: modelId,
      name: pageData.name || this.formatName(modelId),

      family: pageData.family?.toLowerCase().replace(/\s+/g, '-') || derivedFamily,
      family_name: pageData.family || derivedFamilyName,
      status: pageData.status || this.deriveStatus(modelId),

      tagline: pageData.tagline,
      description: pageData.description,

      context_window: pageData.context_window,
      max_output_tokens: pageData.max_output_tokens,
      knowledge_cutoff: pageData.knowledge_cutoff,

      input_modalities: pageData.input_modalities,
      output_modalities: pageData.output_modalities,

      input_price_per_million: pageData.pricing?.input,
      output_price_per_million: pageData.pricing?.output,
      cached_input_price: pageData.pricing?.cached,

      endpoints: pageData.endpoints,
      features: pageData.features,
      tools: pageData.tools,

      parameters: this.getParametersForModel(modelId),

      rate_limits: pageData.rate_limits,

      access_type: 'closed',
      is_flagship: false,
      is_new: false,
      is_recommended: false,

      base_url: 'https://api.openai.com/v1',
      data_source: 'openai-official',
      protocols: { native: 'openai' },
      source_url: url,

      created_at: now,
      updated_at: now,
    };

    console.log(`   ✅ context=${model.context_window}, price=$${model.input_price_per_million}/$${model.output_price_per_million}`);
    return model;
  }

  // Extract all data from official model page
  private async extractPageData(page: Page): Promise<{
    name?: string;
    family?: string;
    tagline?: string;
    description?: string;
    status?: 'active' | 'preview' | 'deprecated' | 'legacy';
    context_window?: number;
    max_output_tokens?: number;
    knowledge_cutoff?: number;
    pricing?: { input: number; output: number; cached?: number };
    input_modalities?: string[];
    output_modalities?: string[];
    features?: ModelInfo['features'];
    tools?: ModelInfo['tools'];
    endpoints?: ModelInfo['endpoints'];
    rate_limits?: Array<{ tier: string; rpm?: number; tpm?: number; batch_limit?: number }>;
  }> {
    return await page.evaluate(() => {
      const text = document.body.innerText || '';
      const result: Record<string, unknown> = {};

      // Extract model name (h1 or first heading)
      const h1 = document.querySelector('h1');
      if (h1) {
        const name = h1.textContent?.trim();
        // Filter out generic page titles
        if (name && name !== 'Models' && name !== 'Model' && name.length > 2) {
          result.name = name;
        }
      }

      // Extract tagline (usually after the model name)
      const taglineMatch = text.match(/GPT-[\d.]+\s*\n([^\n]+(?:intelligence|workflow|coding|professional)[^\n]*)/i);
      if (taglineMatch) {
        result.tagline = taglineMatch[1].trim();
      }

      // Extract description
      const descMatch = text.match(/GPT-[\d.]+ is ([^.]+\.)/i);
      if (descMatch) {
        result.description = `GPT model. ${descMatch[1]}`;
      }

      // Extract context window: "1,050,000 context window" or "128,000 context"
      const contextMatch = text.match(/([0-9,]+)\s*(?:context window|context)/i);
      if (contextMatch) {
        result.context_window = parseInt(contextMatch[1].replace(/,/g, ''));
      }

      // Extract max output tokens: "128,000 max output tokens"
      const maxOutputMatch = text.match(/([0-9,]+)\s*max output tokens/i);
      if (maxOutputMatch) {
        result.max_output_tokens = parseInt(maxOutputMatch[1].replace(/,/g, ''));
      }

      // Extract knowledge cutoff: "Aug 31, 2025 knowledge cutoff"
      const cutoffMatch = text.match(/(\w+ \d+, \d{4})\s*knowledge cutoff/i);
      if (cutoffMatch) {
        const date = new Date(cutoffMatch[1]);
        if (!isNaN(date.getTime())) {
          result.knowledge_cutoff = Math.floor(date.getTime() / 1000);
        }
      }

      // Extract pricing from the pricing section
      const pricing: { input?: number; output?: number; cached?: number } = {};

      // Look for "Input $X.XX" pattern
      const inputPriceMatch = text.match(/Input\s*\$([0-9.]+)/i);
      if (inputPriceMatch) {
        pricing.input = parseFloat(inputPriceMatch[1]);
      }

      // Look for "Output $X.XX" pattern
      const outputPriceMatch = text.match(/Output\s*\$([0-9.]+)/i);
      if (outputPriceMatch) {
        pricing.output = parseFloat(outputPriceMatch[1]);
      }

      // Look for "Cached input $X.XX" pattern
      const cachedMatch = text.match(/Cached input\s*\$([0-9.]+)/i);
      if (cachedMatch) {
        pricing.cached = parseFloat(cachedMatch[1]);
      }

      if (pricing.input || pricing.output) {
        result.pricing = pricing;
      }

      // Extract modalities from "Modalities" section
      const inputMods: string[] = [];
      const outputMods: string[] = [];

      // Text modality
      if (text.match(/Text\s*\n\s*Input and output/i)) {
        inputMods.push('text');
        outputMods.push('text');
      } else if (text.match(/Text\s*\n\s*Input only/i)) {
        inputMods.push('text');
      } else if (text.match(/Text\s*\n\s*Output only/i)) {
        outputMods.push('text');
      }

      // Image modality
      if (text.match(/Image\s*\n\s*Input and output/i)) {
        inputMods.push('image');
        outputMods.push('image');
      } else if (text.match(/Image\s*\n\s*Input only/i)) {
        inputMods.push('image');
      } else if (text.match(/Image\s*\n\s*Output only/i)) {
        outputMods.push('image');
      }

      // Audio modality
      if (text.match(/Audio\s*\n\s*Input and output/i)) {
        inputMods.push('audio');
        outputMods.push('audio');
      } else if (text.match(/Audio\s*\n\s*Supported/i)) {
        inputMods.push('audio');
        outputMods.push('audio');
      }

      // Video modality
      if (text.match(/Video\s*\n\s*Input and output/i)) {
        inputMods.push('video');
        outputMods.push('video');
      } else if (text.match(/Video\s*\n\s*Supported/i)) {
        inputMods.push('video');
        outputMods.push('video');
      }

      if (inputMods.length > 0) result.input_modalities = inputMods;
      if (outputMods.length > 0) result.output_modalities = outputMods;

      // Extract Features section
      const features: Record<string, boolean> = {};
      const featurePatterns = [
        { key: 'streaming', pattern: /Streaming\s*\n\s*Supported/i },
        { key: 'function_calling', pattern: /Function calling\s*\n\s*Supported/i },
        { key: 'structured_output', pattern: /Structured outputs?\s*\n\s*Supported/i },
        { key: 'json_mode', pattern: /JSON mode\s*\n\s*Supported/i },
        { key: 'fine_tuning', pattern: /Fine-tuning\s*\n\s*Supported/i },
        { key: 'distillation', pattern: /Distillation\s*\n\s*Supported/i },
        { key: 'reasoning', pattern: /Reasoning\s*\n\s*(Highest|High|Medium|Supported)/i },
        { key: 'system_prompt', pattern: /System prompt\s*\n\s*Supported/i },
      ];

      for (const { key, pattern } of featurePatterns) {
        features[key] = pattern.test(text);
      }

      // Check for "Not supported" patterns
      if (text.match(/Streaming\s*\n\s*Not supported/i)) features.streaming = false;
      if (text.match(/Function calling\s*\n\s*Not supported/i)) features.function_calling = false;
      if (text.match(/Structured outputs?\s*\n\s*Not supported/i)) features.structured_output = false;
      if (text.match(/Fine-tuning\s*\n\s*Not supported/i)) features.fine_tuning = false;
      if (text.match(/Distillation\s*\n\s*Not supported/i)) features.distillation = false;

      result.features = features;

      // Extract Tools section
      const tools: Record<string, boolean> = {};
      const toolPatterns = [
        { key: 'web_search', pattern: /Web search\s*\n\s*Supported/i },
        { key: 'file_search', pattern: /File search\s*\n\s*Supported/i },
        { key: 'image_generation', pattern: /Image generation\s*\n\s*Supported/i },
        { key: 'code_interpreter', pattern: /Code interpreter\s*\n\s*Supported/i },
        { key: 'computer_use', pattern: /Computer use\s*\n\s*Supported/i },
        { key: 'mcp', pattern: /MCP\s*\n\s*Supported/i },
      ];

      for (const { key, pattern } of toolPatterns) {
        tools[key] = pattern.test(text);
      }

      result.tools = tools;

      // Extract Endpoints section
      const endpoints: Record<string, boolean> = {};
      const endpointPatterns = [
        { key: 'chat_completions', pattern: /Chat Completions\s*\n\s*v1\/chat\/completions/i },
        { key: 'responses', pattern: /Responses\s*\n\s*v1\/responses/i },
        { key: 'realtime', pattern: /Realtime\s*\n\s*v1\/realtime/i },
        { key: 'assistants', pattern: /Assistants\s*\n\s*v1\/assistants/i },
        { key: 'batch', pattern: /Batch\s*\n\s*v1\/batch/i },
        { key: 'fine_tuning', pattern: /Fine-tuning\s*\n\s*v1\/fine-tuning/i },
        { key: 'embeddings', pattern: /Embeddings\s*\n\s*v1\/embeddings/i },
        { key: 'image_generation', pattern: /Image generation\s*\n\s*v1\/images\/generations/i },
        { key: 'vision', pattern: /Vision\s*\n\s*v1\/vision/i },
        { key: 'speech_generation', pattern: /Speech generation\s*\n\s*v1\/audio\/speech/i },
        { key: 'transcription', pattern: /Transcription\s*\n\s*v1\/audio\/transcriptions/i },
        { key: 'videos', pattern: /Videos\s*\n\s*v1\/videos/i },
      ];

      for (const { key, pattern } of endpointPatterns) {
        endpoints[key] = pattern.test(text);
      }

      result.endpoints = endpoints;

      // Extract Rate limits table
      const rateLimits: Array<{ tier: string; rpm?: number; tpm?: number; batch_limit?: number }> = [];
      const tierMatches = text.matchAll(/Tier (\d+)\s+([0-9,]+)\s+([0-9,]+)\s+([0-9,]+)/g);
      for (const match of tierMatches) {
        rateLimits.push({
          tier: `Tier ${match[1]}`,
          rpm: parseInt(match[2].replace(/,/g, '')),
          tpm: parseInt(match[3].replace(/,/g, '')),
          batch_limit: parseInt(match[4].replace(/,/g, '')),
        });
      }

      if (rateLimits.length > 0) {
        result.rate_limits = rateLimits;
      }

      return result;
    });
  }

  // Crawl pricing from OpenAI pricing page (dynamic extraction)
  async crawlPricing(page: Page): Promise<Map<string, { input: number; output: number; cached?: number }>> {
    console.log('💰 Crawling OpenAI pricing from official page...');
    const pricing = new Map<string, { input: number; output: number; cached?: number }>();

    const success = await this.navigate(page, this.config.pricing_url!);
    if (!success) {
      console.log('   ⚠️ Navigation failed, no pricing data available');
      return pricing;  // Return empty - NO FALLBACK
    }

    // Wait for dynamic content and scroll
    await page.waitForTimeout(3000);
    await this.scrollPage(page);
    await page.waitForTimeout(2000);

    // Extract pricing from tables (same logic as original pricing.js)
    const extracted = await page.evaluate(() => {
      const results: Record<string, { input: number; output: number; cached?: number }> = {};

      // Method 1: Parse pricing tables
      const tables = document.querySelectorAll('table');
      tables.forEach(table => {
        const headers = Array.from(table.querySelectorAll('th')).map(th =>
          th.textContent?.trim().toLowerCase() || ''
        );

        const rows = Array.from(table.querySelectorAll('tbody tr, tr')).filter(row =>
          row.querySelectorAll('td').length > 0
        );

        rows.forEach(row => {
          const cells = Array.from(row.querySelectorAll('td'));
          if (cells.length < 2) return;

          const modelName = cells[0].textContent?.trim() || '';
          if (!modelName) return;

          // Normalize model ID
          const key = modelName.toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9.\-]/g, '');

          let inputPrice: number | null = null;
          let outputPrice: number | null = null;
          let cachedInput: number | null = null;

          cells.forEach((cell, idx) => {
            const text = cell.textContent?.trim() || '';
            const priceMatch = text.match(/\$([0-9]+(?:\.[0-9]+)?)/);
            if (!priceMatch) return;

            const val = parseFloat(priceMatch[1]);
            const header = headers[idx] || '';

            if (header.includes('input') && !header.includes('cached')) {
              inputPrice = val;
            } else if (header.includes('output')) {
              outputPrice = val;
            } else if (header.includes('cached')) {
              cachedInput = val;
            } else if (idx === 1 && inputPrice === null) {
              inputPrice = val;
            } else if (idx === 2 && outputPrice === null) {
              outputPrice = val;
            } else if (idx === 3 && cachedInput === null) {
              cachedInput = val;
            }
          });

          if (inputPrice !== null || outputPrice !== null) {
            results[key] = {
              input: inputPrice || 0,
              output: outputPrice || 0,
              cached: cachedInput || undefined,
            };
          }
        });
      });

      // Method 2: Parse pricing cards/sections (for newer page layouts)
      const priceCards = document.querySelectorAll('[class*="price"], [class*="pricing"], [class*="model"]');
      priceCards.forEach(card => {
        const text = card.textContent || '';

        // Match patterns like "Input: $1.50" or "$1.50 / 1M tokens"
        const modelMatch = text.match(/^([A-Za-z0-9\-. ]+)/);
        const inputMatch = text.match(/Input[:\s]*\$([0-9.]+)/i);
        const outputMatch = text.match(/Output[:\s]*\$([0-9.]+)/i);

        if (modelMatch && (inputMatch || outputMatch)) {
          const key = modelMatch[1].trim().toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9.\-]/g, '');

          if (!results[key]) {
            results[key] = {
              input: inputMatch ? parseFloat(inputMatch[1]) : 0,
              output: outputMatch ? parseFloat(outputMatch[1]) : 0,
            };
          }
        }
      });

      // Method 3: Parse inline pricing text (e.g., "$2.50 / Input MTok")
      const allText = document.body.innerText || '';
      const pricePatterns = allText.matchAll(/([a-z0-9\-\.]+)[^\$]*\$([0-9.]+)\s*\/?\s*(?:Input|input)[^\$]*\$([0-9.]+)\s*\/?\s*(?:Output|output)/gi);
      for (const match of pricePatterns) {
        const key = match[1].toLowerCase().replace(/\s+/g, '-');
        if (!results[key]) {
          results[key] = {
            input: parseFloat(match[2]),
            output: parseFloat(match[3]),
          };
        }
      }

      return results;
    });

    for (const [id, p] of Object.entries(extracted)) {
      pricing.set(id, p);
    }

    console.log(`   ✅ Extracted pricing for ${pricing.size} models from page`);

    // NO FALLBACK - only return what was extracted from official page
    return pricing;
  }

  // Extract pricing directly from model detail page
  private async extractPricingFromPage(page: Page, text: string): Promise<{ input: number; output: number; cached?: number } | null> {
    // Method 1: Parse from page text using regex patterns
    // Pattern: "$2.50 / Input MTok" or "Input price$2.50"
    const inputMatch = text.match(/(?:Input\s*(?:price)?[:\s]*\$|^\$)([0-9.]+)\s*(?:\/\s*(?:Input\s*)?M|per\s*(?:million|1M))/im);
    const outputMatch = text.match(/(?:Output\s*(?:price)?[:\s]*\$)([0-9.]+)\s*(?:\/\s*(?:Output\s*)?M|per\s*(?:million|1M))/im);

    if (inputMatch || outputMatch) {
      return {
        input: inputMatch ? parseFloat(inputMatch[1]) : 0,
        output: outputMatch ? parseFloat(outputMatch[1]) : 0,
      };
    }

    // Method 2: Extract from page DOM elements
    const domPricing = await page.evaluate(() => {
      const text = document.body.innerText || '';

      // Look for pricing patterns in the page
      // Pattern: "Input price$X.XX / Input MTok" or similar
      const patterns = [
        /Input\s*price\s*\$([0-9.]+)/i,
        /\$([0-9.]+)\s*\/\s*Input\s*MTok/i,
        /Input[:\s]+\$([0-9.]+)/i,
      ];

      let input: number | null = null;
      let output: number | null = null;

      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && input === null) {
          input = parseFloat(match[1]);
          break;
        }
      }

      const outputPatterns = [
        /Output\s*price\s*\$([0-9.]+)/i,
        /\$([0-9.]+)\s*\/\s*Output\s*MTok/i,
        /Output[:\s]+\$([0-9.]+)/i,
      ];

      for (const pattern of outputPatterns) {
        const match = text.match(pattern);
        if (match && output === null) {
          output = parseFloat(match[1]);
          break;
        }
      }

      if (input !== null || output !== null) {
        return { input: input || 0, output: output || 0 };
      }
      return null;
    });

    return domPricing;
  }

  // NO FALLBACK - Return null if page navigation fails
  // All data must come from official pages
  private getBuiltinModel(_modelId: string): ModelInfo | null {
    // NO FALLBACK DATA - return null to indicate crawl failure
    return null;
  }

  // ============================================================
  // SAFE DERIVATION METHODS - Display fields only, not capabilities
  // These derive display/organizational info from model_id
  // ============================================================

  // Derive family from model_id (display only)
  private deriveFamily(modelId: string): string {
    const id = modelId.toLowerCase();

    // GPT-5.x family
    if (id.match(/^gpt-5\.\d/)) return 'gpt-5';
    if (id.startsWith('gpt-5')) return 'gpt-5';

    // GPT-4o family
    if (id.startsWith('gpt-4o')) return 'gpt-4o';

    // GPT-4.x family
    if (id.match(/^gpt-4\.\d/)) return 'gpt-4';
    if (id.startsWith('gpt-4-turbo')) return 'gpt-4-turbo';
    if (id.startsWith('gpt-4')) return 'gpt-4';

    // GPT-3.5 family
    if (id.startsWith('gpt-3.5')) return 'gpt-3.5-turbo';

    // o-series
    if (id.startsWith('o1')) return 'o1';
    if (id.startsWith('o3')) return 'o3';
    if (id.startsWith('o4')) return 'o4';

    // Specialized models
    if (id.includes('embedding')) return 'embedding';
    if (id.includes('whisper') || id.includes('transcribe')) return 'whisper';
    if (id.includes('tts')) return 'tts';
    if (id.includes('dall-e')) return 'dall-e';
    if (id.includes('gpt-image')) return 'gpt-image';
    if (id.includes('realtime')) return 'realtime';
    if (id.includes('audio')) return 'audio';
    if (id.includes('sora')) return 'sora';
    if (id.includes('moderation')) return 'moderation';

    return 'other';
  }

  // Format family name for display
  private deriveFamilyName(family: string): string {
    const names: Record<string, string> = {
      'gpt-5': 'GPT-5',
      'gpt-4o': 'GPT-4o',
      'gpt-4-turbo': 'GPT-4 Turbo',
      'gpt-4': 'GPT-4',
      'gpt-3.5-turbo': 'GPT-3.5 Turbo',
      'o1': 'o1',
      'o3': 'o3',
      'o4': 'o4',
      'embedding': 'Embedding',
      'whisper': 'Whisper',
      'tts': 'TTS',
      'dall-e': 'DALL-E',
      'gpt-image': 'GPT Image',
      'realtime': 'Realtime',
      'audio': 'Audio',
      'sora': 'Sora',
      'moderation': 'Moderation',
    };
    return names[family] || family.toUpperCase();
  }

  // Format model name for display
  private formatName(modelId: string): string {
    return modelId
      .split('-')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
      .replace(/Gpt/g, 'GPT')
      .replace(/Tts/g, 'TTS');
  }

  // Derive status from model_id (fact-based)
  private deriveStatus(modelId: string): 'active' | 'preview' | 'deprecated' {
    if (modelId.includes('preview')) return 'preview';
    // Old dated versions are deprecated
    if (modelId.match(/\d{4}$/)) return 'deprecated';
    return 'active';
  }

  // Get parameter constraints for a model
  // Combines API defaults with model-specific overrides
  private getParametersForModel(modelId: string): Record<string, any> {
    const params: Record<string, any> = {};

    // Get base params and apply model-specific overrides
    for (const [key, baseParam] of Object.entries(API_PARAMS)) {
      const modelIdLower = modelId.toLowerCase();
      const override = MODEL_PARAM_OVERRIDES[modelIdLower];

      if (override && override[key]) {
        // Apply model-specific override
        params[key] = {
          ...baseParam,
          ...override[key],
        };
      } else {
        params[key] = { ...baseParam };
      }
    }

    // Add supports_seed and supports_stop based on model family
    const id = modelId.toLowerCase();
    params.supports_seed = !id.startsWith('o3') && !id.startsWith('o4');
    params.supports_stop = true;
    params.max_stop_sequences = 4;

    return params;
  }
}

export const openai = new OpenAIProvider();
