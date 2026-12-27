export const PLAYER_COLORS = {
  red: '#c0392b', yellow: '#d49b24', purple: '#7b4298', white: '#dcd4c2',
};
export type PlayerColor = keyof typeof PLAYER_COLORS;

function character(id: string, color: PlayerColor, en: string, ko: string) {
  return { id, color, name: { en, ko } };
}

// Paired in the order of the setup list in section 3.6.
export const CHARACTERS = [
  character('arkwright', 'red', 'Sir Richard Arkwright', '리처드 아크라이트 경'),
  character('brunel', 'red', 'Isambard Kingdom Brunel', '이점바드 킹덤 브루넬'),
  character('tinsley', 'yellow', 'Eliza Tinsley', '엘리자 틴슬리'),
  character('stephenson', 'yellow', 'George Stephenson', '조지 스티븐슨'),
  character('watt', 'purple', 'James Watt', '제임스 와트'),
  character('bessemer', 'purple', 'Sir Henry Bessemer', '헨리 베서머 경'),
  character('owen', 'white', 'Robert Owen', '로버트 오언'),
  character('coade', 'white', 'Eleanor Coade', '엘리노어 코에이드'),
];
