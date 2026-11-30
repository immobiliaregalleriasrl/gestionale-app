// Galleria OS - Gemello digitale del cantiere (v3)
// Sagome ricalcate dalle tavole depositate; strutture, infissi, cartongessi e cavedi
// riconoscibili; flussi di energia e acqua animati lungo i percorsi reali.
// Palette Galleria: salvia, crema, inchiostro, terracotta.
(function(){
  'use strict';

  const PAL = {
    salvia: 0x7f957f, salviaViva: 0x9ab49a, crema: 0xf1ece0, cremaScuro: 0xddd5c4,
    inchiostro: 0x23281f, terracotta: 0xc06b4a, ocra: 0xcf9c62, grigio: 0x6f7468,
    vetro: 0x9eb4a8
  };
  const STATO_COLORE = {
    'Disponibile': PAL.salviaViva, 'Da verificare': 0xd9d2c2, 'Opzionata': PAL.ocra,
    'Riservata': PAL.ocra, 'Venduta': PAL.terracotta, 'Non in vendita': PAL.grigio
  };
  // Impianti: sistemi reali del cantiere (preventivi e computi in archivio)
  const IMPIANTI = [
    { id: 'clima', nome: 'Clima canalizzato + VMC (Innova)', colore: 0xcf9c62, off: [-1.6, -1.2] },
    { id: 'idrico', nome: 'Idrico-sanitario / pompa di calore R290', colore: 0x6f8f9f, off: [1.6, -1.2] },
    { id: 'elettrico', nome: 'Montanti elettrici', colore: 0xc06b4a, off: [-1.6, 1.2] },
    { id: 'pluviali', nome: 'Colonne pluviali', colore: 0x6f7468, off: [1.6, 1.2] }
  ];

  // Sagome estratte dalle tavole di progetto depositate, in metri, scala 1:100.
  // Veridia: TAV 03 "Piante in progetto" (pianta piano secondo), perimetro ricalcato
  // dal file del server e ortogonalizzato sui muri.
  const PTS_VERIDIA = [[-13.6,-6.8],[-13.6,-3.6],[-12.9,-3.6],[-12.9,-1.9],[-14.9,-1.9],[-14.9,1.8],[-13,1.8],[-13,3.8],[-13.4,3.8],[-13.4,6.9],[-10.2,6.9],[-8.2,8.7],[-8.2,7.6],[-5.7,7.6],[-5.7,9.1],[0.4,9.1],[0.4,7.7],[6.7,7.7],[6.7,8.7],[8.9,6.8],[14.5,6.8],[14.5,5.7],[13.3,5.7],[13.3,4.3],[14.9,4.3],[14.9,-6.8],[8.5,-6.8],[8.5,-8.4],[6.7,-8.4],[6.7,-7.8],[0.5,-7.8],[0.5,-9.1],[-5.6,-9.1],[-5.6,-7.7],[-8.2,-7.7],[-8.2,-8.5],[-9.9,-8.5],[-9.9,-6.8]];
  // Gallery Water Palace: tavola 5 Ayllon "Pianta piano terzo", perimetro ricalcato dal file del server.
  const PTS_GWP = [[-29.1,3.7],[-28.8,8.4],[-26.1,8.6],[-25.4,11.1],[-23.2,11],[-23.2,9.8],[-22,8.2],[-20.4,9.5],[-19.8,8.9],[-17.1,8.8],[-16.8,9.8],[-15.9,9.7],[-14.4,11.3],[-13.7,11.2],[-13.4,10.2],[-10.3,10.5],[-7.7,9.2],[-5.2,10.2],[-3.1,9.6],[-2.6,11.3],[-1.3,10.9],[-1,9.8],[13.7,10.3],[15.6,8.3],[16.8,9],[16.9,10.1],[18.1,10.3],[19.1,9.7],[18.9,7.8],[20.2,6.7],[21.9,7.4],[22.3,9.7],[24.3,10.6],[26.4,9.7],[28.3,7],[28,5.6],[24.7,2.1],[28.2,1.7],[29.1,0.3],[28.8,-1.3],[27.1,-2.8],[24.7,-3.5],[21.9,-1.2],[21.6,-0.2],[20.6,0.1],[18.4,-0.2],[18.3,-1],[17.1,-1.7],[14.1,0.6],[12,0.6],[11.6,-0.2],[5,1.5],[4.9,3.2],[1.6,3.2],[0.6,-0.4],[-0.2,-0.7],[-0.6,-2.5],[-0,-3],[-1.7,-10],[-2.5,-11],[-3.8,-11.3],[-6.9,-9.7],[-8.8,-7.1],[-12.6,-7.1],[-14.6,-6.3],[-17.2,-6.6],[-18,-4.8],[-17.7,-3.4],[-17,-3.4],[-16.7,-5],[-14.8,-5],[-14.8,-4.4],[-16.3,-4.3],[-16.3,-2.9],[-14.6,-2.3],[-17,-1.5],[-17.8,0.4],[-19.3,0.3],[-19.1,-2],[-21.2,-3.5],[-21.6,-3.1],[-20.5,-0.8],[-27.1,2.5],[-28.4,2.6]];
  function sagomaDaPunti(THREE, pts, s, raggio){
    const k = Math.max(.6, 1 - s / raggio); // rientro dei piani alti, proporzionale
    const sh = new THREE.Shape();
    pts.forEach(([x, z], i) => { i ? sh.lineTo(x * k, z * k) : sh.moveTo(x * k, z * k); });
    sh.closePath();
    return sh;
  }
  function sagomaVeridia(THREE, s){ return sagomaDaPunti(THREE, PTS_VERIDIA, s, 16); }
  function sagomaGWP(THREE, s){ return sagomaDaPunti(THREE, PTS_GWP, s, 22); }

  // ---- costruzione istanziata dai segmenti reali dei DWG (window.GOS_CAD) ----
  function shapeDaPerimetro(THREE, pts){
    const sh = new THREE.Shape();
    pts.forEach(([x, y], i) => { i ? sh.lineTo(x, -y) : sh.moveTo(x, -y); });
    sh.closePath();
    return sh;
  }
  function istanzeSegmenti(THREE, g, segs, mat, h, y0, th, maxN){
    const uso = segs.filter(s => Math.hypot(s[2] - s[0], s[3] - s[1]) < 25).slice(0, maxN || 500);
    if (!uso.length) return null;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, h, th), mat, uso.length);
    const o = new THREE.Object3D();
    uso.forEach(([x1, y1, x2, y2], i) => {
      const len = Math.max(Math.hypot(x2 - x1, y2 - y1), .15);
      o.position.set((x1 + x2) / 2, y0 + h / 2, -(y1 + y2) / 2);
      o.rotation.set(0, Math.atan2(-(y2 - y1), x2 - x1), 0);
      o.scale.set(len, 1, 1);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    g.add(im);
    return im;
  }
  function istanzeBlocchi(THREE, g, blocchi, mat, h, y0, th){
    if (!blocchi.length) return null;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, h, th), mat, blocchi.length);
    const o = new THREE.Object3D();
    blocchi.forEach(([x, y, rot, w], i) => {
      o.position.set(x, y0 + h / 2, -y);
      o.rotation.set(0, rot, 0);
      o.scale.set(Math.max(w, .6), 1, 1);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    g.add(im);
    return im;
  }
  // EX MACRO - "Tavola capannone" (Geom. Uscidda, settembre 2026): capannone industriale
  // di Via Singapore, 89,2 x 28,2 m, due file di pilastri interni a interasse 9,8 m.
  // Misure e coordinate dei pilastri rilevate dalla tavola in scala 1:100.
  const PTS_EXMACRO = [[-44.6,-14.1],[44.6,-14.1],[44.6,14.1],[-44.6,14.1]];
  const PIL_EXMACRO = [[-34.2,-4.4],[-34.2,4.6],[-24.4,-4.4],[-24.4,4.6],[-14.6,-4.4],[-14.6,4.6],[-4.9,-4.4],[-4.9,4.5],[4.9,-4.4],[4.9,4.6],[14.6,-4.4],[14.6,4.6],[24.4,-4.4],[24.4,4.6]];
  function sagomaGenerica(THREE, s, lato){
    const L = (lato || 11) - s, P = L * .78;
    const sh = new THREE.Shape();
    sh.moveTo(-L, -P); sh.lineTo(L, -P); sh.lineTo(L, P); sh.lineTo(-L, P); sh.closePath();
    return sh;
  }

  /* ---------- interni Veridia: stanze e arredo dalle piante (TAV 03) ---------- */
  let MAT = null;
  function materialiArredo(THREE){
    if (MAT) return MAT;
    const std = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? .8 : r });
    MAT = {
      muro: std(0xe6dfcf, .9), legno: std(0x9a8468, .7), tessuto: std(0xded5c2, .95),
      scuro: std(0x3a3f35, .8), bianco: std(0xf4f0e6, .6), verde: std(0x6d8a66, 1),
      vetro: new THREE.MeshStandardMaterial({ color: 0xbcd6c8, roughness: .15, metalness: .1, transparent: true, opacity: .45 }),
      clima: new THREE.MeshStandardMaterial({ color: 0xcf9c62, roughness: .4, emissive: 0xcf9c62, emissiveIntensity: .25 }),
      tegole: std(0x9e5a3e, .95),
      cemento: std(0xb3ada0, .95),          // struttura in c.a.
      cartongesso: std(0xf2eee4, .9),       // tramezzi e contropareti
      infisso: std(0x4a5044, .5),           // telai dei serramenti
      acciaio: new THREE.MeshStandardMaterial({ color: 0x8e938c, roughness: .35, metalness: .6 })
    };
    return MAT;
  }

  // Punti equidistanti lungo il perimetro (per pilastri e serramenti)
  function campionaPerimetro(pts, k, passo){
    const out = [];
    let resto = 0;
    for (let i = 0; i < pts.length; i++){
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ax = a[0]*k, az = a[1]*k, bx = b[0]*k, bz = b[1]*k;
      const len = Math.hypot(bx - ax, bz - az);
      let d = passo - resto;
      while (d < len){
        const t = d / len;
        out.push([ax + (bx-ax)*t, az + (bz-az)*t, Math.atan2(bz-az, bx-ax)]);
        d += passo;
      }
      resto = len - (d - passo);
    }
    return out;
  }
  // Serramenti: telaio scuro + specchiatura in vetro, istanziati lungo i fronti lunghi
  function infissiPiano(THREE, g, pts, k){
    const M = materialiArredo(THREE);
    const mods = [];
    for (let i = 0; i < pts.length; i++){
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ax = a[0]*k, az = a[1]*k, bx = b[0]*k, bz = b[1]*k;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 3.2) continue;
      const n = Math.floor(len / 2.9);
      const ang = Math.atan2(bz - az, bx - ax);
      for (let m2 = 0; m2 < n; m2++){
        const t = (m2 + .5) / n;
        mods.push([ax * .995 + (bx-ax)*.995*t, az * .995 + (bz-az)*.995*t, ang]);
      }
    }
    if (!mods.length) return;
    const HF = 1.7, o = new THREE.Object3D();
    [[new THREE.BoxGeometry(2.45, HF, .06), M.infisso], [new THREE.BoxGeometry(2.3, HF - .16, .05), M.vetro]].forEach(([geo, mat]) => {
      const im = new THREE.InstancedMesh(geo, mat, mods.length);
      mods.forEach(([x, z, ang], ii) => {
        o.position.set(x, .5 + HF / 2, z); o.rotation.set(0, -ang, 0); o.updateMatrix();
        im.setMatrixAt(ii, o.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      g.add(im);
    });
  }
  // Pilastri in cemento armato lungo il perimetro del piano
  function pilastriPiano(THREE, g, pts, k, h){
    const M = materialiArredo(THREE);
    const pos = campionaPerimetro(pts, k * .975, 4.8);
    if (!pos.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(.38, h, .38), M.cemento, pos.length);
    const o = new THREE.Object3D();
    pos.forEach(([x, z], ii) => { o.position.set(x, h / 2 + .3, z); o.rotation.set(0, 0, 0); o.updateMatrix(); im.setMatrixAt(ii, o.matrix); });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true;
    g.add(im);
  }
  function boxA(THREE, mat, w, h, d, x, y, z){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }
  // Un'unità tipo di Veridia (quadrante sx,sz): soggiorno/pranzo verso la veranda,
  // due camere verso il bordo corto, bagno e disimpegno verso il nucleo.
  function arredaUnita(THREE, g, pos, quad, SOLAIO, dettagli, impiantiLocali){
    const M = materialiArredo(THREE);
    const [sx, sz] = quad;
    const X = x => sx * x, Z = z => sz * z;
    const Y0 = SOLAIO;
    const agg = (m, lod) => { m.castShadow = false; g.add(m); if (lod !== false) dettagli.push(m); return m; };
    const HM = 2.45, T = .09;
    // pareti interne (tratte dalla pianta tipo)
    agg(boxA(THREE, M.cartongesso, 7.4, HM, T, X(4.9), Y0 + HM/2, Z(5.0)));           // soggiorno | camere
    agg(boxA(THREE, M.cartongesso, T, HM, 3.6, X(4.9), Y0 + HM/2, Z(7.0)));           // camera | camera
    agg(boxA(THREE, M.cartongesso, T, HM, 2.3, X(3.6), Y0 + HM/2, Z(3.3)));           // bagno
    agg(boxA(THREE, M.cartongesso, 2.5, HM, T, X(2.45), Y0 + HM/2, Z(4.4)));          // bagno
    // soggiorno/pranzo
    agg(boxA(THREE, M.tessuto, 2.2, .62, .92, X(7.1), Y0 + .31, Z(1.2)));      // divano
    agg(boxA(THREE, M.tessuto, .9, .62, 1.8, X(8.0), Y0 + .31, Z(2.4)));       // divano, penisola
    agg(boxA(THREE, M.legno, 1.5, .73, .9, X(5.1), Y0 + .37, Z(3.5)));         // tavolo pranzo
    for (const [dx, dz] of [[-1,-0.7],[1,-0.7],[-1,0.7],[1,0.7]])
      agg(boxA(THREE, M.scuro, .4, .45, .4, X(5.1) + dx*.95, Y0 + .23, Z(3.5) + dz*.8));
    agg(boxA(THREE, M.legno, .62, .95, 3.1, X(1.6), Y0 + .48, Z(2.2)));        // cucina lineare
    agg(boxA(THREE, M.bianco, .62, .04, 3.1, X(1.6), Y0 + .97, Z(2.2)));       // piano cucina
    // camera matrimoniale
    agg(boxA(THREE, M.tessuto, 1.75, .5, 2.05, X(2.9), Y0 + .25, Z(7.2)));     // letto
    agg(boxA(THREE, M.legno, 1.75, .95, .12, X(2.9), Y0 + .5, Z(8.25)));       // testiera
    agg(boxA(THREE, M.legno, 2.2, 2.2, .6, X(1.45), Y0 + 1.1, Z(6.4)));        // armadio
    // camera singola
    agg(boxA(THREE, M.tessuto, 1.15, .5, 1.95, X(6.9), Y0 + .25, Z(7.2)));     // letto
    agg(boxA(THREE, M.legno, 1.5, 2.2, .58, X(8.1), Y0 + 1.1, Z(6.3)));        // armadio
    // bagno
    agg(boxA(THREE, M.bianco, .55, .42, .68, X(2.0), Y0 + .21, Z(2.6)));       // sanitari
    agg(boxA(THREE, M.bianco, .55, .42, .68, X(2.0), Y0 + .21, Z(3.5)));
    agg(boxA(THREE, M.vetro, .9, 1.9, .9, X(3.1), Y0 + .95, Z(2.6)));          // doccia
    // veranda coperta: verde e seduta
    const pianta = new THREE.Mesh(new THREE.SphereGeometry(.42, 8, 7), M.verde);
    pianta.position.set(X(11.6), Y0 + 1.15, Z(1.3)); agg(pianta);
    agg(boxA(THREE, M.legno, .34, .75, .34, X(11.6), Y0 + .38, Z(1.3)), false);
    agg(boxA(THREE, M.tessuto, 1.6, .45, .7, X(11.2), Y0 + .22, Z(-1.1)));     // seduta esterna
    // clima canalizzato + VMC (fornitura Innova, preventivi Domina) sul disimpegno
    const mac = boxA(THREE, M.clima, .95, .3, .5, X(2.5), Y0 + 2.3, Z(5.2));
    mac.visible = false; g.add(mac); impiantiLocali.push(mac);
    const canale = boxA(THREE, M.clima, 3.6, .16, .3, X(5.0), Y0 + 2.42, Z(5.2));
    canale.visible = false; g.add(canale); impiantiLocali.push(canale);
  }

  function etichetta(THREE, testo, colore){
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(35,40,31,.82)'; g.beginPath();
    g.roundRect(4, 4, 248, 88, 18); g.fill();
    g.fillStyle = colore || '#f1ece0';
    g.font = '500 44px Geist, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(testo, 128, 50);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
    m.scale.set(4.6, 1.72, 1);
    return m;
  }

  function mount(container, dati, opts){
    const { THREE, OrbitControls, EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = window.THREE3D;
    const notte = document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    const onPick = (opts && opts.onPick) || function(){};

    const nomeProg = (dati.nome || '').toLowerCase();
    const isVeridia = nomeProg.includes('veridia') || nomeProg.includes('mozart');
    const isGWP = !isVeridia && (nomeProg.includes('water') || nomeProg.includes('capotesta'));
    const isExMacro = !isVeridia && !isGWP && (nomeProg.includes('macro') || nomeProg.includes('singapore'));
    const CAM0 = isGWP ? [52, 34, 58] : isExMacro ? [66, 40, 74] : [34, 26, 40];

    const W = container.clientWidth, H = container.clientHeight || 540;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(notte ? 0x14160f : 0xefe9db);
    scene.fog = new THREE.Fog(scene.background, 70, 190);

    const camera = new THREE.PerspectiveCamera(40, W / H, .1, 500);
    if (window.__camOverride) CAM0.splice(0, 3, ...window.__camOverride);
    camera.position.set(CAM0[0], CAM0[1], CAM0[2]);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(W, H);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = notte ? .95 : 1.08;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(notte ? 0x77846f : 0xfdf9ee, notte ? 0x12140d : 0x8a9a8c, notte ? .6 : .9));
    const sole = new THREE.DirectionalLight(notte ? 0xe8cfa0 : 0xfff3dd, notte ? 1.2 : 1.5);
    sole.position.set(30, 42, 18);
    sole.castShadow = true;
    sole.shadow.mapSize.set(2048, 2048);
    const SB = isGWP ? 55 : 40;
    const sc = sole.shadow.camera; sc.left = -SB; sc.right = SB; sc.top = SB; sc.bottom = -SB;
    scene.add(sole);

    const terra = new THREE.Mesh(
      new THREE.CircleGeometry(95, 72).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: notte ? 0x191c13 : 0xe2dac7, roughness: 1 })
    );
    terra.receiveShadow = true; scene.add(terra);
    const griglia = new THREE.GridHelper(140, 70, PAL.salvia, PAL.salvia);
    griglia.material.transparent = true; griglia.material.opacity = notte ? .16 : .2;
    griglia.position.y = .02; scene.add(griglia);

    // ---------- edificio ----------
    const piani = isExMacro ? [] : (dati.piani || []);
    const H_PIANO = 3.1, SOLAIO = .32, GAP = .1;
    const edificio = new THREE.Group(); scene.add(edificio);
    const pickables = [], gruppiPiano = [], etichette = [];

    const matFacciata = new THREE.MeshStandardMaterial({ color: PAL.crema, roughness: .78 });
    const matSolaio = new THREE.MeshStandardMaterial({ color: PAL.cremaScuro, roughness: .85 });
    const matCore = new THREE.MeshStandardMaterial({ color: 0xcdc4ae, roughness: .8 });
    const matRingh = new THREE.MeshStandardMaterial({ color: PAL.inchiostro, roughness: .35, metalness: .3 });

    // geometrie reali dai DWG di progetto, quando disponibili
    const CADD = window.GOS_CAD || {};
    const cad = isVeridia ? CADD.veridia : isGWP ? CADD.gwp : null;
    const cadPianiTutti = cad && cad.piani ? cad.piani.filter(p => p.area > 60) : [];
    const tratto = cad && cad.tratto && cad.tratto.length ? cad.tratto : null;
    const cadPiani = !tratto && cadPianiTutti.length ? cadPianiTutti : null;
    const nP = tratto ? tratto.length : cadPiani ? cadPiani.length : piani.length;
    const dettagli = [], impiantiLocali = [];

    // --- resa fedele al tratto: ogni segmento del disegno, curve comprese
    if (tratto){
      const M = materialiArredo(THREE);
      const HP = 3.0; // 2,70 netti + solaio
      const matAcqua = new THREE.MeshStandardMaterial({ color: 0x5f93a8, roughness: .15, metalness: .1, transparent: true, opacity: .82, emissive: 0x5f93a8, emissiveIntensity: .25 });
      const matBordo = new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: .6 });
      const matVetroT = new THREE.MeshStandardMaterial({ color: 0xb9c9c2, roughness: .18, metalness: .15, transparent: true, opacity: .5, emissive: 0x8fa39a, emissiveIntensity: .12 });
      const classi = {
        muro:      { h: 2.75, th: .16, mat: M.muro },
        tramezzo:  { h: 2.6,  th: .09, mat: M.cartongesso },
        vetro:     { h: 2.55, th: .05, mat: matVetroT },
        parapetto: { h: 1.1,  th: .1,  mat: M.muro },
        ascensore: { h: 2.75, th: .12, mat: M.cemento },
        scala:     { h: .5,   th: .06, mat: M.cemento },
        piscina:   { h: .35,  th: .12, mat: matBordo },
        pav:       { h: .06,  th: .06, mat: matBordo },
        porta:     { h: 2.1,  th: .05, mat: M.legno },
        pilastro:  { h: 2.75, th: .3,  mat: M.cemento },
        struttura: { h: 2.75, th: .18, mat: M.cemento },
        arredo:    { h: .62,  th: .045, mat: M.legno },
        elettrico: { h: .06,  th: .03, y0: 2.35, mat: new THREE.MeshStandardMaterial({ color: 0xc8963c, emissive: 0xc8963c, emissiveIntensity: .35, roughness: .5 }) },
        idrico:    { h: .06,  th: .04, y0: .12, mat: new THREE.MeshStandardMaterial({ color: 0x5f93a8, emissive: 0x5f93a8, emissiveIntensity: .3, roughness: .5 }) },
      };
      const matVerde = new THREE.MeshStandardMaterial({ color: 0x8aa37a, roughness: .95 });
      tratto.forEach((pc, i) => {
        const g = new THREE.Group();
        g.userData.baseY = (typeof pc.z === 'number') ? pc.z : i * HP;
        g.position.y = g.userData.baseY;
        if (pc.perimetro && pc.perimetro.length > 2){
          const shp = shapeDaPerimetro(THREE, pc.perimetro);
          const gSol = new THREE.ExtrudeGeometry(shp, { depth: SOLAIO, bevelEnabled: false });
          gSol.rotateX(-Math.PI / 2);
          const sol = new THREE.Mesh(gSol, matSolaio);
          sol.position.y = SOLAIO; sol.receiveShadow = true; sol.castShadow = true;
          g.add(sol);
        }
        for (const [cl, def] of Object.entries(classi)){
          const segs = (pc.segs && pc.segs[cl]) || [];
          if (!segs.length) continue;
          let h = (cl === 'tramezzo' && i === 0) ? 1.0 : def.h;
          if (pc.hMax) h = Math.min(h, pc.hMax);
          istanzeSegmenti(THREE, g, segs, def.mat, h, SOLAIO + (def.y0 || 0), def.th, cl === 'arredo' || cl === 'muro' ? 2400 : 1200);
        }
        (pc.verde || []).forEach(v => {
          if (v.length < 3) return;
          const gV = new THREE.ExtrudeGeometry(shapeDaPerimetro(THREE, v), { depth: .05, bevelEnabled: false });
          gV.rotateX(-Math.PI / 2);
          const pr = new THREE.Mesh(gV, matVerde);
          pr.position.y = SOLAIO + .06; g.add(pr);
        });
        (pc.acqua || []).forEach(a => {
          if (a.length < 3) return;
          const gA = new THREE.ExtrudeGeometry(shapeDaPerimetro(THREE, a), { depth: .16, bevelEnabled: false });
          gA.rotateX(-Math.PI / 2);
          const acq = new THREE.Mesh(gA, matAcqua);
          acq.position.y = SOLAIO + .3; g.add(acq);
        });
        // unita' del database distribuite dentro il perimetro vero del piano
        const dbU = ((piani[i] && piani[i].unita) || []);
        if (dbU.length && pc.perimetro.length > 2){
          const bx = pc.perimetro.map(p => p[0]), bz = pc.perimetro.map(p => p[1]);
          const x0 = Math.min(...bx), x1 = Math.max(...bx);
          const zc = -(Math.min(...bz) + Math.max(...bz)) / 2;
          const prof = Math.min(9, (Math.max(...bz) - Math.min(...bz)) - 4);
          const span = (x1 - x0) - 2.4;
          dbU.forEach((u, j) => {
            const w = Math.max(2.2, span / dbU.length - .5);
            const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.3, Math.max(prof, 2.5)),
              new THREE.MeshStandardMaterial({ color: STATO_COLORE[u.stato] || 0xd9d2c2, roughness: .55, transparent: true, opacity: .22, depthWrite: false }));
            box.position.set(x0 + 1.2 + (j + .5) * (span / dbU.length), SOLAIO + 1.5, zc);
            box.userData.unita = u;
            g.add(box); pickables.push(box);
          });
        }
        const lab = etichetta(THREE, 'P ' + pc.nome, '#6b7261');
        const px = pc.perimetro.length ? pc.perimetro[0] : [0, 0];
        lab.position.set(px[0] - 2, SOLAIO + 1.4, -px[1]);
        lab.visible = false; g.add(lab); etichette.push(lab);
        edificio.add(g); gruppiPiano.push(g);
      });
    }

    if (cadPiani){
      const M = materialiArredo(THREE);
      cadPiani.forEach((pc, i) => {
        const g = new THREE.Group();
        g.userData.baseY = i * (H_PIANO + GAP);
        g.position.y = g.userData.baseY;
        const shape = shapeDaPerimetro(THREE, pc.perimetro);
        const gSol = new THREE.ExtrudeGeometry(shape, { depth: SOLAIO, bevelEnabled: false });
        gSol.rotateX(-Math.PI / 2);
        const solaio = new THREE.Mesh(gSol, matSolaio);
        solaio.position.y = SOLAIO; solaio.castShadow = solaio.receiveShadow = true;
        g.add(solaio);
        const gCor = new THREE.ExtrudeGeometry(shape, { depth: H_PIANO - SOLAIO - .12, bevelEnabled: false });
        gCor.rotateX(-Math.PI / 2);
        const corpo = new THREE.Mesh(gCor, new THREE.MeshStandardMaterial({
          color: PAL.crema, roughness: .72, transparent: true, opacity: .18, depthWrite: false
        }));
        corpo.position.y = H_PIANO - .12;
        g.add(corpo);
        // muri e tramezzi reali del piano (dal layer muri della tavola)
        istanzeSegmenti(THREE, g, pc.muri || [], M.cartongesso, H_PIANO - SOLAIO - .55, SOLAIO, .11, 420);
        // vani scala e ascensori in c.a.
        istanzeSegmenti(THREE, g, pc.coreseg || [], M.cemento, H_PIANO - SOLAIO, SOLAIO, .22, 160);
        // piscine reali del piano (dal layer PISCINA del progetto)
        (cad.piscine || []).filter(ps => ps.piano === i).forEach(ps => {
          const xs = ps.pts.map(p => p[0]), ys = ps.pts.map(p => p[1]);
          const x0 = Math.min(...xs) - 1.1, x1 = Math.max(...xs) + 1.1;
          const y0 = Math.min(...ys) - 1.1, y1 = Math.max(...ys) + 1.1;
          const pad = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, .14, y1 - y0), matSolaio);
          pad.position.set((x0 + x1) / 2, SOLAIO + .07, -(y0 + y1) / 2);
          pad.receiveShadow = true; g.add(pad);
          const shp = shapeDaPerimetro(THREE, ps.pts);
          const gB = new THREE.ExtrudeGeometry(shp, { depth: .18, bevelEnabled: false });
          gB.rotateX(-Math.PI / 2);
          const bordo = new THREE.Mesh(gB, new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: .6 }));
          bordo.position.y = SOLAIO + .32; bordo.scale.set(1.08, 1, 1.08); g.add(bordo);
          const gA = new THREE.ExtrudeGeometry(shp, { depth: .16, bevelEnabled: false });
          gA.rotateX(-Math.PI / 2);
          const acqua = new THREE.Mesh(gA, new THREE.MeshStandardMaterial({
            color: 0x5f93a8, roughness: .15, metalness: .1, transparent: true, opacity: .8,
            emissive: 0x5f93a8, emissiveIntensity: .25
          }));
          acqua.position.y = SOLAIO + .34; g.add(acqua);
          const labP = etichetta(THREE, 'Piscina ' + (ps.mq ? ps.mq.toFixed(2).replace('.', ',') + ' mq' : ''), '#5f93a8');
          labP.position.set((x0 + x1) / 2, SOLAIO + 2, -(y0 + y1) / 2);
          labP.visible = false; g.add(labP); etichette.push(labP);
        });
        // bordi sinuosi delle piscine e delle terrazze, dalle linee del progetto
        (cad.piscineBordi || []).filter(b => b.piano === i && b.pts.length > 1).forEach(b => {
          const curvaB = new THREE.CatmullRomCurve3(b.pts.map(p => new THREE.Vector3(p[0], SOLAIO + .2, -p[1])), false, 'catmullrom', 0);
          const tuboB = new THREE.Mesh(new THREE.TubeGeometry(curvaB, Math.max(8, b.pts.length * 2), .055, 6),
            new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: .55 }));
          g.add(tuboB);
        });
        // serramenti reali: blocchi con misura (Veridia) o specchiature in linea (GWP)
        const inf = pc.infissi || [];
        if (isVeridia){
          istanzeBlocchi(THREE, g, inf, M.vetro, 2.0, SOLAIO + .35, .07);
          istanzeBlocchi(THREE, g, inf, M.infisso, 2.14, SOLAIO + .3, .05);
        } else {
          istanzeSegmenti(THREE, g, inf, M.vetro, 1.9, SOLAIO + .4, .07, 220);
          istanzeSegmenti(THREE, g, inf, M.infisso, 2.05, SOLAIO + .35, .05, 220);
        }
        // unità del database distribuite dentro il perimetro vero del piano
        const dbU = ((piani[i] && piani[i].unita) || []);
        if (dbU.length){
          const xs2 = pc.perimetro.map(q => q[0]), ys2 = pc.perimetro.map(q => q[1]);
          const x0 = Math.min(...xs2), x1 = Math.max(...xs2);
          const zc = -(Math.min(...ys2) + Math.max(...ys2)) / 2;
          const prof = Math.min(9, (Math.max(...ys2) - Math.min(...ys2)) - 4);
          const span = (x1 - x0) - 2.4;
          dbU.forEach((u, j) => {
            const w = Math.max(2.2, span / dbU.length - .5);
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(w, H_PIANO - SOLAIO - .5, Math.max(prof, 2.5)),
              new THREE.MeshStandardMaterial({
                color: STATO_COLORE[u.stato] || 0xd9d2c2, roughness: .55, metalness: .05,
                transparent: true, opacity: .25, depthWrite: false
              })
            );
            box.position.set(x0 + 1.2 + (j + .5) * (span / dbU.length), SOLAIO + (H_PIANO - SOLAIO - .5) / 2, zc);
            box.userData.unita = u;
            g.add(box); pickables.push(box);
          });
        }
        // copertura piana sul piano sottostante quando il piano arretra (terrazzi reali)
        if (i > 0 && pc.area < cadPiani[i - 1].area * .75){
          const gTz = new THREE.ExtrudeGeometry(shapeDaPerimetro(THREE, cadPiani[i - 1].perimetro), { depth: .16, bevelEnabled: false });
          gTz.rotateX(-Math.PI / 2);
          const tz = new THREE.Mesh(gTz, matSolaio);
          tz.position.y = .16; tz.receiveShadow = true;
          g.add(tz);
        }
        const lab = etichetta(THREE, 'P ' + (pc.nome || i).toString().replace('Piano ', ''));
        lab.position.set(Math.min(...pc.perimetro.map(q => q[0])) - 2.2, H_PIANO / 2, 0);
        lab.visible = false;
        g.add(lab); etichette.push(lab);
        edificio.add(g); gruppiPiano.push(g);
      });
    }

    if (!cadPiani && !tratto) piani.forEach((p, i) => {
      const g = new THREE.Group();
      g.userData.baseY = i * (H_PIANO + GAP);
      g.position.y = g.userData.baseY;

      const ultimo = i >= nP - 1 && nP > 3;           // attico arretrato come da tavola
      const s = ultimo ? 2.6 : Math.min(i * .12, 1);  // leggera rastremazione
      const shape = isVeridia ? sagomaVeridia(THREE, s) : isGWP ? sagomaGWP(THREE, s) : sagomaGenerica(THREE, s, 11);

      // solaio sagomato
      const gSol = new THREE.ExtrudeGeometry(shape, { depth: SOLAIO, bevelEnabled: false });
      gSol.rotateX(-Math.PI / 2);
      const solaio = new THREE.Mesh(gSol, matSolaio);
      solaio.position.y = SOLAIO; solaio.castShadow = solaio.receiveShadow = true;
      g.add(solaio);

      // corpo del piano, leggermente rientrato (le unità si leggono in trasparenza)
      const shape2 = isVeridia ? sagomaVeridia(THREE, s + .55) : isGWP ? sagomaGWP(THREE, s + .55) : sagomaGenerica(THREE, s + .55, 11);
      const gCor = new THREE.ExtrudeGeometry(shape2, { depth: H_PIANO - SOLAIO - .12, bevelEnabled: false });
      gCor.rotateX(-Math.PI / 2);
      const corpo = new THREE.Mesh(gCor, new THREE.MeshStandardMaterial({
        color: PAL.crema, roughness: .72, transparent: true, opacity: .34, depthWrite: false
      }));
      corpo.position.y = H_PIANO - .12;
      g.add(corpo);

      // struttura in c.a. e serramenti reali del piano, lungo il perimetro di tavola
      if (isVeridia || isGWP){
        const basePts = isVeridia ? PTS_VERIDIA : PTS_GWP;
        const kP = Math.max(.6, 1 - s / (isVeridia ? 16 : 22));
        pilastriPiano(THREE, g, basePts, kP, H_PIANO - SOLAIO - .1);
        infissiPiano(THREE, g, basePts, kP);
      }

      // nuclei scala/ascensore: Torre Alfa e Torre Beta per GWP, centrale altrove
      (isGWP ? [[-6, 0], [8, 0]] : [[0, 0]]).forEach(([cx, cz]) => {
        const core = new THREE.Mesh(new THREE.BoxGeometry(isGWP ? 4.2 : 4.6, H_PIANO - SOLAIO, isGWP ? 3.8 : 4.2), matCore);
        core.position.set(cx, SOLAIO + (H_PIANO - SOLAIO) / 2, cz);
        core.castShadow = true;
        g.add(core);
      });

      // unità: volumi nei quadranti attorno al nucleo
      const n = p.unita.length;
      const R = 10.2 - s;
      p.unita.forEach((u, j) => {
        let x, z, w, d;
        if (isGWP){
          // unità in linea lungo la spina, da Torre Alfa a Torre Beta (tavole 3-8)
          const span = 50 - s * 2;
          x = -26 + s + (j + .5) * (span / Math.max(n, 1));
          z = (j % 2 ? 1 : -1) * .9;
          w = Math.max(2.4, span / Math.max(n, 1) - .7);
          d = 7.4 - s;
        } else if (n <= 4){
          const quad = [[-1, -1], [1, -1], [-1, 1], [1, 1]][j];
          x = quad[0] * (R * .48); z = quad[1] * (R * .42);
          w = R * .8; d = R * .64;
        } else {
          const a = (j / n) * Math.PI * 2 + Math.PI / n;
          x = Math.cos(a) * R * .52; z = Math.sin(a) * R * .46;
          w = Math.max(2.2, (R * 2.6) / n); d = R * .5;
        }
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(w, H_PIANO - SOLAIO - .5, d),
          new THREE.MeshStandardMaterial({
            color: STATO_COLORE[u.stato] || 0xd9d2c2, roughness: .55, metalness: .05,
            transparent: true, opacity: (isVeridia || isGWP) ? .3 : .95, depthWrite: !(isVeridia || isGWP)
          })
        );
        box.position.set(x, SOLAIO + (H_PIANO - SOLAIO - .5) / 2, z);
        box.castShadow = !(isVeridia || isGWP);
        box.userData = { unita: u, piano: p.piano };
        g.add(box); pickables.push(box);
        // interni ricostruiti dalle piante (TAV 03): pareti, stanze, arredo, macchine clima
        if (isVeridia && n <= 4) arredaUnita(THREE, g, [x, z], [Math.sign(x) || 1, Math.sign(z) || 1], SOLAIO, dettagli, impiantiLocali);
        // interni essenziali GWP: parete divisoria, letto, divano e tavolo per unità
        if (isGWP){
          const M = materialiArredo(THREE);
          const agg = m => { m.castShadow = false; g.add(m); dettagli.push(m); return m; };
          agg(boxA(THREE, M.cartongesso, .09, 2.3, Math.max(d - 1.4, 2), x - w * .18, SOLAIO + 1.15, z));
          agg(boxA(THREE, M.tessuto, Math.min(1.9, w * .5), .55, .85, x + w * .2, SOLAIO + .28, z + d * .2));
          agg(boxA(THREE, M.tessuto, Math.min(1.6, w * .45), .5, 1.9, x - w * .28, SOLAIO + .25, z - d * .16));
          agg(boxA(THREE, M.legno, Math.min(1.3, w * .4), .72, .8, x + w * .12, SOLAIO + .36, z - d * .14));
          const mac = boxA(THREE, M.clima, .85, .28, .45, x, SOLAIO + 2.3, z + d * .1);
          mac.visible = false; g.add(mac); impiantiLocali.push(mac);
        }
      });

      // rivestimento WPC in quotazione: doghe frangisole sui fronti delle verande
      // (metrature dalla RdQ del 6 ottobre 2026: parete 390 mq, grigliato 370 mq, solai 260 mq)
      if (isVeridia && !ultimo){
        const M = materialiArredo(THREE);
        const wpc = new THREE.MeshStandardMaterial({ color: 0x8a6f52, roughness: .75 });
        [-1, 1].forEach(dir => {
          for (let k = 0; k < 7; k++){
            const doga = new THREE.Mesh(new THREE.BoxGeometry(.1, H_PIANO - .75, .07), wpc);
            doga.position.set(dir * (14.4 - s), (H_PIANO - .75) / 2 + .3, -1.95 + k * .65);
            doga.castShadow = true;
            g.add(doga);
          }
          // grigliato orizzontale sopra la veranda
          for (let k = 0; k < 4; k++){
            const gri = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, 4.4), wpc);
            gri.position.set(dir * (14.3 - s), H_PIANO - .55 - k * .17, 0);
            g.add(gri);
          }
        });
      }

      // ringhiere delle verande sul fronte e sul retro
      if (!ultimo && isGWP){
        // parapetti bianchi continui dei terrazzi (prospetto Ayllon)
        const matPar = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: .6 });
        [-1, 1].forEach(dir => {
          const par = new THREE.Mesh(new THREE.BoxGeometry(46 - s * 2.6, .55, .09), matPar);
          par.position.set(-2.5, .6, dir * (7.7 - s * .3));
          par.castShadow = true;
          g.add(par);
        });
      } else if (!ultimo){
        [-1, 1].forEach(dir => {
          const r = new THREE.Mesh(new THREE.BoxGeometry(17 - s * 2, .07, .07), matRingh);
          r.position.set(0, 1.15, dir * (8.8 - s));
          g.add(r);
          for (let k = -4; k <= 4; k++){
            const m2 = new THREE.Mesh(new THREE.BoxGeometry(.05, 1.05, .05), matRingh);
            m2.position.set(k * 2, .62, dir * (8.8 - s));
            g.add(m2);
          }
        });
      }

      // piano terra GWP (tav 2): corte d'ingresso con piscina, posti auto e carport
      if (isGWP && i === 0){
        const matAuto = new THREE.MeshStandardMaterial({ color: 0x8e938a, roughness: .45, metalness: .35 });
        for (let k = 0; k < 7; k++){
          const px = -17.5 + k * 4.9;
          if (Math.abs(px + 6) < 2.6 || Math.abs(px - 8) < 2.6) continue; // nuclei
          const auto = new THREE.Mesh(new THREE.BoxGeometry(1.8, .92, 4), matAuto);
          auto.position.set(px, SOLAIO + .48, 6.2);
          auto.castShadow = true;
          g.add(auto);
        }
        const acqua0 = new THREE.MeshStandardMaterial({
          color: 0x6fb0c8, roughness: .15, metalness: .1, transparent: true, opacity: .85,
          emissive: 0x2e6b80, emissiveIntensity: .25
        });
        const corte = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, .16, 22), acqua0);
        corte.scale.x = 1.6; corte.position.set(-23.5, SOLAIO + .1, 2.6);
        g.add(corte);
      }

      // giardini e vialetto del piano terra, come da pianta delle sistemazioni esterne
      if (isVeridia && i === 0){
        const M = materialiArredo(THREE);
        [[8.6, 7.3], [-8.6, -7.3]].forEach(([gx, gz]) => {
          const giard = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 5.4), M.verde);
          giard.rotation.x = -Math.PI / 2; giard.position.set(gx, SOLAIO + .03, gz);
          g.add(giard);
        });
        const vial = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 9),
          new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 1 }));
        vial.rotation.x = -Math.PI / 2; vial.position.set(-16.6, SOLAIO + .03, 2);
        g.add(vial);
      }

      // etichetta del piano
      const lab = etichetta(THREE, p.piano === '?' ? 'P ?' : 'P ' + p.piano);
      lab.position.set(-(isGWP ? 31 - s : 16.4 - s), H_PIANO / 2, 0);
      lab.visible = false;
      g.add(lab); etichette.push(lab);

      edificio.add(g); gruppiPiano.push(g);
    });

    const hTot = isExMacro ? 8 : tratto ? ((typeof tratto[nP-1].z === 'number' ? tratto[nP-1].z : (nP-1) * 3.0) + 1.2) : nP * (H_PIANO + GAP);

    // EX MACRO: capannone ricostruito dalla tavola - platea, pilastri reali, travi,
    // nastro vetrato dei prospetti, blocco uffici, portoni, lucernario e rooftop Clivet
    if (isExMacro){
      const M = materialiArredo(THREE);
      const EXP = CADD.exmacro || null;  // geometrie reali dal DXF del capannone
      const PTSE = EXP ? EXP.perimetro.map(([x, y]) => [x, -y]) : PTS_EXMACRO;
      const PILE = EXP && EXP.colonne && EXP.colonne.length ? EXP.colonne.map(([x, y]) => [x, -y]) : PIL_EXMACRO;
      const cap = new THREE.Group();
      cap.userData.baseY = 0;
      const HC = 7.2;
      const sagoma1 = () => { const geo = new THREE.ExtrudeGeometry(sagomaDaPunti(THREE, PTSE, 0, 999), { depth: .3, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); return geo; };
      const platea = new THREE.Mesh(sagoma1(), M.cemento);
      platea.position.y = .3; platea.receiveShadow = true; cap.add(platea);
      const gCo = new THREE.ExtrudeGeometry(sagomaDaPunti(THREE, PTSE, 0, 999), { depth: HC - .5, bevelEnabled: false });
      gCo.rotateX(-Math.PI / 2);
      const involucro = new THREE.Mesh(gCo, new THREE.MeshStandardMaterial({ color: PAL.crema, roughness: .8, transparent: true, opacity: .18, depthWrite: false }));
      involucro.position.y = HC - .2; cap.add(involucro);
      if (!EXP) pilastriPiano(THREE, cap, PTSE, 1, HC - .6);
      const oC = new THREE.Object3D();
      const pilInt = new THREE.InstancedMesh(new THREE.BoxGeometry(.45, HC - .6, .45), M.cemento, PILE.length);
      PILE.forEach(([x, z], ii) => { oC.position.set(x, (HC - .6) / 2 + .3, z); oC.rotation.set(0, 0, 0); oC.scale.set(1, 1, 1); oC.updateMatrix(); pilInt.setMatrixAt(ii, oC.matrix); });
      pilInt.instanceMatrix.needsUpdate = true; pilInt.castShadow = true; cap.add(pilInt);
      for (const px of [-34.2, -24.4, -14.6, -4.9, 4.9, 14.6, 24.4, 34.2]){
        const tr = new THREE.Mesh(new THREE.BoxGeometry(.4, .75, 27.6), M.cemento);
        tr.position.set(px, HC - .35, 0); cap.add(tr);
      }
      const tettoC = new THREE.Mesh(sagoma1(), matSolaio);
      tettoC.position.y = HC + .3; tettoC.castShadow = true; cap.add(tettoC);
      // serramenti: specchiature reali dal DXF, oppure nastro schematico
      if (EXP && EXP.infissi && EXP.infissi.length){
        istanzeSegmenti(THREE, cap, EXP.infissi, M.vetro, 2.6, .4, .08, 300);
        istanzeSegmenti(THREE, cap, EXP.infissi, M.infisso, 2.75, .35, .05, 300);
      } else {
        const nastro = campionaPerimetro(PTSE, .995, 2.7);
        const imN = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.25, .08), M.vetro, nastro.length);
        nastro.forEach(([x, z, ang], ii) => { oC.position.set(x, 5.4, z); oC.rotation.set(0, -ang, 0); oC.updateMatrix(); imN.setMatrixAt(ii, oC.matrix); });
        imN.instanceMatrix.needsUpdate = true; cap.add(imN);
        oC.rotation.set(0, 0, 0);
      }
      // uffici: muri reali dalla pianta, con blocco volumetrico solo in mancanza
      if (EXP && EXP.muri && EXP.muri.length){
        istanzeSegmenti(THREE, cap, EXP.muri, M.cartongesso, 3.1, .3, .12, 220);
      } else {
        const uff = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 12), M.cartongesso);
        uff.position.set(36.5, 3.3, -7); uff.castShadow = true; cap.add(uff);
      }
      const labU = etichetta(THREE, 'Blocco uffici'); labU.position.set(36.5, 8.2, -7);
      labU.visible = false; cap.add(labU); etichette.push(labU);
      for (const px of [-30, -10, 10]){
        const por = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4.6, .14), M.infisso);
        por.position.set(px, 2.6, 14.05); cap.add(por);
      }
      const luc = new THREE.Mesh(new THREE.BoxGeometry(11, .12, 7), M.vetro);
      luc.position.set(-5, HC + .52, 0); cap.add(luc);
      // unità rooftop Clivet reale (verbale di controllo in archivio)
      const clv = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 2.2), M.acciaio);
      clv.position.set(30, HC + 1.25, 0); clv.castShadow = true; cap.add(clv);
      const labR = etichetta(THREE, 'Rooftop Clivet', '#aeb3ac');
      labR.position.set(30, HC + 3.4, 0); labR.visible = false; cap.add(labR); etichette.push(labR);
      edificio.add(cap); gruppiPiano.push(cap);
    }

    // copertura con volumi tecnici reali (pompa di calore, VMC)
    if (!isExMacro && !tratto){
    const tetto = new THREE.Group();
    tetto.userData.baseY = hTot;
    tetto.position.y = hTot;
    const copCad = cad && cad.copertura && cadPiani && cad.copertura.area > cadPiani[nP - 1].area * .5 ? cad.copertura : null;
    const shapeT = copCad ? shapeDaPerimetro(THREE, copCad.perimetro)
      : cadPiani ? shapeDaPerimetro(THREE, cadPiani[nP - 1].perimetro)
      : isVeridia ? sagomaVeridia(THREE, 2.8) : isGWP ? sagomaGWP(THREE, 2.8) : sagomaGenerica(THREE, 2.8, 11);
    const gT = new THREE.ExtrudeGeometry(shapeT, { depth: .35, bevelEnabled: false });
    gT.rotateX(-Math.PI / 2);
    const lastrico = new THREE.Mesh(gT, matSolaio);
    lastrico.position.y = .35; lastrico.castShadow = true;
    tetto.add(lastrico);
    const pdc = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xb9b2a0, roughness: .6 }));
    pdc.position.set(-6.2, 1.05, -4.5); pdc.castShadow = true; tetto.add(pdc);
    const vmc = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xb9b2a0, roughness: .6 }));
    vmc.position.set(-5.8, .9, 4.2); vmc.castShadow = true; tetto.add(vmc);
    // parapetti e volumi reali dalla pianta di copertura CAD, dove disponibili
    if (cad && cad.copertura && cad.copertura.muri && cad.copertura.muri.length){
      const Mc = materialiArredo(THREE);
      istanzeSegmenti(THREE, tetto, cad.copertura.muri, Mc.cemento, 1.05, 0, .18, 160);
    }
    if (isVeridia){
      const M = materialiArredo(THREE);
      // falda in tegole al centro (pianta copertura) sopra il sottotetto tecnico
      const falda = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 7.2, 1.7, 4, 1), M.tegole);
      falda.rotation.y = Math.PI / 4; falda.scale.x = 1.25;
      falda.position.set(1.5, 1.2, 0); falda.castShadow = true;
      tetto.add(falda);
      // lucernari del sottotetto ispezionabile, in vetro
      [[6.8, -3.2], [6.8, 3.2], [-4.4, -4.6], [-4.4, 4.6]].forEach(([lx, lz]) => {
        for (let r = 0; r < 3; r++){
          const luc = new THREE.Mesh(new THREE.BoxGeometry(1.25, .08, .85), M.vetro);
          luc.position.set(lx, .44, lz + (r - 1) * 1.05);
          tetto.add(luc);
        }
      });
    }
    if (isGWP){
      const M = materialiArredo(THREE);
      // due falde a doppio spiovente con timpani vetrati (tav 10 - copertura, prospetto tav 13)
      [[-10, 0], [8, 0]].forEach(([fx]) => {
        const falda = new THREE.Mesh(new THREE.CylinderGeometry(.18, 5.4, 2.1, 4, 1), M.tegole);
        falda.rotation.y = Math.PI / 4; falda.scale.x = 1.75;
        falda.position.set(fx, 1.4, -.4); falda.castShadow = true;
        tetto.add(falda);
        const timpano = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.5, .1), M.vetro);
        timpano.position.set(fx, 1.1, 3.1);
        tetto.add(timpano);
        // pannelli fotovoltaici sulle falde (campiture della pianta copertura)
        for (let q = 0; q < 4; q++){
          const pv = new THREE.Mesh(new THREE.BoxGeometry(1.15, .06, .8),
            new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: .3, metalness: .5 }));
          pv.position.set(fx - 2.8 + q * 1.85, 1.75, -1.7);
          pv.rotation.x = .48;
          tetto.add(pv);
        }
      });
      // piscine dell'attico: ovale a ovest, tonda sulla terrazza est (tav 7 e sezione B-B)
      const acqua = new THREE.MeshStandardMaterial({
        color: 0x6fb0c8, roughness: .12, metalness: .1, transparent: true, opacity: .85,
        emissive: 0x2e6b80, emissiveIntensity: .3
      });
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, .3, 22), acqua);
      p1.scale.x = 1.7; p1.position.set(-19.5, .52, 2); tetto.add(p1);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, .3, 22), acqua);
      p2.position.set(21, .52, 1.5); tetto.add(p2);
      // pista di atterraggio droni (pianta copertura, lato ovest)
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, .12, 26),
        new THREE.MeshStandardMaterial({ color: 0x3a4038, roughness: .9 }));
      pad.position.set(-17, .46, -4.6); tetto.add(pad);
      const anello = new THREE.Mesh(new THREE.TorusGeometry(1.45, .06, 8, 30),
        new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: .6 }));
      anello.rotation.x = Math.PI / 2; anello.position.set(-17, .54, -4.6); tetto.add(anello);
      const labD = etichetta(THREE, 'Pista droni', '#9ab49a');
      labD.position.set(-17, 2.8, -4.6); labD.visible = false; tetto.add(labD); etichette.push(labD);
      const labP = etichetta(THREE, 'Piscine attico', '#8fc3d4');
      labP.position.set(21, 2.6, 1.5); labP.visible = false; tetto.add(labP); etichette.push(labP);
    }
    const labT = etichetta(THREE, 'PdC R290 + VMC', '#cf9c62');
    labT.position.set(0, 3, 0); labT.visible = false; tetto.add(labT); etichette.push(labT);
    if (isVeridia){
      const labW = etichetta(THREE, 'WPC ~1.020 mq - in quotazione', '#d9b48a');
      labW.scale.set(7.4, 1.72, 1);
      labW.position.set(15.5, hTot * .55, 0); labW.visible = false;
      edificio.add(labW); etichette.push(labW);
    }
    edificio.add(tetto); gruppiPiano.push(tetto);
    }

    // ---------- impianti (schema) ----------
    const impGroup = new THREE.Group(); impGroup.visible = false; scene.add(impGroup);
    const impObjs = [];
    // per GWP i montanti corrono nei cavedi delle due torri (Alfa a ovest, Beta a est)
    const offImp = isGWP
      ? { clima: [-6, -1.3], idrico: [8, -1.3], elettrico: [-6, 1.3], pluviali: [8, 1.3] }
      : null;
    IMPIANTI.forEach(sys => {
      const mat = new THREE.MeshStandardMaterial({
        color: sys.colore, roughness: .35, metalness: .2, emissive: sys.colore, emissiveIntensity: notte ? .35 : .15
      });
      // montante verticale nel cavedio del nucleo
      const mont = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, 1, 10), mat);
      impGroup.add(mont);
      impObjs.push({ sys, mont, anelli: [] });
    });
    gruppiPiano.slice(0, nP).forEach((g, i) => {
      impObjs.forEach(o => {
        // anello di distribuzione orizzontale del piano
        const an = new THREE.Mesh(new THREE.TorusGeometry(6.4, .07, 8, 36), new THREE.MeshStandardMaterial({
          color: o.sys.colore, roughness: .4, emissive: o.sys.colore, emissiveIntensity: notte ? .3 : .12,
          transparent: true, opacity: .9
        }));
        an.rotation.x = Math.PI / 2;
        if (isGWP) an.scale.set(2.9, 1.05, 1); // anello allungato lungo la spina
        impGroup.add(an);
        o.anelli.push({ an, piano: i });
      });
    });
    // ---------- flussi reali di energia e acqua ----------
    // Percorsi di progetto: consegna dalla strada, risalita nei cavedi, anelli di piano;
    // per EX MACRO consegna, rooftop Clivet e anello idrico-antincendio del capannone.
    const flussi = [];
    (function creaFlussi(){
      const def = [];
      if (isExMacro){
        def.push(
          { nome: 'Energia - consegna e rooftop Clivet', colore: 0xc06b4a, vel: .055,
            pts: [[-54, .3, -20], [36, .3, -10], [36, 7.7, -10], [30, 8, 0]] },
          { nome: 'Acqua - allaccio e anello antincendio', colore: 0x5f93a8, vel: .045,
            pts: [[-54, .25, 18], [-42, .25, 11.5], [-42, 4.9, 11.5], [42, 4.9, 11.5], [42, 4.9, -11.5], [-42, 4.9, -11.5], [-42, 4.9, 11.2]] }
        );
      } else {
        const cE = isGWP ? [-6, -1.2] : [-1.6, -1.2];
        const cI = isGWP ? [8, 1.2] : [1.6, -1.2];
        const str = isGWP ? -16 : -14;
        def.push(
          { nome: 'Energia - consegna e montanti', colore: 0xc06b4a, vel: .06,
            pts: [[isGWP ? -38 : -24, .3, str], [cE[0], .3, str * .5], [cE[0], .3, cE[1]], [cE[0], hTot + .6, cE[1]]] },
          { nome: 'Acqua - allaccio e colonne', colore: 0x5f93a8, vel: .05,
            pts: [[isGWP ? 38 : 24, .25, str], [cI[0], .25, str * .5], [cI[0], .25, cI[1]], [cI[0], hTot + .6, cI[1]]] },
          { nome: 'Pluviali - discesa e smaltimento', colore: 0x79838f, vel: .07,
            pts: [[isGWP ? 24 : 12, hTot + .2, isGWP ? 9 : 8], [isGWP ? 24.6 : 12.6, .3, isGWP ? 9.6 : 8.6], [isGWP ? 34 : 20, .3, str]] }
        );
        // Veridia: discese pluviali reali dalle tavole forometrie (una per colonna, quota per quota)
        if (cad && cad.pluviali && cad.pluviali.length){
          const iSch = def.findIndex(d => d.nome.startsWith('Pluviali'));
          if (iSch >= 0) def.splice(iSch, 1);
          cad.pluviali.forEach((col, k) => {
            const ord = col.punti.slice().sort((a, b) => b[2] - a[2]);
            const pts = [[ord[0][0], (ord[0][2] + 1) * (H_PIANO + GAP) + .3, -ord[0][1]]];
            ord.forEach(([x, y, idx]) => pts.push([x, idx * (H_PIANO + GAP) + .6, -y]));
            const ultimo = ord[ord.length - 1];
            pts.push([ultimo[0], .25, -ultimo[1]]);
            pts.push([ultimo[0] * 1.25, .25, -ultimo[1] * 1.25]);
            def.push({ nome: k === 0 ? 'Pluviali Ø125/Ø100 - discese reali' : '', colore: 0x79838f, vel: .075, raggio: .055, pts });
          });
        }
      }
      def.forEach(d => {
        const curva = new THREE.CatmullRomCurve3(d.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', .04);
        const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, 80, d.raggio || .09, 8),
          new THREE.MeshStandardMaterial({ color: d.colore, roughness: .4, emissive: d.colore, emissiveIntensity: .4, transparent: true, opacity: .55 }));
        impGroup.add(tubo);
        const nG = 16;
        const gocce = new THREE.InstancedMesh(new THREE.SphereGeometry(d.raggio ? .1 : .16, 8, 8),
          new THREE.MeshStandardMaterial({ color: d.colore, emissive: d.colore, emissiveIntensity: .9 }), nG);
        impGroup.add(gocce);
        flussi.push({ curva, gocce, n: nG, vel: d.vel });
        if (d.nome){
          const lab = etichetta(THREE, d.nome, '#' + d.colore.toString(16).padStart(6, '0'));
          lab.scale.set(7.2, 1.72, 1);
          lab.position.set(d.pts[0][0], d.pts[0][1] + 2.2, d.pts[0][2]);
          impGroup.add(lab);
        }
      });
      // cavedi: i vani tecnici verticali in cui corrono i montanti
      (isExMacro ? [] : isGWP ? [[-6, 0], [8, 0]] : [[0, 0]]).forEach(([cx, cz]) => {
        const cav = new THREE.Mesh(new THREE.BoxGeometry(2, hTot + .5, 1.6),
          new THREE.MeshStandardMaterial({ color: 0xcf9c62, transparent: true, opacity: .16, depthWrite: false }));
        cav.position.set(cx, (hTot + .5) / 2, cz);
        impGroup.add(cav);
        const labC = etichetta(THREE, 'Cavedio impianti', '#cf9c62');
        labC.position.set(cx, hTot + 1.6, cz); impGroup.add(labC);
      });
    })();
    const oFl = new THREE.Object3D();
    function animaFlussi(t){
      flussi.forEach(f => {
        for (let i = 0; i < f.n; i++){
          const u = (t * f.vel + i / f.n) % 1;
          const p = f.curva.getPoint(u);
          oFl.position.copy(p); oFl.updateMatrix();
          f.gocce.setMatrixAt(i, oFl.matrix);
        }
        f.gocce.instanceMatrix.needsUpdate = true;
      });
    }

    function aggiornaImpianti(){
      impObjs.forEach(o => {
        const y0 = edificio.position.y + (gruppiPiano[0] ? gruppiPiano[0].position.y : 0);
        const yN = edificio.position.y + (gruppiPiano[nP - 1] ? gruppiPiano[nP - 1].position.y + H_PIANO : hTot);
        const h = Math.max(yN - y0 + 2, 2);
        o.mont.scale.y = h;
        const off = offImp ? offImp[o.sys.id] : o.sys.off;
        o.mont.position.set(off[0], y0 + h / 2, off[1]);
        o.anelli.forEach(a => {
          const g = gruppiPiano[a.piano];
          a.an.position.set(0, edificio.position.y + g.position.y + 1.4, 0);
        });
      });
    }

    edificio.position.y = .15;

    // verde attorno, come nei render
    const alberi = [];
    for (let k = 0; k < 12; k++){
      const a = (k / 12) * Math.PI * 2;
      const r = (isGWP ? 30 : 20) + (k % 3) * 2.4;
      const alb = new THREE.Mesh(new THREE.SphereGeometry(.9 + (k % 3) * .4, 10, 8),
        new THREE.MeshStandardMaterial({ color: PAL.salvia, roughness: 1 }));
      alb.position.set(Math.cos(a) * r * (isGWP ? 1.25 : 1), .9, Math.sin(a) * r * (isGWP ? .55 : .72));
      alb.castShadow = true; scene.add(alb); alberi.push(alb);
    }

    // ---------- modalità Blueprint (fili di luce su inchiostro) ----------
    let bluOn = false, composer = null;
    const blu = { pronta: false, extra: [], salvati: new Map() };
    function preparaBlueprint(){
      if (blu.pronta) return;
      blu.pronta = true;
      const lineaStruttura = new THREE.LineBasicMaterial({ color: PAL.salviaViva, transparent: true, opacity: .85 });
      edificio.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        if (o.isInstancedMesh){
          // pilastri e serramenti istanziati: solo cambio materiale, niente spigoli
          blu.salvati.set(o, o.material);
          o.userData.bluMat = new THREE.MeshBasicMaterial({ color: PAL.salviaViva, transparent: true, opacity: .28 });
          return;
        }
        const unita = o.userData && o.userData.unita;
        const col = unita ? (STATO_COLORE[unita.stato] || 0xd9d2c2) : null;
        try{
          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(o.geometry, 28),
            unita ? new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .95 }) : lineaStruttura
          );
          edges.visible = false;
          o.add(edges);
          blu.extra.push(edges);
          o.userData.bluEdges = edges;
        }catch{ /* geometrie non adatte */ }
        blu.salvati.set(o, o.material);
        o.userData.bluMat = unita
          ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .22 })
          : new THREE.MeshBasicMaterial({ color: 0x0e110b, transparent: true, opacity: .5 });
      });
      // basamento come un plastico olografico
      const pod = new THREE.Mesh(new THREE.BoxGeometry(isGWP ? 66 : 36, 1.1, isGWP ? 28 : 32),
        new THREE.MeshBasicMaterial({ color: 0x0b0d08, transparent: true, opacity: .92 }));
      pod.position.y = -.56; pod.visible = false; scene.add(pod); blu.extra.push(pod); blu.pod = pod;
      const podEdges = new THREE.LineSegments(new THREE.EdgesGeometry(pod.geometry),
        new THREE.LineBasicMaterial({ color: PAL.salviaViva, transparent: true, opacity: .9 }));
      pod.add(podEdges);
      // la pianta vera di progetto, luminosa, accanto al palazzo
      const piantaCfg = isVeridia
        ? { src: 'assets/pianta-veridia.png', w: 26, rapporto: 654 / 1024, posa: [[30, 8, -.22], [-29, -6, .35]] }
        : isGWP
          ? { src: 'assets/pianta-gwp.png', w: 46, rapporto: 547 / 1500, posa: [[0, 25, 0], [0, -24, Math.PI]] }
          : null;
      if (piantaCfg){
        new THREE.TextureLoader().load(piantaCfg.src, tx => {
          tx.colorSpace = THREE.SRGBColorSpace;
          piantaCfg.posa.forEach(([x, z, rot]) => {
            const pl = new THREE.Mesh(new THREE.PlaneGeometry(piantaCfg.w, piantaCfg.w * piantaCfg.rapporto),
              new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: .95, depthWrite: false, side: THREE.DoubleSide }));
            pl.rotation.x = -Math.PI / 2; pl.rotation.z = rot;
            pl.position.set(x, .07, z);
            pl.visible = bluOn; scene.add(pl); blu.extra.push(pl);
            (blu.piante = blu.piante || []).push(pl);
          });
        });
      }
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), .8, .55, .22);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      composer.setSize(container.clientWidth, container.clientHeight || 540);
    }
    const sfondoNormale = scene.background.clone();
    function setBlueprint(on){
      preparaBlueprint();
      if (selezionato){ evidenzia(selezionato, false); selezionato = null; onPick(null); }
      bluOn = !!on;
      scene.background = bluOn ? new THREE.Color(0x0b0d08) : sfondoNormale;
      scene.fog.color = scene.background;
      griglia.material.opacity = bluOn ? .32 : (notte ? .16 : .2);
      terra.visible = !bluOn;
      alberi.forEach(a => { a.visible = !bluOn; });
      if (blu.pod) blu.pod.visible = bluOn;
      (blu.piante || []).forEach(p => { p.visible = bluOn; });
      edificio.traverse(o => {
        if (!o.isMesh || !blu.salvati.has(o)) return;
        o.material = bluOn ? o.userData.bluMat : blu.salvati.get(o);
        if (o.userData.bluEdges) o.userData.bluEdges.visible = bluOn;
      });
      impObjs.forEach(x => { x.mont.material.emissiveIntensity = bluOn ? .9 : (notte ? .35 : .15); });
      applica();
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, hTot / 2, 0);
    controls.enableDamping = true; controls.dampingFactor = .06;
    controls.maxPolarAngle = Math.PI / 2 - .03;
    controls.minDistance = 14; controls.maxDistance = (isGWP || isExMacro) ? 160 : 110;
    controls.autoRotate = true; controls.autoRotateSpeed = .7;
    ['pointerdown', 'wheel', 'touchstart'].forEach(e =>
      renderer.domElement.addEventListener(e, () => { controls.autoRotate = false; }, { passive: true }));

    let esplosione = 0, selezionato = null;
    function applica(){
      gruppiPiano.forEach((g, i) => { g.position.y = g.userData.baseY + i * esplosione * 2.6; });
      etichette.forEach(l => { l.visible = esplosione > .12 || impGroup.visible || bluOn; });
      aggiornaImpianti();
    }
    applica();

    function evidenzia(mesh, on){
      const m = mesh.material;
      if (m.isMeshStandardMaterial){
        if (on){ m.emissive = new THREE.Color(PAL.inchiostro); m.emissiveIntensity = .4; }
        else m.emissive.setHex(0);
      } else {
        m.opacity = on ? .55 : .22;
      }
    }
    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    let giu = null;
    renderer.domElement.addEventListener('pointerdown', e => { giu = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', e => {
      if (!giu || Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ptr.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(pickables)[0];
      if (selezionato){ evidenzia(selezionato, false); selezionato = null; }
      if (hit){
        selezionato = hit.object;
        evidenzia(selezionato, true);
        onPick(hit.object.userData.unita, hit.object.userData.piano);
      } else onPick(null);
    });

    let vivo = true;
    let lodT = 0, lodStato = null;
    (function loop(){
      if (!vivo) return;
      requestAnimationFrame(loop);
      controls.update();
      if (impGroup.visible) animaFlussi(performance.now() / 1000);
      // livello di dettaglio: arredo visibile da vicino o a edificio aperto
      const ora = performance.now();
      if (dettagli.length && ora - lodT > 350){
        lodT = ora;
        const mostra = esplosione > .1 || camera.position.distanceTo(controls.target) < (isGWP || isExMacro ? 70 : 48);
        if (mostra !== lodStato){ lodStato = mostra; dettagli.forEach(m => { m.visible = mostra; }); }
      }
      if (bluOn && composer) composer.render(); else renderer.render(scene, camera);
    })();
    function ridimensiona(){
      const w = container.clientWidth, h = container.clientHeight || 540;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
    }
    addEventListener('resize', ridimensiona);

    return {
      setEsplosione(v){ esplosione = v; applica(); },
      setImpianti(on){
        impGroup.visible = !!on;
        impiantiLocali.forEach(m => { m.visible = !!on; });
        applica();
      },
      setBlueprint,
      impiantiLegenda(){ return IMPIANTI.map(s => ({ nome: s.nome, colore: '#' + s.colore.toString(16).padStart(6, '0') })); },
      reset(){
        esplosione = 0; impGroup.visible = false;
        if (bluOn) setBlueprint(false);
        applica();
        controls.target.set(0, hTot / 2, 0);
        camera.position.set(CAM0[0], CAM0[1], CAM0[2]);
        controls.autoRotate = true;
      },
      destroy(){
        vivo = false; removeEventListener('resize', ridimensiona);
        controls.dispose(); renderer.dispose(); container.innerHTML = '';
      }
    };
  }

  window.GOS_GEMELLO = { mount, STATO_COLORE, IMPIANTI };
})();
