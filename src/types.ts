// Core types for model crawler - aligned with model.schema.json

export interface ModelInfo {
  // Required fields
  object: 'model';
  model_id: string;
  name: string;
  status: 'active' | 'preview' | 'deprecated' | 'legacy';

  // Family info
  family?: string;
  family_name?: string;

  // Description
  description?: string;
  tagline?: string;
  best_for?: string;

  // Technical specs
  context_window?: number;
  max_output_tokens?: number;
  max_input_tokens?: number;
  knowledge_cutoff?: number;  // Unix timestamp

  // Rate limits
  rate_limits?: Array<{
    tier: string;
    rpm?: number;
    tpm?: number;
    rpd?: number;
    batch_limit?: number;
  }>;

  // Parameters (from API docs with model-specific overrides)
  parameters?: Record<string, {
    supported?: boolean;
    min?: number;
    max?: number;
    default?: number | string;
    values?: string[];
    description?: string;
  }>;

  // Pricing (per 1M tokens) - exact schema field names
  input_price_per_million?: number;
  output_price_per_million?: number;
  cached_input_price?: number;
  batch_input_price?: number;
  batch_output_price?: number;

  // Modalities
  input_modalities?: string[];
  output_modalities?: string[];

  // API info
  base_url?: string;
  protocols?: {
    native: string;
    compatible?: string[];
  };

  // Endpoints
  endpoints?: {
    chat_completions?: boolean;
    responses?: boolean;
    realtime?: boolean;
    assistants?: boolean;
    batch?: boolean;
    embeddings?: boolean;
    fine_tuning?: boolean;
    image_generation?: boolean;
    vision?: boolean;
    speech_generation?: boolean;
    transcription?: boolean;
  };

  // Features (7 core fields from schema)
  features?: {
    streaming?: boolean;
    function_calling?: boolean;
    structured_output?: boolean;
    json_mode?: boolean;
    distillation?: boolean;
    reasoning?: boolean;
    system_prompt?: boolean;
  };

  // Tools
  tools?: {
    web_search?: boolean;
    file_search?: boolean;
    image_generation?: boolean;
    code_interpreter?: boolean;
    computer_use?: boolean;
    mcp?: boolean;
  };

  // Flags
  is_flagship?: boolean;
  is_recommended?: boolean;
  is_new?: boolean;
  access_type?: 'closed' | 'open_weights' | 'open_source';

  // Timestamps
  created_at?: number;
  updated_at?: number;

  // Source
  source_url?: string;
  data_source?: string;
}

export interface DiscoveredModel {
  model_id: string;
  name: string;
  url: string;
}

export interface CrawlResult {
  success: boolean;
  provider: string;
  models: ModelInfo[];
  errors?: string[];
  crawled_at: string;
}

export interface ProviderConfig {
  name: string;
  slug: string;
  base_url: string;
  docs_url: string;
  pricing_url?: string;
  api_url?: string;
}

export interface CrawlOptions {
  provider: string;
  model?: string;        // Single model ID to crawl
  headless?: boolean;
  timeout?: number;
  dryRun?: boolean;
  output?: string;       // Output file path
}
