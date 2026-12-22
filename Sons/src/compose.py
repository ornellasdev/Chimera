"""Four earcons for Chimera. Original synthesis at 48 kHz, no audio samples."""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
from scipy.io.wavfile import write
from pathlib import Path
import math
out=Path(__file__).resolve().parents[2]/'Chimera'/'Sons'
S=48000
w=2*np.pi
rng=np.random.default_rng(1519)
def f(note):
    return 440*2**((note-69)/12)
def tspan(length):
    return np.arange(round(length*S))/S
def low(x,cut): return sosfilt(butter(2,cut,fs=S,btype='low',output='sos'),x,axis=0)
def high(x,cut): return sosfilt(butter(2,cut,fs=S,btype='high',output='sos'),x,axis=0)
def norm(x): return x/(1e-12+np.sqrt(np.mean(x**2)))
def band_noise(t,lo,hi):
    return norm(sosfilt(butter(3,[lo,hi],btype='bandpass',fs=S,output='sos'),rng.normal(size=len(t))))
def aenv(t,a,d):
    return (1.-np.exp(-t/a))*np.exp(-t/d)
def softstep(x):
    return .5-.5*np.cos(np.pi*np.clip(x,0,1))
def pan(x,p):
    p=(p+1)*np.pi/4
    return np.stack([x*np.cos(p),x*np.sin(p)],-1)
def add(yy,t0,x,p=0):
    i=int(round(t0*S))
    if x.ndim==1: x=pan(x,p)
    m=min(len(x),len(yy)-i)
    if m>0: yy[i:i+m]+=x[:m]
def buf(sec):return np.zeros((round(S*sec),2))
def room(x,rt,mix,roll=6800):
    # Diffuse stereo late field, fast-decaying highs. Early reflections are asymmetric.
    t=tspan(rt*1.12)
    b=x.copy()
    for c in [0,1]:
        v=x[:,c]*.63+x[:,1-c]*.37
        tail=np.zeros_like(t)
        for l,h,d,k in [(180,950,1,.5),(950,2800,.97,.7),(2800,roll,.55,.37)]:
            seed=rng.standard_normal(len(t))
            tail+=sosfilt(butter(2,[l,h],fs=S,btype='bandpass',output='sos'),seed)*np.exp(-6.9*t/(rt*d))*k
        tail*=softstep((t-.010)/(.011+.032*rt))
        tail*=.83/np.linalg.norm(tail)
        for dt,amount in zip([.011,.018,.032,.047,.061,.075,.097],[.19,-.14,.13,.105,-.09,-.074,.069]):
            ii=round((dt+rng.uniform(-.003,.003))*S)
            if ii<len(t): tail[ii]+=amount
        b[:,c]+=mix*fftconvolve(v,tail)[:len(v)]
    return b

def chat():
    # Pair of rounded elastic pops, neither a spoken alert nor a hard tick.
    a=buf(.38)
    for i,(at,n,g,d) in enumerate([(.003,73,.74,.038),(.098,78,1.,.053)]):
        t=tspan(.278)
        freq=f(n)
        q=w*freq*(t-.26*.012*(1-np.exp(-t/.012))-.035*t*t)
        tone=np.sin(q+.34*np.sin(2*q)*np.exp(-t/.014))
        tone+=.20*np.sin(q*2.007+.52)*np.exp(-t/.03)
        tone+=.105*np.sin(.50*q)
        amp=softstep(t/.005)*np.exp(-t/d)
        tone*=amp
        tone+=.043*band_noise(t,1800,3900)*aenv(t,.00065,.005)
        add(a,at,tone*g,(-.095,.095)[i])
    return room(a,.24,.105,4500)
def general():
    # Single warm muted mallet. A hollow attack, a quiet fifth and a tapered decay.
    a=buf(.78)
    t=tspan(.776)
    root=f(66)
    for ratio,amp,dec,attack,loc in [(1,.83,.148,.003,-.02),(1.502,.35,.132,.009,.13),(2.0,.21,.078,.0015,-.14),(2.997,.09,.056,.0019,.02),(4.12,.051,.026,.0009,.12),(5.38,.021,.014,.001,-.16),(.5,.25,.083,.003,0)]:
        phase=w*root*ratio*(t+.083*.008*(1-np.exp(-t/.008))-.012*t*t)
        add(a,.002,amp*np.sin(phase+ratio*.185)*aenv(t,attack,dec),loc)
    add(a,.001,.12*band_noise(t,740,1880)*aenv(t,.0007,.008))
    return room(a,.52,.22,4700)

