const MODEL_IMAGE_MAX_EDGE = 2048;
const MODEL_IMAGE_QUALITY = 0.85;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image. Please try another photo.'));
    };

    img.src = objectUrl;
  });
}

function renderJpegDataUrl(
  img: HTMLImageElement,
  maxEdge: number,
  quality: number,
): string {
  const naturalWidth = img.naturalWidth;
  const naturalHeight = img.naturalHeight;
  if (naturalWidth === 0 || naturalHeight === 0) {
    throw new Error('Could not read that image. Please try another photo.');
  }

  const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not process that image on this device.');
  }

  // JPEG has no alpha channel; fill white so transparent PNGs don't turn black.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', quality);
}

export async function preparePhoto(file: File): Promise<string> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Please choose an image file.');
  }

  const img = await loadImage(file);
  return renderJpegDataUrl(img, MODEL_IMAGE_MAX_EDGE, MODEL_IMAGE_QUALITY);
}
