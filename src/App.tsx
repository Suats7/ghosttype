import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Fingerprint,
  FlaskConical,
  Gauge,
  KeyRound,
  Lock,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Zap,
} from 'lucide-react';
import type {
  AttackerPresetId,
  BiometricProfile,
  RawKeyEvent,
  RhythmSample,
  VerificationResult,
} from './types.ts';
import {
  DEFAULT_THRESHOLD,
  MAX_PHRASE_LENGTH,
  MIN_PHRASE_LENGTH,
  REQUIRED_ENROLL_SAMPLES,
  buildBiometricProfile,
  extractRhythmSample,
  validateImportedProfile,
  verifyRhythmSample,
} from './services/biometricsEngine.ts';
import {
  createPassphraseDigest,
  maskPassphrase,
  verifyPassphraseDigest,
} from './services/cryptoService.ts';
import {
  ATTACKER_META,
  PRESET_PHRASES,
  createDemoProfile,
  simulateAttackerSample,
} from './services/attackSimulator.ts';
import { useKeystrokeCapture } from './hooks/useKeystrokeCapture.ts';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { SimilarityGauge } from './components/SimilarityGauge.tsx';
import { RhythmFingerprintChart } from './components/RhythmFingerprintChart.tsx';
import { ThresholdSlider } from './components/ThresholdSlider.tsx';
import { SecurityDialog } from './components/SecurityDialog.tsx';
import { VerificationLog } from './components/VerificationLog.tsx';

const PROFILE_STORAGE_KEY = 'ghosttype_profile_v1';

function loadStoredProfile(): BiometricProfile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const valid = validateImportedProfile(parsed);
    if (!valid) {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      return null;
    }
    return valid;
  } catch {
    return null;
  }
}

const ATTACKER_ORDER: AttackerPresetId[] = [
  'bot-autotyper',
  'rushed-imposter',
  'cautious-stranger',
  'pace-mimic',
];

const ATTACKER_ICONS: Record<AttackerPresetId, typeof Bot> = {
  'bot-autotyper': Bot,
  'rushed-imposter': Zap,
  'cautious-stranger': UserCheck,
  'pace-mimic': Gauge,
};

