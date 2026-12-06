import {albumLimit, groupFiles, mediaKind, prepareItem, releaseMediaUrls, withMediaUrls} from './media.js';

const $ = id => document.getElementById(id);
const samples = [
  ['暮色月亮','☾','linear-gradient(150deg,#51416d,#bd88bb 59%,#fac7b0)'],
  ['薄荷星尘','✦','linear-gradient(135deg,#374f72,#7bbeb2,#d3f3d2)'],
  ['粉雾星云','✧','radial-gradient(at 32% 50%,#f9b7d5,#d17fae,#565083)'],
  ['蓝莓夜空','☽','linear-gradient(25deg,#494678,#787fbb,#c2d8ff)'],
  ['蜜桃星光','✷','linear-gradient(140deg,#805a91,#df9aab,#ffe2b7)'],
  ['紫藤银河','✴','linear-gradient(20deg,#535081,#aa88cc,#e1c6f2)'],
  ['奶油流星','✶','linear-gradient(45deg,#a5749b,#e9b6bd,#fff1c9)']
].map(([name, symbol, art]) => ({name, symbol, art}));
let photos = [], selected = 0, expanded = false, toastTimer;
const album = () => photos.length ? photos : samples;
const viewer = $('viewer');
const library = $('albumDialog');
const stage = $('stage');
const cards = $('constellation');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function message(text) {
  $('toast').textContent = text;
  if (library.open) $('importStatus').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 3600);
}
function media(item, full = false) {
  const kind = mediaKind(item);
  const source = full && (kind === 'photo' || item.stillReadable) ? item.url
    : item.thumbUrl || (kind === 'photo' ? item.url : null);
  const node = document.createElement(source ? 'img' : 'span');
  if (source) {
    node.src = source;
    node.alt = full ? item.name : '';
    node.decoding = 'async';
    if (!full) node.loading = 'lazy';
  } else {
    node.className = 'art';
    node.textContent = item.symbol || (kind === 'video' ? '▶' : '◉');
    node.style.setProperty('--art', item.art || 'linear-gradient(145deg,#1b3b38,#4e2c4b)');
  }
  return node;
}
const shapes = ['star','round','square','heart','diamond'];
function shapedThumbnail(item, index) {
  const frame = document.createElement('span');
  frame.className = 'shape-frame';
  frame.dataset.shape = shapes[((item.id ?? index+1)-1) % shapes.length];
  frame.style.setProperty('--shimmer-delay', -(index % 11)*.57 + 's');
  const crop = document.createElement('span');
  crop.className = 'shape-crop';
  crop.append(media(item));
  frame.append(crop);
  return frame;
}
function addBadge(button, item) {
  const kind = mediaKind(item);
  if (kind === 'photo') return;
  const badge = document.createElement('span');
  badge.className = 'media-badge';
  badge.textContent = kind === 'live' ? 'LIVE' : '视频';
  button.append(badge);
}
function playerFor(item, controls) {
  const node = document.createElement('video');
  node.muted = true;
  node.playsInline = true;
  node.autoplay = true;
  node.loop = mediaKind(item) === 'live';
  node.controls = controls;
  node.setAttribute('aria-label',item.name);
  if (item.thumbUrl) node.poster = item.thumbUrl;
  node.src = item.motionUrl || item.url;
  return node;
}
let hoverPreview;
function clearHover() {
  if (!hoverPreview) return;
  if (hoverPreview.content instanceof HTMLVideoElement) hoverPreview.content.pause();
  hoverPreview.card.classList.remove('previewing');
  hoverPreview.content.remove();
  hoverPreview = null;
}
function previewHover(card,item) {
  if (!expanded || viewer.open || library.open || pointer || rotationFrame
      || !card.classList.contains('selected') || hoverPreview?.card === card) return;
  clearHover();
  const stillPhoto = mediaKind(item) === 'photo';
  const content = stillPhoto ? media(item,true) : playerFor(item,false);
  content.classList.add('hover-media');
  hoverPreview = {card,content};
  card.classList.add('previewing');
  if (!stillPhoto) {
    content.addEventListener('error', () => {
      if (hoverPreview?.content !== content) return;
      const fallback = media(item,true);
      fallback.classList.add('hover-media');
      content.replaceWith(fallback);
      hoverPreview.content = fallback;
      message('此视频无法在当前浏览器播放，可试试 MP4。');
    }, {once:true});
  }
  card.append(content);
}
const front = [0, 0, 1];
const identity = [0, 0, 0, 1];
let orientation = identity;
let positions = [];
let rotationFrame = 0;

function compose([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw*bx + ax*bw + ay*bz - az*by,
    aw*by - ax*bz + ay*bw + az*bx,
    aw*bz + ax*by - ay*bx + az*bw,
    aw*bw - ax*bx - ay*by - az*bz
  ];
}
function rotationAround([x, y, z], angle) {
  const scale = Math.sin(angle/2) / Math.hypot(x,y,z);
  return [x*scale, y*scale, z*scale, Math.cos(angle/2)];
}
function turned(point, rotation = orientation) {
  const [x,y,z,w] = rotation;
  return compose(compose(rotation, [...point,0]), [-x,-y,-z,w]).slice(0,3);
}
function frontTurn([x,y,z]) {
  if (Math.hypot(x,y) < .000001) {
    return z >= 0 ? {axis:[1,0,0],angle:0} : {axis:[1,0,0],angle:Math.PI};
  }
  return {axis:[y,-x,0],angle:Math.atan2(Math.hypot(x,y),z)};
}
function stopRotation() {
  cancelAnimationFrame(rotationFrame);
  rotationFrame = 0;
  cards.classList.remove('rotating');
}
function aimAt(index, animate = true) {
  stopRotation();
  const initial = orientation;
  const {axis,angle} = frontTurn(turned(positions[index]));
  selected = index;
  if (!animate || reduced.matches || angle < .015) {
    orientation = compose(rotationAround(axis,angle),initial);
    layout();
    return;
  }
  const start = performance.now();
  cards.classList.add('rotating');
  function step(now) {
    const progress = Math.min(1,(now-start)/360);
    const eased = 1 - (1-progress)**3;
    orientation = compose(rotationAround(axis,angle*eased),initial);
    drawGallery(progress === 1);
    if (progress < 1) rotationFrame = requestAnimationFrame(step);
    else {
      stopRotation();
      layout();
    }
  }
  rotationFrame = requestAnimationFrame(step);
}
function spin(dx, dy) {
  const distance = Math.hypot(dx,dy);
  if (!distance) return;
  const sensitivity = Math.max(54,Math.min(cards.clientWidth,cards.clientHeight)*.22);
  orientation = compose(rotationAround([-dy,dx,0],distance/sensitivity),orientation);
  const length = Math.hypot(...orientation);
  orientation = orientation.map(value => value/length);
  drawGallery();
}

