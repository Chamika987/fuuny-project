const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = canvas.width = innerWidth, H = canvas.height = innerHeight;
const DPR = Math.max(1, window.devicePixelRatio || 1);
canvas.width = W * DPR; canvas.height = H * DPR;
canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
ctx.scale(DPR, DPR);

window.addEventListener('resize', ()=>{
  W = canvas.width = innerWidth; H = canvas.height = innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(DPR,0,0,DPR,0,0);
});

// State
let running = false;
let lastT = performance.now()/1000;
let t = 0;
const particles = [];
const portal = { x: W/2, y: H/2, r: Math.min(W,H)*0.18, open:0, spin:0 };
const hero = {
  // initial off-screen; will be positioned to portal when emerged
  x: W + 200, y: H/2, vx: 0, vy: 0, ang: 0,
  emerged: 0, // 0 hidden => 1 visible
  flightProgress: 0, // 0..1 across a flight path
  capePts: [], // for cape physics
  active: false
};

// util
const rand = (a,b)=> Math.random()*(b-a)+a;
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }

// particle system
function spawnParticle(x,y,hue,spread=1){
  particles.push({
    x,y,
    vx: rand(-0.5,0.5)*spread*6,
    vy: rand(-1.8,-0.2)*spread*6,
    life: rand(0.5,1.6),
    age: 0,
    size: rand(1,3),
    hue: hue || rand(180,270)
  });
}

// draw utilities
function drawRadialGlow(cx,cy,r, hue, alpha){
  const g = ctx.createRadialGradient(cx,cy, r*0.15, cx,cy, r);
  g.addColorStop(0, `hsla(${hue},90%,70%,${alpha})`);
  g.addColorStop(0.4, `hsla(${(hue+40)%360},90%,45%,${alpha*0.7})`);
  g.addColorStop(1, `rgba(0,0,0,0)`);
  ctx.beginPath();
  ctx.fillStyle = g;
  ctx.arc(cx,cy,r,0,Math.PI*2);
  ctx.fill();
}

