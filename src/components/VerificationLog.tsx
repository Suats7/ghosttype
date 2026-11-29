import { CheckCircle2, XCircle } from 'lucide-react';
import type { VerificationResult, VerificationVerdict } from '../types.ts';

interface VerificationLogProps {
  entries: VerificationResult[];
}

const BADGE_MAP: Record<VerificationVerdict, { text: string; cls: string }> = {
  verified: {
    text: 'Onaylandı',
    cls: 'bg-[var(--success-soft)] text-[var(--success)]',
  },
  'imposter-detected': {
    text: 'Yetkisiz Ritim',
    cls: 'bg-[var(--warn-soft)] text-[var(--warn)]',
  },
  'rejected-bot': {
    text: 'Bot Engellendi',
    cls: 'bg-[var(--danger-soft)] text-[var(--danger)]',
  },
  'wrong-passphrase': {
    text: 'Hatalı Parola',
    cls: 'bg-[var(--danger-soft)] text-[var(--danger)]',
  },
};

export function VerificationLog({ entries }: VerificationLogProps) {
  if (entries.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-inset)] p-4 text-xs text-[var(--text-muted)]">
        Henüz doğrulama veya saldırı simülasyonu kaydı yok. Yukarıdan bir deneme yap.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-[var(--border-muted)] text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
            <th className="py-2 pr-3 font-semibold">Kaynak</th>
            <th className="py-2 px-3 font-semibold">Parola</th>
            <th className="py-2 px-3 font-semibold">Hız / Dwell</th>
            <th className="py-2 px-3 font-semibold">Benzerlik</th>
            <th className="py-2 pl-3 font-semibold">Sonuç</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-muted)]">
          {entries.map((entry) => {
            const badge = BADGE_MAP[entry.verdict];
            return (
              <tr key={entry.id} className="hover:bg-[var(--bg-inset)]">
                <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                  {entry.sourceLabel}
                </td>
                <td className="py-2.5 px-3">
                  {entry.passphraseMatched ? (
                    <span className="inline-flex items-center gap-1 text-[var(--success)]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Doğru
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Yanlış
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--text-secondary)]">
                  {entry.sample.wpm} WPM · {entry.sample.avgDwellMs}ms
                </td>
                <td className="py-2.5 px-3 font-mono font-bold text-[var(--text-primary)]">
                  %{entry.similarity}
                </td>
                <td className="py-2.5 pl-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                    {badge.text}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
