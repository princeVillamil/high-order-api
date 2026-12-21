export interface ErrorDetail{
    field: string;
    message: string
}

export class AppError extends Error{
    public readonly statusCode: number;
    public readonly code: string;
    public readonly details: ErrorDetail[];

    constructor(statusCode: number, code: string, message: string,details: ErrorDetail[] = []){
        super(message)
        this.name = new.target.name
        this.statusCode = statusCode
        this.code = code
        this.details = details
    }
}
export class ValidationError extends AppError{
    constructor(message:string = 'Invalid request', details: ErrorDetail[] = []){
        super(400, "VALIDATION_ERROR", message, details)
    }
}

export class UnauthorizedError extends AppError{
    constructor(message = 'Unauthorized'){
        super(401, "UNAUTHORIZED", message)
    }
}

export class NotFoundError extends AppError{
    constructor(message = 'Resource not found'){
        super(404, "NOT_FOUND", message)
    }
}

export class ConflictError extends AppError{
    constructor(message = 'Conflict'){
        super(409, "CONFLICT", message)
    }
}