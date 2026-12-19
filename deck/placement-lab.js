(() => {
  const slide = document.querySelector('[data-placement-lab]');
  if (!slide) return;
  const ns = 'http://www.w3.org/2000/svg';
  const tag = (parent, name, attrs = {}) => {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  };
  const svg = tag(slide, 'svg', {
    class: 'abs-svg', viewBox: '0 0 1920 1080', role: 'img',
    'aria-label': 'A wedding reminder tries to avoid both the speaker and a projected slide.'
  });
  const { rc, arrow } = Kit.sketch(slide);
  const { INK, MUTED, YEL, GREEN, RED } = Kit;
  const chalk = '#0a0a0a';
  let seed = 171;
  const style = (stroke, extra) => Kit.O(seed++, { stroke, strokeWidth: 4, ...extra });
  const fill = color => ({ fill: color, fillStyle: 'solid' });
  const draw = (group, shape, args, color = INK, options = {}) =>
    group.appendChild(rc[shape](...args, style(color, options)));
  const group = (parent, x = 0, y = 0) => tag(parent, 'g', { transform: `translate(${x} ${y})` });
  function text(parent, x, y, value, size, color = INK) {
    const node = tag(parent, 'text', { x, y, fill: color, 'text-anchor': 'middle' });
    node.style.font = `700 ${size}px Caveat, cursive`;
    node.textContent = value;
    return node;
  }

  const title = text(svg, 960, 143, '', 106);
  const frame = { x: 555, y: 264, w: 810, h: 440, name: 'screen' };
  const stage = group(svg);
  draw(stage, 'line', [115, 804, 1805, 804], MUTED, { strokeWidth: 3 });
  draw(stage, 'rectangle', [frame.x, frame.y, frame.w, frame.h], MUTED);
  draw(stage, 'rectangle', [536, 240, 848, 24], INK, fill('#33312f'));
  draw(stage, 'line', [960, 706, 960, 742], MUTED, { strokeWidth: 2 });
  draw(stage, 'circle', [960, 750, 14], MUTED);
  const projection = group(stage);
  draw(projection, 'rectangle', [564, 273, 792, 421], '#233630', fill('#172522'));
  text(projection, 960, 370, '6DoF', 82, GREEN);
  draw(projection, 'line', [960, 405, 960, 677], MUTED, { strokeWidth: 2, strokeLineDash: [7, 13] });
  for (const x of [760, 1160]) {
    draw(projection, 'rectangle', [x - 45, 450, 90, 110], INK, { roughness: .5 });
    draw(projection, 'line', [x - 15, 461, x + 15, 461], INK);
    draw(projection, 'circle', [x, 545, 8], INK);
  }
  draw(projection, 'arc', [760, 507, 244, 89, .3, 5.7, false], GREEN, { strokeWidth: 5 });
  draw(projection, 'path', ['M852 465 L871 484 L848 495'], GREEN);
  arrow(projection, 1098, 501, 1010, 501, 708, { bend: 0, color: GREEN });
  arrow(projection, 1220, 501, 1308, 501, 719, { bend: 0, color: GREEN });
  text(projection, 760, 642, 'Turn', 61);
  text(projection, 1160, 642, 'Move', 61);
  const off = text(stage, 960, 662, 'Projector off', 48, MUTED);

  const people = group(svg);
  function presenter(mirror, jacket) {
    const person = group(people);
    const body = tag(person, 'g', {transform: `scale(${mirror} 1)`});
    const suit = {fill: jacket,fillStyle:'hachure',hachureGap:11,fillWeight:2};
    draw(body, 'path', ['M-86 796 L-74 637 L-141 690 Q-182 678 -158 620 L-108 515 Q-95 487 -39 479 L43 479 Q92 485 109 566 L155 506 L178 528 L112 641 Q88 656 80 615 L91 796 Z'], INK, suit);
    draw(body, 'path', ['M-37 467 L-36 490 L-1 533 L38 490 L35 464'], INK);
    draw(body, 'ellipse', [0, 410, 149, 153], INK, fill(chalk));
    draw(body, 'path', ['M-72 398 Q-99 320 -42 327 Q-17 291 32 322 Q111 321 66 381 L38 360 L-40 375 L-56 416 Z'], INK, fill('#3e3a35'));
    for (const x of [-22, 36]) {
      draw(body,'circle',[x,407,40],YEL,{strokeWidth:3});
      draw(body,'circle',[x+5,407,5],INK);
    }
    draw(body, 'line', [-2, 406, 15, 406], YEL);
    draw(body, 'path', ['M-5 444 Q13 460 33 440'], INK);
    draw(body, 'path', ['M-31 510 L-7 631 L48 505 M-27 620 L16 620 L15 672 L-26 672 Z'], jacket);
    draw(body, 'path', ['M158 513 L151 485 Q149 461 165 476 L174 488 L196 460 Q208 454 206 467 L187 501 L178 528'], INK);
    draw(body, 'line', [-135, 650, -99, 561], MUTED, {strokeWidth:14});
    draw(body, 'ellipse', [-97, 550, 29, 37], INK, fill(chalk));
    return person;
  }
  const first = presenter(1, GREEN);
  const second = presenter(1, YEL);
  const warning = group(svg);
  const reminder = group(svg);
  const w = 392, h = 174;
  const xs = [317, 960, 1603];
  const cardAt = i => ({x:xs[i]-w/2,y:400,w,h});
  const speakerAt = i => ({x:xs[i]-178,y:306,w:370,h:491,name:'speaker'});
  draw(reminder,'rectangle',[0,0,w,h],YEL,fill('#2c2416'));
  draw(reminder,'rectangle',[10,10,w-20,h-20],YEL,{strokeWidth:1.5,roughness:.55});
  draw(reminder,'rectangle',[35,51,83,78],YEL,{strokeWidth:4});
  draw(reminder,'line',[35,74,118,74],YEL);
  for (const x of [54,97]) draw(reminder,'line',[x,41,x,61],YEL);
  text(reminder,76,117,'19',42,YEL);
  text(reminder,255,81,'Shaadi',66);
  text(reminder,255,138,'19 Dec',52,YEL);
  const score = text(svg, 960, 912, '', 67);
  const cue = text(svg, 960, 997, '', 43, MUTED);
  const overlap = (a,b) =>
    Math.max(0, Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)) *
    Math.max(0, Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  const frames = [
    ['Where would you pin this?', 'Screen off. Speaker on the left.', 'Predict what happens when the projector comes on.'],
    ['Same coordinates. Still a good spot?', 'The projector turns on.', 'Ask the room to pick left, centre or right before the next arrow.'],
    ['Which spot is clear?', 'Reject any overlap. Keep the closest valid position.', 'The left covers the speaker, the centre covers the projection. Only the right passes.'],
    ['Now the speaker moves.', 'The reminder hasn’t moved yet.', 'The old solution is stale. Vote again.'],
    ['Check the room again.', 'The clear spot has changed.', 'The left is now the only legal spot. No retraining.'],
    ['What if nowhere is clear?', 'No valid spot. Wait instead of covering someone.', 'Both sides and the centre are occupied. Abstaining is an output.']
  ];
  frames.slice(1).forEach(([,caption,note],i)=>{
    const fragment=document.createElement('span');
    fragment.className='fragment step';
    fragment.dataset.fragmentIndex=String(i);
    fragment.dataset.notes=caption+' '+note+' Scripted scene, real rectangle tests. No inference.';
    slide.append(fragment);
  });

  // The app, not an LLM, checks every candidate against the current protected regions.
  function placement(step) {
    const blocked = [speakerAt(step < 3 ? 0 : 2)];
    if (step > 0) blocked.push(frame);
    if (step === 5) blocked.push(speakerAt(0));
    const conflicts = index => blocked.filter(region => overlap(cardAt(index),region)>0);
    const last = step < 3 ? 1 : step < 5 ? 2 : 0;
    const options = [0,1,2].sort((a,b)=>Math.abs(xs[a]-xs[last])-Math.abs(xs[b]-xs[last]));
    const valid = options.filter(i=>!conflicts(i).length);
    const chosen = [2,4,5].includes(step) ? valid[0] : last;
    return { blocked, chosen, valid, conflict:chosen===undefined ? null : conflicts(chosen)[0] };
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let lastStep=-1;
  function render(index,animate) {
    const {blocked,chosen,valid,conflict}=placement(index);
    const duration=animate && !motion.matches ? .48 : 0;
    const move=(target,x,y,opacity=1)=>gsap.to(target,{attr:{transform:`translate(${x} ${y})`},opacity,duration,overwrite:true,ease:'power2.inOut'});
    move(first,xs[index < 3 ? 0 : 2],0);
    move(second,xs[0],0,index===5?1:0);
    projection.style.opacity=Number(index>0);
    off.style.opacity=Number(index===0);
    const card=cardAt(chosen ?? 0);
    move(reminder,card.x,card.y,Number(chosen!==undefined));
    title.textContent=frames[index][0];
    score.textContent=conflict ? `Blocked: ${conflict.name}` :
      chosen===undefined ? 'No clear spot. Hold the reminder.' :
      index===0 ? 'Centre is clear.' : `Only the ${chosen===2?'right':'left'} is clear.`;
    score.setAttribute('fill',conflict?RED:chosen===undefined?YEL:GREEN);
    cue.textContent=index===5?'Two people. One projection. Three rejected positions.':frames[index][1];
    warning.replaceChildren();
    if (conflict || chosen===undefined) {
      for (const box of conflict?[conflict]:blocked) {
        draw(warning,'rectangle',[box.x-5,box.y-5,box.w+10,box.h+10],RED,{strokeLineDash:[21,13]});
      }
    }
    slide.dataset.freeSlots=valid.join(',');
    slide.dataset.placement=chosen===undefined?'wait':['left','centre','right'][chosen];
    lastStep=index;
  }
  const sync = () => {
    if (Reveal.getCurrentSlide()!==slide) { lastStep=-1; return; }
    const index = slide.querySelectorAll('.fragment.step.visible').length;
    if(index!==lastStep) render(index,lastStep>=0 && Math.abs(index-lastStep)===1);
  };
  render(0,false);
  for (const event of ['ready','slidechanged','fragmentshown','fragmenthidden']) Reveal.on(event,sync);
})();
