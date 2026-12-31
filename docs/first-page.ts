export interface FirstPageDemo {
  slug: 'dark-mode' | 'undo' | 'log-in';
  title: string;
  criteria: string;
}

const demo = (slug: FirstPageDemo['slug'], title: string, ...steps: string[]): FirstPageDemo => ({
  slug,
  title,
  criteria: ['## Criteria', '', `1. **${title}**`, '   Given /', ...steps.map((step) => `   - ${step}`)].join('\n'),
});

export const firstPageDemos: FirstPageDemo[] = [
  demo('dark-mode', 'You can switch to dark mode', 'When click "Dark mode"', 'Then see "Light mode"'),
  demo('undo', 'You can undo a delete', 'When click "Delete"', 'And click "Undo"', 'Then see "Lunch on Sunday?"'),
  demo('log-in', 'You see why log-in fails', 'When type "1234" into "Password"', 'And click "Log in"', 'Then see "Wrong password"'),
];
