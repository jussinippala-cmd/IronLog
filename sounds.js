// ═══════════════════════════════════════════════════════════════════
// REST-OVER SOUNDS — made by calculation, no recordings. The app plays these
// directly; the phone's own alarm plays the same ones from files, so run
// `npm run sounds` after changing anything here. The first one is the default.
// ═══════════════════════════════════════════════════════════════════
const REST_SOUNDS=['bell','countdown','whistle','guitar','marimba'];
const SOUND_RATE=44100;

function renderRestSound(id){
  const R=SOUND_RATE,TAU=2*Math.PI;
  let seed=7;
  const noise=()=>{seed=(seed*16807)%2147483647;return seed/1073741823.5-1;}; // same every time
  const silence=secs=>new Float32Array(Math.ceil(secs*R));
  const add=(out,at,len,f)=>{
    const first=Math.round(at*R),n=Math.round(len*R);
    for(let i=0;i<n&&first+i<out.length;i++){
      const s=i/R;
      out[first+i]+=f(s)*Math.min(1,s/.002,(len-s)/.02);
    }
  };
  // Something hit once. modes: [multiple of the pitch, strength, decay in seconds]
  const struck=(out,at,len,hz,modes,hit)=>add(out,at,len,s=>
    modes.reduce((v,[m,a,d])=>v+a*Math.exp(-s/d)*Math.sin(TAU*hz*m*s),0)+hit*noise()*Math.exp(-s/.006));

  const make={
    countdown(){
      const out=silence(1.4);
      const tone=(at,len,hz)=>add(out,at,len,s=>Math.sin(TAU*hz*s)+.4*Math.sin(TAU*hz*2*s)+.25*Math.sin(TAU*hz*3*s));
      tone(0,.13,880);tone(.36,.13,880);tone(.72,.65,1760);
      return out;
    },
    // Three chambers sounding at once, breath noise and a short echo
    whistle(){
      const out=silence(1.45),tones=[[2050,1],[2310,.8],[2590,.55]];
      for(const[at,len]of[[0,.22],[.32,.85]]){
        const phase=tones.map(()=>0),w=TAU*tones[0][0]/R,q=.965;
        let drift=0,b1=0,b2=0;
        add(out,at,len,s=>{
          drift+=.0008*(noise()-drift);
          const blow=Math.min(1,s/.03)*Math.min(1,(len-s)/.05);
          const bend=.93+.07*Math.min(1,s/.035)-.05*Math.max(0,1-(len-s)/.05);
          let v=0;
          tones.forEach(([hz,a],k)=>{
            phase[k]+=TAU*hz*bend*(1+drift*.03)/R;
            v+=a*(Math.sin(phase[k])+.22*Math.sin(2*phase[k])+.1*Math.sin(3*phase[k]));
          });
          const breath=noise()*.09+2*q*Math.cos(w)*b1-q*q*b2;
          b2=b1;b1=breath;
          return blow*(v+.9*breath+.1*noise());
        });
      }
      for(const[delay,gain]of[[.031,.22],[.053,.15],[.089,.09]]){
        const k=Math.round(delay*R);
        for(let i=out.length-1;i>=k;i--)out[i]+=gain*out[i-k];
      }
      return out;
    },
    bell(){
      const out=silence(2.15),modes=[[1,.7,.9],[2,.8,.6],[2.4,.5,.5],[3,.45,.35],[4.5,.4,.2],[6.7,.3,.09]];
      struck(out,0,.9,740,modes,.5);struck(out,.32,1.8,740,modes,.5);
      return out;
    },
    // Own riff, not from any song: plucked strings through distortion
    guitar(){
      const out=silence(2.05);
      const pluck=(at,len,hz,ring)=>{
        const n=Math.round(R/hz),string=Array.from({length:n},noise);
        let i=0;
        add(out,at,len,()=>{const k=i++%n,v=string[k];string[k]=(v+string[(k+1)%n])/2*ring;return v;});
      };
      const chord=(at,len,hz,ring)=>[hz,hz*1.5,hz*2].forEach(h=>pluck(at,len,h,ring));
      chord(0,.12,164.8,.97);chord(.15,.12,164.8,.97);chord(.3,.26,293.7,.998);chord(.6,.12,246.9,.98);chord(.75,1.25,164.8,.9995);
      let y=0;
      return out.map(v=>{y+=.45*(Math.tanh(v*7)-y);return y;});
    },
    marimba(){
      const out=silence(1.6),modes=[[1,1,.28],[3.93,.45,.07],[9.2,.2,.03]];
      [[0,784],[.13,988],[.26,1175],[.39,1568],[.65,1175],[.78,1568]].forEach(([at,hz])=>struck(out,at,.8,hz,modes,.15));
      return out;
    }
  };
  const out=make[id]();
  const peak=out.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  return out.map(v=>v/peak*.9);
}

if(typeof module!=='undefined'&&module.exports)module.exports={REST_SOUNDS,SOUND_RATE,renderRestSound};