export function App() {
  const [profile, setProfile] = useState<BiometricProfile | null>(loadStoredProfile);
  const [view, setView] = useState<'enroll' | 'lab'>(() =>
    loadStoredProfile() ? 'lab' : 'enroll'
  );
  const [dialogOpen, setDialogOpen] = useState(false);

  // Enrollment state (volatile in-memory only; custom plaintext is cleared right after hashing)
  const [phraseMode, setPhraseMode] = useState<'preset' | 'custom'>('preset');
  const [selectedPreset, setSelectedPreset] = useState<string>(PRESET_PHRASES[0]);
  const [enrollTargetPhrase, setEnrollTargetPhrase] = useState<string | null>(null);
  const [enrollSamples, setEnrollSamples] = useState<RhythmSample[]>([]);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  // Verification & Attack Lab state
  const [threshold, setThreshold] = useState<number>(DEFAULT_THRESHOLD);
  const [latestResult, setLatestResult] = useState<VerificationResult | null>(null);
  const [logs, setLogs] = useState<VerificationResult[]>([]);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [attackSeed, setAttackSeed] = useState(777);

  // Sync validated profile into localStorage
  useEffect(() => {
    try {
      if (profile) {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      } else {
        window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      }
    } catch {
      // Ignore restricted storage
    }
  }, [profile]);

  const enrollResetRef = useRef<() => void>(() => {});
  const verifyResetRef = useRef<() => void>(() => {});

  const activeEnrollLabel =
    phraseMode === 'preset' ? selectedPreset : enrollTargetPhrase;

  const enrollCapture = useKeystrokeCapture({
    onSubmitAttempt: async (text, rawEvents) => {
      setEnrollError(null);
      const cleanText = text.trim();
      const charLen = Array.from(cleanText).length;

      if (phraseMode === 'preset' && text !== selectedPreset) {
        setEnrollError(
          `Seçili cümleyi eksiksiz yazmalısın ("${selectedPreset}").`
        );
        return;
      }

      if (phraseMode === 'custom') {
        if (charLen < MIN_PHRASE_LENGTH || charLen > MAX_PHRASE_LENGTH) {
          setEnrollError(
            `Özel parola ${MIN_PHRASE_LENGTH} ile ${MAX_PHRASE_LENGTH} karakter arasında olmalıdır.`
          );
          return;
        }
        if (enrollTargetPhrase !== null && text !== enrollTargetPhrase) {
          setEnrollError('İlk örnekteki parolayla birebir aynı parolayı yazmalısın.');
          return;
        }
      }

      if (rawEvents.length < charLen) {
        setEnrollError('Yeterli tuş zamanlama olayı yakalanamadı; baştan normal hızda yaz.');
        return;
      }

      // Trim trailing/leading event count mismatch safely
      const alignedEvents = rawEvents.slice(0, Array.from(text).length);
      let sample: RhythmSample;
      try {
        sample = extractRhythmSample(alignedEvents);
      } catch (err) {
        setEnrollError(
          err instanceof Error ? err.message : 'Ritim örneği çıkarılamadı.'
        );
        return;
      }

      const nextSamples = [...enrollSamples, sample];
      if (phraseMode === 'custom' && enrollTargetPhrase === null) {
        setEnrollTargetPhrase(text);
      }

      if (nextSamples.length < REQUIRED_ENROLL_SAMPLES) {
        setEnrollSamples(nextSamples);
        enrollResetRef.current();
        return;
      }

      // Final enrollment sample reached -> hash with PBKDF2-SHA256 & wipe plaintext state
      setEnrollBusy(true);
      try {
        const finalPhrase = phraseMode === 'preset' ? selectedPreset : text;
        const digest = await createPassphraseDigest(finalPhrase, {
          isPreset: phraseMode === 'preset',
          presetLabel: phraseMode === 'preset' ? selectedPreset : undefined,
        });
        const built = buildBiometricProfile(
          nextSamples,
          digest,
          maskPassphrase(finalPhrase, phraseMode === 'preset')
        );
        setProfile(built);
        setEnrollSamples([]);
        setEnrollTargetPhrase(null);
        setLatestResult(null);
        setLogs([]);
        enrollResetRef.current();
        setView('lab');
      } catch (err) {
        setEnrollError(
          err instanceof Error ? err.message : 'Profil oluşturulamadı.'
        );
      } finally {
        setEnrollBusy(false);
      }
    },
  });
  enrollResetRef.current = enrollCapture.resetCapture;

  const handleVerifySubmit = useCallback(
    async (text: string, rawEvents: RawKeyEvent[]) => {
      if (!profile) return;
      setVerifyError(null);

      const expectedLen = profile.digest.phraseLength;
      if (Array.from(text).length === 0) {
        setVerifyError('Doğrulama için parolayı klavyeden yaz.');
        return;
      }

      setVerifyBusy(true);
      try {
        const passphraseMatched = await verifyPassphraseDigest(text, profile.digest);
        const charLen = Array.from(text).length;

        const alignedEvents: RawKeyEvent[] =
          rawEvents.length >= charLen
            ? rawEvents.slice(0, charLen)
            : Array.from(text).map((ch, idx) => ({
                key: ch,
                code: `K${idx}`,
                downMs: idx * 90,
                upMs: idx * 90 + 45,
              }));

        const sample =
          alignedEvents.length >= 2
            ? extractRhythmSample(alignedEvents)
            : {
                chars: [text],
                dwellMs: [50],
                flightMs: [],
                ddMs: [],
                totalDurationMs: 90,
                wpm: 0,
                avgDwellMs: 50,
                avgFlightMs: 0,
                rolloverCount: 0,
                captureMode: 'full' as const,
                createdAt: new Date().toISOString(),
              };

        const result = verifyRhythmSample(
          profile,
          passphraseMatched && sample.dwellMs.length === expectedLen
            ? sample
            : {
                ...sample,
                dwellMs: Array.from({ length: Math.max(1, charLen) }, (_, i) => sample.dwellMs[i] ?? 50),
              },
          {
            passphraseMatched,
            threshold,
            sourceLabel: 'Canlı Klavye Denemesi',
          }
        );

        setLatestResult(result);
        setLogs((prev) => [result, ...prev].slice(0, 10));
        verifyResetRef.current();
      } catch (err) {
        setVerifyError(
          err instanceof Error ? err.message : 'Doğrulama sırasında hata oluştu.'
        );
      } finally {
        setVerifyBusy(false);
      }
    },
    [profile, threshold]
  );

  const verifyCapture = useKeystrokeCapture({
    onSubmitAttempt: handleVerifySubmit,
  });
  verifyResetRef.current = verifyCapture.resetCapture;

  const handleLaunchDemo = async () => {
    setEnrollBusy(true);
    setEnrollError(null);
    try {
      const demo = await createDemoProfile(PRESET_PHRASES[0]);
      setProfile(demo);
      setEnrollSamples([]);
      setEnrollTargetPhrase(null);
      enrollCapture.resetCapture();
      setLatestResult(null);
      setLogs([]);
      setView('lab');
    } finally {
      setEnrollBusy(false);
    }
  };

  const handleRunAttack = (attackerId: AttackerPresetId) => {
    if (!profile) return;
    setVerifyError(null);
    const nextSeed = attackSeed + 37;
    setAttackSeed(nextSeed);
    const simulated = simulateAttackerSample(profile, attackerId, nextSeed);
    const result = verifyRhythmSample(profile, simulated.sample, {
      passphraseMatched: true,
      threshold,
      sourceLabel: simulated.label,
    });
    setLatestResult(result);
    setLogs((prev) => [result, ...prev].slice(0, 10));
  };

  const handleThresholdChange = (nextThreshold: number) => {
    setThreshold(nextThreshold);
    if (
      latestResult &&
      latestResult.passphraseMatched &&
      !latestResult.botSuspected
    ) {
      const nextVerdict =
        latestResult.similarity >= nextThreshold
          ? 'verified'
          : 'imposter-detected';
      setLatestResult((prev) =>
        prev
          ? {
              ...prev,
              threshold: nextThreshold,
              verdict: nextVerdict,
              summary:
                nextVerdict === 'verified'
                  ? `Parola ve klavye ritim parmak izi doğrulandı (%${prev.similarity} benzerlik >= %${nextThreshold} eşiği).`
                  : `Parola DOĞRU fakat yazım ritmi eşik altında (%${prev.similarity} < %${nextThreshold}).`,
            }
          : null
      );
    }
  };

  const handleEnrollFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    enrollCapture.triggerSubmit();
  };

  const handleVerifyFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    verifyCapture.triggerSubmit();
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[color-mix(in_oklab,var(--bg-surface)_90%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 text-white shadow-sm">
              <Fingerprint className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                GhostType
              </span>
              <span className="hidden text-[11px] text-[var(--text-secondary)] sm:block">
                Klavye Ritim Biyometrisi &amp; Saldırı Laboratuvarı
              </span>
            </div>
          </div>

          {/* Workflow Navigation */}
          <nav
            aria-label="Çalışma adımları"
            className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
          >
            <button
              type="button"
              onClick={() => setView('enroll')}
              aria-pressed={view === 'enroll'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                view === 'enroll'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              1. Ritim Eğit
            </button>
            <button
              type="button"
              onClick={() => profile && setView('lab')}
              disabled={!profile}
              aria-pressed={view === 'lab'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-45 cursor-pointer ${
                view === 'lab'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              2. Doğrula &amp; Saldırı Lab
            </button>
          </nav>

          {/* Status + Theme + Dialog */}
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] md:inline-flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  profile ? 'gt-live-dot bg-[var(--success)]' : 'bg-[var(--text-muted)]'
                }`}
              />
              {profile ? `Profil Aktif (${profile.digest.phraseLength} kr)` : 'Profil Yok'}
            </span>

            <ThemeToggle />

            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Settings className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Kripto &amp; Ayarlar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="lab-backdrop mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {view === 'enroll' ? (
          <div className="space-y-6">
            {/* Hero Intro + 1-Click Demo CTA */}
            <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-7">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-bold text-[var(--accent)]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    PBKDF2-SHA256 + Tuş Dinamiği Biyometrisi
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                    Şifreni Çalsalar Bile Yazım Ritmini Taklit Edemezler
                  </h1>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    Aşağıdaki cümleyi kendi hızında <strong>3 kez</strong> yaz. GhostType her
                    tuşa basılı tutma süreni (dwell), tuşlar arası uçuşunu (flight) ve
                    senkronizasyon imzanı milisaniye hassasiyetinde çıkarır; parolanı asla
                    düz metin olarak saklamaz.
                  </p>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={handleLaunchDemo}
                    disabled={enrollBusy}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-xs font-bold text-[var(--accent)] hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Örnek Profille Laboratuvarı Aç
                  </button>
                </div>
              </div>
            </section>

            {/* Enrollment Studio Card */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-7">
                {/* Phrase Mode Selector */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Adım {Math.min(enrollSamples.length + 1, REQUIRED_ENROLL_SAMPLES)} /{' '}
                    {REQUIRED_ENROLL_SAMPLES} — Ritim Kaydı
                  </h2>
                  <div className="flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setPhraseMode('preset');
                        setEnrollSamples([]);
                        setEnrollTargetPhrase(null);
                        enrollCapture.resetCapture();
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        phraseMode === 'preset'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Hazır Cümle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhraseMode('custom');
                        setEnrollSamples([]);
                        setEnrollTargetPhrase(null);
                        enrollCapture.resetCapture();
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        phraseMode === 'custom'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Özel Gizli Parola
                    </button>
                  </div>
                </div>

                {phraseMode === 'preset' ? (
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[var(--text-secondary)]">
                      Test Cümlesi Seç:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_PHRASES.map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => {
                            setSelectedPreset(phrase);
                            setEnrollSamples([]);
                            setEnrollError(null);
                            enrollCapture.resetCapture();
                          }}
                          className={`rounded-lg border px-3 py-1.5 font-mono text-xs cursor-pointer ${
                            selectedPreset === phrase
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {phrase}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-inset)] p-3 text-xs text-[var(--text-secondary)]">
                    Özel parola modunda giriş alanı maskelenir ve tamamlandığında yalnız{' '}
                    <strong>PBKDF2-SHA256</strong> özeti tutulur (8–48 karakter).
                  </p>
                )}

                {/* Typing Target Banner */}
                {activeEnrollLabel && (
                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-inset)] px-4 py-3">
                    <span className="block text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                      Aynen yazılacak hedef:
                    </span>
                    <span className="mt-0.5 block font-mono text-base font-bold text-[var(--text-primary)]">
                      {phraseMode === 'preset'
                        ? selectedPreset
                        : maskPassphrase(activeEnrollLabel, false)}
                    </span>
                  </div>
                )}

                {/* Capture Form */}
                <form onSubmit={handleEnrollFormSubmit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="enroll-keystroke-input"
                      className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]"
                    >
                      <span>Doğal hızında yazıp Enter&apos;a bas</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        Yakalanan tuş: {enrollCapture.capturedCount}
                      </span>
                    </label>
                    <input
                      id="enroll-keystroke-input"
                      type={phraseMode === 'preset' ? 'text' : 'password'}
                      placeholder={
                        phraseMode === 'preset'
                          ? selectedPreset
                          : '8–48 karakter gizli parolanı yaz...'
                      }
                      {...enrollCapture.inputProps}
                      className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  {enrollCapture.notice && (
                    <p className="rounded-lg bg-[var(--warn-soft)] px-3 py-2 text-xs text-[var(--warn)]">
                      {enrollCapture.notice}
                    </p>
                  )}

                  {enrollError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
                    >
                      {enrollError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollSamples([]);
                        setEnrollTargetPhrase(null);
                        setEnrollError(null);
                        enrollCapture.resetCapture();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Kaydı Sıfırla
                    </button>

                    <button
                      type="submit"
                      disabled={enrollBusy}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-bold text-[var(--btn-primary-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
                    >
                      {enrollBusy
                        ? 'PBKDF2 Özeti Hesaplanıyor...'
                        : `Örneği Kaydet (${enrollSamples.length + 1}/${REQUIRED_ENROLL_SAMPLES})`}
                    </button>
                  </div>
                </form>
              </div>

              {/* 3-Step Telemetry Tracker */}
              <div className="space-y-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-5">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Toplanan Ritim Örnekleri
                </h2>

                <div className="space-y-3">
                  {[0, 1, 2].map((idx) => {
                    const s = enrollSamples[idx];
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border p-3.5 ${
                          s
                            ? 'border-[var(--success)] bg-[var(--success-soft)]'
                            : 'border-[var(--border-muted)] bg-[var(--bg-inset)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[var(--text-primary)]">
                            Örnek #{idx + 1}
                          </span>
                          {s ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[var(--success)]">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Alındı
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">Bekleniyor</span>
                          )}
                        </div>
                        {s ? (
                          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
                            <span>{s.wpm} WPM</span>
                            <span>Ort. Dwell: {s.avgDwellMs}ms</span>
                            <span>Rollover: {s.rolloverCount}</span>
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                            Normal hızında tamamlayıp Enter&apos;a bas.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-inset)] p-3.5 text-xs text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">Neden 3 tekrar?</strong>{' '}
                  Her tuş çifti için ortalama (<code className="font-mono">μ</code>) ve
                  doğal sapma toleransı (<code className="font-mono">σ</code>) çıkarılır;
                  böylece kendi ufak ritim farkların kabul edilirken başkasının temposu
                  yakalanır.
                </div>
              </div>
            </section>
          </div>
        ) : (
          profile && (
            <div className="space-y-6">
              {/* Top Lab Grid: Verification Lock + Attack Simulator */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Live Biometric Verification Card */}
                <section className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-6">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Lock className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                        <h1 className="text-base font-bold text-[var(--text-primary)]">
                          Canlı Biyometrik Doğrulama
                        </h1>
                      </div>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {profile.meanWpm} WPM · {profile.meanRollover} rollover
                      </span>
                    </div>

                    <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-inset)] px-3.5 py-2.5 text-xs">
                      <span className="text-[var(--text-muted)]">Hedef Parola: </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {profile.displayMask}
                      </span>
                    </div>

                    <form onSubmit={handleVerifyFormSubmit} className="space-y-3">
                      <div>
                        <label
                          htmlFor="verify-keystroke-input"
                          className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]"
                        >
                          <span>Kendi hızında (veya taklit etmeye çalışarak) yaz</span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {verifyCapture.capturedCount} / {profile.digest.phraseLength}
                          </span>
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            id="verify-keystroke-input"
                            type={profile.digest.isPreset ? 'text' : 'password'}
                            placeholder={
                              profile.digest.isPreset
                                ? profile.displayMask
                                : 'Kayıtlı gizli parolanı yaz...'
                            }
                            {...verifyCapture.inputProps}
                            className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-2.5 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={verifyBusy}
                            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-bold text-[var(--btn-primary-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
                          >
                            {verifyBusy ? 'Kontrol...' : 'Doğrula'}
                          </button>
                        </div>
                      </div>

                      {verifyCapture.notice && (
                        <p className="rounded-lg bg-[var(--warn-soft)] px-3 py-2 text-xs text-[var(--warn)]">
                          {verifyCapture.notice}
                        </p>
                      )}

                      {verifyError && (
                        <p
                          role="alert"
                          className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
                        >
                          {verifyError}
                        </p>
                      )}
                    </form>
                  </div>

                  {/* Gauge Result */}
                  <div className="border-t border-[var(--border-muted)] pt-5">
                    <SimilarityGauge result={latestResult} threshold={threshold} />
                  </div>
                </section>

                {/* Attack Simulation Lab + Threshold Slider */}
                <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-6">
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-5 w-5 text-[var(--cyan)]" aria-hidden="true" />
                      <h2 className="text-base font-bold text-[var(--text-primary)]">
                        Saldırı Test Laboratuvarı
                      </h2>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      Bu senaryoların hepsi <strong>%100 DOĞRU parolayı</strong> biliyor
                      gibi gönderilir. Tek fark klavye basış zamanlamasıdır:
                    </p>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {ATTACKER_ORDER.map((attackerId) => {
                        const meta = ATTACKER_META[attackerId];
                        const Icon = ATTACKER_ICONS[attackerId];
                        return (
                          <button
                            key={attackerId}
                            type="button"
                            onClick={() => handleRunAttack(attackerId)}
                            className="flex flex-col items-start gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-inset)] p-3 text-left hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                                <Icon
                                  className="h-3.5 w-3.5 text-[var(--cyan)]"
                                  aria-hidden="true"
                                />
                                {meta.title.split(' (')[0]}
                              </span>
                              <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                                {meta.badge}
                              </span>
                            </div>
                            <span className="text-[11px] leading-snug text-[var(--text-secondary)]">
                              {meta.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <ThresholdSlider
                    value={threshold}
                    onChange={handleThresholdChange}
                  />
                </section>
              </div>

              {/* Biometric Oscilloscope Card */}
              <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Activity className="h-5 w-5 text-[var(--cyan)]" aria-hidden="true" />
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      Biyometrik Ritim Osiloskopu (Tuş-Arası DD &amp; Dwell)
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                    <span className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-inset)] px-2.5 py-1 text-[var(--text-secondary)]">
                      Tutarlılık: <strong className="text-[var(--text-primary)]">%{profile.consistencyScore}</strong>
                    </span>
                    <span className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-inset)] px-2.5 py-1 text-[var(--text-secondary)]">
                      Süre: <strong className="text-[var(--text-primary)]">{Math.round(profile.meanDurationMs)}ms</strong>
                    </span>
                    <span className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-inset)] px-2.5 py-1 text-[var(--text-secondary)]">
                      Özet: <strong className="text-[var(--success)]">PBKDF2 120k</strong>
                    </span>
                  </div>
                </div>

                <RhythmFingerprintChart
                  profile={profile}
                  latestResult={latestResult}
                />
              </section>

              {/* Audit Telemetry Log */}
              <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
                <h2 className="mb-3 text-base font-bold text-[var(--text-primary)]">
                  Son Doğrulama &amp; Saldırı Kayıtları
                </h2>
                <VerificationLog entries={logs} />
              </section>
            </div>
          )
        )}
      </main>

      <footer className="mt-10 border-t border-[var(--border-muted)] py-6 text-xs text-[var(--text-secondary)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <span>
            GhostType — Tüm tuş zamanlamaları ve PBKDF2-SHA256 özetleme %100
            tarayıcında işlenir; sunucuya veri gönderilmez.
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            React 19 · TypeScript · Web Crypto · Vite 8
          </span>
        </div>
      </footer>

      <SecurityDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        profile={profile}
        onImportProfile={(next) => {
          setProfile(next);
          setLatestResult(null);
          setLogs([]);
          setView('lab');
        }}
        onDeleteProfile={() => {
          setProfile(null);
          setLatestResult(null);
          setLogs([]);
          setView('enroll');
        }}
      />
    </div>
  );
}

export default App;
