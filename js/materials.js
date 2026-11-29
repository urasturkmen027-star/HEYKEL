// Kil ve iskelet (armatür) malzemeleri.
// density: g/cm³ (malzeme miktarı tahmini için)

export const CLAYS = {
  terrakota: { name: 'Terrakota kil', desc: 'Su bazlı, fırınlanabilir kırmızı kil', color: '#b4603a', roughness: 0.85, density: 1.9 },
  seramik: { name: 'Gri seramik çamuru', desc: 'Su bazlı, atölye çamuru', color: '#9b958c', roughness: 0.8, density: 1.9 },
  porselen: { name: 'Porselen çamuru', desc: 'İnce taneli beyaz kil', color: '#e9e5dc', roughness: 0.55, density: 2.0 },
  plastilin: { name: 'Plastilin', desc: 'Yağ bazlı, kurumaz, modelleme için', color: '#7d8063', roughness: 0.45, density: 1.6 },
  polimer: { name: 'Polimer kil', desc: 'Fırında sertleşen kil', color: '#d79b62', roughness: 0.5, density: 1.65 },
  epoksi: { name: 'Epoksi macun', desc: 'İki bileşenli, sertleşen macun', color: '#cdc6a8', roughness: 0.4, density: 1.7 },
  balmumu: { name: 'Balmumu', desc: 'Döküm için mum model', color: '#d4ad52', roughness: 0.3, density: 0.96 },
};

export const WIRES = {
  demir: { name: 'Demir tel', desc: 'Sağlam, büyük heykeller için', color: '#4f5156', metalness: 0.8, roughness: 0.55, density: 7.85 },
  aluminyum: { name: 'Alüminyum tel', desc: 'Hafif ve kolay bükülür', color: '#c3c8cf', metalness: 0.9, roughness: 0.35, density: 2.7 },
  bakir: { name: 'Bakır tel', desc: 'Yumuşak, ince detaylar için', color: '#b8733d', metalness: 0.9, roughness: 0.35, density: 8.96 },
  galvaniz: { name: 'Galvaniz tel', desc: 'Paslanmaz kaplamalı çelik', color: '#9aa1a8', metalness: 0.85, roughness: 0.45, density: 7.85 },
};

export const TOOLS = {
  ekle: { name: 'Kil ekle', icon: '＋', desc: 'Yüzeye kil ekler' },
  oy: { name: 'Oy / kazı', icon: '－', desc: 'Kil çıkarır (tel ucu)' },
  yumusat: { name: 'Yumuşat', icon: '～', desc: 'Pürüzleri düzeltir' },
  bastir: { name: 'Bastır', icon: '▾', desc: 'Yüzeyi içeri bastırır (başparmak)' },
  sisir: { name: 'Şişir', icon: '◉', desc: 'Bölgeyi dışarı şişirir' },
  duzle: { name: 'Rende', icon: '▱', desc: 'Düzlem bulur, formu keskinleştirir' },
  doku: { name: 'Doku', icon: '⁘', desc: 'Tarak / sünger izi bırakır' },
};

export const SHAPES = {
  top: { name: 'Kil topu', icon: '●' },
  rulo: { name: 'Kil rulosu', icon: '▬' },
  kup: { name: 'Kil bloğu', icon: '■' },
  levha: { name: 'Kil levha', icon: '▭' },
  koni: { name: 'Kil konisi', icon: '▲' },
};