def glass(a,at,n,g,dec,p,ice=1,body=1):
    # A small struck crystal: tuned body, inharmonic partials, a softly detuned rim.
    t=tspan(min(9*dec,len(a)/S-at))
    hz=f(n)
    ratios=[(.50,.27*body,.74),(1,1,1),(1.0021,.23,.84),(2.002,.24,.73),(2.999,.081,.44),(3.92,.085*ice,.31),(5.468,.052*ice,.17),(6.77,.034*ice,.12),(8.004,.023*ice,.09)]
    for i,(q,v,k) in enumerate(ratios):
        if q*hz>10200: continue
        phase=w*hz*q*(t+.004*.004*(1-np.exp(-t/.004)))+(.22 if i<3 else rng.random()*w)
        x=np.sin(phase)*aenv(t,.0024 if i<4 else .0006,dec*k)
        if i>=3: x*=.9+.1*np.cos(t*(29+i))
        add(a,at,x*g*v,(-p*.65+.24 if i==2 else np.clip(p+rng.uniform(-.06,.06),-.92,.92)))
    add(a,at,g*.022*band_noise(t,2900,7300)*aenv(t,.001,.010),p)
def halo(a,at,notes,g,dec,attack=.045):
    # Choir-like, deliberately soft. No sample or sampled impulse responses.
    t=tspan(min(len(a)/S-at,dec*8))
    for i,(n,amount) in enumerate(notes):
        for cents,loc in [(-7,-.70),(0,.03),(6,.69)]:
            hz=f(n)*2**(cents/1200)
            ph=w*hz*t+.055*np.sin((4.4+i*.085)*w*t)+rng.random()*w
            x=(np.sin(ph)+.16*np.sin(2*ph+.6)+.052*np.sin(3*ph+.9)+.026*np.sin(4*ph))
            env=aenv(t,attack,dec)*(.93+.07*np.cos(w*2.6*t+i))
            add(a,at,x*env*amount*g*.51,loc)
def breath(a,end,at,g,pitch,dec=.065):
    t=tspan(min(len(a)/S-at,end-at+8*dec))
    lead=end-at
    for p in [-.8,.8]:
        env=softstep(t/lead)**1.65*np.exp(-np.maximum(t-lead,0)/dec)
        x=band_noise(t,1400,5600)*.04+band_noise(t,4200,9200)*.018+band_noise(t,380,980)*.14
        add(a,at,g*x*env,p)
    # Tiny reversed shimmer.
    for ix,n in enumerate(pitch):
        x=(np.sin(w*(f(n)*t)+.33*np.sin(w*t*4))+.23*np.sin(2*w*f(n)*t))
        env=softstep(t/lead)**(2+ix*.2)*np.exp(-np.maximum(t-lead,0)/(.62*dec))
        add(a,at,g*x*env*.32,(-1)**ix*.48)
def bloom(a,at,n,g):
    t=tspan(min(1.2,len(a)/S-at))
    hz=f(n)
    q=w*hz*(t+.43*.021*(1-np.exp(-t/.021)))
    x=np.sin(q)+.28*np.sin(q*2+.2)+.13*np.sin(3*q+.34)
    add(a,at,g*x*aenv(t,.005,.176))
    add(a,at,g*.29*band_noise(t,80,310)*aenv(t,.005,.052))
def glitter(a,seq,g=1):
    for i,(at,n,amp) in enumerate(seq):
        p=(.34+.47*rng.random())*(-1)**i
        t=tspan(min(.81,len(a)/S-at))
        d=rng.uniform(.049,.106)
        ph=w*f(n)*(1+rng.uniform(-.0008,.0008))*t
        x=np.sin(ph)+.22*np.sin(2.001*ph+.36)*np.exp(-t/.075)+.11*np.sin(3.32*ph)*np.exp(-t/.021)
        add(a,at,g*amp*x*aenv(t,.0035,d),p)
