# Bullet Journal

Chrome'da çalışan kişisel defter. Bilgisayarda ve telefonda açılır, internet yokken de çalışır.

- **Günün izi:** soldaki her işin yazıldığı andan bittiği ana çizgisi, sağ sayfada aynı satırda durur
- **Zaman kaydı:** her iş için giriş, taşınma ve bitiş anı; "Geçmişi göster" ile tüm yolculuğu
- **Tekrarlayan işler:** gün, hafta veya ay aralığıyla; günü geçip yapılmayan "yapılmadı" olarak kayda geçer, taşınmaz
- **Günün 3 işi, Beklemede, Son tarih, Etiketler (#konu)**
- **Odak sayacı:** işe harcanan gerçek süre kaydedilir
- **Haftalık özet** ve kopyalanabilir rapor
- **İki defter:** Özel ve İş; kayıtlar ayrı durur, biri diğerine aktarılabilir
- **Yorumlar:** iş kapanana kadar altına tarihli yorum yazılır, iş taşınınca yorumlar da gider; yorum yerine kapatılabilir alt iş de yazılabilir
- **Yazarken anlar:** "yarın 14:00 diş hekimi" yarının etkinliği olur
- **Otomatik taşıma:** bitmeyen iş ertesi gün bugüne, bitmeyen aylık iş yeni aya geçer
- Aylık sayfa, gelecek planı, alışkanlıklar, koleksiyonlar, ay sonu değerlendirmesi, PDF, siyah kâğıt
- **Mail:** sabah özeti, etkinliklere 3, 2 ve 1 gün kala haber, saatli kayıtlar için hatırlatma, akşam uyarısı; yalnızca kendi adresine
- **Google Drive** eşitlemesi, 30 günlük yedek ve **Claude Code** bağlantısı

## Yayınlama

Settings > Pages > Source: Deploy from a branch > `main`, `/ (root)` > Save.
GitHub Free hesabında Pages yalnızca herkese açık repolarda çalışır. Repoda yalnızca kod vardır, defterin içeriği burada durmaz.

## Google Drive

Defterde Ayarlar sayfasındaki adımları izle. `drive-koprusu.gs` senin Google hesabında çalışır ve defteri Drive'daki `BulletJournal/defter.json` dosyasında tutar. Anahtar yalnızca kendi köpründe ve bağladığın cihazlarda bulunur; repoya yazma.

## Geliştirme

Derleme ve bağımlılık yok. Yerelde açmak için `python3 -m http.server`, test için `node --test test/core.test.mjs`.

| Dosya | İş |
|---|---|
| `core.js` | Kayıtlar, taşıma kuralları, birleştirme, tarih anlama |
| `store.js` | Tarayıcı kaydı ve Drive eşitlemesi |
| `app.js`, `style.css`, `index.html` | Arayüz |
| `sw.js` | Çevrimdışı çalışma |
| `drive-koprusu.gs` | Google Drive köprüsü |
| `bullet-journal-mcp.mjs` | Claude Code betiği. `core.js` veya `araclar/mcp-govde.mjs` değişince `node araclar/mcp-birlestir.mjs` ile yenilenir |

Aynı kayıt iki cihazda değiştiyse son değişiklik kalır. Yazı tipleri: Hanken Grotesk, Bricolage Grotesque, Patrick Hand ve Caveat Brush (SIL Open Font License).
