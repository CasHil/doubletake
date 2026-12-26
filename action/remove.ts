import fs from 'node:fs/promises';

const RETRIES = { maxRetries: 10, retryDelay: 100 };

export const removeFolder = (folder: string): Promise<void> => fs.rm(folder, { recursive: true, force: true, ...RETRIES });
