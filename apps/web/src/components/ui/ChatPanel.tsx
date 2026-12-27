import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';

export function ChatPanel() {
  const t = useT();
  const online = useGameStore((s) => s.online);
  const send = useGameStore((s) => s.send);
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const messages = online?.chat ?? [];
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed) return;
    const outcome = await send('chat:message', { text: trimmed });
    if (outcome.ok) setText('');
    else useUiStore.getState().toast(outcome.error, 'error');
  }
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-panel">
      <ol ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {messages.length === 0 && <li className="text-muted">{t('chat.empty')}</li>}
        {messages.map((m) => (
          <li key={m.id}>
            <span className="font-semibold">{m.from.displayName}</span>
            {m.from.role === 'spectator' && <span className="text-muted"> ({t('chat.spectator')})</span>}
            <p className="break-words">{m.text}</p>
          </li>
        ))}
      </ol>
      <form className="flex gap-2 border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <input
          className="field"
          value={text}
          maxLength={500}
          placeholder={t('chat.placeholder')}
          aria-label={t('chat.placeholder')}
          data-testid="chat-input"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn whitespace-nowrap" disabled={!text.trim()} data-testid="chat-send">{t('chat.send')}</button>
      </form>
    </div>
  );
}