function buildCards() {
  clearHover();
  stopRotation();
  const count = album().length;
  // A golden-angle spiral distributes photos across the entire sphere.
  positions = Array.from({length:count}, (_, index) => {
    if (!index) return front;
    if (count <= 8) {
      const start = count <= 4 ? -.52 : -Math.PI/2;
      const angle = start + (index-1)*2*Math.PI/(count-1);
      const z = index % 2 ? .20 : -.25;
      const rim = Math.sqrt(1-z*z);
      return [Math.cos(angle)*rim,Math.sin(angle)*rim,z];
    }
    const z = 1 - 2*index/count;
    const angle = index*Math.PI*(3-Math.sqrt(5));
    const radius = Math.sqrt(1-z*z);
    return [Math.cos(angle)*radius,Math.sin(angle)*radius,z];
  });
  orientation = identity;
  cards.replaceChildren(...album().map((photo, index) => {
    const button = document.createElement('button');
    button.className = 'card';
    button.setAttribute('aria-label', '查看照片 ' + photo.name);
    button.dataset.index = index;
    button.append(shapedThumbnail(photo,index));
    addBadge(button, photo);
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') previewHover(button,photo);
    });
    button.addEventListener('pointerleave', () => {
      if (hoverPreview?.card === button) clearHover();
    });
    button.onclick = event => {
      const wasSelected = selected === index;
      const showDetail = event.detail === 0 || (wasSelected && event.pointerType === 'touch');
      aimAt(index, !showDetail);
      if (showDetail) openPhoto();
    };
    return button;
  }));
  aimAt(selected, false);
}
function drawGallery(chooseFront = true) {
  const points = positions.map(point => turned(point));
  if (chooseFront && expanded && !viewer.open) {
    let nearest = selected;
    for (let index=0; index<points.length; index++) {
      if (points[index][2] > points[nearest][2]) nearest = index;
    }
    if (points[nearest][2] > points[selected][2] + .025) { selected = nearest; clearHover(); }
  }
  const radiusX = Math.max(0, cards.clientWidth/2 - 34);
  const radiusY = Math.max(0, cards.clientHeight/2 - 33);
  const perspective = parseFloat(getComputedStyle(cards).perspective) || 1050;
  const depthRadius = Math.min(radiusX,radiusY);
  // Keep a dense collection legible by culling overlapping cards, front to back.
  let visible = null;
  if (points.length > 28) {
    visible = new Set([selected]);
    if (expanded) {
      const occupied = [points[selected]];
      const spacing = Math.min(.65,43/Math.max(1,depthRadius));
      const order = points.map((_,index) => index).sort((a,b) => points[b][2] - points[a][2]);
      for (const index of order) {
        if (visible.size >= 25) break;
        const point = points[index];
        if (occupied.some(([x,y]) => Math.hypot(x-point[0],y-point[1]) < spacing)) continue;
        visible.add(index);
        occupied.push(point);
      }
    }
  }
  [...cards.children].forEach((card, index) => {
    card.hidden = visible !== null && !visible.has(index);
    if (card.hidden) return;
    const [x,y,z] = points[index];
    const distance = (1-z)/2;
    const depth = expanded ? 26 - distance*depthRadius*.58 : -150;
    // Keep the wide silhouette across the stage while depth still affects card scale.
    const projection = 1 - depth/perspective;
    card.tabIndex = expanded ? 0 : -1;
    card.setAttribute('aria-hidden', String(!expanded));
    card.classList.toggle('selected', index === selected);
    card.setAttribute('aria-current', String(index === selected));
    Object.entries({
      '--x': (expanded ? x * radiusX * projection : 0) + 'px',
      '--y': (expanded ? y * radiusY * projection : 0) + 'px',
      '--z': depth + 'px',
      '--rx': (-y * 27) + 'deg',
      '--ry': (x * 31) + 'deg',
      '--scale': expanded ? 1 - distance*.18 : .06,
      '--opacity': expanded ? 1 - distance*.53 : 0,
      '--layer': Math.round(20 + z*19)
    }).forEach(([key,value]) => card.style.setProperty(key,value));
  });
}
function layout() {
  stage.classList.toggle('expanded',expanded);
  drawGallery();
  $('expand').textContent = expanded ? '收拢圣诞树' : '展开圣诞树';
  $('expand').setAttribute('aria-pressed', String(expanded));
  $('albumHint').textContent = expanded ? '任意方向拖动，旋转照片球 · 停在前方选中的照片上放大' : photos.length ? '展开圣诞树，查看你的照片' : '添加照片，装饰你的圣诞树';
  if (viewer.open) updateViewer();
  const active = cards.children[selected];
  if (!hoverPreview && active?.matches(':hover') && matchMedia('(hover:hover)').matches) {
    previewHover(active,album()[selected]);
  }
}
let openedFromLibrary = false;
function updateViewer() {
  const item = album()[selected];
  const status = $('playbackStatus');
  $('photoTitle').textContent = item.name;
  status.hidden = true;
  const large = $('large');
  if (mediaKind(item) === 'photo') large.replaceChildren(media(item,true));
  else {
    const player = playerFor(item,true);
    player.addEventListener('error', () => {
      if (!large.contains(player)) return;
      large.replaceChildren(media(item,true));
      status.textContent = '当前浏览器无法播放此文件。可以尝试用 Safari 打开原始 MOV，或导入 MP4 版本。';
      status.hidden = false;
    }, {once:true});
    large.replaceChildren(player);
  }
  $('remove').hidden = !item.url;
}
function openPhoto() {
  if (viewer.open || !expanded) return;
  clearHover();
  viewer.showModal();
  updateViewer();
}
viewer.addEventListener('close', () => {
  $('large').replaceChildren();
  if (openedFromLibrary) {
    openedFromLibrary = false;
    showLibrary();
  }
});
function drawLibrary() {
  const nodes = photos.map((item,index) => {
    const button = document.createElement('button');
    button.className = 'album-item';
    const label = document.createElement('span');
    label.className = 'album-item-label';
    label.textContent = item.name;
    button.append(shapedThumbnail(item,index),label);
    addBadge(button,item);
    button.onclick = () => {
      library.close();
      openedFromLibrary = true;
      expanded = true;
      aimAt(index,false);
      openPhoto();
    };
    return button;
  });
  const scroll = $('albumGrid').scrollTop;
  $('albumGrid').replaceChildren(...nodes);
  $('albumGrid').scrollTop = scroll;
  $('albumCount').textContent = photos.length
    ? photos.length + ' / ' + albumLimit + ' 项'
    : '相册还是空的，添加照片或视频开始收藏。';
}
function showLibrary() {
  clearHover();
  drawLibrary();
  if (!library.open) library.showModal();
}
$('openAlbum').onclick = showLibrary;
$('closeAlbum').onclick = () => library.close();
library.onclick = e => { if (e.target === library) library.close(); };
function move(by) {
  const count = album().length;
  aimAt((selected + by + count) % count, !viewer.open);
}
$('expand').onclick = () => {
  stopRotation();
  clearHover();
  expanded = !expanded;
  layout();
};
$('close').onclick = () => viewer.close();
viewer.onclick = e => { if (e.target === viewer) viewer.close(); };
document.addEventListener('keydown', e => {
  const steps = {ArrowLeft:[-42,0],ArrowRight:[42,0],ArrowUp:[0,-42],ArrowDown:[0,42]};
  if (!expanded || !steps[e.key]) return;
  e.preventDefault();
  if (viewer.open) {
    move(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
  } else {
    stopRotation();
    spin(...steps[e.key]);
  }
});

let pointer;
let suppressClick = false;
cards.addEventListener('pointerdown', e => {
  if (!expanded || !e.isPrimary || e.button !== 0) return;
  stopRotation();
  pointer = {id:e.pointerId, x:e.clientX, y:e.clientY};
  suppressClick = false;
});
cards.addEventListener('pointermove', e => {
  if (pointer?.id !== e.pointerId) return;
  if (!e.buttons && e.pointerType === 'mouse') {
    pointer = null;
    cards.classList.remove('dragging');
    return;
  }
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  if (!suppressClick && Math.hypot(dx,dy) < 4) return;
  if (!cards.hasPointerCapture(e.pointerId)) cards.setPointerCapture(e.pointerId);
  cards.classList.add('dragging');
  clearHover();
  suppressClick = true;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  spin(dx,dy);
});
function endSwipe(e) {
  if (pointer?.id !== e.pointerId) return;
  pointer = null;
  cards.classList.remove('dragging');
  const active = cards.children[selected];
  if (e.pointerType === 'mouse' && active?.matches(':hover')) previewHover(active,album()[selected]);
}
cards.addEventListener('pointerup', endSwipe);
cards.addEventListener('pointercancel', endSwipe);
cards.addEventListener('lostpointercapture', endSwipe);
cards.addEventListener('click', e => {
  if (!suppressClick || e.detail === 0) return;
  suppressClick = false;
  e.stopPropagation();
}, true);
cards.addEventListener('wheel', e => {
  if (!expanded || e.ctrlKey) return;
  e.preventDefault();
  stopRotation();
  const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cards.clientHeight : 1;
  spin(e.deltaX*factor*.55,-e.deltaY*factor*.55);
}, {passive:false});

const dbPromise = new Promise((resolve, reject) => {
  const request = indexedDB.open('starlight-album', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('photos', {keyPath:'id',autoIncrement:true});
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function transact(mode, action) {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode);
    const result = action(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error);
  });
}
buildCards();
const ready = transact('readonly', store => store.getAll()).then(items => {
  photos = items.map(withMediaUrls);
  buildCards();
  if (library.open) drawLibrary();
}).catch(() => message('当前浏览器无法保存照片，请检查浏览器存储权限。'));
$('add').onclick = $('albumAdd').onclick = () => $('files').click();

async function saveItems(items) {
  const db = await dbPromise;
  return new Promise((resolve,reject) => {
    const tx = db.transaction('photos','readwrite');
    const store = tx.objectStore('photos');
    const count = store.count();
    const requests = [];
    count.onsuccess = () => {
      const remaining = Math.max(0,albumLimit-count.result);
      for (const item of items.slice(0,remaining)) requests.push(store.add(item));
    };
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(requests.map((request,index) => ({...items[index],id:request.result})));
  });
}
$('files').onchange = async () => {
  const files = [...$('files').files];
  $('files').value = '';
  if (!files.length) return;
  $('add').disabled = $('albumAdd').disabled = true;
  $('albumAdd').textContent = '正在添加…';
  $('add').textContent = '正在添加…';
  try {
    await ready;
    const candidates = groupFiles(files);
    const prepared = [];
    let unsupported = 0;
    let offset = 0;
    const capacity = Math.max(0,albumLimit-photos.length);
    while (offset < candidates.length && prepared.length < capacity) {
      const batch = candidates.slice(offset,offset+Math.min(4,capacity-prepared.length));
      const results = await Promise.all(batch.map(prepareItem));
      for (const item of results) {
        if (item) prepared.push(item);
        else unsupported++;
      }
      offset += batch.length;
    }
    const saved = prepared.length ? await saveItems(prepared) : [];
    const unavailable = candidates.length-offset+prepared.length-saved.length;
    if (saved.length) {
      const stored = await transact('readonly',store => store.getAll());
      photos.forEach(releaseMediaUrls);
      photos = stored.map(withMediaUrls);
      selected = photos.findIndex(item => item.id === saved[0].id);
      expanded = true;
      buildCards();
      if (viewer.open) updateViewer();
      if (library.open) drawLibrary();
    }
    const result = [];
    if (saved.length) result.push('已添加 ' + saved.length + ' 项');
    if (unsupported) result.push(unsupported + ' 项图片格式无法读取');
    if (unavailable) result.push('已达 500 项上限，' + unavailable + ' 项未添加');
    if (result.length) message(result.join(' · '));
  } catch {
    message('保存失败，可能是当前浏览器可用空间不足。');
  } finally {
    $('add').disabled = $('albumAdd').disabled = false;
    $('add').textContent = $('albumAdd').textContent = '＋ 添加照片或视频';
  }
};
$('remove').onclick = async () => {
  const photo = photos[selected];
  if (!photo || !confirm('从相册移除「' + photo.name + '」？')) return;
  $('remove').disabled = true;
  try {
    await transact('readwrite', store => store.delete(photo.id));
    releaseMediaUrls(photo);
    photos = photos.filter(item => item.id !== photo.id);
    selected = Math.min(selected, Math.max(0, photos.length - 1));
    if (!photos.length) viewer.close();
    buildCards();
  } catch { message('移除失败，请重试。'); }
  finally { $('remove').disabled = false; }
};

const canvas = $('stars');
const ctx = canvas.getContext('2d');
const backdrop = document.createElement('canvas');
const landscape = backdrop.getContext('2d');
const forestLayer = document.createElement('canvas');
const forest = forestLayer.getContext('2d');
const snowLayer = document.createElement('canvas');
const ground = snowLayer.getContext('2d');
const treeLayer = document.createElement('canvas');
const tree = treeLayer.getContext('2d');
const giftLayer = document.createElement('canvas');
const gifts = giftLayer.getContext('2d');
const snow = Array.from({length:112}, () => [Math.random(), Math.random(), Math.random()]);
const lights = Array.from({length:560}, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
const colors = ['#ffe3b0', '#fff5dd', '#c9b9df', '#acd7ce', '#f2c6b9'];
let spread = 0;

function fir(context, x, y, width, height, color) {
  const branches = [[0,0], [.26,.32], [.16,.30], [.39,.57], [.23,.53],
    [.49,.81], [.29,.77], [.58,1], [-.58,1], [-.29,.77], [-.49,.81],
    [-.23,.53], [-.39,.57], [-.16,.30], [-.26,.32]];
  context.fillStyle = color;
  context.beginPath();
  branches.forEach(([dx,dy], i) => {
    if (i === 0) context.moveTo(x + dx * width, y + dy * height);
    else context.lineTo(x + dx * width, y + dy * height);
  });
  context.closePath();
  context.fill();
}
function snowbank(context, w, h, color, height, lift) {
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(0, h * height);
  context.bezierCurveTo(w*.24,h*(height-lift),w*.47,h*(height+lift),w*.7,h*height);
  context.quadraticCurveTo(w*.9,h*(height-lift*.4),w,h*(height+lift*.28));
  context.lineTo(w,h);
  context.lineTo(0,h);
  context.fill();
}
function polygon(context,fill,points) {
  context.fillStyle = fill;
  context.beginPath();
  points.forEach(([x,y],i) => i ? context.lineTo(x,y) : context.moveTo(x,y));
  context.closePath();
  context.fill();
}
function mountain(context,w,h,outline,shadow,snowColor) {
  const points = outline.map(([x,y]) => [x*w,y*h]);
  const altitude = Math.min(...points.map(([,y]) => y));
  const glaze = context.createLinearGradient(0,altitude,0,h*.78);
  glaze.addColorStop(0,shadow);
  glaze.addColorStop(1,'#141d36');
  polygon(context,glaze,[...points,[points.at(-1)[0],h],[points[0][0],h]]);
  for (let i=1;i<points.length-1;i++) {
    const [x,y] = points[i];
    if (points[i-1][1] < y || points[i+1][1] < y) continue;
    const span = Math.min(x-points[i-1][0],points[i+1][0]-x);
    const drop = Math.min(points[i-1][1]-y,points[i+1][1]-y);
    polygon(context,snowColor,[[x,y],[x+span*.24,y+drop*.35],[x+span*.29,y+drop*.64],
      [x+span*.06,y+drop*.54],[x-span*.14,y+drop*.78],[x-span*.11,y+drop*.35]]);
    polygon(context,'#b7cdef12',[[x,y],[x+span*.24,y+drop*.35],[x+span*1.05,y+drop*1.95],
      [x+span*.18,y+drop*1.38],[x+span*.10,y+drop*.63]]);
  }
}
function cabin(context,x,y,size,variant) {
  const wall = variant ? '#31354b' : '#292d41';
  polygon(context,wall,[[x,y],[x,y-size*.54],[x+size,y-size*.54],[x+size,y]]);
  polygon(context,'#22293f',[[x+size,y],[x+size*1.24,y-size*.17],[x+size*1.24,y-size*.64],[x+size,y-size*.53]]);
  polygon(context,'#687596',[[x-size*.12,y-size*.52],[x+size*.44,y-size*.90],
    [x+size*1.12,y-size*.54],[x+size*1.26,y-size*.65],[x+size*.65,y-size*1.02],[x+size*.44,y-size*.90]]);
  context.fillStyle = '#eec392';
  context.fillRect(x+size*.22,y-size*.37,size*.16,size*.17);
  context.fillRect(x+size*.61,y-size*.37,size*.14,size*.17);
}
function paintBackdrop(w,h) {
  landscape.clearRect(0,0,w,h);
  forest.clearRect(0,0,w,h);
  ground.clearRect(0,0,w,h);
  const moonX=w*.8, moonY=h*.19, moon=Math.min(w,h)*.031;
  const halo=landscape.createRadialGradient(moonX,moonY,0,moonX,moonY,moon*5.4);
  halo.addColorStop(0,'#b9caff5e');
  halo.addColorStop(.24,'#adc3ed24');
  halo.addColorStop(1,'#9bbbf500');
  landscape.fillStyle=halo;
  landscape.fillRect(moonX-moon*5.5,moonY-moon*5.5,moon*11,moon*11);
  const disk=landscape.createRadialGradient(moonX-moon*.28,moonY-moon*.36,0,moonX,moonY,moon);
  disk.addColorStop(0,'#f7f3ff');
  disk.addColorStop(1,'#aab9d7');
  landscape.save();
  landscape.beginPath();
  landscape.arc(moonX,moonY,moon,0,Math.PI*2);
  landscape.clip();
  landscape.fillStyle=disk;
  landscape.fillRect(moonX-moon,moonY-moon,moon*2,moon*2);
  for (const [a,b,c] of snow.slice(0,24)) {
    landscape.fillStyle = '#607da820';
    landscape.beginPath();
    landscape.ellipse(moonX+(a-.5)*moon*1.75,moonY+(b-.5)*moon*1.9,
      moon*(.033+c*.25),moon*(.024+b*.17),a*Math.PI,0,Math.PI*2);
    landscape.fill();
  }
  landscape.restore();
  for (const [i,[x,y,r]] of snow.entries()) {
    if (i > 70) break;
    landscape.fillStyle = i%4 ? '#dee6ff85' : '#ffe0b9d0';
    landscape.beginPath();
    landscape.arc(x*w,y*h*.69,.6+r*1.3,0,Math.PI*2);
    landscape.fill();
  }

  mountain(landscape,w,h,[[0,.65],[.07,.57],[.13,.61],[.22,.49],[.29,.56],[.35,.54],[.43,.69],[.56,.65],[.66,.53],[.72,.61],[.83,.48],[.91,.57],[1,.52]],'#404c6c','#7186a24a');
  mountain(landscape,w,h,[[0,.69],[.09,.59],[.18,.66],[.27,.60],[.37,.72],[.53,.75],[.62,.68],[.72,.64],[.79,.69],[.91,.59],[1,.65]],'#2c3958','#728ba847');
  const haze=landscape.createLinearGradient(0,h*.59,0,h*.82);
  haze.addColorStop(0,'#a2b8eb00');
  haze.addColorStop(.56,'#9cb3df45');
  haze.addColorStop(1,'#9cb3df00');
  landscape.fillStyle=haze;
  landscape.fillRect(0,h*.59,w,h*.23);

  snowbank(forest,w,h,'#28344e',.79,.061);
  for (let i=0;i<47;i++) {
    const [a,b,c]=snow[i];
    const x=((i+.5)/47+(a-.5)*.012)*w;
    const size=h*(.035+.095*b);
    const base=h*(.79+Math.sin(i*.23)*.019);
    fir(forest,x,base-size,size*(.38+c*.2),size,i%3 ? '#24324a' : '#354360');
  }
  for (const [i,[x,y,s]] of [[.22,.814,.046],[.26,.817,.033],[.30,.822,.038],[.75,.820,.041],[.79,.824,.055],[.84,.822,.033]].entries()) {
    cabin(forest,x*w,y*h,Math.min(w,h)*s,i%2);
  }

  const bank=ground.createLinearGradient(0,h*.82,0,h);
  bank.addColorStop(0,'#374763');
  bank.addColorStop(.48,'#273651');
  bank.addColorStop(1,'#15233b');
  snowbank(ground,w,h,bank,.875,.068);
  for (let i=0;i<13;i++) {
    const [a,b,c]=snow[i+30];
    const x=((i<6 ? -.04 : .83)+a*.21)*w;
    const size=h*(.14+.31*b);
    const base=h*(.9+a*.042);
    const edge=ground.createLinearGradient(x-size*.33,0,x+size*.32,0);
    edge.addColorStop(0,'#111e31');
    edge.addColorStop(.52,i%2 ? '#23394d' : '#243c4f');
    edge.addColorStop(1,'#0f1c2c');
    fir(ground,x,base-size,size*(.48+c*.12),size,edge);
    if (i%2) {
      polygon(ground,'#94aac02b',[[x,base-size],[x-size*.100,base-size*.70],
        [x-size*.047,base-size*.73],[x+.012*size,base-size*.86]]);
    }
  }
  snowbank(ground,w,h,'#667e9f45',.934,.046);
  snowbank(ground,w,h,'#202f4c',.958,.035);
  for (const [a,b,c] of snow) {
    ground.fillStyle = c>.7 ? '#cfe1fa32' : '#a0b9dc16';
    ground.beginPath();
    ground.ellipse(a*w,h*(.94+b*.062),1+c*4,.35+c*.75,0,0,Math.PI*2);
    ground.fill();
  }
}
function treeDimensions(w, h) {
  const height = Math.min(h*.43,w*.74);
  const base = h*.235 + Math.min(h*.53,w*.88);
  return {height, width:height*.74, x:w*.5, y:base-height};
}
function paintTree(w, h) {
  tree.clearRect(0,0,w,h);
  const {height, width, x, y} = treeDimensions(w,h);
  let state = 491;
  function random() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const unit = height / 420;
  const shadow = tree.createRadialGradient(x,y+height,0,x,y+height,width*.61);
  shadow.addColorStop(0,'#02080cb0');
  shadow.addColorStop(1,'#02080c00');
  tree.save();
  tree.translate(x,y+height);
  tree.scale(1,.19);
  tree.translate(-x,-y-height);
  tree.fillStyle = shadow;
  tree.fillRect(x-width,y+height-width,width*2,width*2);
  tree.restore();
  tree.fillStyle = '#352c30';
  tree.fillRect(x-unit*5,y+height*.89,unit*10,height*.10);

  // Paint densely layered, irregular branches from the trunk to tapered tips.
  for (let row=65; row>=0; row--) {
    const level = (row+1)/68;
    const crownWidth = width * (.025 + level*.49) * (.82 + .18*Math.sin(row*.81));
    for (const side of [-1,1]) {
      const length = crownWidth*(.69+random()*.34);
      const base = y+height*level;
      const end = x+side*length;
      const drop = height*(.013+random()*.045);
      const shade = random();
      const color = shade < .32 ? '#1a3336' : shade < .71 ? '#28484a' : '#3d5c5c';
      tree.lineCap = 'round';
      tree.lineWidth = (.8+level*3.2)*unit;
      tree.strokeStyle = '#1d3536';
      tree.beginPath();
      tree.moveTo(x,base-unit*8);
      tree.quadraticCurveTo(x+side*length*.38,base+drop*.75,end,base+drop*.3);
      tree.stroke();
      tree.strokeStyle = color;
      tree.lineWidth = (.53+level*.63)*unit;
      tree.beginPath();
      const needleCount = 11+Math.floor(level*18);
      for (let n=0;n<needleCount;n++) {
        const fraction = n/needleCount;
        const bx = x+side*length*fraction;
        const by = base+drop*.58*Math.sin(fraction*2.1) - unit*6*(1-fraction);
        for (const direction of [-1,1]) {
          const fan = (1-fraction*.86)*(.4+random()*.64);
          const nx = bx+side*fan*unit*(4+level*31);
          const ny = by+direction*fan*unit*(5+level*25);
          tree.moveTo(bx,by);
          tree.quadraticCurveTo((bx+nx)*.51,by+direction*2*unit,nx,ny);
        }
      }
      tree.stroke();
    }
  }
}
function drawGift(x,y,width,height,tilt,paper,ribbon) {
  gifts.save();
  gifts.translate(x,y);
  gifts.rotate(tilt);
  const side = width*.20;
  const depth = height*.23;
  const band = width*.14;
  function face(color,points) {
    gifts.fillStyle = color;
    gifts.beginPath();
    points.forEach(([px,py],index) => {
      if (index) gifts.lineTo(px,py); else gifts.moveTo(px,py);
    });
    gifts.closePath();
    gifts.fill();
  }
  const front = gifts.createLinearGradient(0,-height,width,0);
  front.addColorStop(0,paper[0]);
  front.addColorStop(1,paper[1]);
  face(front,[[0,0],[width,0],[width,-height],[0,-height]]);
  face(paper[1],[[width,0],[width+side,-depth],[width+side,-height-depth],[width,-height]]);
  face(paper[2],[[0,-height],[width,-height],[width+side,-height-depth],[side,-height-depth]]);
  gifts.fillStyle = ribbon;
  gifts.fillRect(width*.47-band/2,-height,band,height);
  face(ribbon,[[width*.47-band/2,-height],[width*.47+band/2,-height],[width*.47+band/2+side,-height-depth],[width*.47-band/2+side,-height-depth]]);
  gifts.globalAlpha = .52;
  gifts.fillRect(0,-height*.66,width,height*.13);
  gifts.globalAlpha = 1;
  gifts.strokeStyle = ribbon;
  gifts.lineWidth = Math.max(1,width*.055);
  gifts.lineCap = 'round';
  const knotX = width*.47+side*.47;
  const knotY = -height-depth*.47;
  gifts.beginPath();
  gifts.moveTo(knotX,knotY);
  gifts.bezierCurveTo(knotX-width*.55,knotY-height*.58,knotX-width*.28,knotY-height*.75,knotX,knotY);
  gifts.bezierCurveTo(knotX+width*.25,knotY-height*.68,knotX+width*.52,knotY-height*.51,knotX,knotY);
  gifts.stroke();
  gifts.restore();
}
function paintGifts(w,h) {
  gifts.clearRect(0,0,w,h);
  const {height,x,y} = treeDimensions(w,h);
  const base = y+height*1.04;
  const unit = height/10;
  const red = ['#8d4053','#50213b','#a15b68'];
  const green = ['#3e6862','#1b383c','#578176'];
  const ivory = ['#a69b97','#6e6470','#c0b0a8'];
  const blue = ['#536784','#303c57','#737f9a'];
  gifts.fillStyle = '#070d1d92';
  gifts.beginPath();
  gifts.ellipse(x,base+unit*.02,unit*3.6,unit*.24,0,0,Math.PI*2);
  gifts.fill();
  drawGift(x-unit*2.8,base-unit*.03,unit*1.78,unit*.82,-.045,green,'#c7a77b');
  drawGift(x-unit*.97,base-unit*.01,unit*1.97,unit*.79,.02,red,'#d3b588');
  drawGift(x+unit*1.02,base-unit*.14,unit*1.42,unit*1.03,.09,blue,'#c0c7da');
  drawGift(x-unit*2.43,base-unit*.80,unit*1.04,unit*.73,-.12,ivory,'#9b5265');
  drawGift(x-unit*.63,base-unit*.80,unit*1.18,unit*.55,.075,green,'#d7b98f');
  drawGift(x+unit*2.12,base+unit*.12,unit*.93,unit*.59,-.09,red,'#d9b88d');
}
function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  giftLayer.width = treeLayer.width = snowLayer.width = forestLayer.width = backdrop.width = canvas.width = stage.clientWidth * ratio;
  giftLayer.height = treeLayer.height = snowLayer.height = forestLayer.height = backdrop.height = canvas.height = stage.clientHeight * ratio;
  paintBackdrop(canvas.width,canvas.height);
  paintTree(canvas.width,canvas.height);
  paintGifts(canvas.width,canvas.height);
  layout();
}
new ResizeObserver(resize).observe(stage);
resize();

function sparkle(x,y,r,points=4) {
  ctx.beginPath();
  for (let i=0;i<points*2;i++) {
    const angle = i*Math.PI/points - Math.PI/2;
    const length = i % 2 ? r*.38 : r;
    const px = x + Math.cos(angle)*length, py = y + Math.sin(angle)*length;
    if (i===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
  }
  ctx.fill();
}
let lookX=0,lookY=0,targetX=0,targetY=0;
stage.addEventListener('pointermove',event => {
  if (event.pointerType === 'touch') return;
  const bounds=stage.getBoundingClientRect();
  targetX=(event.clientX-bounds.left)/bounds.width-.5;
  targetY=(event.clientY-bounds.top)/bounds.height-.5;
});
stage.addEventListener('pointerleave',() => { targetX=targetY=0; });
function drawParallax(w,h,dpi) {
  lookX=reduced.matches ? 0 : lookX+(targetX-lookX)*.052;
  lookY=reduced.matches ? 0 : lookY+(targetY-lookY)*.052;
  for (const [layer,depth] of [[backdrop,3],[forestLayer,12],[snowLayer,26]]) {
    const pad=depth*dpi;
    ctx.drawImage(layer,-pad+lookX*pad,-pad+lookY*pad,w+2*pad,h+2*pad);
  }
}
function sky(now) {
  const w = canvas.width, h = canvas.height;
  const dpi = Math.min(window.devicePixelRatio || 1, 2);
  spread = reduced.matches ? +expanded : spread + (+expanded - spread) * .055;
  ctx.globalAlpha = 1;
  ctx.clearRect(0,0,w,h);
  drawParallax(w,h,dpi);
  const {height, width, x:left, y:top} = treeDimensions(w,h);
  const glow = ctx.createRadialGradient(left,top+height*.49,0,left,top+height*.49,height*.68);
  glow.addColorStop(0,'#99c7bd35');
  glow.addColorStop(.52,'#aabbd31b');
  glow.addColorStop(1,'#9fafd000');
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,w,h);
  ctx.globalAlpha = 1-spread*.73;
  ctx.drawImage(treeLayer,0,0);
  ctx.globalAlpha = 1;
  ctx.drawImage(giftLayer,0,0);
  ctx.globalAlpha = 1-spread*.86;
  const crown = ctx.createRadialGradient(left,top,0,left,top,height*.12);
  crown.addColorStop(0,'#ffe1a5aa');
  crown.addColorStop(1,'#ffe1a500');
  ctx.fillStyle = crown;
  ctx.fillRect(left-height*.12,top-height*.12,height*.24,height*.24);
  ctx.fillStyle = '#fff0ba';
  sparkle(left,top,height*.043,4);
  for (const [i,[a,b,c,d]] of lights.entries()) {
    const garland = i < 205;
    const treeY = garland ? .17 + a*.77 + Math.sin(a*8*Math.PI)*.017 + (b-.5)*.014 : .065 + a*.9;
    const maxX = width*(treeY*.405 + .016);
    const treeX = garland ? Math.sin(a*8*Math.PI)*maxX : (b*2-1)*maxX;
    const burstX = (.5+(b-.5)*1.08)*w;
    const burstY = (.51+(a-.5)*.93)*h;
    const x = (left+treeX)*(1-spread) + burstX*spread;
    const y = (top+treeY*height)*(1-spread) + burstY*spread;
    const size = (c>.988 ? 2.55 : .44+c*(garland?.97:1.32))*dpi;
    ctx.globalAlpha = (garland?.57:.32)+d*.36+(reduced.matches?0:.10*Math.sin(now/580+b*30));
    ctx.fillStyle = garland ? '#f4d4a0' : colors[i%colors.length];
    if (c>.988) sparkle(x,y,size*2.2);
    else {
      ctx.beginPath();
      ctx.arc(x,y,size,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#f4eeff';
  for (const [a,b,c] of snow) {
    const fall = reduced.matches ? 0 : now*(.000025+c*.00005);
    const x = a*w + (reduced.matches?0: Math.sin(b*30+now/1600)*13*dpi);
    const y = ((b+fall)%1)*h + lookY*c*24*dpi;
    ctx.globalAlpha = .16+c*.48;
    ctx.beginPath();
    ctx.arc(x,y,(.53+c*c*3.05)*dpi,0,Math.PI*2);
    ctx.fill();
  }
  requestAnimationFrame(sky);
}
requestAnimationFrame(sky);

const video = $('video');
let stream, tracker, frame = 0, lastVideo = -1, lastScan = 0;
const candy = $('candyPointer');
let candyPosition, gestureTarget, blockedTarget;
let targetSince = 0;
let rotationPoint, poseHold, preferredHand;
let fistLatched = false;
let releaseSince = null;
const version = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';

function clearCandy() {
  candy.hidden = true;
  candyPosition = null;
  gestureTarget?.classList.remove('gesture-target');
  gestureTarget = null;
}
function nearbyCard(area, x, y) {
  const selector = library.open ? '.album-item' : '.card:not([hidden])';
  const direct = document.elementFromPoint(x,y)?.closest(selector);
  if (direct && area.contains(direct)) return direct;
  const bounds = area.getBoundingClientRect();
  let nearest = null;
  let bestGap = 13;
  for (const card of area.querySelectorAll(selector)) {
    const rect = card.getBoundingClientRect();
    if (rect.bottom < bounds.top || rect.top > bounds.bottom) continue;
    const gap = Math.hypot(Math.max(rect.left-x,0,x-rect.right),Math.max(rect.top-y,0,y-rect.bottom));
    if (gap < bestGap) {
      bestGap = gap;
      nearest = card;
    }
  }
  return nearest;
}
function pointWithCandy(hand, now) {
  const area = library.open ? $('albumGrid') : cards;
  const bounds = area.getBoundingClientRect();
  const host = library.open ? library : stage;
  if (candy.parentElement !== host) host.append(candy);
  const clamp = value => Math.min(1,Math.max(0,(value-.12)/.76));
  const rawX = bounds.left + clamp(hand.fingerX)*bounds.width;
  const rawY = bounds.top + clamp(hand.fingerY)*bounds.height;
  const prior = candyPosition?.key === hand.key ? candyPosition : {x:rawX,y:rawY};
  const x = prior.x + (rawX-prior.x)*.44;
  const y = prior.y + (rawY-prior.y)*.44;
  candyPosition = {key:hand.key,x,y};
  candy.hidden = false;
  candy.style.transform = 'translate(' + (x-7) + 'px,' + (y-6) + 'px)';
  const target = nearbyCard(area,x,y);
  if (target !== blockedTarget) blockedTarget = null;
  if (target !== gestureTarget || Math.hypot(x-prior.x,y-prior.y) > 13) targetSince = now;
  if (target !== gestureTarget) {
    gestureTarget?.classList.remove('gesture-target');
    gestureTarget = target;
    gestureTarget?.classList.add('gesture-target');
  }
  candy.classList.toggle('targeting',Boolean(target));
  if (!target || target === blockedTarget || now-targetSince < 420) return;
  blockedTarget = target;
  if (library.open) target.click();
  else {
    aimAt(Number(target.dataset.index),false);
    openPhoto();
  }
  clearCandy();
}

function describeHand(points, key) {
  // Convert the normalized coordinates to a common scale before comparing lengths.
  const aspect = (video.videoWidth || 640)/(video.videoHeight || 480);
  const scale = Math.hypot((points[0].x-points[9].x)*aspect, points[0].y-points[9].y) || .001;
  const vector = (from,to) => [
    (points[to].x-points[from].x)*aspect,
    points[to].y-points[from].y,
    ((points[to].z ?? 0)-(points[from].z ?? 0))*aspect
  ];
  const length = (from,to) => Math.hypot(...vector(from,to));
  function straight(base, joint, tip) {
    const incoming = vector(base,joint);
    const outgoing = vector(joint,tip);
    const dot = incoming.reduce((sum,value,index) => sum+value*outgoing[index],0);
    const cosine = dot/(Math.hypot(...incoming)*Math.hypot(...outgoing) || 1);
    return cosine > .56 && length(base,tip) > scale*.31;
  }
  const [index,middle,ring,little] = [5,9,13,17].map(base => straight(base,base+1,base+3));
  const thumbOut = length(4,5) > scale*.65 && length(4,9) > scale*.88;
  let pose = 'neutral';
  if (index && middle && ring && little && thumbOut) pose = 'open';
  else if (index && middle && !ring && !little) pose = 'rotate';
  else if (index && !middle && !ring && !little) pose = 'point';
  else if (!index && !middle && !ring && !little && !thumbOut) pose = 'fist';
  return {
    key,pose,
    fingerX:1-points[8].x,fingerY:points[8].y,
    pairX:1-(points[8].x+points[12].x)/2,pairY:(points[8].y+points[12].y)/2
  };
}
function rotateWithHand(hand, now) {
  const previous = rotationPoint?.key === hand.key && now-rotationPoint.at < 180
    ? rotationPoint : null;
  if (!previous) {
    stopRotation();
    clearHover();
    cards.classList.add('rotating');
    rotationPoint = {key:hand.key,x:hand.pairX,y:hand.pairY,at:now};
    return;
  }
  const dx = hand.pairX-previous.x;
  const dy = hand.pairY-previous.y;
  if (Math.hypot(dx,dy) > .16) {
    rotationPoint = {key:hand.key,x:hand.pairX,y:hand.pairY,at:now};
    return;
  }
  if (Math.hypot(dx,dy) < .0025) {
    previous.at = now;
    return;
  }
  const gain = Math.max(320,Math.min(cards.clientWidth,cards.clientHeight)*1.36);
  spin(dx*gain,dy*gain);
  rotationPoint = {key:hand.key,x:previous.x+dx*.78,y:previous.y+dy*.78,at:now};
}
function finishGestureRotation() {
  if (!rotationPoint) return;
  rotationPoint = null;
  cards.classList.remove('rotating');
}
function recognize(result, now) {
  const hands = result.landmarks.map((points,i) =>
    describeHand(points,result.handedness?.[i]?.[0]?.categoryName ?? i));
  const actionable = hands.filter(hand => hand.pose !== 'neutral');
  const opener = !expanded && !viewer.open && !library.open
    ? actionable.find(item => item.pose === 'open') : null;
  const hand = opener || actionable.find(item => item.key === preferredHand && item.pose !== 'open')
    || actionable.find(item => item.pose !== 'open')
    || actionable[0]
    || hands.find(item => item.key === preferredHand)
    || hands[0];
  if (!hand) {
    $('cameraLabel').textContent = '寻找手掌';
    poseHold = null;
    releaseSince = null;
    finishGestureRotation();
    clearCandy();
    return;
  }
  preferredHand = hand.key;
  const pose = hand.pose;
  const labels = {open:'五指张开',rotate:'双指旋转',point:'食指选照片',fist:'握拳返回',neutral:'等待手势'};
  $('cameraLabel').textContent = labels[pose];
  if (poseHold?.key !== hand.key || poseHold?.pose !== pose) poseHold = {key:hand.key,pose,at:now};
  const duration = now-poseHold.at;

  if (pose === 'fist' || hands.some(item => item.pose === 'fist')) releaseSince = null;
  else {
    releaseSince ??= now;
    if (now-releaseSince >= 140) fistLatched = false;
  }

  if (pose === 'rotate' && expanded && !viewer.open && !library.open) {
    clearCandy();
    if (duration >= 80) rotateWithHand(hand,now);
    return;
  }
  finishGestureRotation();

  if (pose === 'fist' && duration >= 200 && !fistLatched) {
    fistLatched = true;
    clearCandy();
    if (viewer.open) viewer.close();
    else if (library.open) {
      library.close();
      expanded = false;
      layout();
    } else if (expanded) {
      stopRotation();
      clearHover();
      expanded = false;
      blockedTarget = null;
      layout();
    }
    return;
  }
  if (pose === 'open' && duration >= 170 && !fistLatched && !expanded && !viewer.open && !library.open) {
    expanded = true;
    layout();
  }
  if (pose === 'point' && duration >= 95 && !viewer.open && (expanded || library.open)) {
    pointWithCandy(hand,now);
  } else clearCandy();
}
function scan(now) {
  if (!stream) return;
  if (video.readyState >= 2 && video.currentTime !== lastVideo && now - lastScan >= 45) {
    lastVideo = video.currentTime;
    lastScan = now;
    try { recognize(tracker.detectForVideo(video, now),now); }
    catch { stop(); message('手势识别中断，可以重新开启。'); return; }
  }
  frame = requestAnimationFrame(scan);
}
function stop() {
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  $('cameraBox').hidden = true;
  $('camera').textContent = '开启摄像头';
  $('camera').setAttribute('aria-pressed', 'false');
  $('cameraHint').textContent = '点右上角「开启摄像头」，在浏览器弹窗中选择「允许」';
  preferredHand = poseHold = blockedTarget = null;
  releaseSince = null;
  fistLatched = false;
  finishGestureRotation();
  clearCandy();
  lastVideo = -1;
}
$('camera').onclick = async () => {
  if (stream) { stop(); return; }
  const button = $('camera');
  button.disabled = true;
  button.textContent = '正在开启…';
  let setup = 'camera';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
    stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480}}});
    video.srcObject = stream;
    await video.play();
    $('cameraBox').hidden = false;
    $('cameraLabel').textContent = '正在加载手势识别';
    setup = 'model';
    if (!tracker) {
      const { FilesetResolver, HandLandmarker } = await import(version + '/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(version + '/wasm');
      tracker = await HandLandmarker.createFromOptions(files, {
        baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},
        runningMode:'VIDEO',numHands:2
      });
    }
    button.textContent = '关闭摄像头';
    button.setAttribute('aria-pressed', 'true');
    $('cameraHint').textContent = '五指张开展开 · 食指和中指同向移动旋转 · 单食指停留放大 · 握拳返回';
    frame = requestAnimationFrame(scan);
  } catch (error) {
    stop();
    if (setup === 'model') message('手势识别组件加载失败，检查网络后可重试。');
    else if (error.name === 'NotAllowedError') message('摄像头权限未开启。在网页地址栏的站点设置里允许摄像头，再刷新网页。');
    else if (error.name === 'NotFoundError') message('没有找到摄像头，请检查设备连接。');
    else if (error.name === 'NotReadableError') message('摄像头暂时不可用，请关闭可能占用它的应用后重试。');
    else message('请在浏览器的新标签页中打开完整网页，再开启摄像头。');
  } finally { button.disabled = false; }
};
window.addEventListener('pagehide',stop);
