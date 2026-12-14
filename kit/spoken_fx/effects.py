# The 21 spoken effects (kit/spoken-fx.json) drawn on a 1080x1920 video at the times in a plan (jobs/<job>/spoken-fx.json).
# Loaded by run.py with SPOKEN_FX_WORK (masks.npy, faces.npy, plate.png from prep.py), SPOKEN_FX_SRC (the video) and SPOKEN_FX_PLAN.
import os, sys, json, math, random, numpy as np, cv2; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import keep_ink as INK  # titles stay over a flicker (keep_ink.py)
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
WORK=os.environ['SPOKEN_FX_WORK']; SRC=os.environ['SPOKEN_FX_SRC']; PLAN=json.load(open(os.environ['SPOKEN_FX_PLAN'],encoding='utf-8'))
_c=cv2.VideoCapture(SRC); FPS=_c.get(cv2.CAP_PROP_FPS) or 25; NFR=int(_c.get(cv2.CAP_PROP_FRAME_COUNT)); _c.release()
W,H=1080,1920; DUR=NFR/FPS
FV=os.path.join(ROOT,'effects','vendor','claude-video-effects','fonts')+'/'
KF=os.path.join(ROOT,'kit','fonts')+'/'
_fc={}
def F(n,s,bold=False):
    k=(n,s,bold)
    if k not in _fc:
        f=ImageFont.truetype(n,s)
        if bold:
            try: f.set_variation_by_name('Bold')
            except Exception:
                try: f.set_variation_by_axes([24,700])
                except Exception: pass
        _fc[k]=f
    return _fc[k]
INTER=FV+'Inter.ttf'; MONO=FV+'SpaceMono-Bold.ttf'; PLAY=FV+'PlayfairDisplay.ttf'; PLAYI=FV+'PlayfairDisplay-Italic.ttf'
DMS=KF+'DMSerifDisplay-Regular.ttf'; ANTON=FV+'Anton-Regular.ttf'; ARCH=FV+'ArchivoBlack-Regular.ttf'; INSTI=FV+'InstrumentSerif-Italic.ttf'
MASKS=np.load(os.path.join(WORK,'masks.npy'),mmap_mode='r'); FACES=np.load(os.path.join(WORK,'faces.npy')); PLATE=cv2.cvtColor(cv2.imread(os.path.join(WORK,'plate.png')),cv2.COLOR_BGR2RGB)
CAT=json.load(open(os.path.join(ROOT,'kit','spoken-fx.json'),encoding='utf-8'))['effects']
NUM={e['id']:n+1 for n,e in enumerate(CAT)}; NAME={n+1:e['name'] for n,e in enumerate(CAT)}
PLACED=sorted([x for x in PLAN.get('effects') or [] if x.get('id') in NUM],key=lambda x:x['start'])
S={NUM[x['id']]:float(x['start']) for x in PLACED}; E={NUM[x['id']]:float(x['end']) for x in PLACED}
if 20 in E and max(E.values())==E[20] and 0<DUR-E[20]<0.8: E[20]=DUR   # dust holds the empty chair to the last frame when it is the last effect (no snap back on a short tail)
# panel rows: the effects whose names are said, once each, in the order they play (the presenter flicker is placed, never said)
ORDER=[k for k in dict.fromkeys(NUM[x['id']] for x in PLACED) if CAT[k-1].get('said') is not False]
# an effect placed more than once (the presenter flicker, Pheme 12-11: take 1 has three) plays at each placement: frame() points S and E
# at the placement a frame is in. Effects placed once keep S and E as set here, with the holds below
MANY={}
for x in PLACED: MANY.setdefault(NUM[x['id']],[]).append((float(x['start']),float(x['end'])))
MANY={k:w for k,w in MANY.items() if len(w)>1}
LABEL={k:NAME[k] for k in ORDER}
PANEL=PLAN.get('panel'); INTRO=PLAN.get('intro'); CTAP=PLAN.get('cta')
CTA=(float(CTAP['start']),float(CTAP['end'])) if CTAP else (1e9,1e9)
if 10 in E:   # Layer split holds about 1.15 s like v3 (its box needs the time), but never runs into the next effect
    nxt=min([S[k] for k in S if S[k]>S[10]]+[CTA[0]-0.05,1e9]); E[10]=max(E[10],min(S[10]+1.15,nxt-0.03))
CTAW=[(float(t),str(w)) for t,w in (CTAP.get('words') or [])] if CTAP else []
CTAKEY=(CTAP or {}).get('keyword') or ''
P0=float(PANEL.get('start',max(0.0,(min(S.values()) if S else 1.0)-3.35))) if PANEL else 0.0
FULLSCREEN={7,10,14,16,18}
ease=lambda x: 0.5-0.5*math.cos(math.pi*min(1,max(0,x)))
eo=lambda x: 1-(1-min(1,max(0,x)))**3
cl=lambda x,a=0,b=1: min(b,max(a,x))

def mask(i): return cv2.resize(MASKS[i].astype(np.float32)/255,(W,H))
def face(i): return FACES[i]
def over(base,layer):   # base uint8 RGB array, layer PIL RGBA
    a=np.asarray(layer,np.float32); al=a[...,3:4]/255
    return (base*(1-al)+a[...,:3]*al).astype(np.uint8)
def keep_person(new,orig,m): m=m[...,None]; return (new*(1-m)+orig*m).astype(np.uint8)
def rr(d,box,r,fill=None,outline=None,width=1): d.rounded_rectangle(box,r,fill=fill,outline=outline,width=width)
def L(): return Image.new('RGBA',(W,H),(0,0,0,0))
def bbox(m):
    ys,xs=np.where(m>0.5)
    return (int(xs.min()),int(ys.min()),int(xs.max()),H) if len(xs) else (300,900,800,H)

# ---------- IN THIS VIDEO panel ----------
_pc={}
def panel(t):
    if not PANEL or not ORDER: return None
    n=len(ORDER); p0=float(PANEL.get('start',0.0)); full=max(p0+1.0,min(p0+3.8,min(S[k] for k in ORDER)-0.4))   # on from frame 0, rows fill in before the first effect
    shown=n if t>full else int(cl((t-p0-0.6)/(full-p0-0.8))*n)
    cur=0
    for j,k in enumerate(ORDER):
        if t>=S[k]: cur=j+1
    cta=t>=CTA[0]
    key=(shown,cur,cta,t<p0)
    if key in _pc: return _pc[key]
    im=L()
    if t>=p0:
        d=ImageDraw.Draw(im); gap=min(38.0,760.0/max(n,1)); x0,y0,x1=20,518,340; y1=600+(n-1)*gap+120
        rr(d,(x0,y0,x1,y1),26,fill=(38,52,51,226),outline=(70,86,82,255),width=2)
        d.text((40,545),str(PANEL.get('title') or 'IN THIS VIDEO'),font=F(MONO,19),fill=(232,160,48),spacing=0)
        d.text((318,545),f'{cur:02d} / {n}',font=F(MONO,19),fill=(240,236,226),anchor='ra')
        for j,k in enumerate(ORDER):
            y=600+j*gap; r=j+1
            if r>shown and not t>full: continue
            if r==cur:
                rr(d,(28,y-18,334,y+19),12,fill=(250,250,248))
                d.text((40,y),f'{r:02d}',font=F(MONO,16),fill=(140,140,140),anchor='lm')
                d.text((68,y),LABEL[k],font=F(INTER,25,True),fill=(20,24,24),anchor='lm')
            else:
                past=r<cur
                d.text((40,y),f'{r:02d}',font=F(MONO,16),fill=(232,160,48) if past or cur==0 else (150,120,70),anchor='lm')
                d.text((68,y),LABEL[k],font=F(INTER,25,True),fill=(245,245,240) if past or cur==0 else (175,182,178),anchor='lm')
        btn=PANEL.get('cta') or (f'Comment {CTAKEY}' if CTAKEY else None)
        if btn:
            yb=y1-80; d.line((40,yb,320,yb),fill=(90,100,96),width=1)
            if cta: rr(d,(34,yb+22,232,yb+62),12,fill=(240,166,40)); d.text((133,yb+42),btn,font=F(INTER,24,True),fill=(25,20,10),anchor='mm')
            else: d.text((40,yb+42),btn,font=F(INTER,24,True),fill=(240,240,235),anchor='lm')
    _pc[key]=im; return im

