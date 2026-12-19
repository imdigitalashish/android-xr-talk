(() => {
  const { INK, YEL, GREEN, RED, MUTED } = Kit;
  const dark = '#0a0a0a';
  const hatch = fill => ({ fill, hachureGap: 14, fillWeight: 2 });
  const solid = fill => ({ fill, fillStyle: 'solid' });
  const dashed = { strokeLineDash: [13, 13] };
  const ns = 'http://www.w3.org/2000/svg';

  for (const slide of document.querySelectorAll('[data-chalk]')) {
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'abs-svg');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    svg.setAttribute('aria-hidden', 'true');
    slide.prepend(svg);
    const { rc, arrow } = Kit.sketch(slide);
    let seed = 460;
    const draw = (method, args, stroke = INK, extra = {}) => {
      const node = rc[method](...args, Kit.O(seed++, { stroke, ...extra }));
      svg.append(node);
      return node;
    };
    const line = (x, y, u, v, ...style) => draw('line', [x, y, u, v], ...style);
    const rect = (x, y, w, h, ...style) => draw('rectangle', [x, y, w, h], ...style);
    const path = (d, ...style) => draw('path', [d], ...style);
    const ring = (x, y, d, ...style) => draw('circle', [x, y, d], ...style);
    const dot = (x, y, color = YEL, d = 14) => ring(x, y, d, color, solid(color));
    const poly = (points, ...style) => draw('polygon', [points], ...style);
    const point = (x, y, u, v, color = YEL, bend = 0) => {
      arrow(svg, x, y, u, v, seed, {color, bend});
      seed += 12;
    };
    const label = (x, y, str, size = 62, color = INK) => {
      const p = document.createElement('p');
      p.className = 't';
      Object.assign(p.style, {left:`${x}px`,top:`${y}px`,color,fontSize:`${size}px`});
      p.textContent = str;
      slide.append(p);
    };
    const pin = (x, y, s = 1, color = YEL) => {
      path(`M${x} ${y} c${-18*s} ${-40*s} ${-84*s} ${-91*s} ${-84*s} ${-154*s}
            a${84*s} ${84*s} 0 1 1 ${168*s} 0 q0 ${55*s} ${-84*s} ${154*s}Z`, color, solid(dark));
      ring(x,y-154*s,64*s,color);
    };
    const phone = (x, y, w, color = INK) => {
      path(Kit.box(x,y,w,1.7*w,w*.14),color,{strokeWidth:w<70?2.6:4,roughness:.8});
      line(x-w*.15,y+w*.70,x+w*.15,y+w*.70,color,{strokeWidth:3});
    };
    const glasses = (x, y, scale) => {
      const group = document.createElementNS(ns,'g');
      group.setAttribute('transform',`translate(${x} ${y}) scale(${scale})`);
      for (const sign of [-1,1]) {
        const lens = document.createElementNS(ns,'g');
        lens.setAttribute('transform',`scale(${sign} 1)`);
        lens.append(
          path('M24 -51 Q155 -86 280 -50 L265 52 Q254 106 145 104 Q41 101 24 -51Z',YEL),
          path('M274 -45 L350 -173 Q370 -196 423 -147',INK,{strokeWidth:8}),
          path('M274 -45 L350 -144 L383 -153',INK),
          line(72,-14,123,-35,MUTED),line(82,7,166,-32,MUTED),
          dot(247,-29,YEL,9)
        );
        group.append(lens);
      }
      group.append(path('M-31 -30 Q0 -56 31 -30',YEL,{strokeWidth:8}));
      svg.append(group);
    };
    const cloud = (x,y,s) => {
      const c=path('M-130 62 C-235 52 -219 -81 -113 -64 C-86 -186 72 -184 103 -78 C222 -97 240 66 124 62Z',INK);
      c.setAttribute('transform',`translate(${x} ${y}) scale(${s})`);
    };

    switch (slide.dataset.chalk) {
      case 'smaller':
        phone(418,526,329);
        poly([[284,633],[343,537],[552,537],[496,633]],YEL,hatch(YEL));
        pin(412,562,.69);
        point(301,406,403,551,INK);
        for (let k=0;k<4;k++) line(330+k*49,678,384+k*49,647,MUTED);
        for (let i=0;i<3;i++) {
          const x=682+i*106;
          const dy=91-i*25;
          path(`M${x} ${516-dy} l${dy*.76} ${dy} l${-dy*.76} ${dy}`,i===2?YEL:MUTED);
        }
        glasses(1394,553,.88);
        label(1395,755,'AURA · X1S',60,YEL);
        break;
      case 'reach':
        dot(389,503,YEL,18);
        draw('ellipse',[391,503,118,115],YEL,dashed);
        path('M451 519 Q574 553 547 675',YEL);
        point(547,662,522,716);
        for(let j=0;j<4;j++) for(let i=0;i<10;i++){
          const x=868+i*95+9*Math.sin(j*6+i),y=311+127*j+6*Math.cos(i+j);
          const bright=(i+2*j)%5===0;
          phone(x,y,53,bright?YEL:INK);
          if (bright) rect(x-17,y-32,34,53,YEL,hatch(YEL));
        }
        break;
      case 'splat': {
        // One arch, two representations. The point positions are a schematic, not a trained scene.
        const arch = (x,y) => Math.abs(x)<6 && y>=0 && y<8 &&
          !(Math.abs(x)<2.15 && y>4-Math.sqrt(Math.max(0,4-x*x))) &&
          !(y<1 && Math.abs(x)<3 && Math.abs(x)>1);
        for (let j=0;j<8;j++) for (let i=-6;i<6;i++) {
          if(!arch(i+.5,j+.5)) continue;
          const x=464+i*43,y=333+j*46;
          rect(x,y,43,46,INK,{strokeWidth:1.8,roughness:.56});
          line(x,y+((i+j)%2?0:46),x+43,y+((i+j)%2?46:0),MUTED,{strokeWidth:2});
        }
        line(196,711,734,711);line(196,727,734,727);
        for(const x of [270,658]) {
          path(`M${x-57} 333 q0 -56 57 -84 q57 28 57 84Z`);
          line(x,249,x,333,MUTED);line(x-44,301,x+44,301,MUTED);
        }
        const defs=document.createElementNS(ns,'defs');
        svg.append(defs);
        for(const [i,color] of [YEL,'#ff9864',INK,GREEN].entries()){
          const gradient=document.createElementNS(ns,'radialGradient');
          gradient.id=`splat-${i}`;
          for(const [offset,opacity] of [[0,.85],[.45,.4],[1,0]]) {
            const stop=document.createElementNS(ns,'stop');
            stop.setAttribute('offset',offset);
            stop.setAttribute('stop-color',color);
            stop.setAttribute('stop-opacity',opacity);
            gradient.append(stop);
          }
          defs.append(gradient);
        }
        const splat = (x,y,rx,ry,i,angle) => {
          const blob=document.createElementNS(ns,'ellipse');
          blob.setAttribute('rx',rx);
          blob.setAttribute('ry',ry);
          blob.setAttribute('transform',`translate(${x} ${y}) rotate(${angle})`);
          blob.setAttribute('fill',`url(#splat-${i})`);
          svg.append(blob);
        };
        for(let j=-4;j<17;j++) for(let i=-12;i<=12;i++) {
          const u=i*.49,v=j*.49;
          const dome=(Math.abs(u)-4.5)**2+(v*.66)**2<1.72;
          if(!(arch(u,v)||dome||j===16)) continue;
          const n=i*37+j*11;
          splat(1431+u*46+Math.cos(n)*10,332+v*47+Math.sin(n)*9,
            39+10*Math.cos(n*4),15+6*Math.sin(n*3),j===16?3:Math.abs(n)%3,n*13);
        }
        for (let i=0;i<28;i++) {
          const x=788+i*11,y=518+Math.sin(i*13)*(29+i*2);
          splat(x,y,14+i*.76,7+i*.31,i%3,Math.sin(i)*30);
        }
        label(458,817,'Mesh · 2018',59);
        label(1433,817,'3DGS · 2023',59,YEL);
        break;
      }
      case 'lost':
        for(const [x,y,u,v] of [[661,306,237,217],[1259,306,1683,217],[661,642,207,830],[1259,642,1713,830]]) line(x,y,u,v,MUTED);
        rect(661,306,598,336,MUTED,dashed);
        draw('ellipse',[960,743,337,66],MUTED,dashed);
        path('M819 507 A145 145 0 1 1 1105 502 L1034 487 L996 519 L936 481 L893 514Z',YEL);
        ring(964,418,89,YEL);
        path('M838 559 L891 567 L934 537 L996 579 L1055 544 Q1039 609 929 727 Q878 665 838 559Z',MUTED,dashed);
        for(let i=0;i<10;i++) dot(1083+i*22,537+Math.sin(i*1.7)*54,MUTED,15-i);
        label(1387,522,'?',190,YEL);
        break;
      case 'vectors':
        for(const [i,labels] of [['Frame','Global vector'],['Corners','Local vectors'],['RANSAC + PnP','6DoF pose']].entries()){
          const y=340+i*194;
          label(1200,y,labels[0],i===2?48:64);
          point(1364,y,1461,y,YEL,9);
          label(1646,y,labels[1],59,YEL);
        }
        break;
      case 'latency':
        path('M151 440 Q155 389 368 392 Q564 387 573 445 L539 580 Q514 640 407 597 Q372 561 331 604 Q190 643 162 576Z',INK,hatch(MUTED));
        path('M197 397 Q271 232 398 267 Q489 280 537 399 M323 392 L347 271 L413 271 L446 392');
        point(621,462,715,462,MUTED);
        cloud(963,474,1);
        point(851,578,1078,577,RED,35);
        point(1074,635,850,635,RED,-31);
        line(929,537,1001,677,RED,{strokeWidth:8});
        point(1195,462,1292,462,MUTED);
        glasses(1520,446,.49);
        path('M1655 434 C1775 445 1695 640 1613 626',YEL);
        path(Kit.box(1547,607,123,164,27),GREEN);
        dot(1548,656,GREEN,11);
        cloud(1754,337,.31);
        line(1712,543,1754,380,MUTED,dashed);
        label(363,767,'Heavy headset',60);
        label(966,767,'All-cloud',60,RED);
        label(1547,767,'Local puck + cloud',60,GREEN);
        break;
      case 'spatial-cloud':
        ring(367,523,316);
        draw('ellipse',[367,523,138,308],MUTED);
        draw('ellipse',[367,523,307,122],MUTED);
        pin(414,512,.64);
        rect(815,384,306,276);
        line(817,456,1119,456);
        for (const x of [869,1068]) line(x,355,x,421,YEL,{strokeWidth:11});
        label(963,551,'365',109,YEL);
        phone(1392,552,125);
        phone(1724,552,125);
        pin(1558,517,.74);
        line(1458,538,1558,519,YEL,dashed);
        line(1558,519,1660,540,YEL,dashed);
        label(370,770,'Earth memory',64);
        label(966,770,'Persistence',64);
        label(1558,770,'Shared reality',64);
        break;
      case 'pillars':
        for(const [i,title] of ['Anchor','Interaction','Context & Timing'].entries()){
          const x=399+i*553,color=i===2?YEL:INK;
          for (const y of [394,736]) {
            line(x-176,y,x+176,y,color,{strokeWidth:7});
            line(x-193,y+17,x+193,y+17,color);
          }
          for(const side of [-1,1]){
            line(x+side*146,410,x+side*146,735,color);
            line(x+side*132,412,x+side*132,735,color);
          }
          if(i===2) {
            label(x,502,'Context',57,color);
            label(x,561,'& Timing',57,color);
          } else label(x,546,title,55,color);
          label(x,625,['Believability','Agency','When?'][i],46,i===2?YEL:MUTED);
        }
        point(1680,271,1518,361,YEL,32);
        label(1412,261,'Enter LLMs',60,YEL);
        break;
      case 'situation-flow':
        point(604,526,665,526,YEL,8);
        point(1252,526,1313,526,YEL,8);
        break;
    }
  }

  const atlas = document.querySelector('.atlas-slide');
  const situation = document.querySelector('[data-chalk="situation-flow"]');
  const toggle = situation.querySelector('.situation-toggle');
  const playerOrigin = 'https://www.youtube-nocookie.com';
  let player, readiness, timeout;
  function photos() {
    clearInterval(readiness);
    clearTimeout(timeout);
    player?.remove();
    player = null;
    situation.classList.remove('video-ready');
    toggle.textContent = 'Video';
  }
  function sendPlayer(message) {
    player.contentWindow.postMessage(JSON.stringify(message), playerOrigin);
  }
  function video() {
    if (!navigator.onLine || player || Reveal.isSpeakerNotes()) return;
    player = document.createElement('iframe');
    player.title = 'SituationAdapt · ETH Zürich · UIST 2024';
    player.allow = 'encrypted-media; fullscreen; picture-in-picture';
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    player.src = `${playerOrigin}/embed/3C_87tDsTGw?rel=0&mute=1&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    situation.append(player);
    toggle.textContent = 'Photos';
    // A blocked cross-origin iframe can fire load. Wait for the player's own ready signal.
    readiness = setInterval(() => sendPlayer({event:'listening', id:1, channel:'widget'}), 300);
    timeout = setTimeout(photos, 9000);
  }
  window.addEventListener('message', event => {
    if (!player || event.source !== player.contentWindow || event.origin !== playerOrigin) return;
    if (typeof event.data !== 'string' || !event.data.startsWith('{')) return;
    const data = JSON.parse(event.data);
    if (data.event === 'onReady') {
      clearInterval(readiness);
      clearTimeout(timeout);
      sendPlayer({ event:'command', func:'addEventListener', args:['onError'] });
      situation.classList.add('video-ready');
    } else if (data.event === 'onError') photos();
  });
  toggle.addEventListener('click', () => {
    if (player) photos();
    else if (Reveal.getCurrentSlide() === situation && !Reveal.isOverview()) video();
  });
  window.addEventListener('offline', photos);
  window.addEventListener('pagehide', photos);

  const scan = document.querySelector('[data-vps-scan]');
  const street = document.querySelector('.street-view');
  let frame;
  function routeKeys(event) {
    if (!frame || event.altKey || event.ctrlKey || event.metaKey) return;
    const inside = event.currentTarget === frame.contentWindow;
    const stage = frame.contentDocument?.querySelector('canvas')?.dataset.stage;
    if (event.key === 'ArrowRight' || event.key === 'PageDown' ||
        event.key === 'PageUp' || (event.key === 'ArrowLeft' && (!stage || stage === '0'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') Reveal.next();
      else Reveal.prev();
    } else if (inside && event.key === 'Escape') {
      event.preventDefault();
      Reveal.toggleOverview();
    } else if (!inside && ['1','2','3',' ','ArrowLeft','r','R'].includes(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) frame.contentWindow.dispatchEvent(new KeyboardEvent('keydown', {
        key: event.key, code: event.code, cancelable: true
      }));
    }
  }

  function sync() {
    const current = Reveal.isOverview() ? null : Reveal.getCurrentSlide();
    if (current === situation) video();
    else if (player) photos();
    if (current === atlas && !frame && !Reveal.isSpeakerNotes()) {
      frame = document.createElement('iframe');
      frame.title = 'Mumbai VPS 3D Photo Atlas';
      frame.src = atlas.querySelector('a').href;
      frame.addEventListener('load', event => {
        if (frame !== event.target) return;
        frame.contentWindow.addEventListener('keydown', routeKeys, true);
        frame.focus({preventScroll:true});
      });
      atlas.append(frame);
    } else if (current !== atlas && frame) {
      frame.remove();
      frame = null;
    }
    if (current === street.closest('section') && !street.hasAttribute('src')) {
      street.src = street.dataset.url;
    }
  }
  for (const media of [scan, street]) {
    media.addEventListener('error', () => {
      media.hidden = true;
      media.closest('section').querySelector('.media-error').hidden = false;
    });
  }
  window.addEventListener('keydown', routeKeys, true);
  for (const event of ['ready','slidechanged','overviewshown','overviewhidden']) Reveal.on(event,sync);
})();
