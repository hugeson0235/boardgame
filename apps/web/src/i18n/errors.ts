import type { Locale } from './index';

/** Korean text for engine and server error codes. English falls back to the original message. */
const KO: Record<string, string> = {
  NETWORK_ERROR: '서버에 연결할 수 없습니다',
  EMAIL_TAKEN: '이미 등록된 이메일입니다',
  USERNAME_TAKEN: '이미 사용 중인 사용자 이름입니다',
  ACCOUNT_EXISTS: '이미 사용 중인 이메일 또는 사용자 이름입니다',
  INVALID_CREDENTIALS: '이메일/사용자 이름 또는 비밀번호가 올바르지 않습니다',
  UNAUTHENTICATED: '먼저 로그인하거나 게스트로 시작하세요',
  RANKED_REQUIRES_ACCOUNT: '랭크 방에는 계정이 필요합니다',
  ROOM_NOT_FOUND: '방을 찾을 수 없습니다',
  ROOM_FULL: '방이 가득 찼습니다',
  GAME_ALREADY_STARTED: '이미 시작된 게임입니다. 관전은 가능합니다',
  COLOR_TAKEN: '다른 플레이어가 고른 색상입니다',
  CHARACTER_TAKEN: '다른 플레이어가 고른 인물입니다',
  SEAT_TAKEN: '이미 찬 자리입니다',
  NOT_ENOUGH_PLAYERS: '두 명 이상 필요합니다',
  PLAYERS_NOT_READY: '아직 준비하지 않은 플레이어가 있습니다',
  STALE_STATE: '게임이 이미 진행되었습니다. 최신 상태를 확인하세요',
  GAME_PAUSED: '게임이 일시정지되었습니다',
  UNDO_PENDING: '이미 무르기 투표가 진행 중입니다',
  NOTHING_TO_UNDO: '되돌릴 행동이 없습니다',
  REPLAY_LOCKED: '랭크 리플레이는 게임이 끝난 뒤 볼 수 있습니다',
  REPLAY_PLAYERS_ONLY: '진행 중인 게임은 참가자만 내보낼 수 있습니다',
  NOT_YOUR_TURN: '내 차례가 아닙니다',
  FUNDS: '돈이 부족합니다',
  NO_SOURCE: '필요한 자원을 가져올 곳이 없습니다',
  CHOOSE_SOURCE: '자원 공급처를 선택하세요',
  INVALID_SOURCE: '사용할 수 없는 공급처입니다',
  SANDBOX_RANGE: '허용 범위를 벗어난 값입니다',
  SANDBOX_CARD: '그 카드로 바꿀 수 없습니다',
  SLOT: '이 칸에 맞지 않는 산업입니다',
  INTERNAL_ERROR: '서버에서 문제가 발생했습니다',
};

export function errorText(locale: Locale, code: string, message: string): string {
  return locale === 'ko' ? (KO[code] ?? message) : message;
}
