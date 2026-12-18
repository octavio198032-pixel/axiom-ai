// Un identificador de ruta que no es UUID nunca puede existir en la base: tratarlo como "no encontrado"
// en lugar de dejar que PostgreSQL lance invalid input syntax (500).
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);
export const notFoundError = (message) => Object.assign(new Error(message), { statusCode: 404 });
