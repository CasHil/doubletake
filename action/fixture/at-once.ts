const AT_ONCE = 4;

export async function forEach<Case>(cases: readonly Case[], check: (one: Case) => Promise<void>): Promise<void> {
  const waiting = cases.values();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const one of waiting) await check(one);
  }));
}
