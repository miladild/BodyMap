// What the surfaces of the model cannot tell: where a muscle starts and ends, and the few layer relations a measurement gets wrong. Textbook anatomy,
// in line with the texts of src/info; tools/verify/layers.check.mjs compares it with the bones of the model.
import type { Part } from '../types';
import TABLE from './attachments.json';

// attachments.json: muscle -> [start, end, note]. Bones as codes, "R5-12" = ribs 5 to 12
const TH = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const FINGER = ['', 'thumb', 'index finger', 'middle finger', 'ring finger', 'little finger'], TOE = ['', 'big toe', 'second toe', 'third toe', 'fourth toe', 'little toe'];
// code -> [bone n in the model, name of the group in the card, short name of one]
const SERIES: Record<string, [bone: (n: number) => string, group: string, one: (n: number) => string]> = {
  C: [(n) => n === 1 ? 'Atlas' : n === 2 ? 'Axis' : `${TH[n]} cervical vertebra`, 'Neck vertebrae', (n) => 'C' + n],
  T: [(n) => `${TH[n]} thoracic vertebra`, 'Thoracic vertebrae', (n) => 'T' + n],
  L: [(n) => `${TH[n]} lumbar vertebra`, 'Lumbar vertebrae', (n) => 'L' + n],
  R: [(n) => `${TH[n]} rib`, 'Ribs', String], K: [(n) => `${TH[n]} costal cartilage`, 'Rib cartilages', String],
  MC: [(n) => `${TH[n]} metacarpal bone`, 'Hand bones (metacarpals)', String], MT: [(n) => `${TH[n]} metatarsal bone`, 'Foot bones (metatarsals)', String],
  PF: [(n) => `Proximal phalanx of ${FINGER[n]}`, 'First finger bones', String], MF: [(n) => `Middle phalanx of ${FINGER[n]}`, 'Middle finger bones', String], DF: [(n) => `Distal phalanx of ${FINGER[n]}`, 'End finger bones', String],
  PT: [(n) => `Proximal phalanx of ${TOE[n]}`, 'First toe bones', String], IT: [(n) => `Middle phalanx of ${TOE[n]}`, 'Middle toe bones', String], DT: [(n) => `Distal phalanx of ${TOE[n]}`, 'End toe bones', String],
  cuneiform: [(n) => `${['', 'Medial', 'Intermediate', 'Lateral'][n]} cuneiform bone`, 'Cuneiform bones', String],
};
const NAMED: Record<string, string> = {
  hip: 'Hip bone', sternum: 'Body of sternum', xiphoid: 'Xiphoid process', thyroid: 'Thyroid cartilage', hyoid: 'Hyoid bone', navicular: 'Navicular bone of foot', cuboid: 'Cuboid bone', sesamoid: 'Sesamoid bone of foot',
  occipital: 'Occipital bone', temporal: 'Temporal bone', frontal: 'Frontal bone', parietal: 'Parietal bone', sphenoid: 'Sphenoid bone', zygomatic: 'Zygomatic bone', nasal: 'Nasal bone', lacrimal: 'Lacrimal bone', palatine: 'Palatine bone',
};
export interface BoneGroup { label: string; bones: { part: Part; short: string }[] } // label '' = one bone, named in full
export interface Attachments { start: BoneGroup[]; end: BoneGroup[]; note: string }

/** Bone names a code list stands for. */
export function boneNames(codes: string): { group: string; name: string; short: string }[] {
  return codes.split(' ').filter(Boolean).flatMap((code) => {
    const s = /^([A-Za-z]+?)(\d+)(?:-(\d+))?$/.exec(code), series = s && SERIES[s[1]]; if (!s || !series) return [{ group: '', name: NAMED[code] ?? code[0].toUpperCase() + code.slice(1), short: '' }];
    const from = +s[2], to = +(s[3] ?? from); return Array.from({ length: to - from + 1 }, (_, i) => ({ group: series[1], name: series[0](from + i), short: series[2](from + i) }));
  });
}
/** The bones a muscle is fixed to at either end, each with the words for it: a rib counts by itself and reads "ribs". */
export function bonesOf(row: string): [bone: string, label: string][] {
  const [start = '', end = ''] = (TABLE as unknown as Record<string, [string, string, string?]>)[row] ?? [];
  return boneNames(`${start} ${end}`).map(b => [b.name, (b.group || b.name).toLowerCase()]);
}
/** The bone codes of both ends, [start, end]. null: not in the table. */
export const attachmentCodes = (row: string): [string, string] | null => (TABLE as unknown as Record<string, [string, string]>)[row] ?? null;
/** Where a muscle starts and ends. null: not in the table. */
export function attachments(part: Part, bones: Part[]): Attachments | null {
  const row = (TABLE as unknown as Record<string, [string, string, string?]>)[part.row]; if (!row) return null;
  const side = (codes: string) => {
    const out: BoneGroup[] = [];
    for (const { group, name, short } of boneNames(codes)) {
      const p = bones.find((b) => b.n === name && (b.s === 'C' || b.s === (part.s === 'C' ? 'L' : part.s))); if (!p) continue;
      const last = out[out.length - 1]; if (group && last?.label === group) last.bones.push({ part: p, short }); else out.push({ label: group, bones: [{ part: p, short }] });
    }
    return out.map((g) => g.bones.length === 1 ? { ...g, label: '' } : g);
  };
  return { start: side(row[0]), end: side(row[1]), note: row[2] ?? '' };
}