def intro(t):
    if not INTRO: return None
    t0,t1=float(INTRO['start']),float(INTRO['end']); tm=float(INTRO['line2At']) if INTRO.get('line2At') is not None else t0+(t1-t0)*0.7   # line 2 lands about 3/4 of the way in, when the take says it (v3: 2.9 s of a 4.1 s intro)
    if not (t0<=t<t1): return None
    im=L(); d=ImageDraw.Draw(im)
    a=int(255*cl((t-t0)/0.2)*cl((t1-t)/0.3))
    f=F(INTER,48,True); s=str(INTRO.get('text') or ''); w=d.textlength(s,font=f)
    if s: rr(d,(540-w/2-28,164,540+w/2+28,238),20,fill=(250,250,248,a)); d.text((540,201),s,font=f,fill=(20,22,22,a),anchor='mm')
    l2=str(INTRO.get('line2') or ''); acc=str(INTRO.get('accent') or '')
    if l2 and t>=tm:
        b=int(a*cl((t-tm)/0.2))
        s1,s2=(l2[:l2.rfind(acc)],acc) if acc and acc in l2 else (l2,'')
        w1=d.textlength(s1,font=f); w2=d.textlength(s2,font=f) if s2 else 0; x=540-(w1+w2)/2
        rr(d,(x-28,246,x+w1+w2+28,320),20,fill=(250,250,248,b)); d.text((x,283),s1,font=f,fill=(20,22,22,b),anchor='lm')
        if s2: d.text((x+w1,283),s2,font=f,fill=(30,140,90,b),anchor='lm')
    return im

