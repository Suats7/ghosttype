# GhostType

[![CI](https://github.com/Suats7/ghosttype/actions/workflows/ci.yml/badge.svg)](https://github.com/Suats7/ghosttype/actions/workflows/ci.yml)
[![Deploy Pages](https://github.com/Suats7/ghosttype/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Suats7/ghosttype/actions/workflows/deploy-pages.yml)

**GhostType**, yalnızca doğru parolayı bilmenin yetmediği; kullanıcının **tuşa basılı tutma süresi (dwell time)**, **tuşlar arası geçiş ritmi (digraph DD & flight time)** ve **rollover imzasını** milisaniye hassasiyetinde analiz ederek yetkisiz kişileri ve botları yakalayan **%100 tarayıcı-içi klavye biyometrisi laboratuvarıdır**.

Canlı Demo: **https://suats7.github.io/ghosttype/**

---

## Öne Çıkan Özellikler

- **Yüksek Hassasiyetli Tuş Dinamiği (`performance.now()`):**
  - **Dwell Time:** Her tuşa basılı kalma süresi (`upMs - downMs`).
  - **DD Interval & Flight Time:** Art arda gelen iki tuş basışı arası süre ve tuş bırakma-basma uçuşu (hızlı yazarken oluşan negatif rollover dahil).
  - **Mobil Klavye Uyumlu Mod:** Sanal klavye sıfır dwell ürettiğinde otomatik `flight-only` ağırlıklandırmasına geçer.
- **Kriptografik Zero-Plaintext Güvenliği (Web Crypto API):**
  - Özel parolalar asla düz metin tutulmaz; `crypto.subtle` ile **PBKDF2-SHA256 (120.000 iterasyon + 128-bit rastgele salt)** özeti üretilir ve sabit zamanlı (`timingSafeEqualHex`) doğrulanır.
  - Yapıştırma (`Ctrl+V`) ve sürükle-bırak girişi engellenir; `Enter` anında basılı kalan son tuş güvenli biçimde kapatılır.
- **Saldırı Simülasyon Laboratuvarı (Attack Lab):**
  - Tek tıkla 4 farklı saldırgan profilini (%100 doğru parolayla!) test etme:
    1. **Şifre Çalan Bot (Auto-Typer):** Mekanik/sabit ms aralık tespiti (`rejected-bot`).
    2. **Aceleci Saldırgan (`0.52×`):** Aşırı hızlı tempo sapması.
    3. **Temkinli Yabancı (`1.8×`):** Duraksama ve tek parmak ritmi.
    4. **Genel Hız Taklitçisi (WPM Eşit):** Aynı ortalama WPM tutturulsa bile tuş-bazlı ritim farkıyla yakalanma.
- **Canlı Biyometrik Osiloskop:** Kayıtlı `±1σ` güven bandı üzerinde son denemenin her tuş geçişindeki sapma durumu (`match` / `drift` / `anomaly`).

---

## Ekran Görüntüleri

![GhostType Koyu Laboratuvar Görünümü](./docs/screenshots/ghosttype-dark.png)
![GhostType Açık Görünüm & Kripto Röntgeni](./docs/screenshots/ghosttype-light.png)

---

## Veri Akışı ve Mimari

```mermaid
flowchart LR
    K["Klavye Olayları (keydown/keyup)"] -->|performance.now()| H["useKeystrokeCapture (Paste Korumalı)"]
    H --> E["extractRhythmSample (Dwell / DD / Flight / Rollover)"]
    E --> C{"Kayıt mı Doğrulama mı?"}
    C -->|3 Örnek Kayıt| P["buildBiometricProfile + PBKDF2-SHA256 (120k)"]
    C -->|Doğrulama| V["verifyPassphraseDigest -> detectBotBehavior -> Z-Score Mesafesi"]
    P --> LS["localStorage (Düz-Metin Yok)"]
    V --> UI["SimilarityGauge + Biyometrik Osiloskop + Log"]
```

---

## Teknoloji Yığını

- **Frontend:** React 19, TypeScript (`strict: true`), Tailwind CSS v4
- **Güvenlik & Web APIs:** Web Crypto API (`PBKDF2-SHA256`), High-Resolution Time (`performance.now()`), native `<dialog closedby="any">`, modern `color-scheme: light dark` + `light-dark()`
- **Build & Test:** Vite 8 (Rolldown native `codeSplitting`), Vitest 5 (`10`+ birim testi)

---

## Yerel Kurulum

```bash
npm install
npm test
npm run dev
```

Üretim derlemesi için:

```bash
npm run build
```

---

## Lisans

[MIT](./LICENSE)
