# Bullet Journal

Windows için kişisel defter uygulaması. Tek `.exe`, kurulum yok, internet gerekmez.

- **Günlük, aylık, gelecek planı, alışkanlık, koleksiyon, dizin** sayfaları
- **Otomatik taşıma:** bitmeyen günlük iş ertesi gün bugünün sayfasına yazılır, eskisi `>` olur. Aylık işler yeni aya, gelecek planı ayı gelince aylık sayfaya geçer. Uygulama kapalıysa açılışta yapılır.
- **Hızlı ekleme:** her programda Ctrl+Alt+B ile açılan not kâğıdı; istenirse defter kapalıyken de çalışır
- **Ay sonu değerlendirmesi:** açık kalan işleri yeni aya taşı ya da bırak
- **PDF:** bir ayı yazdır ya da PDF olarak kaydet
- **Google Drive:** "Masaüstü için Google Drive" klasörü üzerinden eşitleme ve 30 günlük yedek
- **Claude Code:** `claude mcp add --scope user bulletjournal -- "C:\yol\BulletJournal.exe" mcp`

## Derleme (Go 1.24+)

```
go test ./...
go build -trimpath -ldflags "-s -w -H windowsgui" -o BulletJournal.exe .
```

Simge eklemek için (isteğe bağlı, Node gerekir):

```
cd araclar
npm install
node simge.mjs ../BulletJournal.exe ../app.ico
```

## Yapı

| Dosya | İş |
|---|---|
| `store.go` | Kayıtlar, taşıma kuralları, diske yazma |
| `sync.go` | Google Drive eşitlemesi ve yedekler |
| `mcp.go` | Claude Code araçları |
| `quick_windows.go` | Hızlı ekleme penceresi ve Windows ile başlama |
| `main.go`, `window.go` | Yerel sunucu ve pencere |
| `web/` | Defter arayüzü |

Defter `%AppData%\BulletJournal` klasöründe durur. Her bilgisayar Drive'a yalnızca kendi `cihaz-*.json` dosyasını yazar, diğerlerini okuyup kayıt kayıt birleştirir; aynı kayıt iki yerde değiştiyse son değişiklik kalır.

Yazı tipleri: Patrick Hand ve Caveat Brush (SIL Open Font License).
