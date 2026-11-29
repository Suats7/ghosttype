import { useCallback, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import type { RawKeyEvent } from '../types.ts';

interface PendingKey {
  key: string;
  code: string;
  downMs: number;
  eventIndex: number;
}

interface UseKeystrokeCaptureOptions {
  onSubmitAttempt: (text: string, events: RawKeyEvent[]) => void | Promise<void>;
  onBlockedPaste?: () => void;
}

const IGNORED_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'Tab',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Dead',
]);

export function useKeystrokeCapture({
  onSubmitAttempt,
  onBlockedPaste,
}: UseKeystrokeCaptureOptions) {
  const [value, setValue] = useState('');
  const [capturedCount, setCapturedCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const activeKeysRef = useRef<Map<string, PendingKey>>(new Map());
  const eventsRef = useRef<RawKeyEvent[]>([]);
  const valueRef = useRef('');
  const submittingRef = useRef(false);

  const resetCapture = useCallback((reason?: string) => {
    activeKeysRef.current.clear();
    eventsRef.current = [];
    valueRef.current = '';
    setValue('');
    setCapturedCount(0);
    setNotice(reason ?? null);
  }, []);

  const flushHeldKeys = useCallback(() => {
    const now = performance.now();
    for (const pending of activeKeysRef.current.values()) {
      const target = eventsRef.current[pending.eventIndex];
      if (target && target.upMs <= target.downMs) {
        target.upMs = Math.max(target.downMs + 35, now);
      }
    }
    activeKeysRef.current.clear();
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.key.toLowerCase() === 'v') {
          e.preventDefault();
          onBlockedPaste?.();
          setNotice(
            'Yapıştırma (Ctrl+V) biyometriyi atlatacağı için engellendi — klavyeyle yazmalısın.'
          );
        }
        return;
      }

      if (e.repeat) {
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (valueRef.current.length > 0 || eventsRef.current.length > 0) {
          e.preventDefault();
          resetCapture(
            'Temiz milisaniye ölçümü için satır sıfırlandı — baştan akıcı şekilde yazabilirsin.'
          );
        }
        return;
      }

      // On Enter, flush any still-held key timestamps and let the single <form onSubmit> handle submission once
      if (e.key === 'Enter') {
        flushHeldKeys();
        return;
      }

      if (IGNORED_KEYS.has(e.key)) {
        return;
      }

      if (Array.from(e.key).length === 1) {
        const downMs = performance.now();
        const eventIndex = eventsRef.current.length;
        eventsRef.current.push({
          key: e.key,
          code: e.code || e.key,
          downMs,
          upMs: downMs,
        });
        activeKeysRef.current.set(e.code || e.key, {
          key: e.key,
          code: e.code || e.key,
          downMs,
          eventIndex,
        });
        setCapturedCount(eventIndex + 1);
        if (notice) {
          setNotice(null);
        }
      }
    },
    [flushHeldKeys, notice, onBlockedPaste, resetCapture]
  );

  const handleKeyUp = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    const id = e.code || e.key;
    const pending = activeKeysRef.current.get(id);
    if (!pending) {
      return;
    }
    const upMs = performance.now();
    const target = eventsRef.current[pending.eventIndex];
    if (target) {
      target.upMs = Math.max(target.downMs, upMs);
    }
    activeKeysRef.current.delete(id);
  }, []);

  const handleChange = useCallback((nextText: string) => {
    valueRef.current = nextText;
    setValue(nextText);

    // Support IME / mobile keyboards where keydown may deliver "Unidentified"
    const chars = Array.from(nextText);
    if (eventsRef.current.length < chars.length) {
      const now = performance.now();
      for (let i = eventsRef.current.length; i < chars.length; i++) {
        eventsRef.current.push({
          key: chars[i],
          code: `Touch${i}`,
          downMs: now,
          upMs: now,
        });
      }
      setCapturedCount(eventsRef.current.length);
    }
  }, []);

  const handlePaste = useCallback(
    (e: ClipboardEvent<HTMLInputElement>) => {
      e.preventDefault();
      onBlockedPaste?.();
      setNotice(
        'Yapıştırma engellendi! GhostType yalnızca canlı tuş basış ritmini kabul eder.'
      );
    },
    [onBlockedPaste]
  );

  const handleDrop = useCallback(
    (e: DragEvent<HTMLInputElement>) => {
      e.preventDefault();
      onBlockedPaste?.();
      setNotice('Sürükle-bırak metin girişi biyometrik güvenlik gereği kapalıdır.');
    },
    [onBlockedPaste]
  );

  const triggerSubmit = useCallback(async () => {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    try {
      flushHeldKeys();
      await onSubmitAttempt(valueRef.current, [...eventsRef.current]);
    } finally {
      submittingRef.current = false;
    }
  }, [flushHeldKeys, onSubmitAttempt]);

  return {
    value,
    capturedCount,
    notice,
    setNotice,
    resetCapture,
    triggerSubmit,
    inputProps: {
      value,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        handleChange(e.target.value),
      onKeyDown: handleKeyDown,
      onKeyUp: handleKeyUp,
      onPaste: handlePaste,
      onDrop: handleDrop,
      autoComplete: 'off' as const,
      autoCorrect: 'off' as const,
      autoCapitalize: 'none' as const,
      spellCheck: false,
    },
  };
}