// portal rendering
function renderPortal(cx,cy,r,open, spin){
  // layered glows
  for(let i=6;i>=1;i--){
    const R = r * (1 + i*0.07 + open*0.25);
    ctx.globalAlpha = 0.06 * i * (0.6 + open*0.6);
    ctx.fillStyle = `hsl(${210 + i*6 + Math.sin(t*2+i)*6},80%,${18 + i*3}%)`;
    ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // rotating ring
  ctx.save();
  ctx.translate(cx,cy);
  ctx.rotate(spin);
  ctx.lineWidth = 8 + open*12;
  ctx.strokeStyle = `rgba(200,230,255,${0.7 + open*0.25})`;
  for(let s=0;s<8;s++){
    const ang = s*(Math.PI*2/8);
    ctx.beginPath();
    ctx.arc(0,0, r*(0.78 + 0.18*Math.sin(t*2 + s)), ang - 0.45, ang + 0.45);
    ctx.stroke();
  }
  ctx.restore();

  // inner vortex bands
  const steps = 90;
  for(let i=0;i<steps;i++){
    const p = i/steps;
    const a = p*Math.PI*2 + t*1.5*(1-p);
    const rr = r*(0.18 + p*1.05 + Math.sin(t*3 + i)*0.003);
    ctx.beginPath();
    ctx.fillStyle = `hsla(${220 + p*140 + Math.sin(t*2 + i)*8},90%,${30 + p*30}%,${0.07 + p*0.45*open})`;
    const ox = Math.cos(a)*open*12;
    const oy = Math.sin(a)*open*12;
    ctx.arc(cx + ox, cy + oy, rr, a-0.02, a+0.02);
    ctx.fill();
  }
}

// simple photoreal-ish hero drawing (vector stylized, no trademark)
function drawHero(hx, hy, scale, heading, tLocal, flightProgress){
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(heading);
  ctx.scale(scale, scale);

  // shadow below
  ctx.beginPath();
  ctx.ellipse(0, 64, 62, 14, 0, 0, Math.PI*2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();

  // torso (stylized chest plate)
  ctx.beginPath();
  ctx.moveTo(-28, -6); ctx.quadraticCurveTo(0, -36, 28, -6);
  ctx.quadraticCurveTo(18, 32, 0, 60); ctx.quadraticCurveTo(-18, 32, -28, -6);
  // gradient for suit
  const g = ctx.createLinearGradient(-30,-50,30,70);
  g.addColorStop(0, '#1b4fb0'); g.addColorStop(0.5, '#1a7bd2'); g.addColorStop(1, '#052d5c');
  ctx.fillStyle = g; ctx.fill();

  // emblem: abstract shield (no letters)
  ctx.beginPath();
  ctx.moveTo(0,-6); ctx.lineTo(14,6); ctx.lineTo(0,22); ctx.lineTo(-14,6); ctx.closePath();
  ctx.fillStyle = 'rgba(255,200,75,0.98)'; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1; ctx.stroke();

  // head (smooth, slightly reflective)
  ctx.beginPath();
  ctx.ellipse(0, -46, 20, 26, Math.sin(tLocal*2)*0.02, 0, Math.PI*2);
  const hg = ctx.createLinearGradient(0,-70,0,-30);
  hg.addColorStop(0, '#f6e7d6'); hg.addColorStop(1, '#caa78b');
  ctx.fillStyle = hg; ctx.fill();

  // visor (eyes like specular highlight)
  ctx.beginPath(); ctx.ellipse(-6, -48, 5, 8, -0.3, 0, Math.PI*2); ctx.fillStyle = 'rgba(3,6,8,0.95)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(6, -48, 5, 8, 0.3, 0, Math.PI*2); ctx.fillStyle = 'rgba(3,6,8,0.95)'; ctx.fill();

  // arms
  ctx.beginPath();
  ctx.moveTo(-28, -6); ctx.quadraticCurveTo(-56, 6, -46, 36); ctx.quadraticCurveTo(-26, 24, -12, 12);
  ctx.fillStyle = '#174a86'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(28, -6); ctx.quadraticCurveTo(56, 6, 46, 36); ctx.quadraticCurveTo(26, 24, 12, 12);
  ctx.fillStyle = '#174a86'; ctx.fill();

  // legs tucked, stylized
  ctx.beginPath(); ctx.moveTo(-12,60); ctx.quadraticCurveTo(0,36,12,60); ctx.lineTo(10,74); ctx.lineTo(-10,74); ctx.closePath();
  ctx.fillStyle = '#052d5c'; ctx.fill();

  // cape — dynamic: draw with hero.capePts if present
  // if cape points array exists in hero, use it (global hero.capePts)
  ctx.restore();
}

// cape physics: maintain a chain of points anchored near hero shoulder
function updateCape(heroObj, anchorX, anchorY, dt){
  // ensure capePoints exist
  const N = 12;
  if(!heroObj.capePts || heroObj.capePts.length !== N){
    heroObj.capePts = [];
    for(let i=0;i<N;i++) heroObj.capePts.push({x: anchorX - i*14, y: anchorY + i*6, vx:0, vy:0});
  }
  for(let i=0;i<heroObj.capePts.length;i++){
    const p = heroObj.capePts[i];
    // spring to previous (or anchor for i=0)
    const targetX = (i===0) ? anchorX : heroObj.capePts[i-1].x - 14;
    const targetY = (i===0) ? anchorY : heroObj.capePts[i-1].y + 6;
    // wind / flap force depends on hero movement + sine
    const windX = Math.sin(t*6 + i*0.6) * 18;
    const windY = Math.cos(t*4 + i*0.8) * 6;
    // spring force
    const fx = (targetX - p.x) * 6 + windX;
    const fy = (targetY - p.y) * 6 + windY + 30; // gravity-like downward bias
    // integrate
    p.vx += fx * dt;
    p.vy += fy * dt;
    // damping
    p.vx *= 0.88; p.vy *= 0.88;
    p.x += p.vx * dt * 60;
    p.y += p.vy * dt * 60;
  }
}
function drawCape(ctx, capePts){
  if(!capePts || capePts.length<3) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(capePts[0].x, capePts[0].y);
  for(let i=1;i<capePts.length;i++){
    const p = capePts[i];
    const prev = capePts[i-1];
    const cx = (prev.x + p.x)/2, cy = (prev.y + p.y)/2;
    ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
  }
  // tail
  const last = capePts[capePts.length-1];
  ctx.lineTo(last.x - 6, last.y + 6);
  ctx.closePath();
  // gradient cape color
  const g = ctx.createLinearGradient(capePts[0].x, capePts[0].y, last.x, last.y);
  g.addColorStop(0, '#d02f2f'); g.addColorStop(0.6, '#b71a1a'); g.addColorStop(1, '#5a0b0b');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

// update & render
function update(dt){
  t += dt;
  portal.spin += dt * 0.8;

  // relax portal.open toward target (target set by timeline)
  // particles spawn while open
  if(portal.open > 0.05){
    const cnt = Math.floor(6 * portal.open * dt * 60);
    for(let i=0;i<cnt;i++){
      const ang = Math.random()*Math.PI*2;
      const rr = portal.r * (0.3 + Math.random()*0.9);
      spawnParticle(portal.x + Math.cos(ang)*rr, portal.y + Math.sin(ang)*rr, 200 + Math.random()*60, 1+portal.open*1.6);
    }
  }

  // update particles
  for(let i=particles.length-1;i>=0;i--){
    const p = particles[i];
    p.age += dt;
    p.x += p.vx * dt * 60;
    p.y += p.vy * dt * 60;
    p.vy += 0.03 * 60 * dt; // small gravity
    if(p.age > p.life) particles.splice(i,1);
  }

  // hero emergence
  if(hero.active){
    hero.emerged += (1 - hero.emerged) * Math.min(1, dt*2); // ease in
    // hero begins flight when emerged fully
    if(hero.emerged > 0.98){
      hero.flightProgress += dt * 0.25; // speed of crossing
      // flight path: from portal to off-right-top in arc
      const s = hero.flightProgress;
      const startX = portal.x; const startY = portal.y - 20;
      const endX = W + 200; const endY = H*0.15;
      // cubic ease-out for fun
      const u = 1 - Math.pow(1 - s, 3);
      hero.x = startX + (endX - startX) * u;
      hero.y = startY + (endY - startY) * u - Math.sin(u*Math.PI)*120; // arc lift
      hero.vx = (endX - startX) * dt * 0.6;
      hero.vy = (endY - startY) * dt * 0.6;
      hero.ang = Math.atan2(hero.vy, hero.vx) - 0.15;
      // update cape anchored near hero shoulder
      const anchorX = hero.x - 14; const anchorY = hero.y - 18;
      updateCape(hero, anchorX, anchorY, dt);
      if(hero.flightProgress > 1.05){
        // hero finished flight -> fade out
        hero.active = false; hero.emerged = 0; hero.flightProgress = 0;
        // softly close portal
        portal.open = 0;
      }
    }
  } else {
    hero.emerged += (0 - hero.emerged) * Math.min(1, dt*3);
  }
}

// render frame
function render(){
  // background gradient
  const bg = ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0, '#02061a'); bg.addColorStop(1, '#04051a');
  ctx.fillStyle = bg; ctx.fillRect(0,0,W,H);

  // subtle stars
  ctx.globalAlpha = 0.06;
  for(let i=0;i<120;i++){
    const sx = (i*97.3) % W;
    const sy = (i*61.7 + Math.sin(t*0.3 + i)*6) % H;
    ctx.fillRect(sx, sy, 1.2, 1.2);
  }
  ctx.globalAlpha = 1;

  // portal
  renderPortal(portal.x, portal.y, portal.r, portal.open, portal.spin + t*0.2);

  // render particles (glow)
  for(const p of particles){
    const lifeF = 1 - p.age / p.life;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 + (1-lifeF)*3) * (1 + portal.open), 0, Math.PI*2);
    ctx.fillStyle = `hsla(${p.hue},90%,60%,${0.45*lifeF})`;
    ctx.fill();
  }

  // hero (if partially emerged)
  if(hero.emerged > 0.02){
    // draw cape behind hero body
    drawCape(ctx, hero.capePts);
    // draw hero body at hero.x, hero.y
    // we will draw a more detailed composite here:
    ctx.save();
    ctx.translate(hero.x, hero.y);
    ctx.rotate(hero.ang);
    const scale = 1 + 0.08 * Math.sin(t*2);
    ctx.scale(scale, scale);

    // shadow
    ctx.beginPath(); ctx.ellipse(0,70,62,14,0,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.22)'; ctx.fill();

    // torso
    ctx.beginPath();
    ctx.moveTo(-28,-6); ctx.quadraticCurveTo(0,-36,28,-6);
    ctx.quadraticCurveTo(18,32,0,60); ctx.quadraticCurveTo(-18,32,-28,-6);
    const g2 = ctx.createLinearGradient(-30,-50,30,70);
    g2.addColorStop(0, '#163f88'); g2.addColorStop(0.6, '#1b75c6'); g2.addColorStop(1, '#05284d');
    ctx.fillStyle = g2; ctx.fill();

    // emblem (abstract)
    ctx.beginPath(); ctx.moveTo(0,-8); ctx.lineTo(12,4); ctx.lineTo(0,24); ctx.lineTo(-12,4); ctx.closePath();
    ctx.fillStyle = 'rgba(255,205,80,0.98)'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth=1; ctx.stroke();

    // head
    ctx.beginPath(); ctx.ellipse(0,-46,20,26,0,0,Math.PI*2);
    const hg = ctx.createLinearGradient(0,-70,0,-30);
    hg.addColorStop(0, '#f8e5d5'); hg.addColorStop(1, '#cfa583');
    ctx.fillStyle = hg; ctx.fill();

    // visor / eyes
    ctx.beginPath(); ctx.ellipse(-6,-48,5,8,-0.25,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.96)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(6,-48,5,8,0.25,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.96)'; ctx.fill();

    // arms
    ctx.beginPath(); ctx.moveTo(-28,-6); ctx.quadraticCurveTo(-58,6,-46,36); ctx.quadraticCurveTo(-26,24,-12,12); ctx.fillStyle='#153c77'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(28,-6); ctx.quadraticCurveTo(58,6,46,36); ctx.quadraticCurveTo(26,24,12,12); ctx.fillStyle='#153c77'; ctx.fill();

    // legs
    ctx.beginPath(); ctx.moveTo(-12,60); ctx.quadraticCurveTo(0,36,12,60); ctx.lineTo(10,74); ctx.lineTo(-10,74); ctx.closePath();
    ctx.fillStyle='#041c36'; ctx.fill();

    ctx.restore();
  }

  // cinematic bars when portal open
  const bar = 46 * portal.open;
  if(bar>0){
    ctx.fillStyle='rgba(0,0,0,0.44)'; ctx.fillRect(0,0,W,bar); ctx.fillRect(0,H-bar,W,bar);
  }
}

