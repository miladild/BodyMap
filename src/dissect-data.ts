// Dissection depth (1 = most superficial ... 4 = deepest) and body region per muscle group key.
export const DEPTH: Record<string, number> = {
  galea: 1, frontalis: 1, occipitalis: 1, temporoparietalis: 1, temporalis: 1, orbOculi: 1, orbOris: 1, zygomaticus: 1, masseter: 1, mentalis: 1, facial: 1,
  scm: 1, trapezius: 1, deltoid: 1, pecMajor: 1, lat: 1, extOblique: 1, lineaAlba: 1, inguinal: 1, teresMajor: 1, tlf: 1,
  gluteMax: 1, sartorius: 1, rectusFem: 1, vastLat: 1, vastMed: 1, gracilis: 1, adductorLongus: 1, tfl: 1, itb: 1, patellarTendon: 1,
  biceps: 1, triceps: 1, anconeus: 1, brachioradialis: 1, pronatorTeres: 1, fcr: 1, fcu: 1, palmaris: 1, wristExtensors: 1, extDigitorum: 1, flexRetinaculum: 1, thenar: 1, hypothenar: 1,
  bicepsFem: 1, semitend: 1, gastrocnemius: 1, achilles: 1, tibAnt: 1, fibularis: 1, extDigLong: 1, plantarFascia: 1,
  hyoid: 2, splenius: 2, levator: 2, pecMinor: 2, serratus: 2, subclavius: 2, rhomboids: 2, supraspinatus: 2, infraspinatus: 2, teresMinor: 2, coracobrachialis: 2, brachialis: 2,
  fds: 2, thumbExt: 2, intOblique: 2, rectusAbd: 2, pyramidalis: 2, gluteMed: 2, vastInt: 2, adductorBrevis: 2, pectineus: 2, semimem: 2,
  soleus: 2, plantaris: 2, ehl: 2, extDigBrevis: 2, shortToeFlexors: 2, abductorHallucis: 2, abductorDigMin: 2,
  pterygoids: 3, scalenes: 3, suboccipitals: 3, semispinalis: 3, erector: 3, serratusPost: 3, subscapularis: 3, fdp: 3, fpl: 3, supinator: 3, pronatorQuad: 3, handIntrinsic: 3,
  transAbd: 3, gluteMin: 3, piriformis: 3, deepRotators: 3, quadFemoris: 3, obtExt: 3, adductorMagnus: 3, sacrotuberous: 3, popliteus: 3, tibPost: 3, fdl: 3, fhl: 3, footIntrinsic: 3,
  psoas: 4, iliacus: 4, quadLumb: 4, multifidus: 4, diaphragm: 4, intercostals: 4, pelvicFloor: 4, longusColli: 4, longusCapitis: 4, interosseous: 4, interosseousArm: 4, longPlantar: 4,
};
// name-level overrides (lowercase substring of the part name)
export const DEPTH_BY_NAME: [name: string, depth: number][] = [['short head of biceps femoris', 2], ['biceps femoris (short head)', 2], ['fibularis brevis', 2], ['fibularis tertius', 2], ['extensor indicis', 3], ['extensor pollicis longus', 3], ['adductor pollicis', 3], ['opponens pollicis', 2], ['flexor pollicis brevis', 2], ['opponens digiti minimi of hand', 2]];
/** Layer a muscle belongs to, 1 to 4. */
export function depthOf(p: { n: string; k: string }) { const n = p.n.toLowerCase(); for (const [k, d] of DEPTH_BY_NAME) if (n.includes(k)) return d; return DEPTH[p.k] || 2; }
/** Name shown for a part: without its head or side in brackets, and with a misspelling of the source data corrected. */
export const rowName = (n: string) => n.replace(/\s*\(.*?\)\s*/g, '').trim().replace('intertransversariuss', 'intertransversarii');
export const REGIONS = ['Head & neck', 'Shoulder & arm', 'Forearm & hand', 'Chest & abdomen', 'Back', 'Hip & glute', 'Thigh', 'Leg & foot'];
const R = (r: string, ks: string) => ks.split(' ').forEach(k => REGION[k] = r);
export const REGION: Record<string, string> = {};
R('Head & neck', 'galea frontalis occipitalis temporoparietalis temporalis orbOculi orbOris zygomaticus masseter mentalis facial pterygoids scm hyoid longusColli longusCapitis scalenes suboccipitals splenius');
R('Shoulder & arm', 'deltoid supraspinatus infraspinatus teresMinor teresMajor subscapularis biceps brachialis coracobrachialis triceps anconeus');
R('Forearm & hand', 'brachioradialis pronatorTeres pronatorQuad fcr fcu palmaris fds fdp fpl wristExtensors extDigitorum thumbExt supinator flexRetinaculum interosseousArm thenar hypothenar handIntrinsic');
R('Chest & abdomen', 'pecMajor pecMinor serratus subclavius rectusAbd extOblique intOblique transAbd pyramidalis lineaAlba inguinal intercostals diaphragm');
R('Back', 'trapezius lat rhomboids levator serratusPost erector semispinalis multifidus quadLumb tlf');
R('Hip & glute', 'gluteMax gluteMed gluteMin piriformis deepRotators quadFemoris obtExt psoas iliacus pelvicFloor tfl sacrotuberous');
R('Thigh', 'sartorius rectusFem vastLat vastMed vastInt adductorLongus adductorBrevis adductorMagnus pectineus gracilis bicepsFem semitend semimem itb patellarTendon');
R('Leg & foot', 'gastrocnemius soleus plantaris achilles tibAnt extDigLong ehl extDigBrevis fibularis tibPost fhl fdl popliteus interosseous shortToeFlexors abductorHallucis abductorDigMin footIntrinsic longPlantar plantarFascia');
export const NOT_IN_MODEL = ['Platysma (omitted: thin sheet that would hide the neck and chest)', 'Rectus sheath / abdominal aponeurosis (only the linea alba is modelled)', 'Palmar aponeurosis', 'Auricular muscles', 'Anterior longitudinal ligament'];
