# [part, fl, fy, fz, dir, station]  fl: 0=medial(1=lateral) of part bbox along x; fy bottom->top; fz back(0)->front(1)
# {s}=chain side, {o}=opposite side
LINES = {
'SBL': dict(bil=True, pts=[
 ['{s} plantar fascia',.5,.5,.92,'d',0],['{s} plantar fascia',.5,.5,.5,'d',None],['{s} plantar fascia',.5,.5,.1,'d',None],
 ['{s} calcaneus',.5,.4,.0,'b',1],['{s} calcaneal tendon',.5,.35,.0,'b',None],['{s} calcaneal tendon',.5,.85,.0,'b',None],
 ['medial head of {s} gastrocnemius',.9,.35,.0,'b',2],['medial head of {s} gastrocnemius',.85,.85,.0,'b',None],
 ['{s} semitendinosus',.85,.2,.0,'b',None],['long head of {s} biceps femoris',.15,.5,.0,'b',3],['long head of {s} biceps femoris',.3,.88,.0,'b',None],
 ['{s} hip bone',.35,.02,.1,'db',4],['{s} sacrotuberous ligament',.5,.5,.0,'b',5],['sacrum',.62,.45,.0,'b',6],
 ['thoracolumbar fascia',.6,.45,.0,'b',None],['{s} longissimus thoracis',.5,.42,.0,'b',7],['{s} longissimus thoracis',.5,.82,.0,'b',None],
 ['{s} semispinalis capitis',.5,.55,.0,'b',None],['{s} semispinalis capitis',.5,.97,.0,'b',8],
 ['aponeurosis of epicranius',.62,.55,.08,'b',None],['aponeurosis of epicranius',.6,.97,.5,'u',9],['aponeurosis of epicranius',.6,.7,.95,'f',None],
 ['{s} frontalis',.45,.3,1.0,'f',10]]),
'SFL': dict(bil=True, pts=[
 ['{s} extensor digitorum longus',.6,.02,1.0,'u',0],['{s} extensor digitorum longus',.5,.12,.75,'f',None],
 ['{s} tibialis anterior',.5,.3,1.0,'f',1],['{s} tibialis anterior',.5,.8,1.0,'f',None],
 ['{s} patellar ligament',.5,.45,1.0,'f',2],['{s} patella',.5,.55,1.0,'f',None],
 ['{s} rectus femoris',.5,.35,1.0,'f',3],['{s} rectus femoris',.5,.9,1.0,'f',None],['{s} hip bone',.85,.72,1.0,'f',4],
 ['{s} rectus abdominis',.5,.06,1.0,'f',None],['{s} rectus abdominis',.5,.4,1.0,'f',5],['{s} rectus abdominis',.5,.88,1.0,'f',None],
 ['body of sternum',.65,.55,1.0,'f',6],['manubrium',.65,.6,1.0,'f',None],
 ['{s} sternocleidomastoid',.35,.12,1.0,'f',7],['{s} sternocleidomastoid',.6,.6,.6,'fl',None],['{s} sternocleidomastoid',.75,.95,.15,'l',None],
 ['{s} temporal bone',.92,.2,.3,'l',8]]),
'LL': dict(bil=True, pts=[
 ['{s} fibularis brevis',.9,.05,.4,'l',None],['{s} fibularis longus',.95,.35,.45,'l',0],['{s} fibularis longus',.95,.8,.4,'l',None],
 ['{s} fibula',.95,.97,.4,'l',1],['{s} iliotibial tract',.95,.12,.5,'l',None],['{s} iliotibial tract',.95,.5,.5,'l',2],['{s} iliotibial tract',.95,.85,.5,'l',None],
 ['{s} tensor fasciae latae',.95,.45,.5,'l',3],['{s} gluteus medius',.95,.75,.5,'l',None],['{s} hip bone',.98,.96,.55,'l',4],
 ['{s} external oblique',.97,.3,.45,'l',None],['{s} external oblique',.97,.6,.45,'l',5],['external intercostal muscle',.98,.72,.45,'l',None],
 ['{s} serratus anterior',.95,.85,.4,'l',None],['{s} scalenus medius',.9,.4,.3,'l',None],
 ['{s} splenius capitis',.95,.55,.3,'l',6],['{s} sternocleidomastoid',.85,.85,.3,'l',None],['{s} temporal bone',.92,.25,.3,'l',7]]),
'SPL': dict(bil=True, chain='right', pts=[
 ['{s} splenius capitis',.5,.92,.2,'b',0],['{s} splenius capitis',.25,.45,.0,'b',None],['seventh cervical vertebra',.5,.6,.0,'b',None],
 ['{o} rhomboid minor',.35,.5,.0,'b',1],['{o} rhomboid major',.6,.4,.0,'b',None],['{o} serratus anterior',.75,.55,.2,'bl',None],
 ['{o} serratus anterior',.97,.45,.5,'l',2],['{o} serratus anterior',.85,.2,.85,'fl',None],['{o} external oblique',.75,.55,.8,'fl',3],
 ['{o} external oblique',.35,.35,1.0,'f',None],['linea alba',.5,.42,1.0,'f',4],['{s} internal oblique',.35,.3,1.0,'f',None],
 ['{s} internal oblique',.8,.12,.9,'fl',5],['{s} tensor fasciae latae',.6,.6,.85,'fl',6],['{s} iliotibial tract',.85,.55,.6,'l',None],
 ['{s} iliotibial tract',.6,.08,.8,'fl',None],['{s} tibialis anterior',.5,.75,1.0,'f',7],['{s} tibialis anterior',.4,.35,1.0,'f',None],
 ['{s} tibialis anterior',.2,.05,.8,'fm',None],['{s} medial cuneiform bone',.3,.1,.5,'d',None],['{s} cuboid bone',.7,.05,.4,'d',None],
 ['{s} fibularis longus',.95,.25,.4,'l',8],['{s} fibularis longus',.95,.75,.3,'l',None],['{s} fibula',.85,.97,.15,'b',None],
 ['long head of {s} biceps femoris',.7,.15,.1,'b',9],['long head of {s} biceps femoris',.4,.55,.0,'b',None],['long head of {s} biceps femoris',.3,.9,.0,'b',None],
 ['{s} sacrotuberous ligament',.5,.5,.0,'b',10],['{s} longissimus thoracis',.5,.12,.0,'b',11],['{s} longissimus thoracis',.5,.55,.0,'b',None],
 ['{s} longissimus thoracis',.5,.92,.0,'b',None],['{s} semispinalis capitis',.5,.75,.0,'b',None]]),
'DFL': dict(bil=True, pts=[
 ['{s} flexor digitorum longus',.2,.06,.5,'m',None],['{s} tibialis posterior',.3,.2,.3,'b',0],['{s} tibialis posterior',.5,.7,.2,'b',None],
 ['{s} popliteus',.5,.5,.0,'b',1],['{s} adductor magnus',.2,.25,.3,'m',2],['{s} adductor magnus',.15,.7,.5,'m',None],
 ['{s} adductor longus',.2,.65,.85,'f',3],['{s} iliococcygeus',.5,.5,.5,'d',4],['{s} psoas major',.5,.06,.7,'f',None],
 ['{s} psoas major',.5,.45,1.0,'f',5],['{s} psoas major',.3,.85,.9,'f',None],['diaphragm',.6,.25,.35,'f',6],['diaphragm',.62,.9,.65,'u',None],
 ['vertical intermediate part of {s} longus colli',.5,.25,1.0,'f',7],['vertical intermediate part of {s} longus colli',.5,.85,1.0,'f',None],
 ['{s} scalenus anterior',.5,.6,1.0,'f',8],['{s} sternohyoid',.5,.85,1.0,'f',9],['anterior belly of {s} digastric',.5,.5,.5,'d',None],
 ['mandible',.62,.25,.92,'f',10]]),
'SFAL': dict(bil=True, pts=[
 ['sternocostal part of {s} pectoralis major',.15,.5,1.0,'f',0],['sternocostal part of {s} pectoralis major',.8,.6,1.0,'f',None],
 ['short head of {s} biceps brachii',.1,.6,.6,'m',None],['{s} humerus',.15,.4,.5,'m',1],['{s} humerus',.05,.04,.45,'m',2],
 ['humeroulnar head of {s} flexor digitorum superficialis',.4,.6,1.0,'f',3],['{s} palmaris longus',.5,.2,1.0,'f',None],
 ['flexor retinaculum of {s} wrist',.5,.5,1.0,'f',4],['set of lumbricals of {s} hand',.5,.6,1.0,'f',5],['middle phalanx of {s} middle finger',.5,.5,1.0,'f',6]]),
'DFAL': dict(bil=True, pts=[
 ['{s} pectoralis minor',.45,.45,1.0,'f',0],['{s} pectoralis minor',.85,.92,.9,'f',None],['{s} scapula',.7,.82,1.0,'f',1],
 ['short head of {s} biceps brachii',.5,.8,1.0,'f',None],['long head of {s} biceps brachii',.5,.45,1.0,'f',2],['long head of {s} biceps brachii',.5,.05,1.0,'f',3],
 ['{s} radius',.85,.6,.7,'l',4],['{s} radius',.95,.04,.6,'l',5],['{s} opponens pollicis',.6,.5,1.0,'f',6],['distal phalanx of {s} thumb',.5,.4,.6,'f',7]]),
'SBAL': dict(bil=True, pts=[
 ['descending part of {s} trapezius',.3,.7,.1,'b',0],['transverse part of {s} trapezius',.7,.5,.0,'b',None],['acromial part of {s} deltoid',.8,.75,.5,'l',1],
 ['acromial part of {s} deltoid',.85,.15,.5,'l',None],['{s} humerus',.95,.35,.5,'l',2],['{s} humerus',.97,.05,.4,'l',3],
 ['{s} extensor digitorum',.5,.6,.0,'b',4],['{s} extensor digitorum',.5,.15,.0,'b',None],['set of dorsal interossei of {s} hand',.5,.6,.0,'b',5],
 ['middle phalanx of {s} middle finger',.5,.5,.0,'b',6]]),
'DBAL': dict(bil=True, pts=[
 ['{s} rhomboid major',.3,.45,.0,'b',0],['{s} levator scapulae',.5,.55,.3,'b',1],['{s} supraspinatus',.6,.5,.4,'u',2],
 ['{s} infraspinatus muscle',.75,.6,.0,'b',None],['long head of {s} triceps brachii',.5,.6,.0,'b',3],['{s} ulna',.5,.97,.05,'b',4],
 ['{s} ulna',.3,.5,.1,'b',5],['abductor digiti minimi of {s} hand',.3,.5,.5,'m',6],['distal phalanx of {s} little finger',.3,.5,.5,'m',7]]),
'BFL': dict(bil=True, chain='left', pts=[
 ['{s} latissimus dorsi',.6,.6,.0,'b',0],['{s} latissimus dorsi',.3,.22,.0,'b',None],['thoracolumbar fascia',.68,.25,.0,'b',1],
 ['sacrum',.5,.55,.0,'b',None],['{o} gluteus maximus',.35,.55,.0,'b',2],['{o} gluteus maximus',.8,.2,.0,'b',None],
 ['{o} vastus lateralis',.95,.6,.4,'l',3],['{o} vastus lateralis',.7,.08,.85,'fl',None],['{o} patellar ligament',.5,.45,1.0,'f',4]]),
'FFL': dict(bil=True, chain='left', pts=[
 ['abdominal part of {s} pectoralis major',.6,.5,1.0,'f',0],['{s} rectus abdominis',.85,.7,1.0,'f',None],['{s} rectus abdominis',.8,.35,1.0,'f',1],
 ['{s} rectus abdominis',.4,.05,1.0,'f',None],['{s} hip bone',.04,.22,1.0,'f',2],['{o} adductor longus',.3,.85,1.0,'f',3],
 ['{o} adductor longus',.75,.2,.5,'f',None],['{o} femur',.4,.42,.0,'b',4]]),
}
EXTRA_KEYS = {  # v1 muscle keys per line, mapped to group keys present in data
}
