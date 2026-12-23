# focusTime

Pomodoro sayaçlı, Türkçe görev takip uygulaması. Görevlerini listele, birini seç, 25 dakika odaklan.

**Canlı uygulama:** https://canergunall.github.io/focusTime/

Saf HTML, CSS ve JavaScript ile yazıldı. Kurulum, derleme adımı, hesap ya da sunucu gerektirmez.

## Özellikler

- **Görevler:** öncelik, son tarih, tahmini pomodoro, arama, filtreler ve silineni geri alma
- **Sayaç:** odak, kısa mola ve uzun mola. Sayfa yenilense de kaldığı yerden devam eder
- **Takip:** biten her odak süresi seçili göreve yazılır
- **İstatistik:** son 7 günün odak dakikaları ve aralıksız gün sayısı
- **Ayarlar:** süreler, ses, tarayıcı bildirimi, açık ve koyu tema
- **Yedek:** tüm veriyi JSON olarak indirme ve geri yükleme

## Çalıştırma

Canlı linki aç ya da projeyi indirip `index.html` dosyasını tarayıcıda aç.

## Verilerin nerede?

Yalnızca kendi tarayıcında (`localStorage`). Hiçbir yere gönderilmez. Tarayıcı verilerini silersen görevlerin de silinir, bu yüzden ara sıra Ayarlar'dan yedek indir.

## Testler

Node.js 18 veya üstü gerekir:

```bash
npm test
```

## Dosyalar

| Dosya | Görevi |
| --- | --- |
| `index.html` | Sayfa yapısı |
| `style.css` | Görünüm ve temalar |
| `js/core.js` | Arayüzden bağımsız mantık |
| `js/app.js` | Arayüz, sayaç ve kayıt |
| `tests/core.test.js` | `core.js` testleri |

## Geliştirici

Caner
