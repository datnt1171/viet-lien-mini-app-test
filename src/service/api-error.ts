/** Thrown for every non-2xx response. `body` is the parsed JSON body. */
export class ApiError extends Error {
    status: number;

    body: unknown;

    constructor(status: number, body: unknown, message?: string) {
        super(message ?? `HTTP ${status}`);
        this.name = "ApiError";
        this.status = status;
        this.body = body;
        Object.setPrototypeOf(this, ApiError.prototype);
    }
}
