// Importación automática de imágenes .webp oficiales de cada código desde src/assets/Codigos/
const codigoImages = import.meta.glob<{ default: { src: string } | string }>(
  '../assets/Codigos/*.webp',
  { eager: true }
);

export function getCodigoImageUrl(promoCode: string): string | null {
  for (const path in codigoImages) {
    const fileName = path
      .split('/')
      .pop()
      ?.replace(/\.[^/.]+$/, '');
    if (fileName && fileName.toLowerCase() === promoCode.toLowerCase()) {
      const mod = codigoImages[path];
      if (typeof mod.default === 'string') return mod.default;
      if (mod.default && typeof mod.default === 'object' && 'src' in mod.default) {
        return mod.default.src;
      }
    }
  }
  return null;
}
