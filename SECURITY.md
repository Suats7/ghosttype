# Security Policy / Güvenlik Politikası

## Desteklenen Sürüm / Supported Versions

| Branch / Sürüm | Destek Durumu |
| --- | --- |
| `main` (`v1.0.x`) | Aktif olarak destekleniyor / Actively supported |

## Güvenlik ve Gizlilik Mimarisi

- **GhostType** tamamen istemci tarafında (`100% browser-native`) çalışır; sunucu veya üçüncü taraf telemetri göndermez.
- Özel parolalar hiçbir zaman düz metin olarak saklanmaz; `crypto.subtle` üzerinden **120.000 iterasyonlu PBKDF2-SHA256 + rastgele 128-bit salt** özeti alınır ve sabit zamanlı (`timingSafeEqualHex`) karşılaştırılır.
- Dışa aktarılan/içe aktarılan JSON profilleri `validateImportedProfile` şema doğrulamasından geçirilmeden uygulanmaz.

## Güvenlik Açığı Bildirimi / Reporting a Vulnerability

Lütfen olası açıkları hassas veri paylaşmadan depo sekmesindeki **Security → Advisories → Report a vulnerability** üzerinden iletin.