// timeline / UI
const btn = document.getElementById('startBtn');
btn.addEventListener('click', startSequence);

function startSequence(){
  if(running) return;
  running = true;
  portal.x = W/2; portal.y = H/2;
  portal.r = Math.min(W,H)*0.18;
  // timeline actions: small flicker -> grow -> full -> spawn hero
  const schedule = [
    {t:0.0, action:()=>{ portal.open = 0.12; for(let i=0;i<30;i++) spawnParticle(portal.x + rand(-portal.r,portal.r), portal.y + rand(-portal.r,portal.r), 210); }},
    {t:0.6, action:()=>{ portal.open = 0.46; for(let i=0;i<140;i++) spawnParticle(portal.x + Math.cos(i)*portal.r*0.45, portal.y + Math.sin(i)*portal.r*0.45, 230); }},
    {t:1.6, action:()=>{ portal.open = 0.8; for(let i=0;i<220;i++) spawnParticle(portal.x + rand(-portal.r*0.6,portal.r*0.6), portal.y + rand(-portal.r*0.6,portal.r*0.6), 250); }},
    {t:2.4, action:()=>{ portal.open = 1; for(let i=0;i<420;i++) spawnParticle(portal.x + rand(-portal.r,portal.r), portal.y + rand(-portal.r,portal.r), 260); }},
    {t:3.8, action:()=>{ // spawn & launch hero
        hero.active = true; hero.emerged = 0; hero.flightProgress = 0;
        hero.x = portal.x - 20; hero.y = portal.y - 10; hero.capePts = [];
        // create initial cape anchors
        for(let i=0;i<12;i++) hero.capePts.push({x: hero.x - i*14, y: hero.y + i*6, vx:0, vy:0});
        // slight burst particles trailing hero
        for(let i=0;i<160;i++){
          spawnParticle(hero.x + rand(-16,16), hero.y + rand(-16,16), 10 + rand(160,120), 2.6);
        }
    }},
  ];

  const start = performance.now();
  const runner = setInterval(()=>{
    const elapsed = (performance.now() - start)/1000;
    for(const ev of schedule){
      if(!ev.done && elapsed >= ev.t){ ev.action(); ev.done = true; }
    }
    if(elapsed > 10){ clearInterval(runner); }
  }, 50);

  // hide start button with transform (JS only)
  btn.style.transition = 'transform .9s ease, opacity .9s ease';
  btn.style.transform = 'translate(-50%,-40%) scale(.6) rotate(-6deg)';
  btn.style.opacity = '0';
  lastT = performance.now()/1000;
  raf = requestAnimationFrame(frame);
}

