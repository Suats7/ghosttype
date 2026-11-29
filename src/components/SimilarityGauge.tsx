import { Bot, Lock, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import type { VerificationResult, VerificationVerdict } from '../types.ts';

interface SimilarityGaugeProps {
  result: VerificationResult | null;
  threshold: number;
}

const VERDICT_META: Record<
  VerificationVerdict,
  {
    title: string;
    color: string;
    softBg: string;
    icon: typeof ShieldCheck;
  }
> = {
  verified: {
    title: 'ERİŞİM ONAYLANDI',
    color: 'var(--success)',
    softBg: 'var(--success-soft)',
    icon: ShieldCheck,
  },
  'imposter-detected': {
    title: 'YETKİSİZ RİTİM',
    color: 'var(--warn)',
    softBg: 'var(--warn-soft)',
    icon: ShieldAlert,
  },
  'rejected-bot': {
    title: 'BOT ENGELLENDİ',
    color: 'var(--danger)',
    softBg: 'var(--danger-soft)',
    icon: Bot,
  },
  'wrong-passphrase': {
    title: 'PAROLA HATALI',
    color: 'var(--danger)',
    softBg: 'var(--danger-soft)',
    icon: ShieldX,
  },
};

export function SimilarityGauge({ result, threshold }: SimilarityGaugeProps) {
  const size = 156;
  const stroke = 11;
  const center = size / 2;
  const radius = center - stroke;
  const circumference = 2 * Math.PI * radius;

  const similarity = result ? result.similarity : 0;
  const dashOffset = circumference - (similarity / 100) * circumference;

  // Threshold marker line angle on the ring (-90deg top start)
  const thresholdAngleRad = ((threshold / 100) * 360 - 90) * (Math.PI / 180);
  const tickInner = radius - 8;
  const tickOuter = radius + 8;
  const tx1 = center + tickInner * Math.cos(thresholdAngleRad);
  const ty1 = center + tickInner * Math.sin(thresholdAngleRad);
  const tx2 = center + tickOuter * Math.cos(thresholdAngleRad);
  const ty2 = center + tickOuter * Math.sin(thresholdAngleRad);

  const meta = result ? VERDICT_META[result.verdict] : null;
  const Icon = meta?.icon ?? Lock;
  const arcStroke = meta?.color ?? 'var(--text-muted)';

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={
          result
            ? `Ritim benzerliği yüzde ${similarity}, karar: ${meta?.title}`
            : 'Doğrulama bekleniyor'
        }
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--border-default)"
            strokeWidth={stroke}
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={arcStroke}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            className="gt-gauge-arc"
          />
          {/* Threshold cutoff notch */}
          <line
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="var(--text-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {result ? `%${similarity}` : '--'}
          </span>
          <span className="text-[11px] font-medium text-[var(--text-muted)]">
            Eşik %{threshold}
          </span>
        </div>
      </div>

      {meta && result ? (
        <div className="space-y-1.5">
          <div
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
            style={{ backgroundColor: meta.softBg, color: meta.color }}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{meta.title}</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {result.summary}
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>DENEME BEKLENİYOR</span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Parolayı yaz veya sağdaki saldırılardan birini başlat.
          </p>
        </div>
      )}
    </div>
  );
}
