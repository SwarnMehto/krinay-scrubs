import "server-only";

import sharp from "sharp";
import { getCloudinary } from "@/lib/cloudinary";

export const MAX_REVIEW_PHOTOS = 3;
export const MAX_REVIEW_PHOTO_BYTES = 1024 * 1024;
const formats: Record<string, "jpeg" | "png" | "webp"> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function validateReviewPhotos(files: File[]) {
  if (files.length > MAX_REVIEW_PHOTOS) throw new Error("A maximum of three photos is allowed.");
  const result: Array<{ buffer: Buffer; format: string }> = [];
  for (const file of files) {
    const format = formats[file.type];
    if (!format || file.size === 0 || file.size > MAX_REVIEW_PHOTO_BYTES) {
      throw new Error("Photos must be JPEG, PNG or WebP and at most 1 MB each.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const valid = format === "jpeg"
      ? buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      : format === "png"
        ? buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
    if (!valid) throw new Error("Photo content does not match its file type.");
    try {
      const image = sharp(buffer, { failOn: "error", limitInputPixels: 16000000 });
      const metadata = await image.metadata();
      if (metadata.format !== format || (metadata.pages ?? 1) !== 1) throw new Error("Invalid image format.");
      const optimized = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).toFormat(format).toBuffer();
      result.push({ buffer: optimized, format });
    } catch {
      throw new Error("Photo is invalid or could not be decoded.");
    }
  }
  return result;
}

export async function uploadReviewPhoto(buffer: Buffer): Promise<string> {
  const cloudinary = getCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: "krinay/reviews",
      resource_type: "image",
      type: "authenticated",
      transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto" }],
    }, (error, result) => {
      if (error || !result) return reject(new Error("Review photo upload failed."));
      resolve(result.public_id);
    });
    stream.end(buffer);
  });
}

export async function removeReviewPhoto(publicId: string) {
  await getCloudinary().uploader.destroy(publicId, { resource_type: "image", type: "authenticated" });
}

export function reviewPhotoUrl(publicId: string) {
  return getCloudinary().url(publicId, {
    resource_type: "image",
    type: "authenticated",
    secure: true,
    sign_url: true,
  });
}
