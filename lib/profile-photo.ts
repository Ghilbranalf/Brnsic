export const PHOTO_SIZE = 256;
export const PHOTO_DATA_PREFIX = "data:image/jpeg;base64,";

export async function preparePhotoUpload(file: File): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Pilih foto JPG, PNG, atau WebP.");
  }
  if (file.size > 15 * 1024 * 1024) throw new Error("Ukuran foto maksimal 15 MB.");

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => { throw new Error("Foto tidak bisa dibuka."); });
    const { naturalWidth: width, naturalHeight: height } = image;
    const crop = Math.min(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PHOTO_SIZE;
    const context = canvas.getContext("2d");
    if (!context || !crop) throw new Error("Foto tidak bisa disiapkan.");

    context.fillStyle = "#242424";
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    context.drawImage(image, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
    const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!photo) throw new Error("Foto tidak bisa disiapkan.");
    return photo;
  } finally {
    URL.revokeObjectURL(source);
  }
}
