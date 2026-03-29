#!/usr/bin/env node
import { Command } from 'commander';
import { writeFileSync, readFileSync, existsSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { BrowserManager } from './utils/browser.js';
import { getProvider, listProviders } from './providers/index.js';
import { CrawlResult, ModelInfo } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// scripts/model-crawler/src -> project root (3 levels up)
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

const program = new Command();

program
  .name('model-crawler')
  .description('LLM Model Metadata Crawler')
  .version('2.0.0');

// Crawl command - supports single model or all models
program
  .command('crawl')
  .description('Crawl model metadata')
  .requiredOption('-p, --provider <provider>', 'Provider to crawl (e.g., openai)')
  .option('-m, --model <model>', 'Single model ID to crawl (e.g., gpt-4o)')
  .option('-o, --output <file>', 'Output JSON file path')
  .option('--headless', 'Run browser in headless mode', true)
  .option('--no-headless', 'Run browser with visible window')
  .option('--dry-run', 'Print results without saving')
  .action(async (options) => {
    const provider = getProvider(options.provider);
    if (!provider) {
      console.error(`❌ Unknown provider: ${options.provider}`);
      console.error(`   Available: ${listProviders().join(', ')}`);
      process.exit(1);
    }

    console.log(`\n🕷️  Model Crawler v2.0`);
    console.log(`   Provider: ${provider.config.name}`);
    console.log(`   Mode: ${options.model ? `Single model (${options.model})` : 'All models'}`);
    console.log('');

    const browser = new BrowserManager({ headless: options.headless });
    const models: ModelInfo[] = [];
    const errors: string[] = [];

    try {
      const page = await browser.newPage();

      if (options.model) {
        // Single model mode
        const model = await provider.crawlModel(page, options.model);
        if (model) {
          models.push(model);
        } else {
          errors.push(`Failed to crawl: ${options.model}`);
        }
      } else {
        // Discover and crawl all models
        const discovered = await provider.discover(page);
        console.log(`\n📋 Crawling ${discovered.length} models...\n`);

        for (let i = 0; i < discovered.length; i++) {
          const dm = discovered[i];
          const progress = ((i + 1) / discovered.length * 100).toFixed(0);
          console.log(`[${i + 1}/${discovered.length}] ${dm.model_id} (${progress}%)`);

          try {
            const model = await provider.crawlModel(page, dm.model_id);
            if (model) {
              models.push(model);
            }
          } catch (e) {
            errors.push(`${dm.model_id}: ${e}`);
          }

          // Small delay between requests
          await page.waitForTimeout(500);
        }
      }
    } finally {
      await browser.close();
    }

    // Build result
    const result: CrawlResult = {
      success: errors.length === 0,
      provider: options.provider,
      models,
      errors: errors.length > 0 ? errors : undefined,
      crawled_at: new Date().toISOString(),
    };

    // Output
    const json = JSON.stringify(result, null, 2);

    if (options.dryRun) {
      console.log('\n--- RESULT (dry-run) ---');
      console.log(json);
    } else if (options.output) {
      writeFileSync(options.output, json);
      console.log(`\n✅ Saved to ${options.output}`);
    } else {
      // Output to stdout
      console.log(json);
    }

    console.log(`\n📊 Summary: ${models.length} models crawled, ${errors.length} errors`);
  });

// Discover command - list all available models
program
  .command('discover')
  .description('Discover all available models for a provider')
  .requiredOption('-p, --provider <provider>', 'Provider to discover')
  .option('-o, --output <file>', 'Output JSON file path')
  .action(async (options) => {
    const provider = getProvider(options.provider);
    if (!provider) {
      console.error(`❌ Unknown provider: ${options.provider}`);
      process.exit(1);
    }

    console.log(`\n🔍 Discovering ${provider.config.name} models...\n`);

    const browser = new BrowserManager({ headless: true });
    try {
      const page = await browser.newPage();
      const models = await provider.discover(page);

      const json = JSON.stringify(models, null, 2);

      if (options.output) {
        writeFileSync(options.output, json);
        console.log(`✅ Saved ${models.length} models to ${options.output}`);
      } else {
        console.log(json);
      }
    } finally {
      await browser.close();
    }
  });

// Pricing command - crawl pricing data
program
  .command('pricing')
  .description('Crawl pricing data for a provider')
  .requiredOption('-p, --provider <provider>', 'Provider to crawl')
  .option('-o, --output <file>', 'Output JSON file path')
  .action(async (options) => {
    const provider = getProvider(options.provider);
    if (!provider) {
      console.error(`❌ Unknown provider: ${options.provider}`);
      process.exit(1);
    }

    console.log(`\n💰 Crawling ${provider.config.name} pricing...\n`);

    const browser = new BrowserManager({ headless: true });
    try {
      const page = await browser.newPage();
      const pricing = await provider.crawlPricing(page);

      const result = Object.fromEntries(pricing);
      const json = JSON.stringify(result, null, 2);

      if (options.output) {
        writeFileSync(options.output, json);
        console.log(`✅ Saved pricing for ${pricing.size} models to ${options.output}`);
      } else {
        console.log(json);
      }
    } finally {
      await browser.close();
    }
  });

// Sync command - update modelmeta-data JSON files
program
  .command('sync')
  .description('Sync crawled data to modelmeta-data JSON files')
  .requiredOption('-p, --provider <provider>', 'Provider to sync')
  .option('-m, --model <model>', 'Single model ID to sync')
  .option('--all', 'Sync all existing model files')
  .option('--dry-run', 'Show what would be updated without writing')
  .action(async (options) => {
    const provider = getProvider(options.provider);
    if (!provider) {
      console.error(`❌ Unknown provider: ${options.provider}`);
      process.exit(1);
    }

    const modelsDir = join(PROJECT_ROOT, 'modelmeta-data', 'providers', options.provider, 'models');

    if (!existsSync(modelsDir)) {
      console.error(`❌ Models directory not found: ${modelsDir}`);
      process.exit(1);
    }

    console.log(`\n🔄 Syncing ${provider.config.name} models to modelmeta-data`);
    console.log(`   Directory: ${modelsDir}\n`);

    const browser = new BrowserManager({ headless: true });
    let updated = 0;
    let skipped = 0;
    let errors = 0;

    try {
      const page = await browser.newPage();

      // Get list of models to sync
      let modelIds: string[] = [];

      if (options.model) {
        modelIds = [options.model];
      } else if (options.all) {
        // Get all existing JSON files
        const files = readdirSync(modelsDir).filter(f => f.endsWith('.json') && f !== '.json');
        modelIds = files.map(f => f.replace('.json', ''));
      } else {
        // Discover models from website
        const discovered = await provider.discover(page);
        modelIds = discovered.map(d => d.model_id);
      }

      console.log(`📋 Processing ${modelIds.length} models...\n`);

      for (let i = 0; i < modelIds.length; i++) {
        const modelId = modelIds[i];
        const filePath = join(modelsDir, `${modelId}.json`);
        const progress = ((i + 1) / modelIds.length * 100).toFixed(0);

        process.stdout.write(`[${i + 1}/${modelIds.length}] ${modelId} (${progress}%)... `);

        try {
          // Crawl fresh data
          const crawled = await provider.crawlModel(page, modelId);

          if (!crawled) {
            console.log('⚠️ No data');
            skipped++;
            continue;
          }

          // Read existing file if exists
          let existing: Record<string, unknown> = {};
          if (existsSync(filePath)) {
            try {
              existing = JSON.parse(readFileSync(filePath, 'utf-8'));
            } catch {
              existing = {};
            }
          }

          // Merge: crawled data takes priority, preserve field order from crawled
          const merged: Record<string, unknown> = {
            '$schema': '../../../schema/model.schema.json',
            ...crawled,
          };

          // Preserve existing fields that are not in crawled data
          Object.keys(existing).forEach(key => {
            if (key !== '$schema' && !(key in crawled)) {
              merged[key] = existing[key];
            }
          });

          // Remove undefined values
          Object.keys(merged).forEach(key => {
            if (merged[key] === undefined || merged[key] === null) {
              delete merged[key];
            }
          });

          if (options.dryRun) {
            console.log('✅ (dry-run)');
          } else {
            writeFileSync(filePath, JSON.stringify(merged, null, 2) + '\n');
            console.log('✅');
          }
          updated++;

        } catch (e) {
          console.log(`❌ ${e}`);
          errors++;
        }

        // Small delay
        await page.waitForTimeout(300);
      }

    } finally {
      await browser.close();
    }

    console.log(`\n📊 Summary: ${updated} updated, ${skipped} skipped, ${errors} errors`);
  });

// List providers command
program
  .command('providers')
  .description('List available providers')
  .action(() => {
    console.log('Available providers:');
    listProviders().forEach(p => console.log(`  - ${p}`));
  });

program.parse();
