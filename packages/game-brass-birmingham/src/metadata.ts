import type { GameMetadata } from '@boardgame/platform-core';

export const BRASS_BIRMINGHAM_GAME_ID = 'brass-birmingham' as const;

export const BRASS_BIRMINGHAM_METADATA: GameMetadata = {
  id: BRASS_BIRMINGHAM_GAME_ID,
  name: { ko: '브라스: 버밍엄', en: 'Brass: Birmingham' },
  subtitle: { ko: '1770–1870 웨스트미들랜즈 산업혁명', en: 'Industrial Revolution in the West Midlands, 1770–1870' },
  description: {
    ko: '운하 시대와 철도 시대에 걸쳐 산업과 네트워크를 건설하는 마틴 월리스의 경제 전략 보드게임',
    en: 'Martin Wallace economic strategy game spanning the Canal and Rail Eras of the West Midlands',
  },
  minPlayers: 2,
  maxPlayers: 4,
  estimatedMinutes: [60, 120],
  variants: [
    {
      id: 'standard',
      name: { ko: '정규 게임 (운하 + 철도 시대)', en: 'Standard Game (Canal + Rail Eras)' },
      description: { ko: '전체 2개 시대를 모두 플레이하는 공식 규칙', en: 'Full two-era official ruleset' },
    },
    {
      id: 'introductory',
      name: { ko: '첫 플레이 게임 (운하 시대 전용)', en: 'Introductory Game (Canal Era Only)' },
      description: {
        ko: '운하 시대 종료 후 자금·수입·2단계 이상 산업 추가 점수 적용',
        en: 'Single Canal Era with bonus money, income, and level 2+ industry scoring',
      },
    },
  ],
  supportsHotseat: true,
  supportsOnline: true,
  supportsSandbox: true,
  supportsSpectators: true,
};
