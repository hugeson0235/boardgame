import type { BaseGameSetupConfig, PlayerSeatInput } from '@boardgame/platform-core';
import type { BuildLocationId, LinkId, MerchantLocationId } from '../data/board.js';
import type { Card, MainCard, WildCard } from '../data/cards.js';
import type { Era, Industry } from '../data/i18n.js';
import type { MerchantType } from '../data/merchants.js';
import type { PlayerMat } from '../data/tiles.js';

export interface BrassSetupConfig extends BaseGameSetupConfig {
  variant: 'standard' | 'introductory';
}
export interface ScoreBreakdown {
  canalLinks: number;
  canalIndustries: number;
  railLinks: number;
  railIndustries: number;
  merchant: number;
  shortfall: number;
  introductoryCash: number;
  introductoryIncome: number;
  introductoryIndustries: number;
}
export interface BrassPlayer extends PlayerSeatInput {
  hand: Card[];
  discardPile: { card: MainCard; isFaceDown: boolean }[];
  mat: PlayerMat;
  money: number;
  spent: number;
  incomeSpace: number;
  vp: number;
  breakdown: ScoreBreakdown;
}
export interface BoardTile {
  id: string;
  locationId: BuildLocationId;
  slotIndex: number;
  ownerId: string;
  industry: Industry;
  level: number;
  flipped: boolean;
  resources: number;
}
export interface PlacedLink {
  id: LinkId;
  ownerId: string;
}
export interface MerchantSpace {
  id: string;
  locationId: MerchantLocationId;
  slotIndex: number;
  type: MerchantType;
  beer: number;
}

export interface Sale {
  tileId: string;
  merchantId: string;
  beerSources?: string[];
  gloucesterDevelopIndustry?: Industry;
}
export type PendingDecision =
  | { type: 'gloucester-develop'; playerId: string; remainingSales: Sale[] }
  | { type: 'shortfall'; playerId: string; amountOwed: number };

export interface BrassState {
  variant: BrassSetupConfig['variant'];
  seed: string;
  era: Era;
  round: number;
  players: BrassPlayer[];
  turnOrder: string[];
  currentPlayerIndex: number;
  actionsRemaining: number;
  pendingDecision: PendingDecision | null;
  gameOver: boolean;
  drawDeck: MainCard[];
  wildLocationDeck: WildCard[];
  wildIndustryDeck: WildCard[];
  boardTiles: BoardTile[];
  links: PlacedLink[];
  merchants: MerchantSpace[];
  coalMarket: number;
  ironMarket: number;
}

export type PublicPlayer = Omit<BrassPlayer, 'hand' | 'discardPile'> & {
  hand?: Card[];
  handCount: number;
  discardPile: ({ isFaceDown: true } | { isFaceDown: false; card: MainCard })[];
  discardCount: number;
};
export type PublicBrassView = Omit<BrassState, 'seed' | 'players' | 'drawDeck' | 'wildLocationDeck' | 'wildIndustryDeck'> & {
  players: PublicPlayer[];
  drawDeckCount: number;
  wildLocationCount: number;
  wildIndustryCount: number;
};
export type BrassView = PublicBrassView | BrassState;

// Source arrays follow consumption order, one entry per cube/barrel.
// Entries are board tile IDs, merchant space IDs (sell only) or 'market'.
export interface BuildAction {
  type: 'build';
  cardId: string;
  locationId: BuildLocationId;
  slotIndex: number;
  industry: Industry;
  coalSources?: string[];
  ironSources?: string[];
}
export interface NetworkAction {
  type: 'network';
  cardId: string;
  linkIds: LinkId[];
  coalSources?: string[];
  beerSources?: string[];
}
export type BrassAction =
  | BuildAction
  | NetworkAction
  | { type: 'develop'; cardId: string; industries: Industry[]; ironSources?: string[] }
  | { type: 'sell'; cardId: string; sales: Sale[] }
  | { type: 'loan'; cardId: string }
  | { type: 'pass'; cardId: string }
  | { type: 'scout'; cardIds: string[] }
  | { type: 'gloucester_develop'; industry: Industry | null }
  | { type: 'sell_shortfall_tile'; tileId: string };

export interface ResourceChoice {
  resource: 'coal' | 'iron' | 'beer';
  sources: string[];
  selected: string;
  cost: number;
}
export interface ActionPreview {
  cost: number;
  moneyDelta: number;
  vpDelta: number;
  incomeSpaceDelta: number;
  incomeLevelAfter: number;
  resourceChoices: ResourceChoice[];
}
export interface BrassLegalHints {
  actions: BrassAction['type'][];
  builds: (Pick<BuildAction, 'cardId' | 'locationId' | 'slotIndex' | 'industry'> & {
    level: number; overbuild: boolean; preview: ActionPreview;
  })[];
  networkableLinkIndices: number[];
  networks: { linkIds: LinkId[]; preview: ActionPreview }[];
  sellableTiles: { tileId: string; merchantId: string; beerToFlip: number; beerSources: string[]; preview: ActionPreview }[];
  developableIndustries: Industry[];
  developments: { industries: Industry[]; preview: ActionPreview }[];
  shortfallTileIds: string[];
  canSkipDevelop: boolean;
  loan: ActionPreview | null;
}
