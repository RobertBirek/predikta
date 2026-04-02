export type ImageValidationOptions = {
  maxSizeMB?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  allowedTypes?: string[];
};

const DEFAULT_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif'];

export type ImageValidationError = { valid: false; error: string };
export type ImageValidationOk = { valid: true };
export type ImageValidationResult = ImageValidationOk | ImageValidationError;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateImageFile(
  file: File,
  options: ImageValidationOptions = {}
): ImageValidationResult {
  const {
    maxSizeMB = 2,
    allowedTypes = DEFAULT_ALLOWED_TYPES,
  } = options;

  if (!allowedTypes.includes(file.type)) {
    const allowed = allowedTypes.map((t) => t.replace('image/', '').toUpperCase()).join(', ');
    return { valid: false, error: `Niedozwolony format pliku. Dozwolone: ${allowed}` };
  }

  const maxBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return { valid: false, error: `Plik jest za duży (${formatSize(file.size)}). Maksymalny rozmiar: ${maxSizeMB} MB` };
  }

  if (file.size === 0) {
    return { valid: false, error: 'Plik jest pusty' };
  }

  return { valid: true };
}

export function validateImageDimensions(
  width: number,
  height: number,
  options: ImageValidationOptions = {}
): ImageValidationResult {
  const { minWidth, minHeight, maxWidth, maxHeight } = options;

  if (minWidth && width < minWidth) {
    return { valid: false, error: `Obraz jest za wąski (${width}px). Minimalna szerokość: ${minWidth}px` };
  }
  if (minHeight && height < minHeight) {
    return { valid: false, error: `Obraz jest za niski (${height}px). Minimalna wysokość: ${minHeight}px` };
  }
  if (maxWidth && width > maxWidth) {
    return { valid: false, error: `Obraz jest za szeroki (${width}px). Maksymalna szerokość: ${maxWidth}px` };
  }
  if (maxHeight && height > maxHeight) {
    return { valid: false, error: `Obraz jest za wysoki (${height}px). Maksymalna wysokość: ${maxHeight}px` };
  }

  return { valid: true };
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Nie udało się wczytać obrazu. Plik może być uszkodzony.'));
    };
    img.src = url;
  });
}

export async function validateImage(
  file: File,
  options: ImageValidationOptions = {}
): Promise<ImageValidationResult> {
  const fileResult = validateImageFile(file, options);
  if (!fileResult.valid) return fileResult;

  // SVGs don't have pixel dimensions to check
  if (file.type === 'image/svg+xml') return { valid: true };

  try {
    const img = await loadImageFromFile(file);
    const dimResult = validateImageDimensions(img.width, img.height, options);
    if (!dimResult.valid) return dimResult;
  } catch (e) {
    return { valid: false, error: (e as Error).message };
  }

  return { valid: true };
}
