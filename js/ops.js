// Kayıtlı adımların insan tarafından okunabilir açıklamaları
import { CLAYS, WIRES, TOOLS, SHAPES } from './materials.js';
import { PRESETS } from './armature.js';

export const CLAY_OPS = new Set(['stroke', 'shape', 'wrap']);

export function describeOp(op) {
  switch (op.type) {
    case 'armature': return `İskelet kuruldu: ${PRESETS[op.preset]?.name || op.preset}`;
    case 'wire': return `Yeni tel eklendi (${op.points.length} bükülme noktası)`;
    case 'removeWire': return 'Bir tel çıkarıldı';
    case 'wireType': return `Tel malzemesi: ${WIRES[op.wire]?.name || op.wire}`;
    case 'clayType': return `Kil seçildi: ${CLAYS[op.clay]?.name || op.clay}`;
    case 'wrap': return 'İskelet kille sarıldı';
    case 'shape': return `${SHAPES[op.shape]?.name || 'Şekil'} eklendi${op.sym ? ' (simetrik)' : ''}`;
    case 'stroke': return `${TOOLS[op.tool]?.name || op.tool} fırçası${op.sym ? ' (simetrik)' : ''}`;
    case 'clearClay': return 'Tüm kil temizlendi';
    case 'stage': return op.stageId ? `✅ Aşama tamamlandı: ${op.name}` : `📍 Ara kayıt: ${op.name}`;
    case 'moveJoint': return 'Eklem ayarlandı';
    case 'insertJoint': return 'Tele eklem noktası eklendi';
    case 'deleteJoint': return 'Eklem noktası silindi';
    case 'wireProp': return op.twisted != null ? (op.twisted ? 'Tel çift bükümlü yapıldı' : 'Tel tekli yapıldı') : 'Tel kalınlığı değiştirildi';
    case 'support': return 'Destek demiri kuruldu';
    case 'butterfly': return 'Kelebek bağlandı';
    case 'removeButterfly': return 'Kelebek çıkarıldı';
    case 'aiSkeleton': return '✨ Yapay zeka iskeleti kurdu';
    case 'blob': return '✨ Yapay zeka kil kütlelerini ekledi';
    default: return op.type;
  }
}
