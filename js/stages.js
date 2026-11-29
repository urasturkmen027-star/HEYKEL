// Profesyonel heykel yapım aşamaları (figüratif kil modelleme atölye sırası)
// tab: o aşamada açılacak bölüm, tool: önerilen alet, r: önerilen fırça boyutu (yerel birim)

export const PRO_STAGES = [
  {
    id: 'hazirlik',
    name: 'Hazırlık ve ölçü',
    short: 'Hazırlık',
    tab: 'iskelet',
    desc: 'Referans görselleri topla, heykelin gerçek boyunu ve oranlarını belirle. Profesyoneller ölçüyü baş birimiyle alır: ayakta insan figürü yaklaşık 7,5 baş boyundadır.',
    checklist: [
      'Ön, yan ve arka referanslar hazır',
      'Gerçek yükseklik (cm) belirlendi',
      'Oran kılavuzu açılıp baş ölçüsü kontrol edildi',
      'Kil ve tel malzemesi seçildi',
    ],
    tips: ['Ayarlar bölümünden gerçek yüksekliği gir; malzeme tahmini buna göre hesaplanır.', 'Oran kılavuzunu açarak iskeleti ölçüye göre kur.'],
  },
  {
    id: 'destek',
    name: 'Kaide ve destek demiri',
    short: 'Destek',
    tab: 'iskelet',
    desc: 'Ağır kil, teli büker. Bu yüzden kaideye vidalı bir destek demiri (back iron) kurulur ve figür sırtından, genellikle bel hizasından bu demire bağlanır. Ayaklar yükü taşımaz.',
    checklist: [
      'Destek demiri kaideye sabitlendi',
      'Bağlantı noktası figürün ağırlık merkezinde (bel/kalça)',
      'Demir, heykelin arkasında ve görünmeyecek yerde',
    ],
    tips: ['“Destek demiri ekle” düğmesine bas, sonra iskeletin bel noktasına tıkla.', 'Büst ve baş çalışmalarında tek dikey boru yeterlidir.'],
  },
  {
    id: 'armatur',
    name: 'Armatür teli bükme',
    short: 'Armatür',
    tab: 'iskelet',
    desc: 'Alüminyum armatür teli bükülerek figürün “çöp adamı” oluşturulur: omurga, leğen, omuz hattı, kollar ve bacaklar. Hareket (duruş) bu aşamada belirlenir; sonradan değiştirmek zordur.',
    checklist: [
      'Duruş ve hareket çizgisi (ağırlık hangi bacakta?) belirlendi',
      'Eklemler oranlara göre yerleştirildi',
      'Uzun kemikler için çift bükümlü tel kullanıldı',
      'İskelet her yönden (ön, yan, üst) kontrol edildi',
    ],
    tips: ['“Eklemleri düzenle” ile mavi noktaları sürükle. Görünümü çevirerek derinlikte de ayarla.', 'Bir tele tıklayınca kalınlığını ve çift bükümü seçebilirsin.', 'Tel, kilin içinde kalmalı: uçları yüzeye çok yaklaştırma.'],
  },
  {
    id: 'kelebek',
    name: 'Kelebekler ve sargı',
    short: 'Kelebek',
    tab: 'iskelet',
    desc: 'Göğüs, kalça ve baş gibi büyük kütlelerde kilin kaymaması için tele küçük tahta çarpılar (kelebek) bağlanır. Sonra tel ince bir kil tabakasıyla sarılır ki kil iskelete tutunsun.',
    checklist: ['Büyük kütlelere kelebek bağlandı', 'İskelet ilk kil tabakasıyla sarıldı', 'Tel yüzeyde görünmüyor'],
    tips: ['“Kelebek bağla” ile tele tıkla.', 'Sarma kalınlığını küçük tut; kütleyi bir sonraki aşamada ekleyeceksin.'],
  },
  {
    id: 'kaba',
    name: 'Kaba kütle (blocking)',
    short: 'Kaba kütle',
    tab: 'sekil',
    tool: 'top',
    desc: 'Büyük kil parçalarıyla ana hacimler kurulur: göğüs kafesi, leğen, baş, uyluklar. Ayrıntı yok; sadece kütleler, yönleri ve aralarındaki ilişki.',
    checklist: ['Göğüs, leğen ve baş kütleleri yerleşti', 'Kütlelerin eğimi duruşa uyuyor', 'Her yönden silüet kontrol edildi'],
    tips: ['Büyük parça boyutu kullan, simetriyi açabilirsin.', 'Ara ara Silüet kontrolü ile biçimin okunup okunmadığına bak.'],
  },
  {
    id: 'form',
    name: 'Ana formlar ve oranlar',
    short: 'Form',
    tab: 'aletler',
    tool: 'ekle',
    r: 0.1,
    desc: 'Kaslar ve ana anatomik formlar eklenir, planlar (ön, yan, üst yüzeyler) bulunur. Oranlar sürekli kontrol edilir; büyük fırçayla çalışılır.',
    checklist: ['Ana kas grupları yerleşti', 'Planlar (yüzey değişimleri) belirgin', 'Oranlar kılavuzla tekrar kontrol edildi', 'Heykel dört yönden dengeli'],
    tips: ['Rende ile düzlemleri bul, sonra Yumuşat ile geçişleri bağla.', 'Ekle ve Oy aletlerini dönüşümlü kullan.'],
  },
  {
    id: 'detay',
    name: 'Detay',
    short: 'Detay',
    tab: 'aletler',
    tool: 'oy',
    r: 0.035,
    desc: 'Yüz hatları, el ve ayak parmakları, kumaş kıvrımları gibi ayrıntılar küçük aletlerle işlenir. Detay, form doğruysa anlam kazanır.',
    checklist: ['Yüz / baş detayları', 'El ve ayak detayları', 'Kıvrım ve geçişler'],
    tips: ['Küçük fırça boyu kullan ([ ve ] tuşları).', 'Detayı her yerde aynı yoğunlukta yapma; bakışı yönlendir.'],
  },
  {
    id: 'yuzey',
    name: 'Yüzey ve doku',
    short: 'Yüzey',
    tab: 'aletler',
    tool: 'yumusat',
    r: 0.06,
    desc: 'Yüzey son haline getirilir: pürüzsüz bölgeler yumuşatılır, gereken yerlere doku (tarak, sünger, el izi) verilir.',
    checklist: ['Yüzey pürüzsüzleştirildi', 'Doku bilinçli yerlerde kullanıldı', 'Işıkta yüzey kontrol edildi'],
    tips: ['Doku aletini düşük güçle kullan.', 'Görünümü çevirip ışığın yüzeyde nasıl kaydığına bak.'],
  },
  {
    id: 'kontrol',
    name: 'Son kontrol ve teslim',
    short: 'Teslim',
    tab: 'kayit',
    desc: 'Heykel silüet, denge ve oranlar açısından son kez kontrol edilir. Gerçek heykel için malzeme listesi çıkarılır, 3B baskı için STL alınır.',
    checklist: ['Dört yönden silüet kontrolü', 'Malzeme tahmini not edildi', 'STL / baskı dosyası alındı', 'Yapım aşamaları gözden geçirildi'],
    tips: ['“3B Yazıcı” ile STL indir.', '“Yapımını izle” ile tüm süreci baştan oynat.'],
  },
];

export const STAGE_BY_ID = Object.fromEntries(PRO_STAGES.map((s, i) => [s.id, { ...s, index: i }]));

// Tamamlanan aşama sayısı = sıradaki aşamanın indeksi
export function currentStageIndex(ops) {
  let idx = 0;
  for (const o of ops) if (o.type === 'stage' && o.stageId && STAGE_BY_ID[o.stageId]) idx = Math.max(idx, STAGE_BY_ID[o.stageId].index + 1);
  return Math.min(idx, PRO_STAGES.length);
}
