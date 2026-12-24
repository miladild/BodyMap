import re, json
rows=[l.split(' ',1) for l in open('raw/stl_names.txt').read().splitlines()]
EXC=r"colliculus|occipital lobe|arter|vein|nerve|plexus|sinus|gyr|lobule|nucleus|ventric|cerebr|cerebell|pons|medulla|thalam|hippoc|putamen|pallid|amygd|capsule|fornix|stria|insula|genicul|commissure|callosum|septum pell|lamina term|hypothal|habenula|pineal|chiasm|tuber cin|mammillary|foramen|aqueduct|canal|fossa|peduncle|midbrain|optic|caudate|claustrum|cingul|precuneus|lobe of|lung|bronch|trachea|heart|valve|atrium|aorta|vena cava|cardiac|esoph|stomach|spleen|liver|pancrea|gallbl|duoden|jejun|ileum|colon|cecum|rectum|appendix|taenia|kidney|ureter|bladder|urethra|adrenal|testis|epididym|deferent|seminal|prostate|penis|glans|hair|eyebrow|eyeball|lens|ear$|auricle|tooth|incisor|molar|canine|premolar|gingiva|tongue|labial|thyroid gland|pituitary|lymph|\bduct|tonsil|larynx|cartilage of|nasal cartilage|thymus|orbit|vitreous|retina|cornea|iris|choroid|white matter|gray|grey|spinal cord|lateral rectus|medial rectus|superior rectus|inferior rectus|oblique of eye|superior oblique$|inferior oblique$|levator palpebrae"
BONE=r"vertebra|\brib\b|rib$|sternum|manubrium|xiphoid|sacrum|coccyx|clavicle|scapula|humerus|radius|ulna$|ulna\b|trapezoid|scaphoid|lunate|triquetral|pisiform|trapezium|capitate|hamate|metacarp|phalanx|hip bone|femur|patella|tibia$|tibia\b|fibula$|fibula\b|talus|calcaneus|navicular|cuneiform|cuboid|metatars|frontal bone|occipital bone|parietal bone|temporal bone|sphenoid|ethmoid|mandible|maxilla$|maxilla\b|hyoid bone|zygomatic bone|nasal bone|lacrimal|palatine|vomer|nasal concha|costal cartilage|intervertebral disk|atlas$|axis$|sesamoid|thyroid cartilage|cricoid"
TEND=r"tendon|tract$|iliotibial|linea alba|ligament|aponeurosis|interosseous membrane|retinaculum"
out=[]
for fid,name in rows:
    n=name.lower()
    if fid=='FMA7163': c='skin'
    elif re.search(r'optic tract',n): c=None
    elif re.search(BONE,n) and not re.search(r'muscle|head of|part of|levator|abductor|adductor|flexor|extensor|opponens|inteross|lumbrical|scapulae|subscapularis', n) : c='bone'
    elif re.search(TEND,n): c='tendon'
    elif re.search(EXC,n): c=None
    else: c='muscle'
    if c: out.append((fid,name,c))
json.dump(out,open('./parts.json','w'),indent=0)
from collections import Counter
print(Counter(c for _,_,c in out))
for fid,n,c in out:
    if c=='muscle': print(n, end='; ')