/* ---------------- layers ---------------- */
const pairs = (text: string) => { const out = new Set<string>(); for (const line of text.trim().split('\n')) { const [a, b] = line.split('>').map((x) => x.split(',').map((y) => y.trim())); for (const x of a) for (const y of b) out.add(`${x}>${y}`); } return out; };
/** "over > under" that holds although the model shows little of it. */
export const OVER = pairs(`
Trapezius > Supraspinatus, Rhomboid minor, Semispinalis capitis
Pectoralis major, Pectoralis minor, Subscapularis > Serratus anterior
Pectoralis major, Deltoid, Biceps brachii > Coracobrachialis
Deltoid > Biceps brachii, Triceps brachii
Pectoralis major > Biceps brachii
Brachioradialis > Brachialis
Pectoralis major, Latissimus dorsi, Serratus anterior, External oblique > External intercostal, Internal intercostal
Triceps brachii > Teres major
Orbicularis oculi > Zygomaticus minor, Levator labii superioris
Pectineus > Adductor brevis
Adductor longus, Adductor brevis > Adductor magnus
Tibialis anterior, Extensor digitorum longus > Extensor hallucis longus
Flexor digitorum profundus, Flexor pollicis longus > Pronator quadratus`);
/** "over > under" that the measurement reports and that is wrong: the two lie side by side, or a bone is between them. */
export const NOT_OVER = pairs(`
Infraspinatus > Rhomboid major, Subscapularis, Serratus anterior, Serratus posterior superior, Iliocostalis thoracis
Rhomboid major > Subscapularis, Serratus anterior
Triceps brachii, Supraspinatus, Omohyoid > Serratus anterior
Adductor magnus > Quadratus femoris
Anconeus > Flexor carpi ulnaris
Pronator quadratus > Flexor digitorum profundus
Trapezius > Scalenus posterior
Flexor digitorum brevis > Abductor hallucis
Flexor digiti minimi brevis of foot > Flexor digitorum brevis
Infraspinatus > Teres minor, Teres major, Supraspinatus
Supraspinatus > Subscapularis
Biceps brachii > Subscapularis, Supraspinatus
Teres major > Teres minor, Triceps brachii, Subscapularis, Infraspinatus
Serratus anterior > Subscapularis, Coracobrachialis, Teres major
Triceps brachii > Coracobrachialis
Tensor fasciae latae > Iliacus
Pectineus > Iliacus
Piriformis > Gluteus minimus
Gluteus minimus > Piriformis
Quadratus lumborum > Longissimus thoracis, Multifidus, Lumbar rotator
Iliocostalis cervicis, Longissimus thoracis > Splenius cervicis
Scalenus medius > Longissimus capitis, Scalenus anterior
Semitendinosus, Semimembranosus, Gracilis > Biceps femoris
Biceps femoris > Semimembranosus, Popliteus
Semimembranosus > Adductor longus, Adductor brevis, Vastus medialis
Adductor brevis > Pectineus
Adductor longus > Pectineus
Pectineus > Adductor longus
Vastus medialis > Adductor minimus
Extensor hallucis longus, Extensor digitorum longus > Tibialis anterior
Tibialis anterior > Extensor digitorum longus
Extensor digitorum brevis > Extensor digitorum longus, Fibularis tertius
Dorsal interossei of foot > Extensor digitorum brevis
Fibularis longus > Adductor hallucis
Gastrocnemius > Calcaneal tendon
Calcaneal tendon > Plantaris
Flexor digitorum profundus, Pronator quadratus > Flexor pollicis longus
Anconeus, Extensor digitorum, Extensor digiti minimi > Extensor carpi ulnaris
Anconeus > Extensor digiti minimi
Extensor digitorum > Extensor carpi radialis brevis
Extensor carpi radialis brevis > Extensor digitorum
Extensor carpi ulnaris, Extensor carpi radialis longus, Extensor carpi radialis brevis > Extensor digiti minimi, Extensor digitorum
Extensor indicis > Extensor pollicis longus
Extensor pollicis longus > Extensor indicis
Mylohyoid > Digastric
Zygomaticus minor, Levator labii superioris > Orbicularis oculi
Geniohyoid, Mylohyoid > Stylohyoid
Masseter > Medial pterygoid`);
/** Muscles that lie on bone: nothing else is under them. */
export const ON_BONE = new Set(['Supraspinatus', 'Infraspinatus', 'Gluteus minimus', 'Vastus intermedius', 'Brachialis', 'Pronator quadratus', 'Iliacus', 'Popliteus']);
/** Muscles with a bone, not a muscle, between them and the skin. */
export const COVER: Record<string, string> = { Subscapularis: 'Scapula', Subclavius: 'Clavicle' };
