import type { NowProofErrorCode, ValidationIssue } from '@nowproof/protocol';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: NowProofErrorCode;
  public readonly details: readonly ValidationIssue[];

  public constructor(
    statusCode: number,
    code: NowProofErrorCode,
    details: readonly ValidationIssue[] = [],
  ) {
    super(code);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
