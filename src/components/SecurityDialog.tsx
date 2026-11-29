import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Download,
  Laptop,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BiometricProfile, ColorSchemePreference } from '../types.ts';
import {
  applySchemeToMeta,
  getStoredSchemePreference,
  getSystemScheme,
} from '../services/themeService.ts';
import { validateImportedProfile } from '../services/biometricsEngine.ts';

declare module 'react' {
  interface DialogHTMLAttributes<T> {
    closedby?: 'any' | 'closerequest' | 'none';
  }
}

interface SecurityDialogProps {
  open: boolean;
  onClose: () => void;
  profile: BiometricProfile | null;
  onImportProfile: (next: BiometricProfile) => void;
  onDeleteProfile: () => void;
}

export function SecurityDialog({
  open,
  onClose,
  profile,
  onImportProfile,
  onDeleteProfile,
}: SecurityDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [schemePref, setSchemePref] = useState<ColorSchemePreference>(
    getStoredSchemePreference()
  );
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(getSystemScheme());
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setSystemScheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setSchemePref(getStoredSchemePreference());
      setImportError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const handleSchemeSelect = (next: ColorSchemePreference) => {
    setSchemePref(next);
    applySchemeToMeta(next);
  };

  const handleExport = () => {
    if (!profile) return;
    const json = JSON.stringify(profile, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghosttype-profile-${profile.id.slice(0, 8)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 100_000) {
      setImportError('Dosya boyutu 100 KB sınırını aşıyor.');
      return;
    }

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as unknown;
      const validated = validateImportedProfile(parsed);
      if (!validated) {
        setImportError(
          'Geçersiz GhostType profil şeması veya eksik PBKDF2 imza alanı.'
        );
        return;
      }
      setImportError(null);
      onImportProfile(validated);
      dialogRef.current?.close();
    } catch {
      setImportError('JSON dosyası okunamadı.');
    }
  };

  const systemLabel = systemScheme === 'dark' ? 'Koyu' : 'Açık';

  return (
    <dialog
      ref={dialogRef}
      id="security-dialog"
      closedby="any"
      aria-labelledby="security-dialog-title"
      onClose={handleClose}
      className="m-auto w-[min(94vw,38rem)] max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-muted)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <h1 id="security-dialog-title" className="text-base font-bold">
            Kripto Güvenliği, Tema &amp; Profil Röntgeni
          </h1>
        </div>

        <form method="dialog">
          <button
            type="submit"
            value="cancel"
            aria-label="Güvenlik ve ayarlar penceresini kapat"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>

      <div className="space-y-5 px-5 py-5">
        {/* 3-State Theme Selector */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Görünüm Modu
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'system',
                  label: 'Sistem',
                  sub: `Şu an: ${systemLabel}`,
                  icon: Laptop,
                },
                { id: 'dark', label: 'Koyu', sub: 'Siber Lab', icon: Moon },
                { id: 'light', label: 'Açık', sub: 'Klinik Lab', icon: Sun },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = schemePref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  autoFocus={opt.id === 'system'}
                  onClick={() => handleSchemeSelect(opt.id)}
                  aria-pressed={selected}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left text-xs cursor-pointer ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {opt.label}
                  </span>
                  <span className="text-[11px] opacity-80">{opt.sub}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Zero Plaintext Proof */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Tarayıcıdaki Ham Veri Röntgeni (localStorage)
            </h2>
            <span className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--success)]">
              Düz-Metin Yok · PBKDF2-SHA256 120k
            </span>
          </div>

          {profile ? (
            <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-inset)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {JSON.stringify(
                {
                  id: profile.id,
                  displayMask: profile.displayMask,
                  digest: {
                    algorithm: profile.digest.algorithm,
                    iterations: profile.digest.iterations,
                    saltHex: `${profile.digest.saltHex.slice(0, 14)}...`,
                    hashHex: `${profile.digest.hashHex.slice(0, 18)}...`,
                    phraseLength: profile.digest.phraseLength,
                  },
                  captureMode: profile.captureMode,
                  consistencyScore: profile.consistencyScore,
                  dwellMeanSample: profile.dwell.mean.slice(0, 6),
                  ddMeanSample: profile.dd.mean.slice(0, 6),
                },
                null,
                2
              )}
            </pre>
          ) : (
            <p className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-inset)] p-4 text-xs text-[var(--text-muted)]">
              Henüz kayıtlı profil yok. Kayıt oluşturulduğunda burada yalnızca salt +
              PBKDF2-SHA256 özet değeri ve milisaniye vektörleri saklanır.
            </p>
          )}
        </section>

        {importError && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]"
          >
            {importError}
          </p>
        )}

        {/* Export / Import / Delete */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={!profile}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              JSON İndir
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              JSON Yükle
            </button>
          </div>

          <div className="flex items-center gap-2">
            {profile && (
              <button
                type="button"
                onClick={() => {
                  onDeleteProfile();
                  dialogRef.current?.close();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--danger)] px-3 py-2 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Profili Sil
              </button>
            )}
            <form method="dialog">
              <button
                type="submit"
                value="close"
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                Tamam
              </button>
            </form>
          </div>
        </div>
      </div>
    </dialog>
  );
}