# ---------- effects ----------
def fx1(fr,i,t,p):   # Cursor grab
    m=mask(i); x0,y0,x1,y1=bbox(m); g=eo((p-0.3)/0.55)*70
    if g>0:   # drag the corner: the person grows from the top-left of the box
        sc=1+g/(x1-x0); M=np.float32([[sc,0,x0*(1-sc)],[0,sc,y0*(1-sc)]])
        big=cv2.warpAffine(fr,M,(W,H)); bm=cv2.warpAffine(m,M,(W,H)); fr=keep_person(fr,big,bm); m=np.maximum(m,bm)
    x1g,y1g=x1+g,min(H-4,y1)
    im=L(); d=ImageDraw.Draw(im); a=int(255*cl(p/0.15))
    cs,_=cv2.findContours((m>0.5).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if cs:
        c=max(cs,key=cv2.contourArea)[:,0,:]; d.line([tuple(map(int,q)) for q in c]+[tuple(map(int,c[0]))],fill=(236,206,90,a),width=4)
    d.rectangle((x0,y0,x1g,y1g),outline=(250,246,225,a),width=3)
    for hx in (x0,(x0+x1g)/2,x1g):
        for hy in (y0,(y0+y1g)/2,y1g):
            if hx==(x0+x1g)/2 and hy==(y0+y1g)/2: continue
            d.rectangle((hx-9,hy-9,hx+9,hy+9),fill=(255,255,255,a),outline=(40,40,40,a),width=2)
    s=f'{int(x1g-x0)} × {int(y1g-y0)}'; f=F(MONO,26); w=d.textlength(s,font=f); cx=(x0+x1g)/2
    rr(d,(cx-w/2-14,y0-62,cx+w/2+14,y0-18),8,fill=(30,30,26,int(a*0.9))); d.text((cx,y0-40),s,font=f,fill=(236,206,90,a),anchor='mm')
    # cursor arrow on the corner handle
    cx,cy=x1g-4,min(y1g,H-60)-40*(1-cl(p/0.3))
    pts=[(0,0),(0,44),(11,33),(20,52),(28,48),(19,30),(34,30)]
    d.polygon([(cx+u,cy+v) for u,v in pts],fill=(255,255,255,a),outline=(0,0,0,a))
    return over(fr,im)

def cutout(fr,m,sc,cx,by):
    # person scaled by sc, its bottom-centre at (cx, by): RGB and alpha
    M=np.float32([[sc,0,cx-sc*W/2],[0,sc,by-sc*H]])
    return cv2.warpAffine(fr,M,(W,H)),cv2.warpAffine(m,M,(W,H))
def fx2(fr,i,t,p):   # Clone line
    m=mask(i); fx,fy,fw=face(i); out=fr.copy(); k=eo(p/0.35)
    for sc,dx,dk in ((0.56,300,0.7),(0.7,175,0.85)):   # far pair first, heads level with yours, at your shoulders
        for sgn in (-1,1):
            cx=fx+sgn*dx*k-sc*(fx-W/2); by=fy+40+sc*(H-fy)
            c,cm=cutout(fr,m,sc,cx,by); c=(c*dk).astype(np.uint8); out=keep_person(out,c,cm*k)
    return keep_person(out,fr,m)

# Color flip colours its letters by where they sit in the room: v3's COLOR / FLIP are cream over the walls and dark green over the ceiling, with the
# split running along the ceiling corner lines. The room is fixed (a tripod take), so the lines are fixed: measured on the Effects take, 1080x1920,
# apex of the ceiling corner and the two ceiling edges. A plan can give its own as "roomLines": {"apex":[x,y], "left":[x,y], "right":[x,y]}
# (the far ends of the ceiling edges); with none, an unseen room gets this default, which only fits the room it was measured in.
_ROOM_DEFAULT={'apex':[330,400],'left':[0,330],'right':[1080,120]}
def room_ceiling():   # bool map, True above the two ceiling edges
    if 'ceil' not in _ls:
        rl=(PLAN.get('roomLines') or _ROOM_DEFAULT); ax,ay=rl['apex']; lx,ly=rl['left']; rx,ry=rl['right']
        xx=np.arange(W,dtype=np.float32)[None,:]; yy=np.arange(H,dtype=np.float32)[:,None]
        yl=ay+(ly-ay)*np.clip((ax-xx)/max(1.0,ax-lx),0,None); yr=ay+(ry-ay)*np.clip((xx-ax)/max(1.0,rx-ax),0,None)
        _ls['ceil']=np.where(xx<ax,yy<yl,yy<yr)
    return _ls['ceil']
_cf={}
def _cf_glyph(ch,cw):   # one tall letter: mask of its face, plus its 3D side (the face moved down-left, dark), at 1.5x height
    k=(ch,int(cw))
    if k not in _cf:
        f=F(PLAY,200); gw=int(cw)+80; gh=380
        m=Image.new('L',(gw,gh),0); ImageDraw.Draw(m).text((40,gh//2),ch,font=f,fill=255,anchor='lm')
        m=m.resize((gw,int(gh*1.5)),Image.LANCZOS); a=np.asarray(m).astype(np.float32)/255
        side=np.zeros_like(a)
        for q in range(1,10): side=np.maximum(side,np.roll(np.roll(a,-q,1),q,0))
        rim=np.clip(cv2.dilate((a>0.5).astype(np.uint8),np.ones((5,5),np.uint8)).astype(np.float32)-cv2.erode((a>0.5).astype(np.uint8),np.ones((5,5),np.uint8)).astype(np.float32),0,1)*a
        _cf[k]=(a,side,rim)
    return _cf[k]
def fx3(fr,i,t,p):   # Color flip
    ceil=room_ceiling(); CREAM=np.array([246,243,236],np.float32); DARK=np.array([16,78,62],np.float32)
    out=fr.astype(np.float32); f=F(PLAY,200); dm=ImageDraw.Draw(Image.new('L',(4,4)))
    for row,(word,yc,t0) in enumerate((('COLOR',287,0.3),('FLIP',545,0.5))):
        ws=[dm.textlength(c,font=f) for c in word]; x=540-sum(ws)/2
        for j,(ch,cw) in enumerate(zip(word,ws)):
            q=cl((t-S[3]-t0-0.1*j)/0.22)
            if q>0:
                a,side,rim=_cf_glyph(ch,cw); gh,gw=a.shape; sx=max(0.04,abs(math.cos(math.pi*(1-q))))   # the letter turns over about its vertical axis
                ox=int(x-40+cw/2*(1-sx)*1.0); nw=max(2,int(gw*sx)); y0=int(yc-gh/2)
                A=cv2.resize(a,(nw,gh),interpolation=cv2.INTER_AREA); Sd=cv2.resize(side,(nw,gh),interpolation=cv2.INTER_AREA); R=cv2.resize(rim,(nw,gh),interpolation=cv2.INTER_AREA)
                px=int(x-40+(gw-nw)/2); xs0,xs1=max(0,px),min(W,px+nw); ys0,ys1=max(0,y0),min(H,y0+gh)
                if xs1>xs0 and ys1>ys0:
                    sl=(slice(ys0,ys1),slice(xs0,xs1)); cs=(slice(ys0-y0,ys1-y0),slice(xs0-px,xs1-px))
                    c=ceil[sl][...,None]; face=np.where(c,DARK,CREAM); edge=np.where(c,CREAM,DARK)
                    sh=0.5+0.5*sx; a_=A[cs][...,None]; s_=Sd[cs][...,None]; r_=R[cs][...,None]
                    reg=out[sl]
                    reg=reg*(1-s_*(1-a_))+DARK*s_*(1-a_)                # the side of the letter, dark green
                    face_c=face*(1-r_*0.9)+edge*(r_*0.9)                 # a thin rim in the other colour
                    reg=reg*(1-a_)+face_c*sh*a_
                    out[sl]=reg
            x+=cw
    return np.clip(out,0,255).astype(np.uint8)

def fx4(fr,i,t,p):   # Halo ring
    m=mask(i); fx,fy,fw=face(i); cy=fy+0.05*fw; rx,ry=fw*1.15,fw*0.26
    word='HALO · RING · HALO · RING · '; n=len(word); a0=2*math.pi*0.45*(t-S[4]); al=cl(p/0.15)*cl((1-p)/0.1)
    back,front=L(),L(); f=F(PLAY,74)
    for j,ch in enumerate(word):
        ang=a0+2*math.pi*j/n; x=fx+rx*math.cos(ang); y=cy+ry*math.sin(ang); z=math.sin(ang)
        tgt=front if z>0 else back; s=0.7+0.3*(z+1)/2
        g=Image.new('RGBA',(120,120),(0,0,0,0)); ImageDraw.Draw(g).text((60,60),ch,font=f,fill=(246,236,214,int(255*al*(0.55+0.45*(z+1)/2))),anchor='mm',stroke_width=2,stroke_fill=(40,40,30,int(160*al)))
        g=g.resize((int(120*s),int(120*s))); tgt.alpha_composite(g,(int(x-60*s),int(y-60*s)))
    out=keep_person(over(fr,back),fr,m)
    return over(out,front)

_atlas=None
def atlas():
    global _atlas
    if _atlas is None:
        chars=' .:-=+*o#%@'; cw,ch=10,15; A=[]
        for c in chars:
            g=Image.new('L',(cw,ch),0); ImageDraw.Draw(g).text((cw/2,ch/2),c,font=F(MONO,14),fill=255,anchor='mm'); A.append(np.array(g,np.float32)/255)
        bg=[]
        for c in '01{}<>/;=':
            g=Image.new('L',(cw,ch),0); ImageDraw.Draw(g).text((cw/2,ch/2),c,font=F(MONO,13),fill=255,anchor='mm'); bg.append(np.array(g,np.float32)/255)
        _atlas=(np.stack(A),np.stack(bg),cw,ch)
    return _atlas
def fx5(fr,i,t,p):   # Code body
    A,B,cw,ch=atlas(); gw,gh=W//cw,H//ch; m=mask(i)
    sm=cv2.resize(fr,(gw,gh),interpolation=cv2.INTER_AREA).astype(np.float32); mm=cv2.resize(m,(gw,gh),interpolation=cv2.INTER_AREA)
    lum=(sm@np.array([0.3,0.59,0.11]))/255; idx=np.clip((lum*1.25*(len(A)-1)),1,len(A)-1).astype(int)
    G=A[idx].transpose(0,2,1,3).reshape(gh*ch,gw*cw)
    col=np.where(lum[...,None]>0.30,np.array([248,240,232]),np.array([196,40,62])).astype(np.float32)
    colf=cv2.resize(col,(gw*cw,gh*ch),interpolation=cv2.INTER_NEAREST)
    rng=np.random.default_rng(int(t*6)); bi=rng.integers(0,len(B),(gh,gw)); on=rng.random((gh,gw))<0.55
    BG=(B[bi]*on[...,None,None]).transpose(0,2,1,3).reshape(gh*ch,gw*cw)
    base=np.full((gh*ch,gw*cw,3),(14,38,28),np.float32)+BG[...,None]*np.array([90,150,60])
    mf=cv2.resize(mm,(gw*cw,gh*ch),interpolation=cv2.INTER_NEAREST)[...,None]>0.5
    Gp=A[np.clip(idx+4,1,len(A)-1)].transpose(0,2,1,3).reshape(gh*ch,gw*cw)
    img=np.where(mf,np.full_like(base,(60,10,22))+Gp[...,None]*colf,base)
    img=cv2.resize(img,(W,H)).clip(0,255).astype(np.uint8)
    wipe=int(H*eo(p/0.18)); out=fr.copy(); out[:wipe]=img[:wipe]
    if p>0.88: k=(p-0.88)/0.12; out=(img*(1-k)+fr*k).astype(np.uint8)
    return out

_thumbs=None
def thumbs():
    global _thumbs
    if _thumbs is None:
        cap=cv2.VideoCapture(SRC); T=[]; rng=random.Random(3)
        for k in range(0,NFR,max(1,NFR//30)):
            cap.set(cv2.CAP_PROP_POS_FRAMES,k); ok,b=cap.read()
            if not ok: continue
            r=cv2.cvtColor(b,cv2.COLOR_BGR2RGB); x=rng.randint(0,W-400); y=rng.randint(200,H-500)
            T.append(cv2.resize(r[y:y+400,x:x+400],(40,40),interpolation=cv2.INTER_AREA))
        _thumbs=T
    return _thumbs
def fx6(fr,i,t,p):   # Post grid
    T=thumbs(); m=mask(i); out=fr.copy(); cols,rows=22,24; cs=47; x0=(W-cols*cs)//2; y0=150
    rng=np.random.default_rng(7); order=rng.permutation(cols*rows); n=int(len(order)*eo(p/0.75))
    tint=[np.array(c) for c in ((236,230,206),(90,120,90),(40,60,50),(200,180,120),(250,250,240))]
    for k in order[:n]:
        r,c=divmod(int(k),cols); y,x=y0+r*cs,x0+c*cs; th=T[k%len(T)].astype(np.float32)
        th=(th*0.55+tint[k%5]*0.45).astype(np.uint8); out[y:y+40,x:x+40]=th
    out=keep_person(out,fr,m); im=L(); d=ImageDraw.Draw(im)
    d.rectangle((40,70,90,120),fill=(214,170,70)); d.text((104,95),'posts',font=F(MONO,26),fill=(220,220,210),anchor='lm')
    d.text((1040,95),f'{int(1711*eo(p/0.75)):,}',font=F(MONO,64),fill=(236,206,120),anchor='rm')
    return over(out,im)

_lw={}
def fx7(fr,i,t,p):   # Letter window
    if 'm' not in _lw:
        g=Image.new('L',(W,H),0); d=ImageDraw.Draw(g); f=F(DMS,270); s='window.'
        w=d.textlength(s,font=f); x=540-w/2; boxes=[]
        for ch in s:
            cw=d.textlength(ch,font=f); boxes.append((x,cw)); x+=cw
        _lw['f'],_lw['b'],_lw['x0']=f,boxes,540-w/2
        pv=ImageDraw.Draw(g); pv.text((540,1130),s,font=f,fill=255,anchor='mm'); _lw['m']=np.array(g,np.float32)/255
        ys,xs=np.where(_lw['m'][900:1020,_lw['x0']+boxes[1][1]*1.0:_lw['x0']+boxes[1][1]+boxes[1][1]*0.4]>0.9) if False else (None,None)
    mfull=_lw['m'].copy(); f=_lw['f']; boxes=_lw['b']
    rev=p/0.4
    for j,(x,cw) in enumerate(boxes):   # letters come in one after another
        q=cl(rev*len(boxes)-j)
        if q<1: mfull[:,int(x):int(x+cw)+2]*=q
    z=1+ (math.exp(4.2*cl((p-0.55)/0.45))-1)   # dive into the i
    px,py=boxes[1][0]+boxes[1][1]*0.5,1170
    M=np.float32([[z,0,px*(1-z)],[0,z,py*(1-z)]]); mz=cv2.warpAffine(mfull,M,(W,H))
    cream=np.full((H,W,3),(240,233,220),np.float32)
    vid=cv2.resize(fr[300:1700],(W,H)) if z<1.5 else fr
    out=cream*(1-mz[...,None])+vid*mz[...,None]
    return out.astype(np.uint8)

def fx8(fr,i,t,p):   # Comment rain
    im=L(); d=ImageDraw.Draw(im); f=F(ARCH,150); s='BUILD'; w=d.textlength(s,font=f); x=540-w/2
    for j,ch in enumerate(s):
        q=cl((p-0.05-0.07*j)/0.22); cw=d.textlength(ch,font=f)
        if q>0:
            b=math.sin(q*math.pi*2.5)*(1-q)*60; y=300-(1-eo(q))*420-b
            d.text((x+3,y+6),ch,font=f,fill=(0,0,0,110),anchor='lm'); d.text((x,y),ch,font=f,fill=(244,240,228,int(255*min(1,q*3))),anchor='lm')
        x+=cw
    if p<0.72:
        a=int(255*cl(p/0.1)); rr(d,(120,420,960,500),40,fill=(250,250,248,a)); d.ellipse((134,430,194,490),fill=(40,70,60,a))
        d.text((214,460),'Build a comment...' if p<0.45 else 'BUILD',font=F(INTER,30,True),fill=(150,150,150,a) if p<0.45 else (20,20,20,a),anchor='lm')
        rr(d,(830,434,946,486),26,fill=(225,225,222,a)); d.text((888,460),'Post',font=F(INTER,28,True),fill=(90,90,90,a),anchor='mm')
    else:
        k=eo((p-0.72)/0.15); y=420-30*(1-k); a=int(255*k)
        rr(d,(120,y,960,y+130),28,fill=(250,250,248,a)); d.ellipse((140,y+30,210,y+100),fill=(40,70,60,a))
        d.text((230,y+42),'BUILD',font=F(INTER,30,True),fill=(20,20,20,a),anchor='lm'); d.text((338,y+42),"and I'll show you how",font=F(INTER,30),fill=(30,30,30,a),anchor='lm')
        d.text((230,y+88),'to make every one',font=F(INTER,30),fill=(30,30,30,a),anchor='lm')
        rr(d,(850,y+40,940,y+90),24,fill=(30,30,30,a)); d.text((895,y+65),'Post',font=F(INTER,26,True),fill=(250,250,250,a),anchor='mm')
    return over(fr,im)

def room_layer(fr,m): return keep_person(fr,PLATE,np.clip(cv2.dilate(m,np.ones((25,25),np.uint8)),0,1)) if False else (fr*(1-np.clip(cv2.dilate(m,np.ones((31,31),np.uint8)),0,1))[...,None]+PLATE*np.clip(cv2.dilate(m,np.ones((31,31),np.uint8)),0,1)[...,None]).astype(np.uint8)
def fx9(fr,i,t,p):   # Room drop
    m=mask(i); k=eo(p/0.35) if p<0.85 else 1-ease((p-0.85)/0.15); dy=int(k*H*0.95)
    flat=np.zeros((H,W,3),np.float32); g=np.linspace(0,1,H)[:,None,None]; flat[:]=np.array([52,82,74])*(1-g)+np.array([30,52,46])*g
    room=room_layer(fr,m); out=flat.copy()
    if dy<H: out[dy:]=room[:H-dy]*(1-k*0.3)+flat[dy:]*k*0.3
    return keep_person(out.astype(np.uint8),fr,m)

_LS=(0.7152,-0.1392,1146.5,2609.3,559.6,649.8,1052.9,-1122.7)   # camera of the exploded box, fitted to the hand-built v3 frame: yaw, pitch, focal, distance, pane gap, centre x,y, nearest pane z
def _ls_quad(j,k1,k2):   # screen corners of pane j (0 nearest .. 4 farthest); k1 tilts the frame back, k2 spreads the panes
    th,ph,f,D,sp,cx,cy,d0=_LS; th*=k1; ph*=k1; D=f+(D-f)*k1; cx=540+(cx-540)*k1; cy=960+(cy-960)*k1; Z=(d0+j*sp)*k2; out=[]
    for x,y in ((-1,-1),(1,-1),(1,1),(-1,1)):
        X=x*W/2; Y=y*H/2; x1=X*math.cos(th)+Z*math.sin(th); z1=-X*math.sin(th)+Z*math.cos(th)
        y2=Y*math.cos(ph)-z1*math.sin(ph); z2=Y*math.sin(ph)+z1*math.cos(ph); s=f/(D+z2); out.append((cx+x1*s,cy+y2*s))
    return out
_ls={}
def _ls_env():   # loudness of the video's sound, 100 values a second (None if it has no sound)
    if 'env' not in _ls:
        import subprocess
        raw=subprocess.run(['ffmpeg','-v','error','-i',SRC,'-ac','1','-ar','4000','-f','s16le','-'],capture_output=True).stdout
        a=np.abs(np.frombuffer(raw,np.int16).astype(np.float32)); n=len(a)//40
        _ls['env']=a[:n*40].reshape(n,40).max(1)/max(1.0,float(a.max())) if n>50 else None
    return _ls['env']
def _ls_sound(t,a):   # the SOUND pane: what was just said in white, what comes next in pink
    im=L(); d=ImageDraw.Draw(im); env=_ls_env(); rng=np.random.default_rng(5)
    for n,x in enumerate(range(70,900,11)):
        tt=t+(n-38)*0.03; q=int(tt*100)
        v=float(env[max(0,q-1):q+2].max()) if env is not None and 0<=q<len(env) else float(rng.random())*0.6
        h=6+150*v**0.7; d.line([(x,1650-h),(x,1650+h)],fill=((240,238,228,a) if n<38 else (224,92,124,a)),width=5)
    return im
def _ls_type(a):
    if 'type' not in _ls:
        im=L(); ImageDraw.Draw(im).text((150,430),'layer split',font=F(PLAY,150),fill=(246,243,236,255),anchor='lm'); _ls['type']=np.asarray(im)
    im=_ls['type'].copy(); im[...,3]=(im[...,3]*(a/255)).astype(np.uint8); return im
def _zoomblur(im,amt):   # a radial blur (the frame rushing at or away from the camera): amt 0 none, 1 strong
    if amt<0.02: return im
    f=im.astype(np.float32); acc=f.copy(); n=7
    for q in range(1,n):
        sc=1+0.075*amt*q/n; M=cv2.getRotationMatrix2D((W/2,H/2),0,sc); acc+=cv2.warpAffine(f,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    return np.clip(acc/n,0,255).astype(np.uint8)
def _ls_bigtitle(out,p):   # v3: the title "layer split" starts huge and blurred, zooms in to its size and sharpens, then settles onto its pane
    if p>0.4: return out
    u=cl(p/0.26); e=eo(u); al=cl(p/0.05)*(1-ease((p-0.27)/0.12))
    if al<=0.01: return out
    if 'big' not in _ls:
        im=L(); ImageDraw.Draw(im).text((540,640),'layer split',font=F(PLAY,168),fill=(250,248,242,255),anchor='mm'); _ls['big']=np.asarray(im)
    sc=1+1.35*(1-e)**1.6; M=cv2.getRotationMatrix2D((540,640),0,sc); lay=cv2.warpAffine(_ls['big'],M,(W,H),flags=cv2.INTER_LINEAR)
    sg=34*(1-e)**1.3
    if sg>0.5: lay=cv2.GaussianBlur(lay,(0,0),sg)
    lay=lay.astype(np.float32); la=lay[...,3:]/255*al
    return np.clip(out*(1-0.38*la)+lay[...,:3]*la,0,255).astype(np.uint8)
def fx10(fr,i,t,p):  # Layer split
    # v3 timing over its ~1.15 s: the frame tilts back into a card under the big title (0 to 0.3), the five panes spread into the box (0.3 to 0.55),
    # the box turns and holds (to 0.8), then it folds back with a rush (0.8 to 1)
    r=1 if p<0.8 else 1-ease((p-0.8)/0.2); k1=eo(p/0.3)*r; k2=eo((p-0.3)/0.25)*r
    if k1<0.004: return fr
    m=mask(i); a=int(255*min(1,k1*2)); pn=panel(t)
    lay=[_ls_sound(t,a), pn if pn is not None else L(), np.dstack([fr,(m*255).astype(np.uint8)]), _ls_type(a), np.dstack([room_layer(fr,m),np.full((H,W),255,np.uint8)])]
    ds=2 if k1>0.6 else 1; src=np.float32([[0,0],[W//ds,0],[W//ds,H//ds],[0,H//ds]])   # panes are small on screen then: warp from half size so the text does not shimmer
    canvas=np.empty((H,W,3),np.float32); canvas[:]=(9,20,18); Q=[_ls_quad(j,k1,k2) for j in range(5)]
    for j in (4,3,2,1,0):
        pts=np.float32(Q[j]); ip=np.int32(np.round(pts*8))
        if j<4 and k2>0.02:   # a faint glass pane
            g=canvas.copy(); cv2.fillPoly(g,[ip],(205,225,215),cv2.LINE_AA,3); canvas+=(g-canvas)*0.085*k2
        im=np.asarray(lay[j])
        if ds>1: im=cv2.resize(im,(W//ds,H//ds),interpolation=cv2.INTER_AREA)
        w=cv2.warpPerspective(im,cv2.getPerspectiveTransform(src,pts),(W,H),flags=cv2.INTER_LINEAR).astype(np.float32); al=w[...,3:]/255
        canvas=canvas*(1-al)+w[...,:3]*al
        if k2>0.02:
            g=canvas.copy(); cv2.polylines(g,[ip],True,(238,242,240),3,cv2.LINE_AA,3)
            if j<4:
                for c in range(4): cv2.line(g,tuple(ip[c]),tuple(np.int32(np.round(np.float32(Q[j+1][c])*8))),(175,186,182),2,cv2.LINE_AA,3)
            canvas+=(g-canvas)*min(1,k2*1.5)
    out=np.clip(canvas,0,255).astype(np.uint8)
    if k2>0.3:
        im=L(); d=ImageDraw.Draw(im); y=min(q[1] for qq in Q for q in qq)-58; la=int(255*cl((k2-0.3)/0.5))
        for j,lbl in enumerate(('SOUND','LIST','ME','TYPE','ROOM')): d.text(((Q[j][0][0]+Q[j][1][0])/2,y),lbl,font=F(MONO,27),fill=(228,230,222,la),anchor='mm')
        out=over(out,im)
    out=_ls_bigtitle(out,p)
    if p>0.8: out=_zoomblur(out,math.sin(math.pi*cl((p-0.8)/0.2)))
    return out


_logo_c={}
def _logo(sz,a):   # the account's round avatar: CTA "avatar" (a path) or the kit's The AIgent logo (kit/spoken_fx/assets/aigent-logo.jpg); None if neither exists
    if sz not in _logo_c:
        pth=CTAP.get('avatar') if CTAP else None; pth=pth if pth and os.path.exists(pth) else os.path.join(os.path.dirname(__file__),'assets','aigent-logo.jpg')
        if not os.path.exists(pth): _logo_c[sz]=None
        else:
            im=Image.open(pth).convert('RGB'); n=min(im.size); im=im.crop(((im.width-n)//2,(im.height-n)//2,(im.width+n)//2,(im.height+n)//2)).resize((sz*3,sz*3),Image.LANCZOS)
            mk=Image.new('L',(sz*3,sz*3),0); ImageDraw.Draw(mk).ellipse((0,0,sz*3-1,sz*3-1),fill=255); im=im.resize((sz,sz),Image.LANCZOS).convert('RGBA'); im.putalpha(mk.resize((sz,sz),Image.LANCZOS)); _logo_c[sz]=im
    im=_logo_c[sz]
    if im is None or a>=255: return im
    o=im.copy(); o.putalpha(o.getchannel('A').point(lambda v:v*a//255)); return o
def _heart(d,cx,cy,r,fill):
    d.ellipse((cx-2*r,cy-r,cx,cy+r),fill=fill); d.ellipse((cx,cy-r,cx+2*r,cy+r),fill=fill); d.polygon([(cx-1.85*r,cy+0.4*r),(cx+1.85*r,cy+0.4*r),(cx,cy+2.3*r)],fill=fill)
def _comment(d,x0,y,x1,ar,name,text,kw,a,likes):   # one comment card (avatar, name, text, heart); returns its height
    fb=F(INTER,26,True); fr_=F(INTER,22); xt=x0+ar+50; lines=[[]]; w=0
    for wd in text.split():
        ww=d.textlength(wd+' ',font=fb if wd.strip('.,!?').upper()==kw else fr_)
        if lines[-1] and w+ww>x1-xt-85: lines.append([]); w=0
        lines[-1].append(wd); w+=ww
    n=len(lines); pad=3 if n>1 else 0; h=45+29*n+3*pad; cy=y+h/2
    d.rounded_rectangle((x0,y+4,x1,y+h+4),28,fill=(0,0,0,a//6)); d.rounded_rectangle((x0,y,x1,y+h),28,fill=(250,249,244,a))
    if name=='you':   # the viewer: a plain person badge
        d.ellipse((x0+16,cy-ar,x0+16+2*ar,cy+ar),fill=(134,160,140,a)); cx=x0+16+ar
        d.ellipse((cx-5,cy-10,cx+5,cy),fill=(232,238,230,a)); d.pieslice((cx-10,cy+2,cx+10,cy+22),180,360,fill=(232,238,230,a))
    else:
        cx=x0+12+ar; d.ellipse((cx-ar,cy-ar,cx+ar,cy+ar),fill=(12,16,20,a),outline=(120,220,160,a),width=3)
        lg=_logo(int(2*ar-8),a)
        if lg is not None: d._image.paste(lg,(int(cx-ar+4),int(cy-ar+4)),lg)
        else: d.text((cx,cy),name[:1].upper(),font=F(INTER,int(ar*1.1),True),fill=(240,240,240,a),anchor='mm')
    fn=F(INTER,18,True); d.text((xt,y+19+pad),name,font=fn,fill=(25,25,25,a),anchor='lm')
    d.text((xt+d.textlength(name,font=fn),y+19+pad),' \u00b7 now',font=F(INTER,18),fill=(150,150,150,a),anchor='lm')
    for j,ln in enumerate(lines):
        x=xt; yy=y+48+pad*2+29*j
        for wd in ln:
            key=wd.strip('.,!?').upper()==kw; f=fb if key else fr_
            d.text((x,yy),wd,font=f,fill=(20,70,55,a) if key else (30,30,30,a),anchor='lm'); x+=d.textlength(wd+' ',font=f)
    hx=x1-32; hy=cy-12 if likes else cy-6
    if likes: _heart(d,hx,hy,6.5,(190,60,90,a)); d.text((hx,hy+25),str(likes),font=F(INTER,13),fill=(150,150,150,a),anchor='mm')
    else: _heart(d,hx,hy,6.5,(40,40,40,a)); _heart(d,hx,hy+0.5,5,(250,249,244,a))
    return h

def cta(fr,t):
    if not CTAP: return fr
    im=L(); d=ImageDraw.Draw(im); q=cl((t-CTA[0]+0.08)/0.06)*cl((CTA[1]-t)/0.2)   # v3: the first card is up 0.07 s before the first word, in about two frames
    if q<=0: return fr
    kw=CTAKEY.upper(); ws=[w for _,w in CTAW]; ki=next((j for j,w in enumerate(ws) if kw and w.strip('.,!?').upper()==kw),0)
    card=str(CTAP.get('card') or ' '.join(ws[ki:]).rstrip('.')); handle=str(CTAP.get('handle') or 'the_aigent_academy')
    k1=eo((t-CTA[0]+0.08)/0.1); k2=eo((t-CTA[0]-0.19)/0.1); likes=1+int(cl((t-CTA[0]+0.08)/max(0.1,CTA[1]-CTA[0]))*8)
    if card and k1>0:
        h=_comment(d,150,300-30*(1-k1),638,28,handle,card,kw,int(255*k1*q),likes)
        if kw and k2>0: _comment(d,208,300+h+9-20*(1-k2),638,20,'you',CTAKEY,kw,int(255*k2*q),1 if t>=CTA[0]+0.85 else 0)
    words=[w for _,w in CTAW]; lines=[]; i=0
    for size in (2,5,99):
        if i<len(words): lines.append(words[i:i+size]); i+=size
    n=len([1 for tt,w in CTAW if t>=tt-0.05]); y=1506; c=0
    f=F(INTER,52,True)
    for ln in lines:
        vis=ln[:max(0,min(len(ln),n-c))]; c+=len(ln)
        if not vis: break
        s=' '.join(vis); w=d.textlength(s,font=f)
        rr(d,(540-w/2-24,y-38,540+w/2+24,y+38),18,fill=(250,250,248,int(255*q)))
        x=540-w/2
        for wd in vis:
            d.text((x,y),wd,font=f,fill=(30,150,95,int(255*q)) if CTAKEY and wd.strip('.,!?').upper()==CTAKEY.upper() else (20,20,20,int(255*q)),anchor='lm'); x+=d.textlength(wd+' ',font=f)
        y+=86
    return over(fr,im)

def fx11(fr,i,t,p):  # Pencil words
    m=mask(i); p2=(t-S[11])/(E[11]+0.3-S[11])
    out=np.full((H,W,3),(243,236,226),np.uint8); out[1210:1213]=(220,210,196)
    im=L(); d=ImageDraw.Draw(im)
    pg=Image.new('RGBA',(W,H),(0,0,0,0)); ImageDraw.Draw(pg).text((230,250),'pencil',font=F(INSTI,110),fill=(110,110,110,255),anchor='ls')
    wp=int(230+330*cl(p2/0.25)); pa=np.array(pg); pa[:,wp:]=0; im.alpha_composite(Image.fromarray(pa))
    f=F(DMS,230); s='words'; w=d.textlength(s,font=f); x=540-w/2
    for j,ch in enumerate(s):
        q=cl((p2-0.2-0.08*j)/0.15); cw=d.textlength(ch,font=f)
        if q>0: d.text((x,420),ch,font=f,fill=(214,150,160,int(255*q)),anchor='ls',stroke_width=3,stroke_fill=(150,90,100,int(255*q)))
        x+=cw
    u=cl((p2-0.55)/0.25)
    if u>0: d.line((540-w/2,445,540-w/2+w*u,440),fill=(236,196,70,255),width=12)
    out=over(out,im); return keep_person(out,fr,m)

def blade_geom(i):
    fx,fy,fw=face(i); return (0,fy+170),(W,fy-150)
def fx12(fr,i,t,p):  # Blade cut
    (ax,ay),(bx,by)=blade_geom(i); yy,xx=np.mgrid[0:H,0:W]
    side=((bx-ax)*(yy-ay)-(by-ay)*(xx-ax))<0   # above the line
    k=ease(cl((p-0.18)/0.25))*(1-ease(cl((p-0.7)/0.3)))
    dx,dy=60*k,-18*k; Mv=np.float32([[1,0,dx],[0,1,dy]]); sh=cv2.warpAffine(fr,Mv,(W,H),borderMode=cv2.BORDER_REFLECT)
    out=np.where(side[...,None],sh,fr)
    im=L(); d=ImageDraw.Draw(im); s=cl(p/0.18); a=int(255*(1-cl((p-0.75)/0.25)))
    if s>0: d.line((ax,ay,ax+(bx-ax)*s,ay+(by-ay)*s),fill=(255,255,255,a),width=6)
    im2=im.filter(ImageFilter.GaussianBlur(6)); return over(over(out,im2),im)

def blurbg(fr,s):
    if s<0.5: return fr
    sm=cv2.resize(fr,(W//4,H//4),interpolation=cv2.INTER_AREA); sm=cv2.GaussianBlur(sm,(0,0),s/4); return cv2.resize(sm,(W,H))
def fx13(fr,i,t,p):  # Focus pull
    s=20*eo(p/0.3)*(1-ease(cl((p-0.85)/0.15))); m=mask(i); return keep_person(blurbg(fr,s),fr,m)

def halftone(gray,cell,ink=(20,20,20),paper=(240,236,226)):
    h,w=gray.shape; gh,gw=h//cell,w//cell; g=cv2.resize(gray,(gw,gh),interpolation=cv2.INTER_AREA)/255
    r=(1-g)*cell*0.72; yy,xx=np.mgrid[0:cell,0:cell]; dist=np.sqrt((yy-cell/2+0.5)**2+(xx-cell/2+0.5)**2)
    dots=dist[None,None]<r[...,None,None]; img=dots.transpose(0,2,1,3).reshape(gh*cell,gw*cell)
    out=np.where(img[...,None],np.array(ink),np.array(paper)).astype(np.uint8); return cv2.resize(out,(w,h),interpolation=cv2.INTER_NEAREST)

_note=None
def fx14(fr,i,t,p):  # Dollar portrait
    global _note
    ink=(44,86,64); paper=(232,230,212)
    if _note is None:
        im=Image.new('RGB',(W,H),paper); d=ImageDraw.Draw(im)
        for k,wd in ((30,6),(52,2),(64,2)): d.rectangle((k,k,W-k,H-k),outline=ink,width=wd)
        for x in range(90,W-90,14): d.line((x,90,x+40,130),fill=(200,206,186),width=2)
        for cx,cy in ((150,170),(W-150,170),(150,H-170),(W-150,H-170)): rr(d,(cx-90,cy-45,cx+90,cy+45),10,outline=ink,width=3); d.text((cx,cy),'1,298.',font=F(DMS,44),fill=ink,anchor='mm')
        rr(d,(390,140,690,190),20,fill=(196,64,58)); d.text((540,165),'№ 20 EFFECTS · 1 CLIP',font=F(MONO,22),fill=(250,240,230),anchor='mm')
        d.ellipse((190,300,890,1180),outline=ink,width=10); d.ellipse((215,325,865,1155),outline=ink,width=3)
        for cx in (170,W-170): d.ellipse((cx-60,1180,cx+60,1300),outline=ink,width=4); d.text((cx,1240),'20',font=F(DMS,50),fill=ink,anchor='mm')
        rr(d,(250,1260,830,1520),18,outline=ink,width=5)
        d.text((540,1600),'LINES OF CODE IN THIS REEL',font=F(PLAY,40),fill=ink,anchor='mm')
        d.text((540,1700),'THE AIGENT · BUILT WITH CLAUDE',font=F(MONO,26),fill=ink,anchor='mm')
        _note=np.array(im)
    out=_note.copy(); fx,fy,fw=face(i); s=fw*3.0; x0=int(fx-s*0.5); y0=int(fy-s*0.48)
    crop=fr[max(0,y0):y0+int(s*1.25),max(0,x0):x0+int(s)]; crop=cv2.resize(crop,(650,830))
    g=cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY).astype(np.float32)/255; g=np.clip((g-0.15)*1.5,0,1)
    yy,xx=np.mgrid[0:830,0:650]; lines=(np.sin(yy*2*math.pi/7+np.sin(xx/40)*1.5)*0.5+0.5)<(1-g)*1.15
    port=np.where(lines[...,None],np.array(ink),np.array(paper)).astype(np.uint8)
    ov=np.zeros((830,650),np.uint8); cv2.ellipse(ov,(325,415),(318,433),0,0,360,255,-1); ov=ov[...,None]>0
    out[325:1155,215:865]=np.where(ov,port,out[325:1155,215:865])
    im=Image.fromarray(out); d=ImageDraw.Draw(im); n=int(round(1+1297*eo(p/0.45)))
    d.text((540,1390),f'{n:,}'+('.' if n==1298 else ''),font=F(DMS,190),fill=ink,anchor='mm')
    out=np.array(im); k=cl(p/0.1)*(1-cl((p-0.9)/0.1)); return (fr*(1-k)+out*k).astype(np.uint8)

def fx15(fr,i,t,p):  # Voice bubble
    im=L(); d=ImageDraw.Draw(im); k=eo(p/0.2)*(1-cl((p-0.9)/0.1)); a=int(255*k); y=130+30*(1-k)
    rr(d,(310,y,905,y+140),70,fill=(250,248,236,a)); d.ellipse((330,y+20,430,y+120),fill=(30,60,48,a)); d.polygon([(368,y+45),(368,y+95),(405,y+70)],fill=(250,250,250,a))
    for j in range(26):
        h=12+abs(math.sin(j*0.9+t*14))*40*(0.5+0.5*math.sin(j*0.4)); x=450+j*11
        d.line((x,y+70-h/2,x,y+70+h/2),fill=(40,60,50,a) if j<int(26*cl(p/0.9)) else (170,175,168,a),width=6)
    d.text((755,y+70),f'0:{int(p*3):02d}',font=F(INTER,30,True),fill=(60,60,60,a),anchor='lm')
    d.ellipse((815,y+35,885,y+105),fill=(240,166,40,a)); d.text((850,y+68),'↑',font=F(FV+'Montserrat.ttf',44),fill=(255,255,255,a),anchor='mm')
    d.ellipse((915,y+40,975,y+100),fill=(200,170,140,a),outline=(30,120,80,a),width=4)
    rr(d,(690,y+160,920,y+210),25,fill=(245,245,240,a)); d.text((805,y+185),'Voice bubble',font=F(INTER,28,True),fill=(30,30,30,a),anchor='mm')
    return over(fr,im)

def fx16(fr,i,t,p):  # Comic hit
    m=mask(i); fx,fy,fw=face(i); inv=p<0.14
    yy,xx=np.mgrid[0:H:2,0:W:2]; ang=np.arctan2(yy-fy,xx-fx); rnd=np.random.default_rng(5).random(180)
    ray=(rnd[((ang+math.pi)/(2*math.pi)*180).astype(int)%180]>0.45)&(np.hypot(yy-fy,xx-fx)>fw*0.9*(1+rnd[((ang+math.pi)/(2*math.pi)*180).astype(int)%180]))
    ray=cv2.resize(ray.astype(np.uint8),(W,H),interpolation=cv2.INTER_NEAREST).astype(bool)
    bgc,lc=((10,10,10),(250,250,245)) if inv else ((250,250,245),(10,10,10))
    bg=np.where(ray[...,None],np.array(lc),np.array(bgc)).astype(np.uint8)
    g=cv2.cvtColor(fr,cv2.COLOR_RGB2GRAY); g=cv2.equalizeHist(g)
    ht=halftone(g,7); bw=np.where((g<70)[...,None],np.array((10,10,10)),ht).astype(np.uint8)
    if inv: bw=255-bw
    out=keep_person(bg,bw,m); im=L(); d=ImageDraw.Draw(im); s=1+0.4*(1-eo(p/0.15)); f=F(ANTON,int(430*s))
    d.text((540,1700),'HIT!',font=f,fill=(250,250,245) if not inv else (10,10,10),anchor='mm',stroke_width=16,stroke_fill=(10,10,10) if not inv else (250,250,245))
    k=1-cl((p-0.85)/0.15); out=over(out,im); return (out*k+fr*(1-k)).astype(np.uint8)

def fx17(fr,i,t,p):  # Vertigo zoom
    # dolly zoom: the room pushes in around the face while the person stays the same size (the hole behind them is the clean plate)
    m=mask(i); fx,fy,fw=face(i); z=1+0.45*(ease(p/0.8) if p<0.8 else 1-ease((p-0.8)/0.2))
    if z<1.002: return fr
    bg=cv2.warpAffine(room_layer(fr,m),np.float32([[z,0,fx*(1-z)],[0,z,fy*(1-z)]]),(W,H),flags=cv2.INTER_CUBIC)
    return keep_person(bg,fr,m)

_paper=None
def paper_layout():
    global _paper
    if _paper is None:
        ink=(24,22,20); im=Image.new('RGB',(W,H),(239,233,220)); d=ImageDraw.Draw(im)
        d.text((540,150),'The Daily Build',font=F(PLAY,112),fill=ink,anchor='mm')
        for x in (40,W-230): rr(d,(x,100,x+190,200),4,outline=ink,width=2)
        d.text((135,135),'LATE EDITION',font=F(MONO,16),fill=ink,anchor='mm'); d.text((135,168),'ONE PHONE CLIP',font=F(MONO,16),fill=ink,anchor='mm')
        d.text((W-135,135),'PRICE: FREE',font=F(MONO,16),fill=ink,anchor='mm'); d.text((W-135,168),'OPEN SOURCE',font=F(MONO,16),fill=ink,anchor='mm')
        d.line((40,232,W-40,232),fill=ink,width=4); d.line((40,242,W-40,242),fill=ink,width=1)
        d.text((540,264),'TUESDAY, DECEMBER 1, 2026  ·  VOL. 20  ·  STUDIO EDITION',font=F(MONO,18),fill=ink,anchor='mm')
        d.line((40,286,W-40,286),fill=ink,width=1)
        d.text((540,380),'20 VIDEO EFFECTS',font=F(PLAY,124),fill=ink,anchor='mm')
        d.text((540,490),'in 20 seconds, all built with Claude.',font=F(PLAYI,62),fill=ink,anchor='mm')
        d.line((40,550,W-40,550),fill=ink,width=2)
        filler='Every effect in this reel lands on the word that names it. One phone take, no reshoots, cut and built by an agent. '*6
        def col(x,y0,y1,w):
            words=filler.split(); line=''; y=y0
            for wd in words:
                if d.textlength(line+wd+' ',font=F(INTER,21))>w: d.text((x,y),line,font=F(INTER,21),fill=(70,66,60)); y+=27; line=''
                if y>y1: return
                line+=wd+' '
        d.text((50,575),'The Lede',font=F(PLAY,34),fill=ink); col(50,625,1700,200)
        d.text((W-250,575),'The side',font=F(PLAY,34),fill=ink); col(W-250,625,1100,200)
        rr(d,(W-250,1130,W-50,1700),4,outline=ink,width=2); d.text((W-150,1160),'In the numbers',font=F(PLAY,26),fill=ink,anchor='mm')
        for k,(n,l) in enumerate(((str(len(ORDER)),'effects'),('1','phone clip'),(str(NFR),'frames'),(str(int(round(DUR))),'seconds'))):
            d.text((W-150,1230+k*115),n,font=F(DMS,64),fill=ink,anchor='mm'); d.text((W-150,1275+k*115),l,font=F(MONO,18),fill=ink,anchor='mm')
        d.text((540,1745),'Pictured: one take, twenty effects.',font=F(PLAYI,28),fill=ink,anchor='mm')
        d.line((40,1790,W-40,1790),fill=ink,width=2); d.text((540,1830),'1,298 LINES OF CODE  ·  COMMENT BUILD',font=F(MONO,22),fill=ink,anchor='mm')
        _paper=np.array(im)
    return _paper
def front(fr,i):
    out=paper_layout().copy(); fx,fy,fw=face(i); x0,y0,x1,y1=270,590,810,1720
    s=(y1-y0)/(x1-x0); cw=fw*3.6; ch=cw*s; cx0=int(cl(fx-cw/2,0,W-cw)); cy0=int(cl(fy-ch*0.35,0,H-ch))
    crop=cv2.resize(fr[cy0:cy0+int(ch),cx0:cx0+int(cw)],(x1-x0,y1-y0)); g=cv2.cvtColor(crop,cv2.COLOR_RGB2GRAY)
    out[y0:y1,x0:x1]=halftone(cv2.equalizeHist(g),6,(24,22,20),(239,233,220)); cv2.rectangle(out,(x0,y0),(x1,y1),(24,22,20),3)
    return out
def fx18(fr,i,t,p):  # Front page
    k=eo(p/0.12); out=front(fr,i)
    if k<1:   # it drops in, slightly rotated
        M=cv2.getRotationMatrix2D((540,960),6*(1-k),1+0.25*(1-k)); out=cv2.warpAffine(out,M,(W,H),borderValue=(0,0,0)); 
        a=cv2.warpAffine(np.ones((H,W),np.float32),M,(W,H))*k; return keep_person(fr,out,a)
    return out
_rip={}
def fx19(fr,i,t,p):  # Paper rip
    if 'pg' not in _rip:
        i0=int(round(S[19]*FPS)); _rip['pg']=None
    pg=front(fr,i); k=ease(cl((p-0.1)/0.85))**1.6
    rng=np.random.default_rng(11); ys=np.arange(0,H+40,40); xs=540+np.cumsum(rng.normal(0,18,len(ys))); xs=xs-xs.mean()+540
    left=np.zeros((H,W),np.uint8); pts=np.array([[0,0]]+[[int(x),int(y)] for x,y in zip(xs,ys)]+[[0,H]],np.int32); cv2.fillPoly(left,[pts],1)
    right=1-left; out=fr.astype(np.float32)
    for half,sgn in ((left,-1),(right,1)):
        M=cv2.getRotationMatrix2D((540+sgn*300,H),-sgn*9*k,1); M[0,2]+=sgn*560*k
        w=cv2.warpAffine(pg,M,(W,H)); a=cv2.warpAffine(half.astype(np.float32),M,(W,H))
        edge=cv2.dilate(a,np.ones((9,9),np.uint8))-a
        out=out*(1-a[...,None])+w*a[...,None]; out=out*(1-edge[...,None])+np.array([250,248,240])*edge[...,None]
    return out.astype(np.uint8)

_dust={}
def fx20(fr,i,t,p):  # Dust away
    # the person turns to dust from the bottom up (head last) and blows away up and to the right, leaving the clean plate (the empty chair)
    m=mask(i)
    if 'pts' not in _dust:
        rng=np.random.default_rng(2); ys,xs=np.where(m[::2,::2]>0.5); ys,xs=ys*2,xs*2; top=int(ys.min()) if len(ys) else 0
        fine=cv2.resize(rng.random((H//4,W//4)).astype(np.float32),(W,H),interpolation=cv2.INTER_NEAREST); coarse=cv2.resize(rng.random((H//14,W//14)).astype(np.float32),(W,H))
        yy=np.arange(H,dtype=np.float32)[:,None]; field=(0.68*((H-yy)/(H-top+1))+0.32*(0.5*fine+0.5*coarse)).astype(np.float32)
        sel=rng.choice(len(xs),min(60000,len(xs)),replace=False); ys,xs=ys[sel],xs[sel]
        _dust.update(pts=(xs,ys),v=field[ys,xs],field=field,vel=np.stack([rng.normal(170,95,len(xs)),rng.normal(-270,90,len(xs))],1),tone=rng.uniform(0.25,0.7,(len(xs),1)).astype(np.float32))
    q=1.2*max(0.0,(p-0.16)/0.72)**1.3       # the body is gone by about 0.8 of the effect; q keeps running so the last dust clears before the end
    keepm=m*(_dust['field']>=q)
    out=keep_person(room_layer(fr,m),fr,cv2.GaussianBlur(keepm,(0,0),1.2))
    xs,ys=_dust['pts']; age=(q-_dust['v'])*3.0; live=(age>0)&(age<1.3)
    wob=np.sin(ys*0.05+age*5)*14*age
    px=(xs+_dust['vel'][:,0]*age+wob).astype(int); py=(ys+_dust['vel'][:,1]*age*(0.6+0.4*age)).astype(int); ok=live&(px>=0)&(px<W-2)&(py>=0)&(py<H-2)
    tone=_dust['tone'][ok]; col=fr[ys[ok],xs[ok]].astype(np.float32)*(1-tone)+np.array([226,188,160],np.float32)*tone   # warm the dust so a dark shirt still shows on a dark chair
    al=np.clip(1.3-age[ok]/1.3,0,1)[:,None]
    for dy in range(2):
        for dx in range(2):
            out[py[ok]+dy,px[ok]+dx]=(out[py[ok]+dy,px[ok]+dx]*(1-al)+col*al).astype(np.uint8)
    return out

# Presenter flicker (Will 12-11, Studio reference 11 at 22.18 s): the person flickers and the room does not. Four frames from the start of the
# effect: gone (the clean plate where they were), their cut-out in negative, gone, negative; from the fifth frame they are back. Ported from
# Pheme's shutter.py (12-04: a negative inside the person mask) and the 11-25 Studio ad's flick (Will 11-26: the flicker stays in the presenter)
FLICK=('gone','negative','gone','negative'); FLICK_NEG=('negative','normal','negative','normal')  # FLICK_NEG: mode 'negative' on a placement (Will 12-11 20:25 PT), never the plate
MODE={(NUM[x['id']],float(x['start'])):x.get('mode') for x in PLACED}
def fx21(fr,i,t,p):  # Presenter flicker
    j=i-(f:=math.floor(S[21]*FPS))-(f/FPS<S[21]); seq=FLICK_NEG if MODE.get((21,S[21]))=='negative' else FLICK  # from the first frame that draws (frame(): S<=t), so a start between frames keeps all four (take 2 v6, 21.18 s)
    if not 0<=j<len(seq) or seq[j]=='normal': return fr
    m=mask(i)
    if seq[j]=='gone': return INK.keep(room_layer(fr,m),fr,i)
    a=cv2.GaussianBlur(m,(0,0),1.0)[...,None]; return INK.keep((fr*(1-a)+(255-fr.astype(np.float32))*a).astype(np.uint8),fr,i)
FX={1:fx1,2:fx2,3:fx3,4:fx4,5:fx5,6:fx6,7:fx7,8:fx8,9:fx9,10:fx10,11:fx11,12:fx12,13:fx13,14:fx14,15:fx15,16:fx16,17:fx17,18:fx18,19:fx19,20:fx20,21:fx21}

def frame(fr,i):
    t=i/FPS; out=fr
    for k,w in MANY.items():
        for s,e in w:
            if s<=t<e: S[k],E[k]=s,e
    act=[k for k in S if S[k]<=t<(E[k]+(0.3 if k==11 else 0))]
    if 11 in act and 12 in act: act=[12] if t>E[11]+0.15 else [11]
    for k in act[-1:]:
        p=(t-S[k])/max(1e-3,E[k]-S[k]); out=FX[k](out,min(i,len(MASKS)-1),t,min(p,1.0))
    out=cta(out,t)
    ttl=intro(t)
    if ttl is not None: out=over(out,ttl)
    hide=any(k in FULLSCREEN for k in act) or (19 in act and (t-S[19])/max(1e-3,E[19]-S[19])<0.45)
    pn=None if hide else panel(t)
    if pn is not None: out=over(out,pn)
    return out

def render(a,b,outp):
    import subprocess
    dec=subprocess.Popen(['ffmpeg','-v','error','-i',SRC,'-vf',f'trim=start_frame={a},setpts=PTS-STARTPTS,scale={W}:{H}:flags=bicubic+accurate_rnd+full_chroma_int,format=rgb24','-f','rawvideo','-'],stdout=subprocess.PIPE,bufsize=10**8); n=W*H*3 # read with exact rounding: OpenCV's YUV to RGB lost about half a luma level a pass (row 6386e5e6); setparams below tags the frames, as ffmpeg 8 encodes tags from them
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',outp],stdin=subprocess.PIPE)
    for i in range(a,b):
        buf=dec.stdout.read(n)
        if len(buf)<n: break
        enc.stdin.write(np.ascontiguousarray(frame(np.frombuffer(buf,np.uint8).reshape(H,W,3).copy(),i)).tobytes())
        if i%50==0: print('frame',i,'of',b,flush=True)
    dec.stdout.close(); dec.kill(); dec.wait()
    enc.stdin.close(); enc.wait()
    if enc.returncode: raise SystemExit('ffmpeg failed')

def still(t,outp):
    i=int(round(t*FPS)); cap=cv2.VideoCapture(SRC); cap.set(cv2.CAP_PROP_POS_FRAMES,i); ok,b=cap.read()
    if b.shape[1]!=W or b.shape[0]!=H: b=cv2.resize(b,(W,H))
    Image.fromarray(frame(cv2.cvtColor(b,cv2.COLOR_BGR2RGB),i)).save(outp)
