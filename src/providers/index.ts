import { BaseProvider } from './base.js';
import { OpenAIProvider } from './openai/index.js';

// Provider registry
const providers: Record<string, BaseProvider> = {
  openai: new OpenAIProvider(),
};

export function getProvider(name: string): BaseProvider | undefined {
  return providers[name.toLowerCase()];
}

export function listProviders(): string[] {
  return Object.keys(providers);
}

export { BaseProvider } from './base.js';
export { OpenAIProvider } from './openai/index.js';
