// Shape of the JSON body the backend's global HttpExceptionFilter returns
// for every error response. `message` is usually a plain string, but
// class-validator's ValidationPipe errors arrive as a nested object whose
// own `message` is the array of per-field validation strings.
export interface ApiErrorResponse {
  statusCode: number
  timestamp: string
  path: string
  message: string | string[] | { statusCode: number; message: string | string[]; error: string }
}
