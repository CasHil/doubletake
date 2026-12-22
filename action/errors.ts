export class CouldNotRun extends Error {}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const firstLine = (error: unknown): string => messageOf(error).split('\n')[0] ?? '';
