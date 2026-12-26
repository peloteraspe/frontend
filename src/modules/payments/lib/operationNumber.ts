export const OPERATION_NUMBER_MAX_LENGTH = 20;
export const OPERATION_NUMBER_PATTERN = `[A-Za-z0-9]{1,${OPERATION_NUMBER_MAX_LENGTH}}`;
export const OPERATION_NUMBER_REGEX = new RegExp(`^${OPERATION_NUMBER_PATTERN}$`);
export const OPERATION_NUMBER_HINT = `Hasta ${OPERATION_NUMBER_MAX_LENGTH} letras o números`;
export const OPERATION_NUMBER_ERROR = `Ingresa un código de entre 1 y ${OPERATION_NUMBER_MAX_LENGTH} caracteres, solo con letras o números.`;

export function parseOperationNumber(value: unknown) {
  const code = typeof value === 'string' || Number.isSafeInteger(value) ? String(value).trim() : '';
  return OPERATION_NUMBER_REGEX.test(code) ? code : null;
}
