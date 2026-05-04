export interface FeatureOutput {
  score: number;
  raw: number;
  evidence?: string[];
}

export interface Feature {
  id: string;
  weight: number;
  extract(text: string, ctx?: FeatureContext): FeatureOutput;
}

export interface FeatureContext {
  subreddit?: string;
  kind?: 'post' | 'comment';
  baseline?: Record<string, number>;
}
