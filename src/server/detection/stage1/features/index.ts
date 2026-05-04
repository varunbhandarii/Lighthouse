import { banalPhraseDensity } from './banalPhraseDensity';
import { conclusionMarkerPresence } from './conclusionMarkerPresence';
import { emDashDensity } from './emDashDensity';
import { hedgingAdverbs } from './hedgingAdverbs';
import { lackOfPersonalMarkers } from './lackOfPersonalMarkers';
import { listFormattingRatio } from './listFormattingRatio';
import { paragraphParallelism } from './paragraphParallelism';
import { sentenceLengthVariance } from './sentenceLengthVariance';
import { smartQuoteRatio } from './smartQuoteRatio';
import { spellingErrorRate } from './spellingErrorRate';
import type { Feature } from './types';
import { vocabularyBanality } from './vocabularyBanality';

export const STAGE1_FEATURES: readonly Feature[] = Object.freeze([
  banalPhraseDensity,
  emDashDensity,
  smartQuoteRatio,
  listFormattingRatio,
  sentenceLengthVariance,
  paragraphParallelism,
  conclusionMarkerPresence,
  hedgingAdverbs,
  vocabularyBanality,
  lackOfPersonalMarkers,
  spellingErrorRate,
]);

export {
  banalPhraseDensity,
  conclusionMarkerPresence,
  emDashDensity,
  hedgingAdverbs,
  lackOfPersonalMarkers,
  listFormattingRatio,
  paragraphParallelism,
  sentenceLengthVariance,
  smartQuoteRatio,
  spellingErrorRate,
  vocabularyBanality,
};

export type { Feature, FeatureContext, FeatureOutput } from './types';
