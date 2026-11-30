// Yapay zeka ile heykel taslağı (Claude'daki sitede, ziyaretçinin kendi Claude hesabıyla)
import { CLAYS } from './materials.js';

// Claude sayfasında window.claude, sayfa kodundan önce hazır olur.
export const aiAvailable = () => !!window.claude?.use;

const PROMPT = (wish) => `Sen bir heykeltıraşsın. Kullanıcının istediği heykelin kil taslağını, basit geometrik parçalarla tarif edeceksin.

İstek: "${wish.slice(0, 300)}"

Koordinat sistemi: x sağa, y yukarı, z izleyiciye doğru (heykelin önü +z). Tüm koordinatlar -0.9 ile 0.9 arasında.
Heykel yuvarlak bir kaidenin üzerinde durur; kaidenin üst yüzeyi y = -1. Heykelin en alt noktası (ayaklar, gövde altı) y = -0.92 civarında olmalı ki kaideye otursun. Heykel mümkün olduğunca bu alanı doldursun (yüksekliği yaklaşık 1.6 birim).

Parçalar:
- "kemikler": tel iskeletin her parçası; a'dan b'ye bir çizgi ve etrafındaki kilin yarıçapı r. Bacaklar, kollar, omurga, boyun, kuyruk, kulak gibi uzun parçalar. Kemikler birbirine bağlı tek parça bir iskelet oluşturmalı (uçlar birleşsin). 8 ile 40 arası.
- "toplar": yuvarlak kütleler; merkez c ve yarıçap r. Baş, göğüs, karın, kalça, yanak gibi. 0 ile 20 arası.
- r değerleri 0.02 ile 0.3 arasında. İnce parçalar (parmak, kulak) küçük, gövde büyük.
Oranlar doğru, duruş anlaşılır, doğal olan yerlerde sağ-sol simetrik olsun. Heykel kendi ağırlığını taşıyabilecek gibi dursun.

"kil" şunlardan biri: ${Object.keys(CLAYS).join(', ')} (heykele uygun rengi seç).

Sadece şu biçimde JSON döndür, başka hiçbir şey yazma:
{"ad":"kısa Türkçe ad","kil":"terrakota","kemikler":[{"a":[0,-0.92,0],"b":[0,-0.3,0],"r":0.06}],"toplar":[{"c":[0,0.6,0],"r":0.15}]}`;

const num = (v, lo, hi, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 1000) / 1000 : d;
};
const vec = (v) => (Array.isArray(v) && v.length >= 3 ? [num(v[0], -0.92, 0.92), num(v[1], -0.95, 0.92), num(v[2], -0.92, 0.92)] : null);

// Yapay zekanın cevabını güvenli, sınırları içinde bir plana çevirir
function toPlan(data) {
  const bones = (Array.isArray(data?.kemikler) ? data.kemikler : []).slice(0, 40)
    .map((k) => ({ a: vec(k?.a), b: vec(k?.b), r: num(k?.r, 0.02, 0.3, 0.05) }))
    .filter((k) => k.a && k.b);
  const balls = (Array.isArray(data?.toplar) ? data.toplar : []).slice(0, 20)
    .map((t) => ({ c: vec(t?.c), r: num(t?.r, 0.02, 0.3, 0.1) }))
    .filter((t) => t.c);
  if (bones.length < 2) throw { code: 'bad_shape' };
  return {
    name: String(data?.ad || '').slice(0, 40),
    clay: CLAYS[data?.kil] ? data.kil : null,
    wires: bones.map((k) => [k.a, k.b]),
    parts: [...bones.map((k) => ({ a: k.a, b: k.b, r: k.r })), ...balls.map((t) => ({ a: t.c, r: t.r }))],
  };
}

export async function generate(wish, { signal, onStart } = {}) {
  const sample = await window.claude.use('sample');
  if (!sample) throw { code: 'not_granted' };
  const data = await sample.json(PROMPT(wish), { signal, onText: () => onStart?.(), cache: false });
  return toPlan(data);
}

export function errorText(e) {
  switch (e?.code) {
    case 'cancelled': return '';
    case 'not_granted': return 'Yapay zekaya izin verilmedi. Claude’un sorduğu izni onaylarsan kullanabilirsin.';
    case 'sampling_disabled': return 'Bu hesapta yapay zeka kullanılamıyor.';
    case 'rate_limited': return 'Çok sık istendi ya da Claude kullanım sınırına ulaşıldı. Biraz sonra tekrar dene.';
    case 'session_expired': return 'Claude oturumun kapanmış. Tekrar giriş yapıp dene.';
    case 'refused': return 'Yapay zeka bu isteği yapmadı. Başka bir şey dene.';
    case 'invalid_json': case 'bad_shape': case 'empty_completion': return 'Yapay zeka anlaşılır bir şekil veremedi. Tekrar dene ya da isteği basitleştir.';
    default: return 'Bir sorun oldu. Biraz sonra tekrar dene.';
  }
}
