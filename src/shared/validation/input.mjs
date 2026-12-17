import { HttpError } from '../errors/http-error.mjs';

export function requireString(value, field, { minLength = 1, maxLength = 10000 } = {}) {
  if (typeof value !== 'string' || value.trim().length < minLength || value.length > maxLength) {
    throw new HttpError(422, `${field} debe ser texto válido.`);
  }
  return value.trim();
}

export function validateWorkspaceFiles(files) {
  if (!Array.isArray(files)) throw new HttpError(422, 'files debe ser un arreglo.');
  return files.map((file, index) => ({
    path: requireString(file?.path, `files[${index}].path`, { maxLength: 500 }),
    content: typeof file?.content === 'string' ? file.content : '',
  }));
}
