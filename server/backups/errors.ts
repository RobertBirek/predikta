export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof Error) {
    console.error(error);
    return new ApiError(500, "internal_error", "Wewnętrzny błąd serwera.");
  }

  return new ApiError(500, "internal_error", "Nieznany błąd serwera backupów.");
}
