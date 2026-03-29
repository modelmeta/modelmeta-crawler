# Model Crawler

LLM Model Metadata Crawler - Extracts model information from official provider documentation.

## Data Integrity Rules

**CRITICAL: All data MUST come from official sources. NO fallback or inferred data allowed.**

### Core Principles

1. **Official Sources Only** - All data must be extracted from official provider documentation pages
2. **No Fallback Data** - If data cannot be extracted, leave the field empty (undefined)
3. **No Inference** - Never guess or infer values based on model naming patterns
4. **Accuracy Over Completeness** - Empty fields are better than incorrect data

### Data Source Requirements

| Field | Source | Notes |
|-------|--------|-------|
| `model_id` | URL/API | From official model list |
| `name` | Page H1 | Model display name from page |
| `context_window` | Page text | "X context window" pattern |
| `max_output_tokens` | Page text | "X max output tokens" pattern |
| `knowledge_cutoff` | Page text | "Date knowledge cutoff" pattern |
| `input_price_per_million` | Page pricing | "Input $X.XX" pattern |
| `output_price_per_million` | Page pricing | "Output $X.XX" pattern |
| `cached_input_price` | Page pricing | "Cached input $X.XX" pattern |
| `features.*` | Page Features section | "Feature\nSupported/Not supported" |
| `tools.*` | Page Tools section | "Tool\nSupported" |
| `endpoints.*` | Page Endpoints section | "Endpoint\nv1/xxx" |
| `rate_limits` | Page Rate limits table | Tier/RPM/TPM/Batch columns |
| `input_modalities` | Page Modalities section | "Text/Image\nInput and output" |
| `output_modalities` | Page Modalities section | Same as above |

### Field Classification

**1. Must be from official page (NO derivation)**
- `context_window`, `max_output_tokens`, `knowledge_cutoff`
- `input_price_per_million`, `output_price_per_million`, `cached_input_price`
- `features.*`, `tools.*`, `endpoints.*`
- `rate_limits`, `input_modalities`, `output_modalities`

**2. Safe to derive from model_id (display only)**
- `name` - Format model_id for display
- `family` - Extract family prefix from model_id
- `family_name` - Format family for display
- `status` - Contains "preview" → preview

**3. Fixed values (provider level)**
- `object`, `base_url`, `protocols.native`, `access_type`

### Forbidden Practices

❌ **DO NOT** use hardcoded fallback pricing/specs data  
❌ **DO NOT** infer features based on model name patterns  
❌ **DO NOT** guess capabilities from model family  
❌ **DO NOT** copy data from similar models  
❌ **DO NOT** use cached/stale data  

### Allowed Defaults

✅ `status: 'active'` - Safe default if not specified  
✅ `access_type: 'closed'` - For OpenAI models  
✅ `base_url` - Provider's official API endpoint  
✅ `protocols.native` - Provider's protocol name  

## CLI Commands

```bash
# Discover models from official docs
npx tsx src/index.ts discover --provider openai

# Crawl single model (extracts all data from official page)
npx tsx src/index.ts crawl --provider openai --model gpt-5.4

# Crawl all discovered models
npx tsx src/index.ts crawl --provider openai

# Sync to modelmeta-data JSON files
npx tsx src/index.ts sync --provider openai --all

# Dry run (preview without writing)
npx tsx src/index.ts sync --provider openai --model gpt-5.4 --dry-run
```

## Data Sources by Provider

### OpenAI

| Source | URL | Data |
|--------|-----|------|
| Model List | `https://developers.openai.com/api/docs/models` | Model discovery |
| Model Detail | `https://developers.openai.com/api/docs/models/{model_id}` | All model data |
| Pricing Page | `https://openai.com/api/pricing/` | Bulk pricing (optional) |

## Output Format

All crawled data follows the schema defined in `modelmeta-data/schema/model.schema.json`.

Key fields:
- `data_source: 'openai-official'` - Indicates data came from official page
- `source_url` - The exact URL data was extracted from
- `created_at` / `updated_at` - Unix timestamps

## Adding New Providers

1. Create `src/providers/{provider}/index.ts`
2. Extend `BaseProvider` class
3. Implement `discover()` and `crawlModel()` methods
4. **Follow data integrity rules** - only extract from official pages
5. Register in `src/providers/index.ts`

## Development

```bash
# Install dependencies
npm install

# Run with visible browser (for debugging)
npx tsx src/index.ts crawl --provider openai --model gpt-5.4 --no-headless

# Type check
npx tsc --noEmit
```
