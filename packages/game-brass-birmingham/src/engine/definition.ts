import type { GameDefinition } from '@boardgame/platform-core';
import { BRASS_BIRMINGHAM_METADATA } from '../metadata.js';
import { applyAction, validateAction } from './actions.js';
import { getLegalHints } from './legal.js';
import { projectState } from './redaction.js';
import { getCurrentPlayerIds } from './rules.js';
import { getResults } from './scoring.js';
import { createInitialState } from './setup.js';
import type { BrassAction, BrassLegalHints, BrassSetupConfig, BrassState, BrassView } from './types.js';

export const brassBirminghamGame = {
  metadata: BRASS_BIRMINGHAM_METADATA,
  createInitialState,
  validateAction,
  applyAction,
  getLegalHints,
  projectState,
  getCurrentPlayerIds,
  isGameOver: (state: BrassState) => state.gameOver,
  getResults,
} satisfies GameDefinition<BrassState, BrassAction, BrassSetupConfig, BrassView, BrassLegalHints>;
