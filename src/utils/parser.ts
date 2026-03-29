// DOM parsing utilities for extracting model data

export interface ParsedSpecs {
  context_window?: number;
  max_output_tokens?: number;
  max_input_tokens?: number;
  knowledge_cutoff?: string;
}

export interface ParsedPricing {
  input_price?: number;
  output_price?: number;
  cached_input_price?: number;
}

// Parse context window from text
export function parseContextWindow(text: string): number | undefined {
  const patterns = [
    /context\s*(?:window|length)?[:\s]*(\d{1,3})[,\s]*(\d{3})/i,
    /(\d{1,3})[,\s]*(\d{3})\s*(?:token|context)/i,
    /(\d+)\s*[kK]\s*(?:context|token)/i,
    /max(?:imum)?\s*(?:context|input)[:\s]*(\d{1,3})[,\s]*(\d{3})/i,
    /(\d+)\s*tokens?\s*(?:context|window)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      if (match[2]) {
        return parseInt(match[1] + match[2]);
      }
      let val = parseInt(match[1]);
      if (val < 1000) val *= 1000;
      return val;
    }
  }
  return undefined;
}

// Parse max output tokens from text
export function parseMaxOutputTokens(text: string): number | undefined {
  const patterns = [
    /max(?:imum)?\s*output[:\s]*(\d{1,3})[,\s]*(\d{3})/i,
    /output\s*(?:tokens?|limit)[:\s]*(\d{1,3})[,\s]*(\d{3})/i,
    /(\d{1,3})[,\s]*(\d{3})\s*(?:max(?:imum)?)?\s*output/i,
    /(\d+)\s*[kK]\s*output/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      if (match[2]) {
        return parseInt(match[1] + match[2]);
      }
      let val = parseInt(match[1]);
      if (val < 1000) val *= 1000;
      return val;
    }
  }
  return undefined;
}

// Parse knowledge cutoff from text
export function parseKnowledgeCutoff(text: string): string | undefined {
  const patterns = [
    /(?:knowledge|training|data)\s*(?:cutoff|cut-off)[:\s]+([A-Za-z]+\s+\d{4})/i,
    /(?:trained|knowledge)\s*(?:up\s*to|through)[:\s]+([A-Za-z]+\s+\d{4})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[1];
    }
  }
  return undefined;
}

// Parse price from text (returns per 1M tokens)
export function parsePrice(text: string): number | undefined {
  const match = text.match(/\$([0-9]+(?:\.[0-9]+)?)/);
  if (match) {
    return parseFloat(match[1]);
  }
  return undefined;
}

// Parse all specs from page text
export function parseSpecs(text: string): ParsedSpecs {
  return {
    context_window: parseContextWindow(text),
    max_output_tokens: parseMaxOutputTokens(text),
    knowledge_cutoff: parseKnowledgeCutoff(text),
  };
}