def magic(full):
    # An ascending D add9 gesture resolving on A. A second crown resolves to D in the platinum version.
    a=buf(3.48 if full else 2.32)
    mist=np.zeros_like(a)
    breath(mist,.354,.001,.46,[69,76,81],.092)
    bloom(a,.014,50,.26)
    for at,n,g,d,p in [(.012,62,.72,.175,-.12),(.098,69,.58,.155,-.29),(.173,76,.434,.138,-.06),(.229,78,.37,.16,.27),(.356,81,.76,.296,.03)]:
        glass(a,at,n,g,d,p)
    # A harp gliss behind the last chime and a soft impact on its downbeat.
    for i,n in enumerate([50,57,62,66,69,74]):
        glass(a,.285+.015*i,n,.126+.015*i,.21,.45-i*.13,.38)
    bloom(a,.354,50,.74)
    glass(a,.368,69,.27,.31,-.23,.84)
    glass(a,.386,74,.26,.24,.19,.74)
    halo(mist,.263,[(50,.78),(57,.30),(62,.55),(66,.38),(69,.53),(74,.28),(76,.14)],.38,.42)
    glitter(a,[(.054,86,.063),(.12,93,.036),(.206,88,.051),(.254,90,.046),(.321,93,.049),
               (.388,93,.113),(.439,98,.071),(.51,90,.091),(.577,93,.058),(.651,86,.074),
               (.725,88,.034),(.818,81,.054),(.888,98,.031),(.996,93,.025),(1.142,86,.017)])
    if full:
        # A broader second rising response in B minor and a luminous D6/9 chord.
        for at,n,g,d,p in [(.625,78,.39,.19,-.28),(.761,83,.53,.20,.22),(.90,85,.40,.14,-.19),(1.106,86,.57,.365,.13)]:
            glass(a,at,n,g,d,p,1.20,1.10)
        halo(mist,.614,[(47,.61),(54,.39),(62,.41),(66,.35),(71,.29),(74,.33)],.46,.23)
        breath(mist,1.106,.685,.72,[62,69,74,78,81],.118)
        for i,n in enumerate([45,52,57,61,64,69,76,81]):
            glass(a,.954+i*.017,n,.095,.16,-.54+.14*i,.72)
        bloom(a,1.105,38,1.02)
        halo(mist,1.073,[(38,.56),(50,.57),(57,.40),(62,.53),(66,.39),(69,.47),(74,.21),(83,.12)],.53,.54,.042)
        for i,(n,g) in enumerate([(50,.45),(57,.28),(62,.42),(66,.26),(69,.30),(74,.55),(81,.126)]):
            glass(a,1.103+i*.006,n,g,.36,-.27+.062*i,.85)
        glitter(a,[(1.13,93,.13),(1.18,100,.054),(1.25,98,.095),(1.29,90,.083),(1.353,95,.07),(1.42,93,.063),
                   (1.50,90,.071),(1.572,86,.10),(1.66,100,.043),(1.79,93,.051),(1.91,98,.029),(2.075,86,.04),(2.222,93,.018)])
    wet=room(a,1.64 if full else 1.39,.26,8100)
    for i,(dt,g) in enumerate([(.137,.078),(.234,.056),(.412,.031)]):
        add(wet,dt,low(a[:,::-1] if i%2==0 else a,4350)*g)
    return wet+room(mist,2.14 if full else 1.73,.40,6100)
def render(name,x,peak,fade):
    x=high(low(x,15200),46)
    x*=softstep(tspan(len(x)/S)/.001)[:,None]*softstep(tspan(len(x)/S)[::-1]/fade)[:,None]
    # Gentle soft saturation on the largest transients.
    x=np.tanh(x*1.0/np.max(abs(x)))
    x=x*(10**(peak/20))/np.max(np.abs(resample_poly(x,4,1,axis=0)))
    print(name,len(x)/S,'dB rms',20*np.log10(np.mean(x**2)**.5),'corr',np.corrcoef(x.T)[0,1])
    dither=rng.uniform(-.5,.5,x.shape)+rng.uniform(-.5,.5,x.shape)
    pcm=np.round(32765*x+dither).astype(np.int16)
    pcm[[0,-1]]=0
    write(out/'WAV'/f'{name}.wav',S,pcm)
for name,sound,pk,fade in [('chat',chat(),-8,.071),('geral',general(),-8,.14),('conquista',magic(False),-5,.44),('platina',magic(True),-5,.50)]: render(name,sound,pk,fade)
