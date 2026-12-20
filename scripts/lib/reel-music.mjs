// Generated (copyright-free) music beds for the news Reels. Used by reel.mjs and for the admin listen samples.
// musicExpr(style, { total, intro, starts }) → an ffmpeg aevalsrc expression (mono). starts = when each story begins (s).
export const MUSIC_STYLES = {
  breaking: 'Breaking — urgent news-channel beat',
  calm: 'Calm — soft pad and gentle tick',
  upbeat: 'Upbeat — bright, positive pop beat',
  dramatic: 'Dramatic — slow heavy drums and deep strings',
  none: 'No music',
};
const hits = (starts, amp, f, dec) => starts.map(s => `gte(t,${s})*${amp}*sin(2*PI*${f}*(t-${s}))*exp(-${dec}*(t-${s}))`).join('+') || '0';
const noiseHits = (starts, amp, dec) => starts.map(s => `gte(t,${s})*${amp}*(random(1)-0.5)*exp(-${dec}*(t-${s}))`).join('+') || '0';
export function musicExpr(style, { total = 30, intro = 2.6, starts = [] } = {}) {
  if (style === 'calm') {
    const pad = `0.05*(sin(2*PI*if(lt(mod(t,8),4),110,98)*t)+0.8*sin(2*PI*if(lt(mod(t,8),4),164.81,146.83)*t)+0.7*sin(2*PI*if(lt(mod(t,8),4),220,196)*t))*(0.75+0.25*sin(2*PI*0.5*t))`;
    const tick = `0.12*sin(2*PI*1800*t)*exp(-60*mod(t,0.5))+0.2*sin(2*PI*58*t)*exp(-14*mod(t,1))`;
    return `2.2*(${pad}+${tick})`;
  }
  if (style === 'upbeat') {
    const b = 60 / 120, bar = 4 * b;
    const root = `if(lt(mod(t,${4 * bar}),${bar}),65.41,if(lt(mod(t,${4 * bar}),${2 * bar}),98,if(lt(mod(t,${4 * bar}),${3 * bar}),110,87.31)))`;   // C G Am F
    const kick = `0.5*sin(2*PI*55*mod(t,${b}))*exp(-11*mod(t,${b}))`;
    const hat = `0.06*(random(0)-0.5)*exp(-70*mod(t-${b / 2},${b}))`;
    const bass = `0.14*(sin(2*PI*${root}*t)+0.4*sin(4*PI*${root}*t))*exp(-6*mod(t,${b / 2}))`;
    const pluck = `0.05*sin(2*PI*${root}*if(lt(mod(t,${b}),${b / 3}),4,if(lt(mod(t,${b}),${2 * b / 3}),5,6))*t)*exp(-9*mod(t,${b / 3}))`;
    const chord = `0.035*(sin(8*PI*${root}*t)+sin(8*PI*${root}*1.2599*t)+sin(8*PI*${root}*1.4983*t))`;
    return `${kick}+${hat}+${bass}+${pluck}+${chord}+${hits(starts, 0.25, 70, 6)}`;
  }
  if (style === 'dramatic') {
    const b = 60 / 70;
    const boom = `0.6*sin(2*PI*40*mod(t,${2 * b}))*exp(-3.5*mod(t,${2 * b}))+0.25*sin(2*PI*48*mod(t-${b},${2 * b}))*exp(-6*mod(t-${b},${2 * b}))*gte(t,${b})`;
    const root = `if(lt(mod(t,16),8),55,51.91)`;
    const strings = `0.045*(sin(2*PI*${root}*2*t)+sin(2*PI*${root}*2.006*t)+sin(2*PI*${root}*2.378*t)+sin(2*PI*${root}*2.996*t))*(0.6+0.4*sin(2*PI*0.125*t))`;
    const drone = `0.1*sin(2*PI*${root}*t)`;
    return `${boom}+${strings}+${drone}+${hits(starts, 0.5, 36, 3)}+${noiseHits(starts, 0.2, 8)}`;
  }
  // breaking (default): 128 BPM kick, ticking clock, pulsing bass, tense minor stabs, an impact hit on every story
  const b = 60 / 128, bar = 8 * b;
  const root = `if(lt(mod(t,${bar}),${2 * b}),55,if(lt(mod(t,${bar}),${4 * b}),43.65,if(lt(mod(t,${bar}),${6 * b}),49,41.2)))`;
  const kick = `0.55*sin(2*PI*52*mod(t,${b}))*exp(-9*mod(t,${b}))`;
  const tick = `0.07*(random(0)-0.5)*exp(-90*mod(t,${b / 4}))+0.05*sin(2*PI*2400*t)*exp(-120*mod(t,${b}))`;
  const bass = `0.16*(sin(2*PI*${root}*t)+0.5*sin(4*PI*${root}*t)+0.33*sin(6*PI*${root}*t))*exp(-5*mod(t,${b / 2}))`;
  const stab = `0.07*(sin(8*PI*${root}*t)+sin(8*PI*${root}*1.1892*t)+sin(8*PI*${root}*1.4983*t))*exp(-4*mod(t,${2 * b}))`;
  const rise = `0.04*sin(2*PI*(300+500*t/${intro})*t)*lt(t,${intro})*t/${intro}`;
  return `${kick}+${tick}+${bass}+${stab}+${hits(starts, 0.5, 42, 4)}+${noiseHits(starts, 0.25, 12)}+${rise}`;
}
export const MUSIC_FILTER = 'highpass=f=30,lowpass=f=8000,acompressor=threshold=0.25:ratio=3';
