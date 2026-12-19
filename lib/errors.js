/**
 * Stable, user-presentable failures shared by the Host service, HTTP routes and
 * the `skills_hub` tool. No stack trace or absolute path is required to explain
 * a rejected operation.
 */
export class SkillsHubError extends Error {
  /**
   * @param {string} code - stable machine-readable code.
   * @param {string} message - concise explanation.
   * @param {number} [status=400] - HTTP status the route should use.
   */
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'SkillsHubError';
    this.code = code;
    this.status = status;
  }
}

export function errorMessage(error) {
  if (error instanceof Error && typeof error.message === 'string') return error.message;
  return String(error);
}
