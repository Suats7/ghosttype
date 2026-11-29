import type { BiometricProfile, VerificationResult } from '../types.ts';

interface RhythmFingerprintChartProps {
  profile: BiometricProfile;
  latestResult: VerificationResult | null;
}

export function RhythmFingerprintChart({
  profile,
  latestResult,
}: RhythmFingerprintChartProps) {
  const refDd = profile.dd.mean;
  const refDdStd = profile.dd.stdDev;
  const refDwell = profile.dwell.mean;

  const attemptDd =
    latestResult &&
    latestResult.passphraseMatched &&
    latestResult.sample.ddMs.length === refDd.length
      ? latestResult.sample.ddMs
      : null;

  const width = 760;
  const height = 250;
  const padL = 48;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allValues = [
    ...refDd.map((v, i) => v + Math.max(25, refDdStd[i] ?? 25)),
    ...(attemptDd ?? []),
    ...refDwell,
    240,
  ];
  const yMax = Math.min(900, Math.max(260, Math.ceil(Math.max(...allValues) / 50) * 50));

  const n = Math.max(2, refDd.length);
  const xFor = (idx: number) =>
    n === 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
  const yFor = (ms: number) =>
    padT + plotH - (Math.min(yMax, Math.max(0, ms)) / yMax) * plotH;

  const upperBand = refDd.map((v, i) => {
    const band = Math.max(25, refDdStd[i] * 1.15);
    return `${xFor(i).toFixed(1)},${yFor(v + band).toFixed(1)}`;
  });
  const lowerBand = [...refDd]
    .map((v, i) => {
      const band = Math.max(25, refDdStd[i] * 1.15);
      return `${xFor(i).toFixed(1)},${yFor(Math.max(0, v - band)).toFixed(1)}`;
    })
    .reverse();

  const refPath = refDd
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`)
    .join(' ');

  const attemptPath = attemptDd
    ? attemptDd
        .map((v, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`)
        .join(' ')
    : null;

  const yTicks = [0, Math.round(yMax / 2), yMax];
  const stepLabel = refDd.length > 22 ? 3 : refDd.length > 14 ? 2 : 1;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm bg-[color-mix(in_oklab,var(--cyan)_35%,transparent)] border border-[var(--cyan)]" />
            Kayıtlı Ritim ±1σ Bandı (DD ms)
          </span>
          {attemptDd && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-[var(--accent)]" />
              Son Deneme Eğrisi
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          Geçiş Sayısı: {refDd.length} · Mod:{' '}
          {profile.captureMode === 'full' ? 'Dwell + DD + Flight' : 'Mobil Flight-Only'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Kayıtlı klavye ritim bandı ve son deneme karşılaştırma osiloskop grafiği"
      >
        {/* Horizontal Grid Lines */}
        {yTicks.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--border-muted)"
                strokeWidth="1"
                strokeDasharray={tick === 0 ? undefined : '4 4'}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="10"
                fontFamily="ui-monospace, monospace"
              >
                {tick}ms
              </text>
            </g>
          );
        })}

        {/* Reference Dwell Bars near baseline */}
        {refDwell.map((d, i) => {
          if (i >= refDd.length) return null;
          const x = xFor(i);
          const barH = Math.min(plotH, (d / yMax) * plotH);
          return (
            <rect
              key={`dwell-${i}`}
              x={x - 3}
              y={padT + plotH - barH}
              width="6"
              height={barH}
              rx="2"
              fill="color-mix(in oklab, var(--text-muted) 22%, transparent)"
            />
          );
        })}

        {/* +/- 1 Sigma Confidence Band */}
        <polygon
          points={[...upperBand, ...lowerBand].join(' ')}
          fill="color-mix(in oklab, var(--cyan) 16%, transparent)"
        />

        {/* Reference DD Mean Polyline */}
        <path
          d={refPath}
          fill="none"
          stroke="var(--cyan)"
          strokeWidth="2.2"
          strokeDasharray="5 3"
          strokeLinejoin="round"
        />

        {/* Latest Attempt Curve + Per-Key Deviation Dots */}
        {attemptPath && attemptDd && (
          <>
            <path
              d={attemptPath}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {attemptDd.map((val, i) => {
              const charStatus = latestResult?.perChar[i]?.status ?? 'match';
              const dotColor =
                charStatus === 'match'
                  ? 'var(--success)'
                  : charStatus === 'drift'
                    ? 'var(--warn)'
                    : 'var(--danger)';
              return (
                <circle
                  key={`pt-${i}`}
                  cx={xFor(i)}
                  cy={yFor(val)}
                  r={charStatus === 'anomaly' ? 5 : 3.8}
                  fill={dotColor}
                  stroke="var(--bg-surface)"
                  strokeWidth="1.5"
                >
                  <title>
                    {`Geçiş #${i + 1}: Ref ${Math.round(refDd[i])}ms · Deneme ${Math.round(val)}ms`}
                  </title>
                </circle>
              );
            })}
          </>
        )}

        {/* X Axis Key Index Labels (Never reveals hidden custom characters) */}
        {refDd.map((_, i) => {
          if (i % stepLabel !== 0 && i !== refDd.length - 1) return null;
          return (
            <text
              key={`x-${i}`}
              x={xFor(i)}
              y={height - 10}
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {i + 1}→{i + 2}
            </text>
          );
        })}
      </svg>

      {attemptDd && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--success)]" />
            Uyumlu Tuş
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--warn)]" />
            Hafif Sapma
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--danger)]" />
            Anomali / Taklit İzi
          </span>
        </div>
      )}
    </div>
  );
}
