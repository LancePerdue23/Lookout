// node film.test.cjs: finds the repeat in made-up wallpapers. Nothing is recorded.
const assert=require('assert'),{findEnd}=require('./film.cjs')
// Feeds a difference curve frame by frame, as the recorder does. Returns the length it settles on, or 0.
const run=(f,fps=15)=>{const s=[];let sum=0,end=0;for(let at=1800;at<(end||40000)-1500;at+=1000/fps){s.push([at,f(at)]);sum+=f(at);end=findEnd(s,sum/s.length,8000,40000,1500)||end}return Math.round(end)}
const near=(got,want)=>assert(Math.abs(got-want)<=150,got+' is not near '+want)
const wave=(period,floor,top)=>at=>floor+(top-floor)*Math.abs(Math.sin(Math.PI*at/period))
near(run(wave(5750,.1,2)),11500)      // a short clip: two rounds
near(run(wave(3900,.18,.45)),11700)   // faint movement
near(run(wave(5870,1.4,3.8)),11740)   // repeats under random sparks
near(run(wave(14000,.1,3)),28000)     // too late to fade in the first round
assert.equal(run(at=>4*(1-Math.exp(-at/3000))),0) // smoke that only drifts away
assert.equal(run(at=>4+.6*Math.sin(at/900)),0)    // random movement
assert.equal(run(()=>0),0)                        // nothing moves
console.log('ok')
