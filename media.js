export const albumLimit = 500;
export const mediaKind = item => item.kind || 'photo';

function videoFile(file) {
  return file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|ogv|3gp)$/i.test(file.name);
}
function imageFile(file) {
  return !videoFile(file) && (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|hei[cf]|bmp)$/i.test(file.name));
}
function stem(file) {
  return file.name.replace(/\.[^.]+$/, '');
}
export function groupFiles(files) {
  const companions = new Map();
  for (const file of files) {
    if (videoFile(file) && /\.mov$/i.test(file.name)) {
      const key = stem(file).toLowerCase();
      if (!companions.has(key)) companions.set(key,file);
    }
  }
  const used = new Set();
  const pairs = new Map();
  for (const file of files) {
    const companion = companions.get(stem(file).toLowerCase());
    if (imageFile(file) && companion && !used.has(companion)) {
      pairs.set(file,companion);
      used.add(companion);
    }
  }
  return files.filter(file => !used.has(file)).map(file => ({
    file, motion:pairs.get(file), name:stem(file),
    kind:pairs.has(file) ? 'live' : videoFile(file) ? 'video' : imageFile(file) ? 'photo' : null
  }));
}

function thumbnail(source, width, height) {
  if (!width || !height) return null;
  const ratio = Math.min(1,256/Math.max(width,height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.round(width*ratio));
  canvas.height = Math.max(1,Math.round(height*ratio));
  canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve,'image/webp',.82));
}
async function imageThumb(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await thumbnail(image,image.naturalWidth,image.naturalHeight);
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}
async function videoThumb(blob) {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  let timeout;
  try {
    const firstFrame = new Promise(resolve => {
      video.onloadeddata = () => resolve(true);
      video.onerror = () => resolve(false);
      timeout = setTimeout(() => resolve(false),4500);
    });
    video.src = url;
    if (await firstFrame) return await thumbnail(video,video.videoWidth,video.videoHeight);
    return null;
  } catch { return null; }
  finally {
    clearTimeout(timeout);
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
export async function prepareItem({file,motion,name,kind}) {
  if (!kind) return null;
  const still = kind === 'video' ? null : await imageThumb(file);
  if (kind === 'photo' && !still) return null;
  const thumb = still || (kind === 'photo' ? null : await videoThumb(motion || file));
  return {name,kind,blob:file,motion,thumb,stillReadable:Boolean(still)};
}

export function withMediaUrls(item) {
  return {
    ...item,
    url:URL.createObjectURL(item.blob),
    motionUrl:item.motion ? URL.createObjectURL(item.motion) : null,
    thumbUrl:item.thumb ? URL.createObjectURL(item.thumb) : null
  };
}
export function releaseMediaUrls(item) {
  [item.url,item.motionUrl,item.thumbUrl].filter(Boolean).forEach(url => URL.revokeObjectURL(url));
}