// portal reposition on click
canvas.addEventListener('click', (ev)=>{
  const rect = canvas.getBoundingClientRect();
  portal.x = ev.clientX - rect.left; portal.y = ev.clientY - rect.top;
  portal.open = Math.min(1, portal.open + 0.28);
  for(let i=0;i<80;i++) spawnParticle(portal.x + rand(-portal.r,portal.r), portal.y + rand(-portal.r,portal.r), 220);
});

// Esc to close
window.addEventListener('keydown', e=>{
  if(e.key === 'Escape'){ portal.open = 0; hero.active = false; hero.emerged = 0; btn.style.opacity='1'; btn.style.transform='translate(-50%,-50%)'; running=false; }
});

// main loop
let raf = null;
function frame(now){
  const nowS = now/1000;
  let dt = nowS - lastT;
  if(dt > 0.033) dt = 0.033;
  lastT = nowS;
  update(dt);
  render();
  if(running) raf = requestAnimationFrame(frame);
  else { cancelAnimationFrame(raf); raf = null; }
}

// hint pulse using web animation (small JS call; it's not CSS keyframes for the portal itself)
btn.animate([
  { transform: 'translate(-50%,-50%) scale(1)' },
  { transform: 'translate(-50%,-50%) scale(1.06)' }
], { duration: 1100, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
