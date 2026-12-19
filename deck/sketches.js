(() => {
  const { INK, MUTED, YEL, GREEN, RED } = Kit;
  const dashed = { strokeLineDash: [14, 14] };
  const hatch = fill => ({ fill, fillStyle: 'hachure', hachureGap: 14, fillWeight: 2 });
  const solid = fill => ({ fill, fillStyle: 'solid' });

  for (const slide of document.querySelectorAll('[data-sketch]')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'abs-svg');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    svg.setAttribute('aria-hidden', 'true');
    slide.prepend(svg);
    const { rc, arrow } = Kit.sketch(slide);
    let seed = 1;
    const draw = (method, args, stroke = INK, extra = {}) =>
      svg.append(rc[method](...args, Kit.O(seed++, { stroke, ...extra })));
    const line = (x, y, u, v, ...style) => draw('line', [x, y, u, v], ...style);
    const rect = (x, y, w, h, ...style) => draw('rectangle', [x, y, w, h], ...style);
    const ring = (x, y, d, ...style) => draw('circle', [x, y, d], ...style);
    const path = (d, ...style) => draw('path', [d], ...style);
    const poly = (points, ...style) => draw('polygon', [points], ...style);
    const point = (x, y, u, v, color = YEL, bend = 0) => {
      arrow(svg, x, y, u, v, seed, { color, bend });
      seed += 12;
    };
    const dot = (x, y, color = YEL, d = 16) => ring(x, y, d, color, solid(color));
    const text = (x, y, label, size = 64, color = INK) => {
      const p = document.createElement('p');
      p.className = 't';
      p.textContent = label;
      Object.assign(p.style, { left: `${x}px`, top: `${y}px`, fontSize: `${size}px`, color });
      slide.append(p);
    };
    const glasses = (x, y, w, color = INK) => {
      const a = w / 10;
      for (const side of [-1, 1]) {
        const u = x + side * a * 4.9;
        path(`M${u},${y - a} q${-side * a * 2},${-a * .65} ${-side * a * 4.4},0
              q${-side * a * .12},${a * 2.7} ${side * a * 2.25},${a * 2.4}
              q${side * a * 2.1},0 ${side * a * 2.15},${-a * 2.4}Z`, color);
        line(u, y - a, u - side * a * 1.7, y - a * 2.4, color);
        line(u - side * a * 1.7, y - a * 2.4, u - side * a * 2.4, y - a * 2.3, color);
      }
      path(`M${x - a * .5},${y - a * .55} q${a * .5},${-a * .5} ${a},0`, color);
    };
    const note = (x, y, w, h, color = YEL) => {
      rect(x, y, w, h, color, solid('#19170f'));
      for (let i = 1; i <= 3; i++) {
        line(x + w * .14, y + h * i / 4, x + w * (i === 3 ? .56 : .85), y + h * i / 4, color);
      }
    };
    const table = (x, y, w, leg = .23) => {
      poly([[x, y], [x + .17 * w, y - .26 * w], [x + w, y - .26 * w], [x + .86 * w, y]], INK);
      for (const a of [.04, .81]) line(x + w * a, y, x + w * a, y + w * leg);
      line(x + .96 * w, y - .19 * w, x + .96 * w, y + w * .04);
    };
    const pin = (x, y, color = YEL) => {
      path(`M${x},${y} q-75,-94 0,-100 q75,6 0,100Z`, color, solid('#0a0a0a'));
      ring(x, y - 62, 27, color);
    };

    const oval = (x, y, w, h, ...style) => draw('ellipse', [x, y, w, h], ...style);
    const cup = (x, y, s = 1, color = INK, shade = '#22201e') => {
      oval(x, y + 13*s, 302*s, 64*s, color, solid('#181715'));
      path(`M${x+91*s} ${y-124*s} q${124*s} ${-41*s} ${59*s} ${51*s} l${-63*s} ${36*s}`, color);
      path(`M${x-111*s} ${y-147*s} q${14*s} ${158*s} ${63*s} ${151*s} h${96*s} q${52*s} 0 ${63*s} ${-151*s}Z`, color, solid(shade));
      oval(x, y-147*s, 221*s, 54*s, color, solid('#a85e34'));
      for (const shift of [-31, 30]) {
        path(`M${x+shift*s} ${y-190*s} q${-32*s} ${-26*s} 0 ${-52*s} t0 ${-52*s}`, MUTED, { strokeWidth: 3 });
      }
    };
    const phone = (x, y, w, color = INK) => {
      path(Kit.box(x, y, w, w*1.65, w*.12), color);
      line(x-w*.17, y-w*.73, x+w*.17, y-w*.73, color);
      line(x-w*.14, y+w*.74, x+w*.14, y+w*.74, color);
    };
    const floralCard = (x, y, width, angle = 0) => {
      const start = svg.childElementCount;
      rect(-240, -180, 480, 360);
      path('M-206 -152 Q-124 -38 0 -150 Q124 -38 206 -152', YEL);
      for (const u of [-208, 208]) {
        for (const v of [-148, 148]) {
          for (let i = 0; i < 6; i++) {
            const a = i * Math.PI / 3;
            ring(u + 27 * Math.cos(a), v + 27 * Math.sin(a), 35, YEL, solid('#0a0a0a'));
          }
          dot(u, v, YEL, 25);
        }
      }
      for (const v of [52, 94]) line(-90, v, 90, v);
      path('M0 3 C-82 -45 -21 -91 0 -49 C23 -91 82 -45 0 3Z', YEL, hatch(YEL));
      const card = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      card.append(...Array.from(svg.children).slice(start));
      card.setAttribute('transform', `translate(${x} ${y}) rotate(${angle}) scale(${width / 480})`);
      svg.append(card);
    };
    const patch = (x, y, w) => {
      const pts = [[x+.09*w,y-.04*w],[x+.2*w,y-.22*w],[x+.94*w,y-.22*w],[x+.83*w,y-.04*w]];
      poly(pts, YEL, hatch(YEL));
      for (const [u,v] of pts) dot(u, v);
    };
    const axes = (x,y) => {
      point(x,y,x+120,y);
      point(x,y,x,y-102);
      point(x,y,x-70,y+53);
      dot(x,y);
    };
    const mugMesh = (x,y,s) => {
      const row = (i,j) => [x+(j-3)*(62-i*6)*s, y+(i*58+20*Math.sin(j*Math.PI/6))*s];
      for (let i=0; i<4; i++) for (let j=0; j<6; j++) {
        line(...row(i,j), ...row(i,j+1), YEL);
        line(...row(i,j), ...row(i+1,j), YEL);
        line(...row(i,j), ...row(i+1,j+1), YEL);
        if (j===5) line(...row(i,6), ...row(i+1,6), YEL);
        if (i===3) line(...row(4,j), ...row(4,j+1), YEL);
      }
      path(`M${x+170*s} ${y+45*s} q${207*s} ${-75*s} ${73*s} ${85*s} l${-114*s} ${52*s}`, YEL);
    };

    const person = (x, y, s = 1, color = INK) => {
      ring(x, y, 90*s, color);
      line(x, y+46*s, x, y+194*s, color);
      for (const side of [-1, 1]) {
        line(x, y+85*s, x+side*74*s, y+142*s, color);
        line(x, y+194*s, x+side*53*s, y+302*s, color);
      }
    };
    const clock = (x,y,r,angle) => {
      ring(x,y,r*2);
      for (const a of [0, Math.PI/2, Math.PI, Math.PI*1.5]) {
        line(x+r*.84*Math.cos(a), y+r*.84*Math.sin(a), x+r*Math.cos(a), y+r*Math.sin(a), MUTED);
      }
      line(x,y,x,y-r*.57,YEL);
      line(x,y,x+Math.sin(angle)*r*.75,y-Math.cos(angle)*r*.75,YEL);
      dot(x,y);
    };
    const voice = (x,y,color=YEL) => {
      for (const [i,h] of [16,33,78,35,59,107,52,75,39,18,33].entries()) {
        line(x+(i-5)*21,y-h,x+(i-5)*21,y+h,color,{strokeWidth:8});
      }
    };
    const frame = (x,y,w,content,highlight=false) => {
      const h = w*.7;
      rect(x-w/2,y-h/2,w,h,highlight?YEL:MUTED,solid('#0a0a0a'));
      line(x-w*.44,y+h*.29,x+w*.44,y+h*.29,MUTED);
      if (content === 'cup') cup(x,y+h*.21,w/727);
      if (content === 'sink') {
        cup(x-w*.22,y+h*.21,w/940);
        path(`M${x+w*.05} ${y+h*.29} q${w*.02} ${h*.23} ${w*.32} 0`, INK);
        path(`M${x+w*.35} ${y+h*.28} v${-h*.26} q0 ${-h*.37} ${-w*.17} ${-h*.13} v${h*.09}`, INK);
        dot(x+w*.18,y+h*.1,YEL,7);
      }
      if (content === 'window') {
        rect(x-w*.19,y-h*.34,w*.38,h*.45);
        line(x,y-h*.34,x,y+h*.11);
      }
      if (content === 'door') {
        rect(x-w*.14,y-h*.33,w*.28,h*.61);
        dot(x+w*.08,y,MUTED,7);
      }
    };
    const dial = (x,y,turned) => {
      const a = turned ? .88 : -.88;
      ring(x,y,225,turned?YEL:INK);
      for (let i=-4;i<=4;i++) {
        const t=i*.43;
        line(x+135*Math.sin(t),y-135*Math.cos(t),x+154*Math.sin(t),y-154*Math.cos(t),MUTED);
      }
      line(x,y,x+91*Math.sin(a),y-91*Math.cos(a),YEL,{strokeWidth:10});
      dot(x,y);
    };
    const notebook = (x,y) => {
      rect(x-153,y-154,306,308);
      for (let i=-2;i<=2;i++) line(x-176,y+58*i,x-135,y+58*i,MUTED);
      for (let i=-1;i<=1;i++) line(x-83,y+i*68,x+(i===1?40:102),y+i*68,YEL);
    };
    const scene = (x, on, right) => {
      person(x-181,460,.72);
      rect(x-85,353,304,244,INK,solid(on?INK:'#0a0a0a'));
      if (on) path(`M${x-62} 535 l60 -62 l51 43 l60 -103 l75 33`, '#387052', {strokeWidth:8});
      line(x-236,681,x+236,681,MUTED);
      note(x+(right?108:-55),right?616:432,176,101);
    };

    switch (slide.dataset.sketch) {
      case 'cover':
        glasses(1500, 340, 355, YEL);
        path('M180 699 Q550 678 1050 695', YEL, { strokeWidth: 6 });
        break;
      case 'photo':
        rect(221, 282, 622, 472);
        line(263, 654, 802, 654, MUTED);
        cup(507, 609, .94);
        oval(724, 636, 90, 20, '#d19360', hatch('#d19360'));
        point(914, 509, 1198, 509, YEL, 40);
        path('M1440 292 Q1458 465 1630 494 Q1456 514 1440 687 Q1419 515 1248 494 Q1421 467 1440 292Z', YEL, hatch(YEL));
        break;
      case 'stream':
        for (const [i, x] of [210,735,1260].entries()) {
          rect(x, 323, 450, 348);
          line(x+18, 614, x+433, 614, MUTED);
          if (i<2) cup(x+245-i*127, 579, .65);
          if (i>0) {
            rect(x+312-(i-1)*200, 371, 116, 128, MUTED);
            line(x+370-(i-1)*200, 371, x+370-(i-1)*200, 500, MUTED);
          }
        }
        point(224,770,1708,770,YEL,5);
        break;
      case 'pin':
      case 'choice':
        table(384, 694, 1160, .13);
        cup(779, 565, 1.09);
        oval(965,618,117,34,'#d19360',hatch('#d19360'));
        note(1100,290,353,223);
        pin(1145,624);
        if (slide.dataset.sketch==='choice') {
          text(328,323,'The chai?',76,YEL);
          point(460,360,670,428,YEL,23);
          text(1558,735,'The spill?',76,YEL);
          point(1399,728,1023,636,YEL,-33);
        }
        break;
      case 'pose':
        table(722,644,544);
        cup(964,558,.78);
        for (const [x,y,sign] of [[393,612,1],[1512,459,-1]]) {
          phone(x,y,215);
          cup(x+sign*30,y+50,.36);
          line(x+sign*111,y-62,964,411,MUTED,dashed);
          line(x+sign*111,y+65,964,578,MUTED,dashed);
          point(x+sign*111,y,x+sign*267,y-sign*43);
        }
        point(525,321,1368,291,YEL,55);
        break;
      case 'geometry':
        table(138,637,688);
        patch(138,637,688);
        cup(477,540,.68);
        note(1368,320,335,207);
        cup(1283,607,1.16);
        text(491,838,'Plane',75,YEL);
        text(1378,807,'Depth',75,YEL);
        break;
      case 'light':
        for (const x of [493,1380]) {
          const side = x===493 ? -1 : 1;
          ring(x-226,344,113,YEL,hatch(YEL));
          for (const dy of [-70,0,70]) line(x-155,374+dy,x-98,410+dy,YEL);
          oval(x+side*146,687,445,72,MUTED,hatch('#57544d'));
          cup(x,644,1.09,INK,'#59472d');
          path(`M${x-side*88} 522 l${side*22} 77`,YEL,{strokeWidth:17});
          text(x,811,side<0?'A':'B',67);
        }
        break;
      case 'bridge':
        phone(401,505,327);
        cup(403,560,.72);
        point(647,511,906,511,YEL,29);
        table(1027,641,566);
        cup(1265,546,.61);
        glasses(1252,508,601,YEL);
        path('M1547 449 C1660 460 1477 746 1665 698',YEL);
        path(Kit.box(1724,613,133,258,31));
        dot(1724,679);
        text(402,837,'Camera view',64);
        text(1351,837,'Optical see-through',64,YEL);
        break;
      case 'grid':
        for (const x of [530,960,1390]) line(x,249,x,949,MUTED,{strokeWidth:2});
        line(138,600,1781,600,MUTED,{strokeWidth:2});
        for (let i=0;i<8;i++) {
          const x = 315+(i%4)*430, y=i<4?367:732;
          text(x-156,y-77,String(i+1),41,MUTED);
          switch(i) {
            case 0:
              oval(x,y+46,153,35,MUTED);
              pin(x,y+46);
              break;
            case 1:
              patch(x-123,y+37,244);
              break;
            case 2:
              line(x-96,y+52,x+89,y+52);
              point(x-72,y-66,x+19,y+52);
              ring(x+19,y+52,44,YEL);
              break;
            case 3: mugMesh(x-18,y-52,.4);break;
            case 4:
              ring(x+34,y-15,94,YEL,hatch(YEL));
              rect(x-77,y-22,109,96,INK,solid('#0a0a0a'));
              break;
            case 5:
              rect(x-85,y-29,122,95);
              rect(x-36,y-67,122,95,YEL,dashed);
              for (const u of [x-85,x+37]) for (const v of [y-29,y+66]) line(u,v,u+49,v-38,YEL);
              break;
            case 6: floralCard(x,y,168,-6);break;
            case 7:
              ring(x,y,123,YEL);
              line(x,y,x,y-43,YEL);line(x,y,x+37,y+17,YEL);
              break;
          }
        }
        break;
      case 'anchor':
        for (const x of [489,1390]) {
          table(x-309,635,618);
          cup(x-118,545,.78);
          axes(x+92,564);
          note(x+34,265,235,157);
          line(x+92,425,x+92,455,YEL,dashed);
        }
        point(852,476,1025,476,MUTED,38);
        text(490,822,'Before I turn',64);
        text(1391,822,'When I look back',64,YEL);
        break;
      case 'plane':
        table(390,646,1093);
        patch(390,646,1093);
        cup(917,509,1.02);
        text(1565,656,'Boundary',64,YEL);
        point(1472,614,1343,517,YEL,16);
        break;
      case 'raycast':
        phone(339,349,210);
        dot(374,342);
        table(805,610,793);
        cup(1353,490,.75);
        line(754,737,1790,737,MUTED);
        point(386,347,1009,530);
        line(1011,530,1713,737,YEL,dashed);
        dot(1011,530,YEL,25);ring(1011,530,70,YEL);
        ring(1713,737,47,MUTED);
        text(958,322,'Table hit',63,YEL);
        text(1620,810,'Floor hit',57,MUTED);
        break;
      case 'mesh':
        cup(491,686,1.47);
        point(834,530,1044,530,YEL,27);
        mugMesh(1374,347,1.44);
        break;
      case 'occlusion':
        cup(429,670,1.26);
        note(451,409,335,217);
        note(1351,409,335,217);
        cup(1329,670,1.26);
        text(529,817,'Drawn over the cup',65,MUTED);
        text(1429,817,'Hidden by the cup',65,YEL);
        break;
      case 'persist':
        for (const x of [460,1410]) {
          table(x-273,614,546);
          note(x-98,275,225,147);
          pin(x,530);
        }
        ring(817,454,72,YEL);
        line(854,454,1031,454,YEL);
        line(1000,454,1000,508,YEL);line(958,454,958,489,YEL);
        text(915,582,'Anchor ID',61,YEL);
        text(460,815,'Session 1',65);
        text(1410,815,'Session 2',65);
        break;
      case 'code':
        for (const x of [490,1410]) {
          for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++) {
            const u=x+151*i, v=496+125*j;
            ring(u,v,30,MUTED,dashed);
            dot(u+(x===490?j*42:55),v+(x===490?i*24:-32),x===490?INK:YEL,27);
          }
        }
        text(490,755,'Separate corrections',67);
        text(1410,755,'One shared correction',67,YEL);
        text(960,861,'Simulated in Kotlin',51,MUTED);
        break;
      case 'bounds':
        poly([[384,607],[951,607],[1090,746],[251,746]], INK, hatch(MUTED));
        rect(382, 289, 570, 315, INK);
        rect(417, 321, 499, 244, MUTED);
        for (const [x,y] of [[219,267],[343,210]]) rect(x, y, 893, 529, YEL, dashed);
        for (const x of [219,1112]) for (const y of [267,796]) line(x, y, x+124, y-57, YEL);
        point(1472, 459, 1245, 391, YEL, 28);
        text(1511, 539, '3D bounds', 78, YEL);
        text(1511, 637, 'of a laptop', 62);
        break;
      case 'marker':
        floralCard(502, 482, 506);
        point(841, 484, 1044, 484, YEL, 38);
        floralCard(1382, 478, 508, -16);
        axes(1382, 478);
        text(502, 795, 'Reference image', 66);
        text(1382, 795, 'Same image, new pose', 65, YEL);
        break;
      case 'avd':
        rect(186, 268, 578, 478);
        line(186, 393, 764, 393);
        text(471, 331, 'Form Factor', 64, MUTED);
        text(474, 477, 'Phone', 61, MUTED);
        text(473, 636, 'XR', 94, YEL);
        draw('ellipse', [473, 643, 278, 138], YEL);
        point(807, 558, 1000, 558, YEL, 34);
        rect(1046, 268, 688, 478);
        line(1046, 393, 1734, 393);
        text(1384, 331, 'Device', 64, MUTED);
        text(1383, 477, 'XR Headset', 61, MUTED);
        text(1385, 630, 'XR Glasses', 87, YEL);
        draw('ellipse', [1382, 640, 514, 146], YEL);
        break;
      case 'project':
        path('M257 413 L257 313 L482 313 L531 369 H805 V413 M219 414 H848 L783 693 H277Z', INK);
        path('M467 474 L392 545 L467 615 M583 474 L658 545 L583 615 M557 449 L493 645', YEL, {strokeWidth: 7});
        break;
      case 'run':
        draw('ellipse', [959, 390, 320, 320], GREEN);
        poly([[906, 302], [906, 482], [1058, 391]], GREEN, hatch(GREEN));
        break;
      case 'spaces':
        rect(167, 359, 226, 320, MUTED);
        rect(681, 359, 184, 320, MUTED);
        note(324, 314, 413, 419);
        point(913, 519, 1036, 519, YEL, 20);
        poly([[1105, 333], [1246, 383], [1246, 697], [1105, 747]], YEL, hatch('#514424'));
        poly([[1744, 333], [1603, 383], [1603, 697], [1744, 747]], YEL, hatch('#514424'));
        note(1270, 369, 306, 337);
        text(517, 800, 'Home Space', 78);
        text(1425, 800, 'Full Space', 78, YEL);
        text(517, 880, 'Alongside other apps', 54, MUTED);
        text(1425, 880, 'Room for spatial UI', 54, MUTED);
        break;
      case 'journey':
        pin(926,541);
        path('M927 544 C969 731 1046 344 1197 510 S1410 654 1511 498',YEL,dashed);
        ring(1511,421,154,YEL);
        text(1511,406,'?',101,YEL);
        text(924,675,'From here',60);
        text(1517,675,'Which venue?',66);
        break;
      case 'intent':
        floralCard(385,485,343,-6);
        text(390,736,'Read the date',64);
        point(642,484,840,484);
        text(1068,460,'19 Dec',129,YEL);
        text(1077,736,'A fixed lookup',63);
        line(1317,320,1317,765,MUTED,dashed);
        clock(1568,485,135,2.2);
        text(1568,736,'When to leave?',62);
        break;
      case 'evidence':
        pin(368,524);
        text(367,722,'Venue',72);
        clock(942,472,130,2.1);
        text(944,722,'Start time',72);
        path('M1370 550 C1422 327 1580 674 1683 407',YEL,dashed);
        dot(1370,550,INK,21);
        pin(1683,407);
        text(1520,722,'Travel time',72);
        break;
      case 'meeting':
        person(465,393,1.12);
        voice(725,446);
        text(594,808,'On my own',66);
        person(1203,392,1.12);
        person(1584,466,.78,MUTED);
        person(1725,466,.78,MUTED);
        note(1290,286,198,141);
        text(1439,808,'In a meeting',66);
        break;
      case 'remember':
        clock(494,508,158,1.1);
        text(491,777,'Just this meeting',72);
        text(955,503,'or',86,MUTED);
        notebook(1394,502);
        text(1394,777,'Remember it?',72,YEL);
        break;
      case 'context':
        floralCard(375,488,341,-8);
        person(951,353,1.02);
        scene(1498,false,false);
        text(376,783,'The world',73);
        text(952,783,'The person',73);
        text(1502,783,'The situation',73,YEL);
        break;
      case 'situation':
        for (const [i,label] of ['Find regions','Rate each region','Choose a layout'].entries()) {
          const x=343+i*603;
          scene(x,true,i===2);
          if (i===0) {
            rect(x-257,401,149,296,YEL,dashed);
            rect(x-99,336,334,278,YEL,dashed);
          }
          if (i===1) {
            line(x-43,382,x+172,568,RED,{strokeWidth:9});
            line(x-43,568,x+172,382,RED,{strokeWidth:9});
          }
          if (i<2) point(x+263,501,x+317,501);
          text(x,824,label,62,i===1?YEL:INK);
        }
        break;
      case 'live':
        voice(287,465);
        floralCard(544,465,226,-5);
        point(703,464,823,464);
        path('M930 586 C775 565 798 382 918 380 C972 216 1178 263 1197 382 C1362 345 1412 553 1260 588Z');
        text(1097,457,'Gemini Live',73,YEL);
        point(1400,465,1515,465);
        note(1560,354,232,196);
        text(420,714,'Voice + selected image',61);
        text(1100,714,'Firebase AI Logic',62);
        text(1662,714,'Tool proposal',61);
        break;
      case 'clocks':
        for (const x of [492,1419]) {
          const offset=x===492?0:-230;
          rect(x-347,308,694,430);
          cup(x+offset,589,.78);
          text(x+offset,661,'cup-7',56,YEL);
          line(x-19,487,x+19,487,GREEN);line(x,468,x,506,GREEN);
          if (offset) {
            floralCard(x+51,483,177,4);
            ring(x,487,102,RED,dashed);
            point(x-64,386,x-206,412,YEL,36);
          }
        }
        point(891,505,1023,505,YEL,29);
        text(485,822,'“That one.”',73);
        text(1419,822,'Reply arrives',73);
        break;
      case 'verify':
        scene(332,true,false);
        scene(951,true,true);
        point(589,508,683,508);
        point(1247,508,1357,508);
        text(1559,484,'Ask.',131,YEL);
        text(333,804,'Blocked',68,RED);
        text(957,804,'Try once more',68);
        text(1555,804,'Still unsure?',66);
        break;
      case 'repair':
        rect(252,298,506,374);
        path('M370 370 L304 433 L370 501 M578 373 L649 432 L578 505 M501 360 L442 517',INK);
        line(344,585,673,585,RED,{strokeWidth:8});
        point(843,457,1080,457,YEL,62);
        rect(1159,298,506,374);
        path('M1265 370 L1201 433 L1265 501 M1486 373 L1558 432 L1486 505 M1404 360 L1343 517');
        path('M1278 584 l43 38 l82 -95',GREEN,{strokeWidth:9});
        text(502,781,'Unity error',66);
        text(1414,781,'Revised code',66);
        break;
      case 'vote':
        frame(409,506,438,'door',true);
        text(408,791,'Current frame',62);
        text(795,508,'or',87,MUTED);
        for (const [i,content] of ['sink','window','door'].entries()) frame(1015+i*302,506,268,content,i===2);
        text(1317,790,'History + current frame',63);
        break;
      case 'visible':
        for (const [i,content] of ['sink','window','door'].entries()) frame(430+i*530,437,402,content,i===2);
        text(430,662,'Earlier',57,MUTED);
        text(1490,662,'Now',57,YEL);
        break;
      case 'paired':
        text(415,328,'Task',59,MUTED);
        text(959,328,'Image',59,MUTED);
        text(1494,328,'With history',59,MUTED);
        line(154,389,1750,389,MUTED);
        for (const [i,label] of ['Visible now','Nearest fixture'].entries()) {
          const y = 512+i*218;
          text(415,y,label,76);
          text(959,y,i?'25.5%':'70.0%',104);
          point(1141,y,1291,y,i?GREEN:RED);
          text(1494,y,i?'45.6%':'59.6%',104,i?GREEN:RED);
        }
        break;
      case 'dumb-zone':
        for (const [i,count] of [1,3,6].entries()) {
          const x=360+i*590;
          for (let k=count-1;k>=0;k--) frame(x+28*k-14*(count-1),543-k*33,317,k?'door':'cup',!k);
          text(x,793,`${count-1} extra frames`,60);
        }
        break;
      case 'clustering':
        for (const [i,count] of [1,3,5].entries()) {
          const x=359+i*599;
          rect(x-260,334,520,354,MUTED);
          for (let n=0;n<count;n++) cup(x+[0,-174,174,-88,88][n],n>2?482:603,.43,n?INK:YEL);
          text(x,800,`${count-1} distractors`,60);
        }
        break;
      case 'position':
        for (let row=0;row<3;row++) {
          text(341,348+row*216,['Start','Middle','End'][row],64);
          for (let i=0;i<5;i++) {
            const key=i===row*2;
            frame(681+244*i,348+216*row,209,key?'cup':'door',key);
          }
        }
        break;
      case 'brain-lab':
        ring(332,456,229);
        line(417,538,546,674);
        path('M254 475 l47 -52 l32 76 l50 -104 l27 78',YEL);
        dial(963,498,true);
        notebook(1545,487);
        path('M1532 544 l172 -183 l38 37 l-176 173 l-60 12Z',YEL,solid('#19170f'));
        text(383,794,'Read a signal',69);
        text(965,794,'Steer this run',69,YEL);
        text(1545,794,'Edit weights',69);
        break;
      case 'dots':
        dot(385,378,RED,145);
        dot(385,681,GREEN,145);
        line(728,298,728,787,MUTED,dashed);
        dial(1056,517,false);
        point(1241,508,1383,508);
        dial(1572,517,true);
        text(1314,779,'L17H0',63,YEL);
        break;
      case 'vertical':
      case 'behind': {
        const above=slide.dataset.sketch==='vertical';
        if (above) {
          dot(387,394,RED,115);
          dot(387,640,GREEN,115);
        } else {
          rect(230,338,275,268,RED,hatch(RED));
          cup(474,690,1.08,INK,'#245844');
        }
        text(944,382,'Baseline',62,MUTED);
        text(1527,382,'Steered',62,MUTED);
        text(938,541,above?'78.5%':'50.4%',125);
        point(1138,541,1317,541);
        text(1533,541,above?'97.3%':'50.4%',125,above?GREEN:YEL);
        text(1230,762,above?'Dots · L17H0':'WhatsUp · L23H3',67);
        break;
      }
      case 'd4rt':
        for (let i=0;i<3;i++) {
          const x=356+600*i;
          table(x-229,626,463);
          cup(x-65+65*i,563,.58);
          if (i===1) {
            rect(x-121,303,243,340,INK,solid('#181715'));
            text(x,465,'?',123,YEL);
          }
          dot(x-66+65*i,664,YEL,21);
          if (i<2) line(x-40+65*i,664,x+565+65*i,664,YEL,dashed);
          text(x,802,['Seen','Estimated','Seen again'][i],68,i===1?YEL:INK);
        }
        break;
      case 'gesture':
        for (let i=0;i<3;i++) cup(467+i*502,688,.77,i===1?YEL:INK);
        path('M1397 298 L1278 277 Q1223 257 1179 277 L984 355 Q964 381 1001 391 L1135 352 L1112 393 Q1110 411 1135 416 L1155 418 Q1151 444 1182 442 L1206 440 Q1213 460 1246 449 L1340 405 L1413 414Z',YEL,hatch('#695832'));
        line(963,385,950,463,YEL,dashed);
        voice(566,344);
        break;
      case 'loops':
        for (const [y, label] of [[388,'XR'],[723,'Robotics']]) {
          text(223,y,label,61,MUTED);
          text(485,y,'Perceive',65);
          point(620,y,707,y,INK);
          text(847,y,'Reason',65);
          if (y===388) {
            point(964,y,1014,y,INK);
            text(1118,y-32,'Human',49,YEL);
            text(1118,y+23,'receives',49,YEL);
            text(1118,y+76,'guidance',49,YEL);
            point(1230,y,1290,y,INK);
            text(1395,y-25,'Human',56,YEL);
            text(1395,y+35,'acts',56,YEL);
          } else {
            point(964,y,1051,y,INK);
            text(1285,y,'Robot acts',76,YEL);
          }
          point(1502,y,1582,y,INK);
          text(1698,y,'Verify',65);
          path(`M1701 ${y+58} q0 96 -105 96 H568 q-86 0 -86 -80`,MUTED,dashed);
          point(482,y+115,482,y+62,MUTED);
        }
        break;
      case 'relationship':
        rect(224,315,511,393);
        cup(464,602,.76);
        point(827,506,1049,506,YEL,35);
        table(1120,648,623);
        cup(1298,568,.7);
        pin(1532,566);
        note(1487,268,265,184);
        text(482,823,'A picture of my chai',66);
        text(1432,823,'An answer beside it',66,YEL);
        break;
    }
  }
})();
