# Heykel Atölyesi

Tarayıcıda heykel yapma sitesi. Gerçek atölyedeki gibi önce tel iskelet (armatür) kurulur, sonra kil seçilip şekillendirilir. Her adım kaydedilir ve heykelin nasıl yapıldığı baştan izlenebilir. Biten heykel 3B yazıcı için STL dosyası olarak indirilir.

## Özellikler

- **Kayıt / giriş:** öğrenci-sanatçı veya öğretmen hesabı
- **İskelet ile başlama:** her heykel bir tel iskeletle başlar
  - Şablonlar: ayakta insan figürü, büst, dört ayaklı hayvan, el, soyut spiral, tek destek çubuğu
  - Tel malzemesi: demir, alüminyum, bakır, galvaniz
  - Kendi telini çizme, tel silme, iskeleti kille sarma, röntgen görünümü
- **Kil türleri:** terrakota, gri seramik çamuru, porselen, plastilin, polimer kil, epoksi macun, balmumu
- **Kil ekleme paneli:** kil topu, rulo, blok, levha, koni (modele tıklayarak yerleştirilir)
- **Aletler:** kil ekle, oy/kazı, yumuşat, bastır, şişir, X ekseninde simetri
- **Yapım aşamaları:** her adım otomatik kaydedilir, önemli anlar "aşama" olarak işaretlenebilir. "Yapımını izle" ekranında zaman çizelgesiyle baştan oynatılır.
- **Malzeme tahmini:** gerçek heykel yüksekliğine göre gereken kil (kg), tel uzunluğu, tel kalınlığı ve ağırlığı
- **3B yazıcı:** istenen yükseklikte (mm) STL dosyası indirme; isteğe bağlı kaide ve iskelet dahil
- **Sınıflar:** öğretmen sınıf oluşturur ve 6 haneli kodu paylaşır, öğrenciler kodla katılır. Öğretmen ödev verir ve kimin başladığını görür.
- **Galeri:** heykeli herkesle paylaşma, "satılık" olarak işaretleme ve fiyat yazma, başkasının heykelinin kopyasını alma

## Çalıştırma

Site sadece statik dosyalardan oluşur, kurulum gerekmez. ES modülleri kullandığı için dosyayı çift tıklayarak değil, bir web sunucusu üzerinden açmak gerekir:

```bash
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresini açın. GitHub Pages ile de yayınlanabilir.

## Önemli not: veriler nerede saklanıyor?

Şu an hesaplar, heykeller ve sınıflar **tarayıcının kendi veritabanında (IndexedDB)** saklanıyor. Bu yüzden:

- Aynı bilgisayar ve tarayıcıda her şey çalışır (birden fazla hesap ve sınıf dahil).
- Farklı cihazlardaki öğrenci ve öğretmen birbirini **göremez**.

Gerçek çok kullanıcılı kullanım için bir sunucu (ör. Firebase veya Supabase) gerekir. Tüm veri işlemleri `js/db.js` ve `js/auth.js` dosyalarında toplandığı için yalnızca bu iki dosyanın değiştirilmesi yeterlidir.

## Dosya yapısı

| Dosya | Görevi |
|---|---|
| `index.html` | Giriş noktası |
| `css/style.css` | Tüm görünüm |
| `js/app.js` | Sayfalar: giriş, panel, sınıflar, galeri |
| `js/editor.js` | Heykel atölyesi (düzenleyici) |
| `js/replay.js` | Yapım aşamalarını izleme |
| `js/sculpt.js` | Kil alanı (voxel), fırçalar, ölçüm, STL geometrisi |
| `js/armature.js` | İskelet şablonları ve tel geometrisi |
| `js/materials.js` | Kil, tel, alet ve şekil tanımları |
| `js/ops.js` | Kayıtlı adımların açıklamaları |
| `js/db.js`, `js/auth.js` | Veri saklama ve hesaplar |
| `vendor/three/` | Three.js 0.160 (MIT lisansı) |
