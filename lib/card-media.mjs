import path from 'node:path';
import { DATA_DIR } from './store.mjs';

export const mediaTypes = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'video/webm',
};
export const maxMediaBytes = 50 * 1024 * 1024;
export const mediaDirectory = path.join(DATA_DIR, 'card-media');

export function resolveCardMedia(name) {
  const match = /^([a-f0-9]{64})\.(png|jpg|webp|gif|mp4|webm)$/.exec(name);
  if (!match) return null;
  return { path: path.join(mediaDirectory, name), type: mediaTypes[match[2]] };
}
